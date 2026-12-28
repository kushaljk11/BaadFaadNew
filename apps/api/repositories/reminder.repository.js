/**
 * @file repositories/reminder.repository.js
 * @description Payment reminders inside the app: writing, planning, delivering
 * and reading them, and what people allow.
 *
 * Amounts always come from the group's own balance, read again at the moment of
 * delivery. The table is also the queue: a reminder for later is a SCHEDULED row
 * that `deliverReminder` picks up, wherever it is called from.
 */
import { getPrisma } from '../config/prisma.js';
import { AppError } from '../utils/errors.js';
import { groupDebts } from '../utils/groupBalance.js';
import { cleanMessage, fillMessage, quietUntil } from '../utils/reminderText.js';
import { defaultTemplate, templateById } from '../utils/reminderTemplates.js';
import { mayRemind, memberGroup, money, peopleOf, TX } from './groupMoney.repository.js';
import { loadGroupSplits, realEmail } from './split.repository.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MAX_AHEAD_DAYS = 60;
/** However many friends someone has, a day has room for only so many reminders. */
const SENDER_PER_DAY = 40;
const RECEIVER_PER_DAY = 8;
const MAX_ATTEMPTS = 5;
const AUTO_CHECK_EVERY = HOUR;

const DEFAULTS = {
  personality: 'COOL_FRIEND', defaultTemplateId: null, notificationsEnabled: true, acceptAutomatic: true, emailEnabled: true,
  minGapHours: 24, quietStart: null, quietEnd: null, timeZone: 'Asia/Kathmandu',
};
const preferenceOf = (row) => Object.fromEntries(Object.keys(DEFAULTS).map((key) => [key, row?.[key] ?? DEFAULTS[key]]));
const readPreference = async (tx, userId) => preferenceOf(await tx.reminderPreference.findUnique({ where: { userId } }));

export const getReminderPreference = (userId) => readPreference(getPrisma(), userId);

export async function saveReminderPreference(userId, data) {
  if (data.defaultTemplateId && !templateById(data.defaultTemplateId)) throw new AppError(400, 'This message is not available any more', 'UNKNOWN_TEMPLATE');
  return preferenceOf(await getPrisma().reminderPreference.upsert({ where: { userId }, create: { userId, ...data }, update: data }));
}

/** Groups this person can still open; reminders from any other group are not shown. */
const openGroups = (userId) => ({ isActive: true, OR: [{ createdBy: userId }, { relationalMembers: { some: { userId, removedAt: null } } }] });

