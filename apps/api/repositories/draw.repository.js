/**
 * @file repositories/draw.repository.js
 * @description BaadFaad Shuffle (random shares) and Lucky Payer (random payer).
 *
 * A draw happens here, is written down at once, and is not a bill yet. Saving it
 * sends only its id back, so no phone can choose or change a result. Draws that
 * were not used stay in the table: drawing until you like it is visible.
 *
 * A draw either becomes a new bill in a group, or (`forSplitId`) decides a bill
 * that is already there, in a group or not.
 */
import { getPrisma } from '../config/prisma.js';
import { AppError } from '../utils/errors.js';
import { allocateEvenly, assertReconciled, toPaisa } from '../utils/money.js';
import { personIdOf } from '../utils/groupBalance.js';
import { peopleStillToPay, pickOne, randomShares } from '../utils/randomDraw.js';
import { billInput, lockGroup, memberGroup, money, peopleOf, TX } from './groupMoney.repository.js';
import { applyDrawnShares, createSplitInside, FINALIZED, loadGroupSplits, loadSplitDto, lockSplit, peopleOnSplit } from './split.repository.js';

/** People who can be in a new draw: members, and friends without an account. Not people who left. */
async function presentPeople(tx, group) {
  const known = peopleOf(group, await loadGroupSplits(tx, group.id));
  return new Map([...known].filter(([, person]) => person.isMember || !person.hasAccount));
}

/** Who paid in earlier lucky bills, oldest first. A deleted bill, or the one being drawn again, was nobody's turn. */
async function earlierWinners(tx, groupId, exceptSplitId = null) {
  const rows = await tx.randomDraw.findMany({
    where: { groupId, kind: 'LUCKY', status: 'CONFIRMED', splitId: { not: null } },
    orderBy: [{ decidedAt: 'asc' }, { id: 'asc' }], select: { payerId: true, splitId: true },
  });
  return rows.filter((row) => row.splitId !== exceptSplitId).map((row) => row.payerId);
}

const optionalPaisa = (value) => (value === undefined ? null : toPaisa(value));

/** Let chance decide. `payerId` is only used by a shuffle, where it is already known. */
async function decide(tx, { kind, ids, amountPaisa, payerId, min, max, excluded, mode, fair, groupId, exceptSplitId }) {
  let payer = payerId;
  let shares;
  let pool = [];
  if (kind === 'SHUFFLE') {
    shares = randomShares({ totalPaisa: amountPaisa, count: ids.length, minPaisa: optionalPaisa(min), maxPaisa: optionalPaisa(max) });
  } else {
    const out = new Set(excluded);
    const eligible = ids.filter((id) => !out.has(id));
    if (!eligible.length) throw new AppError(400, 'At least one person must be in the draw', 'NOBODY_TO_PICK');
    pool = fair ? peopleStillToPay(eligible, await earlierWinners(tx, groupId, exceptSplitId)) : eligible;
    payer = pickOne(pool);
    shares = mode === 'TREAT'
      ? ids.map((id) => (id === payer ? amountPaisa : 0n))
      : allocateEvenly(amountPaisa, ids).map((row) => row.amountPaisa);
  }
  assertReconciled(amountPaisa, shares.map((share) => ({ amountPaisa: share })));
  return { payer, shares, canBePicked: (id) => (kind === 'LUCKY' ? { canBePicked: pool.includes(id) } : {}) };
}

/** Someone else may have saved a lucky bill since this wheel was spun. */
async function assertStillTheirTurn(tx, draw, exceptSplitId = null) {
  if (draw.kind !== 'LUCKY' || !draw.fair) return;
  const eligible = draw.people.filter((person) => person.canBePicked).map((person) => person.id);
  if (!peopleStillToPay(eligible, await earlierWinners(tx, draw.groupId, exceptSplitId)).includes(draw.payerId)) throw new AppError(409, 'This person has just had a turn. Please draw again.', 'TURN_TAKEN');
}
const DRAW_CLOSED = () => new AppError(409, 'This draw can not be used any more. Please draw again.', 'DRAW_CLOSED');

const drawDto = (draw) => ({
  id: draw.id, kind: draw.kind, status: draw.status, name: draw.name, amount: money(draw.amountPaisa),
  payerId: draw.payerId, payerName: draw.payerName, mode: draw.mode, fair: draw.fair,
  people: draw.people.map((person) => ({ id: person.id, name: person.name, amount: money(person.amountPaisa), canBePicked: person.canBePicked })),
  drawnByName: draw.drawnByName, createdAt: draw.createdAt, splitId: draw.splitId,
});

