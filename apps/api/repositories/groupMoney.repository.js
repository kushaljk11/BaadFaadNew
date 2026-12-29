/**
 * @file repositories/groupMoney.repository.js
 * @description One balance for a whole group: its bills, who owes whom overall,
 * repayments, "I paid" claims and repeating bills.
 */
import { randomUUID } from 'node:crypto';
import { getPrisma } from '../config/prisma.js';
import { AppError } from '../utils/errors.js';
import { allocateEvenly, fromPaisa, toPaisa } from '../utils/money.js';
import { groupDebts, personIdOf, planRepayment } from '../utils/groupBalance.js';
import { billedAt, nepalToday, nextBillingDay } from '../utils/nepalDate.js';
import { logActivity } from './activity.repository.js';
import { createSplitInside, loadGroupSplits, loadSplitDto, lockSplit, realEmail } from './split.repository.js';
import { saveRepaymentStatus } from './settlementPayment.repository.js';

export const money = (paisa) => Number(fromPaisa(paisa));
export const TX = { maxWait: 15000, timeout: 30000 };
const notFound = () => new AppError(404, 'Group not found', 'GROUP_NOT_FOUND');

export const lockGroup = (tx, groupId) => tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`group:${groupId}`})) IS NULL AS "lockAcquired"`;

export async function memberGroup(tx, groupId, userId) {
  const group = await tx.group.findFirst({
    where: { id: groupId, isActive: true, OR: [{ createdBy: userId }, { relationalMembers: { some: { userId, removedAt: null } } }] },
    include: { relationalMembers: { where: { removedAt: null }, include: { user: true }, orderBy: { joinedAt: 'asc' } } },
  });
  if (!group) throw notFound();
  return group;
}

/** Members plus everyone on a bill, including friends without an account. */
export function peopleOf(group, splits) {
  const people = new Map(group.relationalMembers.map((m) => [m.userId, { id: m.userId, name: m.user.name, hasAccount: true, isMember: true, email: realEmail(m.user.email), rows: [] }]));
  for (const split of splits) {
    for (const row of split.breakdown) {
      const id = personIdOf(row);
      if (!people.has(id)) people.set(id, { id, name: row.name, hasAccount: Boolean(row.user), isMember: false, email: '', rows: [] });
      const person = people.get(id);
      person.email ||= row.email || '';
      person.rows.push({ splitId: split.id, rowId: row.id, createdBy: split.createdBy });
    }
  }
  return people;
}

/**
 * Who may say that money arrived: the person who got it, or the group's owner.
 * An owner cannot confirm their own payment to someone who can answer themselves.
 */
const mayRecord = (group, people, actorId, from, to) =>
  actorId === to || (actorId === group.createdBy && !(actorId === from && people.get(to)?.hasAccount && people.get(to).isMember));

const findDebt = (splits, from, to) => groupDebts(splits).find((debt) => debt.from === from && debt.to === to);

/** Lock the group's bills in a fixed order, then read them. */
async function lockedSplits(tx, groupId) {
  await lockGroup(tx, groupId);
  const ids = await tx.split.findMany({ where: { groupId }, select: { id: true }, orderBy: { id: 'asc' } });
  for (const { id } of ids) await lockSplit(tx, id);
  return loadGroupSplits(tx, groupId);
}

async function applyRepayment(tx, { groupId, splits, debt, amountPaisa, method, note, actorId, people }) {
  if (amountPaisa <= 0n) throw new AppError(400, 'Payment amount must be greater than zero', 'INVALID_AMOUNT');
  if (amountPaisa > debt.paisa) throw new AppError(409, `Only NPR ${money(debt.paisa)} is left to pay`, 'EXCEEDS_REMAINING');
  const batchId = randomUUID();
  const createdAt = new Date();
  const rows = planRepayment(debt, amountPaisa, method);
  await tx.settlementPayment.createMany({ data: rows.map((row) => ({ id: randomUUID(), ...row, note, recordedByUserId: actorId, batchId, createdAt })) });
  for (const splitId of new Set(rows.map((row) => row.splitId))) {
    const fresh = await loadSplitDto(tx, splitId);
    for (const id of new Set(rows.filter((row) => row.splitId === splitId).map((row) => row.fromParticipantId))) await saveRepaymentStatus(tx, fresh, id);
  }
  const only = splits.length === 1 ? splits[0].id : null;
  await logActivity(tx, { groupId, splitId: only, actorId, type: 'payment', data: { from: people.get(debt.from).name, to: people.get(debt.to).name, amount: money(amountPaisa), method } });
  return [...new Set(rows.map((row) => row.splitId))];
}

export async function getGroupBalance(groupId, userId) {
  await createDueBills({ groupId, userId });
  const prisma = getPrisma();
  const group = await memberGroup(prisma, groupId, userId);
  const [splits, claims, recurring] = await Promise.all([
    loadGroupSplits(prisma, groupId),
    prisma.paymentClaim.findMany({ where: { groupId, status: { in: ['PENDING', 'REJECTED'] } }, orderBy: { createdAt: 'desc' }, take: 200 }),
    prisma.recurringBill.findMany({ where: { groupId, stoppedAt: null }, orderBy: { createdAt: 'asc' } }),
  ]);
  const people = peopleOf(group, splits);
  const debts = groupDebts(splits);
  const isOwner = group.createdBy === userId;
  const profiles = new Map((await prisma.paymentProfile.findMany({ where: { userId: { in: debts.filter((d) => d.from === userId).map((d) => d.to) } } })).map((row) => [row.userId, row]));

  const payments = new Map();
  for (const split of splits) {
    const person = new Map(split.breakdown.map((row) => [row.id, personIdOf(row)]));
    for (const p of split.settlementPayments) {
      if (p.method === 'OFFSET') continue;
      const key = p.batchId || p.id;
      const seen = payments.get(key);
      if (seen) seen.paisa += BigInt(p.amountPaisa);
      else payments.set(key, { id: key, from: person.get(p.fromParticipantId), to: person.get(p.toParticipantId), fromName: p.fromName, toName: p.toName, method: p.method, note: p.note, recordedByName: p.recordedByName, createdAt: p.createdAt, paisa: BigInt(p.amountPaisa) });
    }
  }
  const history = [...payments.values()].sort((a, b) => b.createdAt - a.createdAt).map(({ paisa, ...row }) => ({ ...row, amount: money(paisa) }));
  const paidPaisa = [...payments.values()].reduce((total, row) => total + row.paisa, 0n);
  const leftPaisa = debts.reduce((total, debt) => total + debt.paisa, 0n);

  return {
    group: { id: group.id, name: group.name, image: group.image, qrCode: isOwner ? group.qrCode : '', createdBy: group.createdBy, splitId: group.splitId, isOwner },
    people: [...people.values()].map(({ rows, email, ...person }) => {
      const mine = rows.find((row) => row.createdBy === userId);
      return {
        ...person,
        net: money(debts.reduce((total, d) => total + (d.to === person.id ? d.paisa : d.from === person.id ? -d.paisa : 0n), 0n)),
        canEmail: Boolean(email),
        // Only the person who runs the group sees and edits addresses.
        email: isOwner ? email : '',
        emailRow: !person.hasAccount && mine ? { splitId: mine.splitId, splitParticipantId: mine.rowId } : null,
      };
    }),
    bills: [...splits].reverse().map((split) => ({
      id: split.id, name: split.name, totalAmount: split.totalAmount, status: split.status, createdAt: split.createdAt, createdBy: split.createdBy,
      sessionId: split.sessionId, isRecurring: split.isRecurring, draw: split.draw, settlementError: split.settlementError,
      paidBy: split.breakdown.filter((row) => row.paidAmount > 0).map((row) => row.name),
      myShare: split.breakdown.find((row) => personIdOf(row) === userId)?.shareAmount ?? null,
      canDelete: split.createdBy === userId && !split.settlementPayments.length,
    })),
    debts: debts.map((debt) => {
      // The newest claim between the two; an older "no" is history once a new one exists.
      const claim = claims.find((row) => row.fromPersonId === debt.from && row.toPersonId === debt.to);
      const profile = profiles.get(debt.to);
      return {
        from: debt.from, to: debt.to, fromName: people.get(debt.from).name, toName: people.get(debt.to).name, amount: money(debt.paisa),
        canRecord: mayRecord(group, people, userId, debt.from, debt.to),
        // A wallet checkout pays one bill, so it is offered only when one bill is all there is.
        checkoutSplitId: debt.forward.length === 1 && !debt.back.length ? debt.forward[0].splitId : null,
        claim: claim ? { id: claim.id, amount: money(claim.amountPaisa), method: claim.method, note: claim.note, status: claim.status, createdAt: claim.createdAt } : null,
        payTo: debt.from === userId && profile ? { method: profile.method, accountName: profile.accountName, accountId: profile.accountId, qrText: profile.qrText } : null,
      };
    }),
    recurring: recurring.map((row) => ({ id: row.id, name: row.name, amount: money(row.amountPaisa), frequency: row.frequency, nextOn: row.nextOn.toISOString().slice(0, 10), payerName: people.get(row.payerId)?.name || '', canStop: isOwner || row.createdBy === userId })),
    payments: history,
    totals: { spent: money(splits.reduce((total, split) => total + toPaisa(split.totalAmount), 0n)), paid: money(paidPaisa), left: money(leftPaisa) },
  };
}

/**
 * Write down a repayment. The person who owes may record their own ("I've paid"):
 * wallets are opened outside BaadFaad, so their word settles it and nobody has to approve.
 */
export async function recordGroupPayment({ groupId, actorId, from, to, amount, method, note = '' }) {
  return getPrisma().$transaction(async (tx) => {
    const group = await memberGroup(tx, groupId, actorId);
    const splits = await lockedSplits(tx, groupId);
    const people = peopleOf(group, splits);
    if (actorId !== from && !mayRecord(group, people, actorId, from, to)) throw new AppError(403, 'Only the two people in this payment can record it', 'FORBIDDEN');
    const debt = findDebt(splits, from, to);
    if (!debt) throw new AppError(409, 'Nothing is left to pay here', 'ALREADY_SETTLED');
    const changed = await applyRepayment(tx, { groupId, splits, debt, amountPaisa: toPaisa(amount), method, note, actorId, people });
    // The money is now recorded, so a waiting "I paid" must not count it twice.
    await tx.paymentClaim.updateMany({ where: { groupId, fromPersonId: from, toPersonId: to, status: { in: ['PENDING', 'REJECTED'] } }, data: { status: 'CANCELLED', decidedAt: new Date(), decidedByUserId: actorId } });
    return changed;
  }, TX);
}

/** The person who owes says they paid. Nothing changes until the other side agrees. */
export async function createPaymentClaim({ groupId, actorId, to, amount, method, note = '' }) {
  return getPrisma().$transaction(async (tx) => {
    const group = await memberGroup(tx, groupId, actorId);
    const splits = await lockedSplits(tx, groupId);
    const people = peopleOf(group, splits);
    const debt = findDebt(splits, actorId, to);
    if (!debt) throw new AppError(409, 'You do not owe this person anything', 'ALREADY_SETTLED');
    const amountPaisa = toPaisa(amount);
    if (amountPaisa > debt.paisa) throw new AppError(409, `Only NPR ${money(debt.paisa)} is left to pay`, 'EXCEEDS_REMAINING');
    await tx.paymentClaim.updateMany({ where: { groupId, fromPersonId: actorId, toPersonId: to, status: { in: ['PENDING', 'REJECTED'] } }, data: { status: 'CANCELLED' } });
    const claim = await tx.paymentClaim.create({ data: { groupId, fromPersonId: actorId, toPersonId: to, fromName: people.get(actorId).name, toName: people.get(to).name, amountPaisa, method, note } });
    await logActivity(tx, { groupId, actorId, type: 'claim_sent', data: { to: claim.toName, amount: money(amountPaisa), method } });
    return claim.id;
  }, TX);
}

/** @param {'confirm'|'reject'|'cancel'} decision */
export async function decidePaymentClaim({ groupId, claimId, actorId, decision }) {
  return getPrisma().$transaction(async (tx) => {
    const group = await memberGroup(tx, groupId, actorId);
    const splits = await lockedSplits(tx, groupId);
    const claim = await tx.paymentClaim.findFirst({ where: { id: claimId, groupId } });
    if (!claim) throw new AppError(404, 'Payment not found', 'CLAIM_NOT_FOUND');
    if (claim.status !== 'PENDING') throw new AppError(409, 'This was already answered', 'CLAIM_DECIDED');
    const people = peopleOf(group, splits);
    const { fromPersonId: from, toPersonId: to } = claim;
    if (decision === 'cancel' ? actorId !== from : !mayRecord(group, people, actorId, from, to)) {
      throw new AppError(403, 'Only the person who got the money can answer this', 'FORBIDDEN');
    }
    let changed = [];
    if (decision === 'confirm') {
      const debt = findDebt(splits, from, to);
      if (!debt) throw new AppError(409, 'Nothing is left to pay here', 'ALREADY_SETTLED');
      changed = await applyRepayment(tx, { groupId, splits, debt, amountPaisa: claim.amountPaisa, method: claim.method, note: claim.note, actorId, people });
    } else {
      await logActivity(tx, { groupId, actorId, type: decision === 'reject' ? 'claim_rejected' : 'claim_cancelled', data: { from: claim.fromName, to: claim.toName, amount: money(claim.amountPaisa) } });
    }
    await tx.paymentClaim.update({ where: { id: claimId }, data: { status: { confirm: 'CONFIRMED', reject: 'REJECTED', cancel: 'CANCELLED' }[decision], decidedByUserId: actorId, decidedAt: new Date() } });
    return changed;
  }, TX);
}

/** The owner may ask about any debt in the group, everyone else only about money owed to them. */
export const mayRemind = (group, senderId, debt) => group.createdBy === senderId || debt.to === senderId;

/** What one person still owes in a group: all of it for the owner, otherwise only what they owe the sender. */
export async function groupDebtOf(tx, { groupId, personId, senderId }) {
  const group = await memberGroup(tx, groupId, senderId);
  const splits = await loadGroupSplits(tx, groupId);
  if (!peopleOf(group, splits).has(personId)) return { status: 'not-found' };
  const debts = groupDebts(splits).filter((d) => d.from === personId);
  const mine = debts.filter((d) => mayRemind(group, senderId, d));
  if (!mine.length) return { status: group.createdBy === senderId ? 'settled' : 'forbidden' };
  return { status: 'ok', group, duePaisa: mine.reduce((total, d) => total + d.paisa, 0n), splitParticipantId: mine[0].forward[0].fromRowId };
}

/** Payments waiting for this person to say whether they arrived. */
export async function listClaimsToAnswer(userId) {
  const rows = await getPrisma().paymentClaim.findMany({
    where: { toPersonId: userId, status: 'PENDING', group: { isActive: true, relationalMembers: { some: { userId, removedAt: null } } } },
    include: { group: { select: { name: true } } }, orderBy: { createdAt: 'asc' }, take: 50,
  });
  return rows.map((row) => ({ id: row.id, groupId: row.groupId, groupName: row.group.name, fromName: row.fromName, amount: money(row.amountPaisa), method: row.method, createdAt: row.createdAt }));
}

/** Shares and payer of a group bill, in the shape createSplitInside expects. */
export function billInput({ name, amountPaisa, people, payerId, known }) {
  const equal = people.every((person) => person.amountPaisa === undefined);
  const even = equal ? allocateEvenly(amountPaisa, people.map((_, index) => String(index))) : null;
  const shares = people.map((person, index) => ({ ...person, amountPaisa: equal ? even[index].amountPaisa : BigInt(person.amountPaisa) }));
  if (shares.reduce((total, row) => total + row.amountPaisa, 0n) !== amountPaisa) throw new AppError(400, 'Shares must add up to the bill total', 'SHARES_MISMATCH');
  // Someone can pay for others without sharing the cost.
  const paidForOthers = !shares.some((row) => row.id === payerId);
  if (paidForOthers) shares.push({ id: payerId, name: known.get(payerId).name, amountPaisa: 0n });
  return {
    name, totalAmount: fromPaisa(amountPaisa), splitType: equal && !paidForOthers ? 'equal' : 'custom',
    breakdown: shares.map((row) => ({ ...(row.id ? { _id: row.id } : {}), name: row.name, amount: fromPaisa(row.amountPaisa) })),
    contributions: [{ participantId: payerId, amount: fromPaisa(amountPaisa) }],
  };
}

export async function addGroupBill({ groupId, actorId, name, amount, people: chosen, payerId, repeat = 'NEVER' }) {
  return getPrisma().$transaction(async (tx) => {
    const group = await memberGroup(tx, groupId, actorId);
    await lockGroup(tx, groupId);
    const known = peopleOf(group, await loadGroupSplits(tx, groupId));
    if (!known.has(payerId)) throw new AppError(400, 'Choose who paid from this group', 'UNKNOWN_PERSON');
    const people = [];
    for (const person of chosen) {
      if (person.id && !known.has(person.id)) throw new AppError(400, 'Someone on this bill is not in the group', 'UNKNOWN_PERSON');
      // A new friend gets a record now, so later bills know it is the same person.
      const row = person.id ? known.get(person.id) : await tx.participant.create({ data: { name: person.name, email: `guest-${randomUUID()}@local` } });
      people.push({ id: row.id, name: row.name, ...(person.amount === undefined ? {} : { amountPaisa: toPaisa(person.amount) }) });
    }
    if (new Set(people.map((row) => row.id)).size !== people.length) throw new AppError(400, 'The same person is listed twice', 'DUPLICATE_PERSON');
    if (people.some((row) => row.amountPaisa === undefined) && people.some((row) => row.amountPaisa !== undefined)) throw new AppError(400, 'Type an amount for everyone', 'SHARES_MISMATCH');
    const amountPaisa = toPaisa(amount);
    if (repeat !== 'NEVER' && amountPaisa <= 0n) throw new AppError(400, 'A repeating bill needs an amount', 'INVALID_AMOUNT');

    let recurringBillId = null;
    if (repeat !== 'NEVER') {
      const today = nepalToday();
      const row = await tx.recurringBill.create({ data: {
        groupId, createdBy: actorId, name, amountPaisa, payerId, frequency: repeat, startOn: today, nextOn: nextBillingDay(repeat, today, today),
        people: people.map((p) => ({ id: p.id, name: p.name, ...(p.amountPaisa === undefined ? {} : { amountPaisa: String(p.amountPaisa) }) })),
      } });
      recurringBillId = row.id;
      await logActivity(tx, { groupId, actorId, type: 'repeat_started', data: { name, amount: money(amountPaisa), frequency: repeat } });
    }
    const { split } = await createSplitInside(tx, { createdBy: actorId, groupId, recurringBillId, ...billInput({ name, amountPaisa, people, payerId, known }) });
    return split;
  }, TX);
}

export async function stopRecurringBill({ groupId, id, actorId }) {
  return getPrisma().$transaction(async (tx) => {
    const group = await memberGroup(tx, groupId, actorId);
    const row = await tx.recurringBill.findFirst({ where: { id, groupId, stoppedAt: null } });
    if (!row) throw new AppError(404, 'Repeating bill not found', 'RECURRING_NOT_FOUND');
    if (row.createdBy !== actorId && group.createdBy !== actorId) throw new AppError(403, 'Only the person who set this up can stop it', 'FORBIDDEN');
    await tx.recurringBill.update({ where: { id }, data: { stoppedAt: new Date() } });
    await logActivity(tx, { groupId, actorId, type: 'repeat_stopped', data: { name: row.name } });
  }, TX);
}

const CATCH_UP = 12;

async function createDueBillsOf(recurring, today) {
  await getPrisma().$transaction(async (tx) => {
    await lockGroup(tx, recurring.groupId);
    // Read again under the lock: another phone may have just done this.
    const row = await tx.recurringBill.findUnique({ where: { id: recurring.id }, include: { group: { include: { relationalMembers: true } } } });
    if (!row || row.stoppedAt || row.nextOn > today || !row.group.isActive) return;
    const left = new Set(row.group.relationalMembers.filter((m) => m.removedAt).map((m) => m.userId));
    const stop = async () => {
      await tx.recurringBill.update({ where: { id: row.id }, data: { stoppedAt: new Date() } });
      await logActivity(tx, { groupId: row.groupId, type: 'repeat_stopped', data: { name: row.name } });
    };
    // Someone left: the agreed shares no longer fit, so let people set it up again.
    if (left.has(row.createdBy) || left.has(row.payerId) || row.people.some((person) => left.has(person.id))) return stop();
    const known = new Map([...row.people, ...row.group.relationalMembers.map((m) => ({ id: m.userId, name: '' }))].map((p) => [p.id, p]));
    const payer = await tx.user.findUnique({ where: { id: row.payerId }, select: { name: true } }) || await tx.participant.findUnique({ where: { id: row.payerId }, select: { name: true } });
    known.set(row.payerId, { id: row.payerId, name: payer?.name || 'Friend' });
    let day = row.nextOn;
    for (let made = 0; day <= today && made < CATCH_UP; made += 1) {
      await createSplitInside(tx, { createdBy: row.createdBy, groupId: row.groupId, recurringBillId: row.id, createdAt: billedAt(day), ...billInput({ name: row.name, amountPaisa: row.amountPaisa, people: row.people, payerId: row.payerId, known }) });
      day = nextBillingDay(row.frequency, row.startOn, day);
    }
    await tx.recurringBill.update({ where: { id: row.id }, data: { nextOn: day } });
  }, TX);
}

/**
 * Add repeating bills whose day has come. The API has no always-on process, so
 * this runs when someone opens a group or their home screen; missed days are
 * caught up with their real dates. A failure never blocks reading.
 */
export async function createDueBills({ userId, groupId }) {
  try {
    const today = nepalToday();
    const due = await getPrisma().recurringBill.findMany({
      where: { ...(groupId ? { groupId } : {}), stoppedAt: null, nextOn: { lte: today }, group: { isActive: true, relationalMembers: { some: { userId, removedAt: null } } } },
      select: { id: true, groupId: true }, take: 50,
    });
    for (const row of due) await createDueBillsOf(row, today);
  } catch (error) {
    console.error('Repeating bills could not be added:', error?.message || error);
  }
}
