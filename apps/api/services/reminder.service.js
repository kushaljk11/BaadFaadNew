/**
 * @file services/reminder.service.js
 * @description Works through reminders that are due, and tells open screens.
 *
 * The queue is in the database, so nothing is lost when a server restarts. It is
 * worked through by a timer (always-on servers), by GET /api/reminders/run (a
 * cron service), and whenever the receiver's app asks for new reminders. The last
 * one means a reminder is there on time even where no process is always running.
 */
import { getPrisma } from '../config/prisma.js';
import { getIO } from '../config/socket.js';
import {
  cancelSettledReminders, deliverReminder, findDueReminders, postponeReminder, reminderDto, runAutoReminder, wakeReminder,
} from '../repositories/reminder.repository.js';

const tell = (userId, event, payload) => {
  if (!userId) return;
  // The reminder is saved; a screen that is not told now asks again by itself.
  try { getIO().to(`user:${userId}`).emit(event, payload); } catch (error) { console.warn('Reminder event was not sent:', error?.message || error); }
};

export const announceReminder = (row) => tell(row.receiverId, 'reminder:new', reminderDto(row, row.receiverId));
export const tellSender = (senderId, id) => tell(senderId, 'reminder:updated', { id });

/** @returns {Promise<number>} how many reminders were shown to someone */
export async function runDueReminders({ userId = null, now = new Date() } = {}) {
  const due = await findDueReminders({ userId, now });
  let shown = 0;
  const each = async (ids, work, onError) => {
    for (const id of ids) {
      try {
        const rows = [await work(id, now)].flat().filter(Boolean);
        rows.forEach(announceReminder);
        shown += rows.length;
      } catch (error) {
        console.error(JSON.stringify({ level: 'error', message: 'Reminder job failed', id, error: error?.message || String(error) }));
        await onError?.(id, now).catch(() => {});
      }
    }
  };
  await each(due.scheduled, deliverReminder, postponeReminder);
  await each(due.automatic, runAutoReminder);
  await each(due.snoozed, wakeReminder);
  return shown;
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