export async function createDraw({ groupId, actorId, kind, name, amount, people: ids, payerId, min, max, excluded = [], mode = null, fair = false }) {
  return getPrisma().$transaction(async (tx) => {
    const group = await memberGroup(tx, groupId, actorId);
    await lockGroup(tx, groupId);
    const known = await presentPeople(tx, group);
    if (ids.some((id) => !known.has(id))) throw new AppError(400, 'Someone on this bill is not in the group', 'UNKNOWN_PERSON');
    if (new Set(ids).size !== ids.length) throw new AppError(400, 'The same person is listed twice', 'DUPLICATE_PERSON');
    const amountPaisa = toPaisa(amount);

    if (kind === 'SHUFFLE' && !ids.includes(payerId)) throw new AppError(400, 'The person who paid must share the bill', 'PAYER_NOT_SHARING');
    const { payer, shares, canBePicked } = await decide(tx, { kind, ids, amountPaisa, payerId, min, max, excluded, mode, fair, groupId });

    // One open draw per person: an older result can no longer be saved by mistake.
    await tx.randomDraw.updateMany({ where: { groupId, forSplitId: null, drawnBy: actorId, kind, status: 'DRAWN' }, data: { status: 'CANCELLED', decidedAt: new Date() } });
    return drawDto(await tx.randomDraw.create({ data: {
      groupId, kind, name, amountPaisa, mode, fair, payerId: payer, payerName: known.get(payer).name,
      drawnBy: actorId, drawnByName: known.get(actorId)?.name || '',
      minPaisa: optionalPaisa(min), maxPaisa: optionalPaisa(max),
      people: ids.map((id, i) => ({ id, name: known.get(id).name, amountPaisa: String(shares[i]), ...canBePicked(id) })),
    } }));
  }, TX);
}

async function ownDraw(tx, { groupId, id, actorId }) {
  const draw = await tx.randomDraw.findFirst({ where: { id, groupId, forSplitId: null } });
  if (!draw) throw new AppError(404, 'This draw was not found', 'DRAW_NOT_FOUND');
  if (draw.drawnBy !== actorId) throw new AppError(403, 'Only the person who made this draw can save it', 'FORBIDDEN');
  return draw;
}

/**
 * Turn a draw into a bill, exactly as it was drawn. Asking twice (a double tap,
 * or a retry after a lost answer) gives the same bill back.
 * @returns {Promise<{ split: object, created: boolean }>}
 */
export async function confirmDraw({ groupId, id, actorId }) {
  return getPrisma().$transaction(async (tx) => {
    const group = await memberGroup(tx, groupId, actorId);
    await lockGroup(tx, groupId);
    const draw = await ownDraw(tx, { groupId, id, actorId });
    if (draw.status === 'CONFIRMED' && draw.splitId) return { split: await loadSplitDto(tx, draw.splitId), created: false };
    if (draw.status !== 'DRAWN') throw DRAW_CLOSED();

    const known = await presentPeople(tx, group);
    if (draw.people.some((person) => !known.has(person.id))) throw new AppError(409, 'Someone in this draw has left the group. Please draw again.', 'PERSON_LEFT');
    await assertStillTheirTurn(tx, draw);

    const equal = draw.mode === 'SHARE';
    const { split } = await createSplitInside(tx, {
      createdBy: actorId, groupId,
      ...billInput({
        name: draw.name, amountPaisa: draw.amountPaisa, payerId: draw.payerId, known,
        people: draw.people.map((person) => ({ id: person.id, name: known.get(person.id).name, ...(equal ? {} : { amountPaisa: person.amountPaisa }) })),
      }),
      activity: draw.kind === 'SHUFFLE' ? { type: 'bill_shuffled' } : { type: 'bill_lucky', data: { payer: draw.payerName, mode: draw.mode } },
    });
    await tx.randomDraw.update({ where: { id }, data: { status: 'CONFIRMED', splitId: split.id, decidedAt: new Date() } });
    return { split: await loadSplitDto(tx, split.id), created: true };
  }, TX);
}

/** Put a draw aside. Nothing was saved, so there is nothing else to undo. */
export async function cancelDraw({ groupId, id, actorId }) {
  return getPrisma().$transaction(async (tx) => {
    await memberGroup(tx, groupId, actorId);
    await lockGroup(tx, groupId);
    const draw = await ownDraw(tx, { groupId, id, actorId });
    if (draw.status === 'CONFIRMED') throw new AppError(409, 'This bill is already saved', 'DRAW_CONFIRMED');
    if (draw.status === 'DRAWN') await tx.randomDraw.update({ where: { id }, data: { status: 'CANCELLED', decidedAt: new Date() } });
  }, TX);
}

/** The bill to draw for, locked. Only the person who made it decides how it is shared. */
async function drawableSplit(tx, { splitId, actorId }) {
  const found = await tx.split.findFirst({ where: { id: splitId, createdBy: actorId }, select: { groupId: true, groups: { where: { isActive: true }, select: { id: true }, take: 1 } } });
  if (!found) throw new AppError(404, 'Split not found', 'SPLIT_NOT_FOUND');
  const groupId = found.groupId || found.groups[0]?.id || null;
  if (groupId) await lockGroup(tx, groupId);
  await lockSplit(tx, splitId);
  return { split: await tx.split.findUnique({ where: { id: splitId } }), groupId };
}