/** One sender and one receiver at a time, so a double tap can not send twice. */
const lockPair = (tx, { groupId, senderId, receiverId }) =>
  tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`reminder:${groupId}:${senderId}:${receiverId}`})) IS NULL AS "lockAcquired"`;

const billName = (split) => split?.name || 'Bill';

/**
 * What `receiverId` owes that `senderId` may ask about, with the bills behind it.
 * One bill never counts for more than what is owed after debts cancel out.
 */
function owedTo({ group, splits, debts = groupDebts(splits), senderId, receiverId }) {
  const mine = debts.filter((debt) => debt.from === receiverId && mayRemind(group, senderId, debt));
  const duePaisa = mine.reduce((total, debt) => total + debt.paisa, 0n);
  const bills = new Map();
  for (const debt of mine) {
    const perBill = new Map();
    for (const row of debt.forward) perBill.set(row.splitId, (perBill.get(row.splitId) || 0n) + row.paisa);
    for (const [splitId, paisa] of perBill) bills.set(splitId, (bills.get(splitId) || 0n) + (paisa < debt.paisa ? paisa : debt.paisa));
  }
  const byId = new Map(splits.map((split) => [split.id, split]));
  return {
    duePaisa, to: mine.map((debt) => debt.to),
    expenses: [...bills].map(([id, paisa]) => ({ id, name: billName(byId.get(id)), paisa, createdAt: byId.get(id).createdAt })),
  };
}

const partOf = (owed, expenseId) => (expenseId ? owed.expenses.find((row) => row.id === expenseId)?.paisa || 0n : owed.duePaisa);

/** What is left of one reminder. A deleted bill leaves its name but no id: it must not turn into "everything". */
const leftOf = (owed, row) => (!row.expenseId && row.expenseName ? 0n : partOf(owed, row.expenseId));

const pairWhere = ({ groupId, senderId, receiverId }) => ({ groupId, senderId, receiverId });
const lastSent = (tx, pair) => tx.paymentReminder.findFirst({ where: { ...pairWhere(pair), status: 'SENT' }, orderBy: { sentAt: 'desc' } });

/** The first moment the receiver's own limits allow another reminder, or null when that is now. */
async function waitUntil(tx, pair, preference, now) {
  const last = await lastSent(tx, pair);
  const next = last && last.sentAt.getTime() + preference.minGapHours * HOUR;
  if (next && next > now.getTime()) return new Date(next);
  const today = await tx.paymentReminder.findMany({ where: { receiverId: pair.receiverId, status: 'SENT', sentAt: { gt: new Date(now.getTime() - DAY) } }, orderBy: { sentAt: 'desc' }, take: RECEIVER_PER_DAY, select: { sentAt: true } });
  return today.length >= RECEIVER_PER_DAY ? new Date(today.at(-1).sentAt.getTime() + DAY) : null;
}

const sentNow = (now) => ({ status: 'SENT', sentAt: now, unseen: true });

export function reminderDto(row, viewerId) {
  const received = row.receiverId === viewerId;
  return {
    id: row.id, groupId: row.groupId, groupName: row.group?.name || '', expenseId: row.expenseId, expenseName: row.expenseName,
    senderId: row.senderId, senderName: row.senderName, receiverName: row.receiverName,
    amount: money(row.amountPaisa), message: row.message, reminderType: row.reminderType, personality: row.personality, origin: row.origin,
    status: row.status, closedReason: row.closedReason, scheduledAt: row.scheduledAt, sentAt: row.sentAt, readAt: row.readAt,
    reaction: row.reaction, createdAt: row.createdAt, emailed: Boolean(row.emailedAt),
    // Snoozing is the receiver's own business.
    ...(received ? { unseen: row.unseen, snoozedUntil: row.snoozedUntil } : {}),
  };
}

/** Text to send: typed by the sender, chosen from the list, or the sender's favourite. */
function wording({ message, templateId, quick, language, preference }) {
  if (message !== undefined && !quick) return { template: cleanMessage(message), reminderType: 'CUSTOM', personality: null };
  const chosen = quick ? defaultTemplate(preference) : templateById(templateId);
  if (!chosen) throw new AppError(400, 'This message is not available any more', 'UNKNOWN_TEMPLATE');
  return { template: chosen[language], reminderType: chosen.type, personality: chosen.personality };
}

/**
 * Send a reminder, or plan it. It waits by itself when the receiver has quiet hours.
 * @returns {Promise<object>} the row, SENT or SCHEDULED
 */
export async function createReminder({ groupId, senderId, personId: receiverId, expenseId = null, message, templateId, quick = false, scheduledAt = null, language = 'en', now = new Date() }) {
  if (senderId === receiverId) throw new AppError(400, 'You can not remind yourself', 'SELF_REMINDER');
  const pair = { groupId, senderId, receiverId };
  return getPrisma().$transaction(async (tx) => {
    const group = await memberGroup(tx, groupId, senderId);
    await lockPair(tx, pair);
    const splits = await loadGroupSplits(tx, groupId);
    const people = peopleOf(group, splits);
    const receiver = people.get(receiverId);
    if (!receiver) throw new AppError(404, 'This person is not in the group', 'PERSON_NOT_FOUND');
    const owed = owedTo({ group, splits, senderId, receiverId });
    if (owed.duePaisa <= 0n) {
      const owesOthers = groupDebts(splits).some((debt) => debt.from === receiverId);
      throw owesOthers ? new AppError(403, 'This person does not owe you anything', 'FORBIDDEN') : new AppError(409, 'This person has nothing left to pay', 'ALREADY_SETTLED');
    }
    const amountPaisa = partOf(owed, expenseId);
    if (amountPaisa <= 0n) throw new AppError(409, 'Nothing is left to pay for this bill', 'EXPENSE_SETTLED');
    if (!receiver.hasAccount || !receiver.isMember) throw new AppError(409, 'This friend is not in the app. Send the message in a chat instead.', 'NO_ACCOUNT');

    const [preference, mine] = [await readPreference(tx, receiverId), await readPreference(tx, senderId)];
    if (!preference.notificationsEnabled) throw new AppError(409, 'This friend has turned reminders off', 'REMINDERS_OFF');
    if (await tx.paymentReminder.findFirst({ where: { ...pairWhere(pair), status: 'SCHEDULED' }, select: { id: true } })) {
      throw new AppError(409, 'A reminder to this person is already planned. Cancel it first.', 'ALREADY_PLANNED');
    }
    const today = await tx.paymentReminder.count({ where: { senderId, createdAt: { gt: new Date(now.getTime() - DAY) } } });
    if (today >= SENDER_PER_DAY) throw new AppError(429, 'That is enough reminders for today. Please try again tomorrow.', 'DAILY_LIMIT');

    let sendAt = null;
    if (scheduledAt) {
      sendAt = new Date(scheduledAt);
      if (sendAt <= now) throw new AppError(400, 'Choose a time that has not passed yet', 'TIME_PASSED');
      if (sendAt.getTime() > now.getTime() + MAX_AHEAD_DAYS * DAY) throw new AppError(400, 'Choose a time in the next 60 days', 'TIME_TOO_FAR');
    } else {
      if (await waitUntil(tx, pair, preference, now)) throw new AppError(429, 'You reminded them not long ago. Give them a little time.', 'TOO_SOON');
      sendAt = quietUntil(preference, now);
    }

    const words = wording({ message, templateId, quick, language, preference: mine });
    const senderName = people.get(senderId)?.name || (await tx.user.findUnique({ where: { id: senderId }, select: { name: true } }))?.name || '';
    const expenseName = expenseId ? owed.expenses.find((row) => row.id === expenseId).name : '';
    return tx.paymentReminder.create({
      data: {
        ...pair, expenseId, senderName, receiverName: receiver.name, expenseName, amountPaisa, ...words, language,
        message: fillMessage(words.template, { name: receiver.name, amountPaisa, group: group.name, expense: expenseName, sender: senderName, language }),
        origin: quick ? 'QUICK' : 'MANUAL', scheduledAt: sendAt, ...(sendAt ? {} : sentNow(now)),
      },
      include: { group: { select: { name: true } } },
    });
  }, TX);
}

const close = (tx, id, closedReason, status = 'CANCELLED') => tx.paymentReminder.update({ where: { id }, data: { status, closedReason } });

/** The group, if both people are still in it. */
async function sharedGroup(tx, { groupId, senderId, receiverId }) {
  if (!senderId || !receiverId) return null;
  try {
    const group = await memberGroup(tx, groupId, senderId);
    return receiverId === group.createdBy || group.relationalMembers.some((member) => member.userId === receiverId) ? group : null;
  } catch (error) {
    if (error instanceof AppError) return null;
    throw error;
  }
}

/**
 * Deliver one planned reminder whose time has come. Everything is checked again,
 * because days may have passed. Several servers may try at once: one wins.
 * @returns {Promise<object|null>} the row when it was sent
 */
export async function deliverReminder(id, now = new Date()) {
  return getPrisma().$transaction(async (tx) => {
    const locked = await tx.$queryRaw`SELECT "id" FROM "PaymentReminder" WHERE "id" = ${id}::uuid FOR UPDATE SKIP LOCKED`;
    if (!locked.length) return null;
    const row = await tx.paymentReminder.findUnique({ where: { id } });
    if (row.status !== 'SCHEDULED' || row.scheduledAt > now) return null;
    await lockPair(tx, row);
    const group = await sharedGroup(tx, row);
    if (!group) { await close(tx, id, 'LEFT'); return null; }
    const preference = await readPreference(tx, row.receiverId);
    if (!preference.notificationsEnabled) { await close(tx, id, 'TURNED_OFF'); return null; }
    const amountPaisa = leftOf(owedTo({ group, splits: await loadGroupSplits(tx, row.groupId), senderId: row.senderId, receiverId: row.receiverId }), row);
    if (amountPaisa <= 0n) { await close(tx, id, 'SETTLED'); return null; }
    const later = quietUntil(preference, now) || await waitUntil(tx, row, preference, now);
    if (later) { await tx.paymentReminder.update({ where: { id }, data: { scheduledAt: later } }); return null; }
    return tx.paymentReminder.update({
      where: { id },
      data: {
        ...sentNow(now), amountPaisa,
        message: fillMessage(row.template, { name: row.receiverName, amountPaisa, group: group.name, expense: row.expenseName, sender: row.senderName, language: row.language }),
      },
      include: { group: { select: { name: true } } },
    });
  }, TX);
}

/** Where the email copy of a reminder goes, or '' for guests and people who do not want one. */
export async function reminderAddress(receiverId) {
  const user = receiverId && await getPrisma().user.findUnique({ where: { id: receiverId }, select: { email: true, reminderPreference: true } });
  return user && preferenceOf(user.reminderPreference).emailEnabled ? realEmail(user.email) : '';
}

export const markEmailed = (id, now = new Date()) => getPrisma().paymentReminder.update({ where: { id }, data: { emailedAt: now }, select: { id: true } });

/** After an unexpected error: try again a little later, and give up in the end. */
export async function postponeReminder(id, now = new Date()) {
  const row = await getPrisma().paymentReminder.update({ where: { id }, data: { attempts: { increment: 1 } }, select: { attempts: true } });
  await getPrisma().paymentReminder.updateMany({
    where: { id, status: 'SCHEDULED' },
    data: row.attempts >= MAX_ATTEMPTS ? { status: 'FAILED', closedReason: 'ERROR' } : { scheduledAt: new Date(now.getTime() + row.attempts * 5 * MINUTE) },
  });
}

/** Work that is due now; for one person when `userId` is given. */
export async function findDueReminders({ userId = null, now = new Date(), limit = 100 }) {
  const prisma = getPrisma();
  const [scheduled, automatic, snoozed] = await Promise.all([
    prisma.paymentReminder.findMany({ where: { status: 'SCHEDULED', scheduledAt: { lte: now }, ...(userId ? { OR: [{ receiverId: userId }, { senderId: userId }] } : {}) }, orderBy: { scheduledAt: 'asc' }, take: limit, select: { id: true } }),
    prisma.autoReminder.findMany({ where: { nextCheckAt: { lte: now }, group: userId ? openGroups(userId) : { isActive: true } }, orderBy: { nextCheckAt: 'asc' }, take: limit, select: { id: true } }),
    prisma.paymentReminder.findMany({ where: { snoozedUntil: { lte: now }, ...(userId ? { receiverId: userId } : {}) }, orderBy: { snoozedUntil: 'asc' }, take: limit, select: { id: true } }),
  ]);
  return { scheduled: scheduled.map((row) => row.id), automatic: automatic.map((row) => row.id), snoozed: snoozed.map((row) => row.id) };
}

/**
 * Look at one "remind them every few days" and send what is due. A debt gets its
 * first reminder only after it has been open that long, and never a second one
 * while the first is still unread.
 */
export async function runAutoReminder(id, now = new Date()) {
  return getPrisma().$transaction(async (tx) => {
    const locked = await tx.$queryRaw`SELECT "id" FROM "AutoReminder" WHERE "id" = ${id}::uuid FOR UPDATE SKIP LOCKED`;
    if (!locked.length) return [];
    const auto = await tx.autoReminder.findUnique({ where: { id } });
    if (auto.nextCheckAt > now) return [];
    await tx.autoReminder.update({ where: { id }, data: { nextCheckAt: new Date(now.getTime() + AUTO_CHECK_EVERY) } });
    const { groupId, userId: senderId, everyDays, language } = auto;
    let group;
    try { group = await memberGroup(tx, groupId, senderId); } catch (error) {
      if (!(error instanceof AppError)) throw error;
      await tx.autoReminder.delete({ where: { id } });
      return [];
    }
    const splits = await loadGroupSplits(tx, groupId);
    const people = peopleOf(group, splits);
    const chosen = defaultTemplate(await readPreference(tx, senderId));
    const sent = [];
    // Only money owed to this person: an owner does not chase other people's debts by machine.
    for (const debt of groupDebts(splits).filter((row) => row.to === senderId).sort((a, b) => a.from.localeCompare(b.from))) {
      const receiver = people.get(debt.from);
      if (!receiver?.hasAccount || !receiver.isMember) continue;
      const pair = { groupId, senderId, receiverId: debt.from };
      await lockPair(tx, pair);
      const preference = await readPreference(tx, debt.from);
      if (!preference.notificationsEnabled || !preference.acceptAutomatic || quietUntil(preference, now)) continue;
      const last = await tx.paymentReminder.findFirst({ where: { ...pair, status: { in: ['SENT', 'SCHEDULED'] } }, orderBy: { createdAt: 'desc' } });
      if (last && (last.status === 'SCHEDULED' || (last.origin === 'AUTO' && !last.readAt))) continue;
      const opened = Math.min(...debt.forward.map((row) => splits.find((split) => split.id === row.splitId).createdAt.getTime()));
      const since = Math.max(opened, auto.startedAt.getTime(), last?.sentAt?.getTime() || 0);
      if (since + everyDays * DAY > now.getTime() || await waitUntil(tx, pair, preference, now)) continue;
      const senderName = people.get(senderId).name;
      sent.push(await tx.paymentReminder.create({
        data: {
          ...pair, senderName, receiverName: receiver.name, amountPaisa: debt.paisa, template: chosen[language], language,
          reminderType: chosen.type, personality: chosen.personality, origin: 'AUTO', ...sentNow(now),
          message: fillMessage(chosen[language], { name: receiver.name, amountPaisa: debt.paisa, group: group.name, sender: senderName, language }),
        },
        include: { group: { select: { name: true } } },
      }));
    }
    return sent;
  }, TX);
}

/** A snooze is over: show it again, unless it was paid meanwhile. */
export async function wakeReminder(id, now = new Date()) {
  const prisma = getPrisma();
  const row = await prisma.paymentReminder.findUnique({ where: { id }, include: { group: { select: { name: true } } } });
  if (!row?.snoozedUntil || row.snoozedUntil > now) return null;
  const group = await sharedGroup(prisma, row);
  const still = group && leftOf(owedTo({ group, splits: await loadGroupSplits(prisma, row.groupId), senderId: row.senderId, receiverId: row.receiverId }), row) > 0n;
  const woken = await prisma.paymentReminder.updateMany({ where: { id, snoozedUntil: row.snoozedUntil }, data: { snoozedUntil: null, unseen: Boolean(still) } });
  return woken.count && still ? { ...row, snoozedUntil: null, unseen: true } : null;
}

/** After money moved in a group: drop reminders about what is now paid. Returns who should look again. */
export async function cancelSettledReminders(groupId) {
  const prisma = getPrisma();
  const open = await prisma.paymentReminder.findMany({ where: { groupId, OR: [{ status: 'SCHEDULED' }, { unseen: true }, { snoozedUntil: { not: null } }] } });
  if (!open.length) return [];
  const group = await prisma.group.findUnique({ where: { id: groupId }, select: { createdBy: true, isActive: true } });
  const splits = group.isActive ? await loadGroupSplits(prisma, groupId) : [];
  const debts = groupDebts(splits);
  const paid = open.filter((row) => leftOf(owedTo({ group, splits, debts, senderId: row.senderId, receiverId: row.receiverId }), row) <= 0n);
  if (!paid.length) return [];
  const ids = paid.map((row) => row.id);
  await prisma.paymentReminder.updateMany({ where: { id: { in: ids }, status: 'SCHEDULED' }, data: { status: 'CANCELLED', closedReason: group.isActive ? 'SETTLED' : 'LEFT' } });
  await prisma.paymentReminder.updateMany({ where: { id: { in: ids }, status: 'SENT' }, data: { unseen: false, snoozedUntil: null } });
  return paid;
}

/** Everyone this person may remind in a group, and what they should know before they do. */
export async function getReminderOverview({ groupId, userId, now = new Date() }) {
  await cancelSettledReminders(groupId);
  const prisma = getPrisma();
  const group = await memberGroup(prisma, groupId, userId);
  const [splits, auto, rows] = await Promise.all([
    loadGroupSplits(prisma, groupId),
    prisma.autoReminder.findUnique({ where: { groupId_userId: { groupId, userId } } }),
    prisma.paymentReminder.findMany({ where: { groupId, senderId: userId, status: { in: ['SENT', 'SCHEDULED'] } }, orderBy: { createdAt: 'desc' }, take: 300, include: { group: { select: { name: true } } } }),
  ]);
  const people = peopleOf(group, splits);
  const debts = groupDebts(splits);
  const list = [];
  for (const id of new Set(debts.map((debt) => debt.from))) {
    if (id === userId) continue;
    const owed = owedTo({ group, splits, debts, senderId: userId, receiverId: id });
    if (owed.duePaisa <= 0n) continue;
    const person = people.get(id);
    const inApp = person.hasAccount && person.isMember;
    const preference = inApp ? await readPreference(prisma, id) : DEFAULTS;
    const planned = rows.find((row) => row.receiverId === id && row.status === 'SCHEDULED');
    const last = rows.find((row) => row.receiverId === id && row.status === 'SENT');
    const nextAt = inApp ? await waitUntil(prisma, { groupId, senderId: userId, receiverId: id }, preference, now) : null;
    list.push({
      id, name: person.name, amount: money(owed.duePaisa), to: owed.to.map((to) => people.get(to).name),
      expenses: owed.expenses.map((row) => ({ id: row.id, name: row.name, amount: money(row.paisa), createdAt: row.createdAt })),
      blocked: !inApp ? 'NO_ACCOUNT' : !preference.notificationsEnabled ? 'OFF' : planned ? 'PLANNED' : nextAt ? 'WAIT' : null, nextAt,
      last: last ? reminderDto(last, userId) : null, planned: planned ? reminderDto(planned, userId) : null,
    });
  }
  return {
    group: { id: group.id, name: group.name }, people: list.sort((a, b) => b.amount - a.amount),
    autoDays: auto?.everyDays ?? null, isOwed: debts.some((debt) => debt.to === userId),
  };
}

export async function setAutoReminder({ groupId, userId, everyDays, language = 'en', now = new Date() }) {
  const prisma = getPrisma();
  await memberGroup(prisma, groupId, userId);
  if (!everyDays) { await prisma.autoReminder.deleteMany({ where: { groupId, userId } }); return; }
  const data = { everyDays, language, nextCheckAt: new Date(now.getTime() + AUTO_CHECK_EVERY) };
  await prisma.autoReminder.upsert({ where: { groupId_userId: { groupId, userId } }, create: { groupId, userId, startedAt: now, ...data }, update: data });
}

/** Reminders this person got or sent, newest first. Nobody else can read them, not even the group's owner. */
export async function listReminders({ userId, box, groupId, page = 1, limit = 20 }) {
  const prisma = getPrisma();
  const received = box === 'received';
  const where = {
    ...(groupId ? { groupId } : {}), group: openGroups(userId),
    ...(received ? { receiverId: userId, status: 'SENT', snoozedUntil: null } : { senderId: userId }),
  };
  const [rows, total] = await Promise.all([
    prisma.paymentReminder.findMany({ where, orderBy: [received ? { sentAt: 'desc' } : { createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit, include: { group: { select: { name: true, createdBy: true } } } }),
    prisma.paymentReminder.count({ where }),
  ]);
  if (!received) return { items: rows.map((row) => reminderDto(row, userId)), total, page, limit };
  const splitsOf = new Map(await Promise.all([...new Set(rows.map((row) => row.groupId))].map(async (id) => [id, await loadGroupSplits(prisma, id)])));
  const items = rows.map((row) => {
    const left = leftOf(owedTo({ group: row.group, splits: splitsOf.get(row.groupId), senderId: row.senderId, receiverId: userId }), row);
    return { ...reminderDto(row, userId), left: money(left) };
  });
  return { items, total, page, limit };
}

export async function countUnseen(userId) {
  const where = { receiverId: userId, status: 'SENT', unseen: true, group: openGroups(userId) };
  const [count, latest] = await Promise.all([
    getPrisma().paymentReminder.count({ where }),
    getPrisma().paymentReminder.findFirst({ where, orderBy: { sentAt: 'desc' }, include: { group: { select: { name: true } } } }),
  ]);
  return { count, latest: latest ? reminderDto(latest, userId) : null };
}

/** Returns the rows that were read for the first time, so their senders can be told. */
export async function markRead({ userId, ids, now = new Date() }) {
  const prisma = getPrisma();
  const mine = { id: { in: ids }, receiverId: userId, status: 'SENT' };
  const first = await prisma.paymentReminder.findMany({ where: { ...mine, readAt: null }, select: { id: true, senderId: true } });
  await prisma.paymentReminder.updateMany({ where: { ...mine, readAt: null }, data: { readAt: now } });
  await prisma.paymentReminder.updateMany({ where: mine, data: { unseen: false } });
  return first;
}

async function changeReceived({ id, userId, data }) {
  const changed = await getPrisma().paymentReminder.updateMany({ where: { id, receiverId: userId, status: 'SENT', group: openGroups(userId) }, data });
  if (!changed.count) throw new AppError(404, 'Reminder not found', 'REMINDER_NOT_FOUND');
  return getPrisma().paymentReminder.findUnique({ where: { id }, include: { group: { select: { name: true } } } });
}

export const reactToReminder = ({ id, userId, reaction }) => changeReceived({ id, userId, data: { reaction } });

export const snoozeReminder = ({ id, userId, minutes, now = new Date() }) =>
  changeReceived({ id, userId, data: { snoozedUntil: new Date(now.getTime() + minutes * MINUTE), unseen: false } });

export async function cancelReminder({ id, userId }) {
  const prisma = getPrisma();
  const cancelled = await prisma.paymentReminder.updateMany({ where: { id, senderId: userId, status: 'SCHEDULED' }, data: { status: 'CANCELLED', closedReason: 'SENDER' } });
  if (cancelled.count) return;
  const row = await prisma.paymentReminder.findFirst({ where: { id, senderId: userId }, select: { id: true } });
  throw row ? new AppError(409, 'This reminder can not be cancelled any more', 'NOT_PLANNED') : new AppError(404, 'Reminder not found', 'REMINDER_NOT_FOUND');
}
