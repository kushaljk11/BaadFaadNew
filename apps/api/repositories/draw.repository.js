/**
 * @file repositories/draw.repository.js
 * @description BaadFaad Shuffle (random shares) and Lucky Payer (random payer).
 *
 * A draw happens here, is written down at once, and is not a bill yet. Saving it
 * sends only its id back, so no phone can choose or change a result. Draws that
 * were not used stay in the table: drawing until you like it is visible.
 */
import { getPrisma } from '../config/prisma.js';
import { AppError } from '../utils/errors.js';
import { allocateEvenly, assertReconciled, toPaisa } from '../utils/money.js';
import { peopleStillToPay, pickOne, randomShares } from '../utils/randomDraw.js';
import { billInput, lockGroup, memberGroup, money, peopleOf, TX } from './groupMoney.repository.js';
import { createSplitInside, loadGroupSplits, loadSplitDto } from './split.repository.js';

/** People who can be in a new draw: members, and friends without an account. Not people who left. */
async function presentPeople(tx, group) {
  const known = peopleOf(group, await loadGroupSplits(tx, group.id));
  return new Map([...known].filter(([, person]) => person.isMember || !person.hasAccount));
}

/** Who paid in earlier lucky bills, oldest first. A deleted bill was nobody's turn. */
async function earlierWinners(tx, groupId) {
  const rows = await tx.randomDraw.findMany({
    where: { groupId, kind: 'LUCKY', status: 'CONFIRMED', splitId: { not: null } },
    orderBy: [{ decidedAt: 'asc' }, { id: 'asc' }], select: { payerId: true },
  });
  return rows.map((row) => row.payerId);
}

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

    let payer = payerId;
    let shares;
    let pool = [];
    if (kind === 'SHUFFLE') {
      if (!ids.includes(payer)) throw new AppError(400, 'The person who paid must share the bill', 'PAYER_NOT_SHARING');
      shares = randomShares({ totalPaisa: amountPaisa, count: ids.length, minPaisa: min === undefined ? null : toPaisa(min), maxPaisa: max === undefined ? null : toPaisa(max) });
    } else {
      const out = new Set(excluded);
      const eligible = ids.filter((id) => !out.has(id));
      if (!eligible.length) throw new AppError(400, 'At least one person must be in the draw', 'NOBODY_TO_PICK');
      pool = fair ? peopleStillToPay(eligible, await earlierWinners(tx, groupId)) : eligible;
      payer = pickOne(pool);
      shares = mode === 'TREAT'
        ? ids.map((id) => (id === payer ? amountPaisa : 0n))
        : allocateEvenly(amountPaisa, ids).map((row) => row.amountPaisa);
    }
    assertReconciled(amountPaisa, shares.map((share) => ({ amountPaisa: share })));

    // One open draw per person: an older result can no longer be saved by mistake.
    await tx.randomDraw.updateMany({ where: { groupId, drawnBy: actorId, kind, status: 'DRAWN' }, data: { status: 'CANCELLED', decidedAt: new Date() } });
    return drawDto(await tx.randomDraw.create({ data: {
      groupId, kind, name, amountPaisa, mode, fair, payerId: payer, payerName: known.get(payer).name,
      drawnBy: actorId, drawnByName: known.get(actorId)?.name || '',
      minPaisa: min === undefined ? null : toPaisa(min), maxPaisa: max === undefined ? null : toPaisa(max),
      people: ids.map((id, i) => ({ id, name: known.get(id).name, amountPaisa: String(shares[i]), ...(kind === 'LUCKY' ? { canBePicked: pool.includes(id) } : {}) })),
    } }));
  }, TX);
}

async function ownDraw(tx, { groupId, id, actorId }) {
  const draw = await tx.randomDraw.findFirst({ where: { id, groupId } });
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
    if (draw.status !== 'DRAWN') throw new AppError(409, 'This draw can not be used any more. Please draw again.', 'DRAW_CLOSED');

    const known = await presentPeople(tx, group);
    if (draw.people.some((person) => !known.has(person.id))) throw new AppError(409, 'Someone in this draw has left the group. Please draw again.', 'PERSON_LEFT');
    if (draw.kind === 'LUCKY' && draw.fair) {
      // Someone else may have saved a lucky bill since this wheel was spun.
      const eligible = draw.people.filter((person) => person.canBePicked).map((person) => person.id);
      if (!peopleStillToPay(eligible, await earlierWinners(tx, groupId)).includes(draw.payerId)) throw new AppError(409, 'This person has just had a turn. Please draw again.', 'TURN_TAKEN');
    }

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