async function assertChangeable(tx, split) {
  if (split.status === 'finalized') throw FINALIZED();
  const where = { splitId: split.id };
  if (await tx.settlementPayment.count({ where }) || await tx.payment.count({ where })) throw new AppError(409, 'Someone has already paid for this bill, so it can not be drawn again', 'ALREADY_PAID');
}

/** Shuffle a bill that is already there, or let the wheel pick who pays it. Changes nothing yet. */
export async function createSplitDraw({ splitId, actorId, kind, min, max, excluded = [], mode = null, fair = false }) {
  return getPrisma().$transaction(async (tx) => {
    const { split, groupId } = await drawableSplit(tx, { splitId, actorId });
    await assertChangeable(tx, split);
    const amountPaisa = split.totalPaisa ?? toPaisa(split.totalAmount);
    if (amountPaisa <= 0n) throw new AppError(409, 'Add something to the bill first', 'EMPTY_BILL');
    const people = await peopleOnSplit(tx, split);
    const ids = people.map((person) => person.id);
    const nameOf = (id) => people.find((person) => person.id === id)?.name || '';
    // A shuffle leaves whoever paid as they are; this is only kept for the record.
    const paidBefore = (await loadSplitDto(tx, splitId)).breakdown.filter((row) => row.paidAmount > 0).sort((a, b) => b.paidAmount - a.paidAmount)[0];
    const payerBefore = [paidBefore && personIdOf(paidBefore), actorId].find((id) => ids.includes(id)) || ids[0];
    const takeTurns = Boolean(fair && groupId);
    const { payer, shares, canBePicked } = await decide(tx, { kind, ids, amountPaisa, payerId: payerBefore, min, max, excluded, mode, fair: takeTurns, groupId, exceptSplitId: splitId });

    await tx.randomDraw.updateMany({ where: { forSplitId: splitId, status: 'DRAWN' }, data: { status: 'CANCELLED', decidedAt: new Date() } });
    const actor = await tx.user.findUnique({ where: { id: actorId }, select: { name: true } });
    return drawDto(await tx.randomDraw.create({ data: {
      groupId, forSplitId: splitId, kind, name: split.name || 'Bill', amountPaisa, mode, fair: takeTurns, payerId: payer, payerName: nameOf(payer),
      drawnBy: actorId, drawnByName: actor?.name || '', minPaisa: optionalPaisa(min), maxPaisa: optionalPaisa(max),
      people: people.map(({ id, name, isUser }, i) => ({ id, name, isUser, amountPaisa: String(shares[i]), ...canBePicked(id) })),
    } }));
  }, TX);
}

/** Use a draw for the bill it was made for. Asking twice gives the same answer. */
export async function confirmSplitDraw({ splitId, id, actorId }) {
  return getPrisma().$transaction(async (tx) => {
    const { split } = await drawableSplit(tx, { splitId, actorId });
    const draw = await tx.randomDraw.findFirst({ where: { id, forSplitId: splitId } });
    if (!draw) throw new AppError(404, 'This draw was not found', 'DRAW_NOT_FOUND');
    if (draw.status === 'CONFIRMED' && draw.splitId) return loadSplitDto(tx, splitId);
    if (draw.status !== 'DRAWN') throw DRAW_CLOSED();
    await assertChangeable(tx, split);
    const now = new Set((await peopleOnSplit(tx, split)).map((person) => person.id));
    const same = now.size === draw.people.length && draw.people.every((person) => now.has(person.id));
    if (!same || (split.totalPaisa ?? toPaisa(split.totalAmount)) !== draw.amountPaisa) throw new AppError(409, 'The bill has changed since this draw. Please draw again.', 'BILL_CHANGED');
    await assertStillTheirTurn(tx, draw, splitId);

    const lucky = draw.kind === 'LUCKY';
    await applyDrawnShares(tx, {
      split, ownerId: actorId, people: draw.people, equal: draw.mode === 'SHARE', payerId: lucky ? draw.payerId : null,
      activity: lucky ? { type: 'bill_lucky', data: { payer: draw.payerName, mode: draw.mode, wasThere: true } } : { type: 'bill_shuffled' },
    });
    // A bill has one deciding draw: an earlier one no longer counts, nor as a turn.
    await tx.randomDraw.updateMany({ where: { splitId }, data: { splitId: null, status: 'CANCELLED' } });
    await tx.randomDraw.update({ where: { id }, data: { status: 'CONFIRMED', splitId, decidedAt: new Date() } });
    return loadSplitDto(tx, splitId);
  }, TX);
}

/** Every time the wheel was spun, newest first, used or not. `fair` is what the group chose last. */
export async function listLuckyDraws({ groupId, userId, page = 1, limit = 20 }) {
  const prisma = getPrisma();
  await memberGroup(prisma, groupId, userId);
  const where = { groupId, kind: 'LUCKY' };
  const [rows, total, last] = await Promise.all([
    prisma.randomDraw.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
    prisma.randomDraw.count({ where }),
    prisma.randomDraw.findFirst({ where, orderBy: { createdAt: 'desc' }, select: { fair: true } }),
  ]);
  return { items: rows.map(drawDto), fair: last?.fair ?? false, total, page, limit };
}
