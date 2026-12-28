/**
 * @file services/reminder.service.js
 * @description Works through reminders that are due, and tells open screens.
 *
 * The queue is in the database, so nothing is lost when a server restarts. It is
 * worked through by a timer (always-on servers), by GET /api/reminders/run (a
 * cron service), and whenever the receiver's app asks for new reminders. The last
 * one means a reminder is there on time even where no process is always running.
 *
 * Each reminder goes out three ways: to open screens, as a notification on the
 * receiver's devices, and by email. The last two are awaited, because a
 * serverless host stops the process once the answer is sent.
 */
import { getPrisma } from '../config/prisma.js';
import { getIO } from '../config/socket.js';
import { sendEmail } from '../config/mail.js';
import {
  cancelSettledReminders, deliverReminder, findDueReminders, markEmailed, postponeReminder, reminderAddress, reminderDto, runAutoReminder, wakeReminder,
} from '../repositories/reminder.repository.js';
import createReminderTemplate from '../templates/reminder.templates.js';
import { webBaseUrl } from '../utils/publicUrl.js';
import { amountText } from '../utils/reminderText.js';
import { pushToUser } from './push.service.js';

const tell = (userId, event, payload) => {
  if (!userId) return;
  // The reminder is saved; a screen that is not told now asks again by itself.
  try { getIO().to(`user:${userId}`).emit(event, payload); } catch (error) { console.warn('Reminder event was not sent:', error?.message || error); }
};

/** @returns {Promise<boolean>} whether an email went out */
export async function emailReminder(row, send = sendEmail) {
  const to = await reminderAddress(row.receiverId);
  if (!to) return false;
  const site = webBaseUrl();
  await send({
    to,
    ...createReminderTemplate({
      receiverName: row.receiverName, senderName: row.senderName, message: row.message, amount: amountText(row.amountPaisa),
      groupName: row.group.name, expenseName: row.expenseName, language: row.language,
      payLink: `${site}/group/${row.groupId}/settlement?pay=${row.senderId}`, settingsLink: `${site}/reminders/settings`,
    }),
  });
  await markEmailed(row.id);
  return true;
}

/**
 * Tell the receiver everywhere we can. The reminder is already in their inbox, so
 * a mail or push service that is down never makes sending it fail.
 */
export async function announceReminder(row, { email = true } = {}) {
  tell(row.receiverId, 'reminder:new', reminderDto(row, row.receiverId));
  const [emailed, pushed] = await Promise.allSettled([
    email ? emailReminder(row) : false,
    pushToUser(row.receiverId, { title: row.senderName, body: row.message, url: '/reminders', tag: row.id }),
  ]);
  for (const [way, result] of [['email', emailed], ['push', pushed]]) {
    if (result.status === 'rejected') console.error(JSON.stringify({ level: 'error', message: `Reminder ${way} was not sent`, id: row.id, error: result.reason?.message || String(result.reason) }));
  }
  return { emailed: emailed.value === true };
}
export const tellSender = (senderId, id) => tell(senderId, 'reminder:updated', { id });

/** @returns {Promise<number>} how many reminders were shown to someone */
export async function runDueReminders({ userId = null, now = new Date(), limit } = {}) {
  const due = await findDueReminders({ userId, now, limit });
  let shown = 0;
  const announcing = [];
  const each = async (ids, work, { onError, email } = {}) => {
    for (const id of ids) {
      try {
        const rows = [await work(id, now)].flat().filter(Boolean);
        announcing.push(...rows.map((row) => announceReminder(row, { email })));
        shown += rows.length;
      } catch (error) {
        console.error(JSON.stringify({ level: 'error', message: 'Reminder job failed', id, error: error?.message || String(error) }));
        await onError?.(id, now).catch(() => {});
      }
    }
  };
  await each(due.scheduled, deliverReminder, { onError: postponeReminder });
  await each(due.automatic, runAutoReminder);
  // They asked for this one themselves and already have the email.
  await each(due.snoozed, wakeReminder, { email: false });
  await Promise.all(announcing);
  return shown;
}

const HELP_EVERY = 5 * 60_000;
let helpedAt = 0;
/**
 * On a serverless host there is no timer, so whoever has the app open also moves
 * the queue along for everyone. Now and then, and a few reminders at a time.
 */
export async function helpWithQueue() {
  if (!process.env.VERCEL || Date.now() - helpedAt < HELP_EVERY) return;
  helpedAt = Date.now();
  await runDueReminders({ limit: 20 });
}

/**
 * Call after money moved in a group, without waiting for it. It never fails the
 * payment, and anything it misses is caught when a reminder is delivered or read.
 */
export async function settleReminders(groupId) {
  if (!groupId) return;
  try {
    const closed = await cancelSettledReminders(groupId);
    closed.forEach((row) => { tellSender(row.senderId, row.id); tell(row.receiverId, 'reminder:updated', { id: row.id }); });
  } catch (error) {
    console.error('Paid reminders could not be closed:', error?.message || error);
  }
}

/** The same, when only one bill of the group is known. */
export async function settleSplitReminders(splitId) {
  if (!splitId) return;
  try {
    await settleReminders((await getPrisma().split.findUnique({ where: { id: splitId }, select: { groupId: true } }))?.groupId);
  } catch (error) {
    console.error('Paid reminders could not be closed:', error?.message || error);
  }
}

/** Check regularly on an always-on server. REMINDER_JOB_MINUTES=0 turns it off. */
export function startReminderJob() {
  const minutes = Number(process.env.REMINDER_JOB_MINUTES ?? 5);
  if (!(minutes > 0)) return () => {};
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await runDueReminders(); } catch (error) { console.error('Reminder job failed:', error?.message || error); } finally { busy = false; }
  }, minutes * 60_000);
  timer.unref();
  return () => clearInterval(timer);
}
