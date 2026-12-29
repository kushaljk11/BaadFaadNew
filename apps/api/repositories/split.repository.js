import { randomUUID } from 'node:crypto';
import { getPrisma } from '../config/prisma.js';
import { allocateEvenly, fromPaisa, toPaisa } from '../utils/money.js';
import { calculateSplitRows } from '../utils/splitEngine.js';
import { calculateSettlement, resolveSettlement, settlementInputsOf } from '../utils/settlementEngine.js';
import { AppError } from '../utils/errors.js';
import { validateAndAllocateContributions } from '../utils/contributionEngine.js';
import { toReceiptDto } from './receipt.repository.js';
import { logActivity } from './activity.repository.js';

const includeSplit = {
  receipt: { include: { relationalItems: { orderBy: { sortOrder: 'asc' } } } },
  relationalParticipants: {
    include: {
      user: true,
      participant: true,
      itemAssignments: { include: { receiptItem: true } },
      paymentAllocations: {
        where: { payment: { status: 'VERIFIED' } },
        include: { payment: { include: { paidByUser: true } } },
      },
    },
    orderBy: { sortOrder: 'asc' },
  },
  relationalPayments: {
    include: { paidByUser: true, allocations: true },
    orderBy: { createdAt: 'asc' },
  },
  settlementPayments: {
    include: {
      fromParticipant: true,
      toParticipant: true,
      recordedByUser: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: 'desc' },
  },
  sessions: { select: { id: true, name: true }, take: 1 },
  groups: { select: { id: true, name: true }, where: { isActive: true }, take: 1 },
  group: { select: { id: true, name: true } },
  draw: true,
};

const moneyNumber = (value) => Number(fromPaisa(value));
const guestEmail = () => `guest-${randomUUID()}@local`;
/** Guest accounts and offline friends carry a placeholder address; never show or mail it. */
export const realEmail = (value) => (value && !/@local$/i.test(value) ? value : '');
/** Where a person's mail goes: their account's address, else the one the host typed for them. */
export const mailAddress = (row) => realEmail(row.user ? row.user.email : row.email || row.participant?.email);
const identityId = (row) => row.userId || row.participantId || row.id;

/**
 * After shares are reallocated (total changed, member joined/left), keep the
 * split balanced: participants no longer in `keepIds` lose their share (rows
 * with financial history are zeroed, others removed), and recorded merchant
 * contributions are cleared when they no longer add up to the bill so the
 * settlement engine falls back to "creator paid" instead of failing silently.
 */
export async function reconcileSplitParticipants(tx, splitId, keepIds, totalPaisa) {
  const stale = await tx.splitParticipant.findMany({
    where: { splitId, id: { notIn: keepIds } },
    select: {
      id: true,
      userId: true,
      _count: { select: { paymentAllocations: true, sentSettlementPayments: true, receivedSettlementPayments: true } },
    },
  });
  for (const row of stale) {
    const c = row._count;
    // Someone midway through a wallet checkout must still exist when it completes.
    const checkouts = row.userId ? await tx.transaction.count({ where: { splitId, userId: row.userId, status: { not: 'COMPLETED' } } }) : 0;
    if (checkouts || c.paymentAllocations || c.sentSettlementPayments || c.receivedSettlementPayments) {
      await tx.splitParticipant.update({ where: { id: row.id }, data: { amountPaisa: 0n, paidAmountPaisa: 0n } });
    } else {
      await tx.splitItemAssignment.deleteMany({ where: { splitParticipantId: row.id } });
      await tx.splitParticipant.delete({ where: { id: row.id } });
    }
  }
  const rows = await tx.splitParticipant.findMany({ where: { splitId }, select: { paidAmountPaisa: true } });
  const contributed = rows.reduce((sum, r) => sum + (r.paidAmountPaisa || 0n), 0n);
  if (contributed !== 0n && contributed !== totalPaisa) {
    await tx.splitParticipant.updateMany({ where: { splitId }, data: { paidAmountPaisa: 0n } });
    await tx.split.update({ where: { id: splitId }, data: { contributions: [], settlement: [] } });
  }
}

/**
 * The draw behind a bill, for its label ("Asha's treat"). Null once someone has
 * edited who pays what: the label would no longer be true.
 */
function drawBehind(split) {
  const { draw } = split;
  if (!draw) return null;
  const shares = new Map(draw.people.map((person) => [person.id, BigInt(person.amountPaisa)]));
  // A shuffle of an existing bill only decides the shares: anyone may have paid at the shop.
  const anyPayer = draw.kind === 'SHUFFLE' && draw.forSplitId;
  const asDrawn = split.relationalParticipants.length === shares.size && split.relationalParticipants.every((row) =>
    row.amountPaisa === shares.get(identityId(row)) && (anyPayer || row.paidAmountPaisa === (identityId(row) === draw.payerId ? draw.amountPaisa : 0n)));
  return asDrawn ? { kind: draw.kind, mode: draw.mode, payerName: draw.payerName, drawnByName: draw.drawnByName } : null;
}

export function toSplitDto(split) {
  if (!split) return null;
  const legacy = Array.isArray(split.breakdown) ? split.breakdown : [];
  const totalPaisa = split.totalPaisa ?? toPaisa(split.totalAmount);

  // A split whose totals do not balance must never look settled.
  let enrichedSettlement = { participants: [], transfers: [], isFullySettled: false, totalDue: 0, totalPaid: 0, totalRemaining: 0 };
  let settlementError = null;
  try {
    enrichedSettlement = resolveSettlement(
      settlementInputsOf({ createdBy: split.createdBy, totalPaisa, participants: split.relationalParticipants }),
      split.settlementPayments || [],
    );
  } catch (err) {
    settlementError = 'Shares and payments do not add up to the bill total';
    console.error('Settlement calculation failed', { splitId: split.id, error: err?.message || err });
  }
  const settlementResult = enrichedSettlement;

  const settlementMap = new Map(settlementResult.participants.map((p) => [p.id, p]));

  const breakdown = split.relationalParticipants.map((row, index) => {
    const old = legacy.find((entry) => String(entry?._id || entry?.user || entry?.participant || '') === String(row.id || identityId(row))) || legacy[index] || {};
    const identity = row.user || row.participant;
    const paidPaisa = row.paymentAllocations.reduce((sum, allocation) => sum + allocation.amountPaisa, 0n);
    const payer = row.paymentAllocations.find((allocation) => allocation.payment.paidByUser)?.payment.paidByUser;

    const settled = settlementMap.get(row.id);
    const shareAmount = moneyNumber(row.amountPaisa);
    const paidAmount = settled ? settled.paidAmount : moneyNumber(row.paidAmountPaisa || 0n);
    const netBalance = settled ? settled.netBalance : (paidAmount - shareAmount);

    // Calculate participant repayment status based on directed settlement obligations
    const myDebts = enrichedSettlement.transfers.filter((t) => String(t.fromParticipantId) === String(row.id));
    const sumOf = (key) => moneyNumber(myDebts.reduce((sum, t) => sum + BigInt(t[key]), 0n));
    const myDueDebt = sumOf('dueAmountPaisa');
    const myPaidDebt = sumOf('paidAmountPaisa');
    const myRemainingDebt = sumOf('remainingAmountPaisa');
    let paymentStatus = 'settled';
    if (settlementError) paymentStatus = 'unpaid';
    else if (myRemainingDebt > 0) paymentStatus = myPaidDebt > 0 ? 'partial' : 'unpaid';
    else if (netBalance > 0) paymentStatus = 'creditor';
    else if (myDebts.length) paymentStatus = 'paid';

    return {
      ...old,
      _id: row.id,
      id: row.id,
      user: row.user ? { _id: row.user.id, id: row.user.id, name: row.user.name, email: row.user.email } : undefined,
      participant: row.participant ? { _id: row.participant.id, id: row.participant.id, name: row.participant.name, email: row.participant.email } : undefined,
      name: row.displayName || identity?.name || 'Participant',
      email: mailAddress(row),
      shareAmount, // Obligation (expense share)
      paidAmount, // Original merchant contribution
      expenseShare: shareAmount,
      merchantContribution: paidAmount,
      netBalance, // paidAmount - shareAmount (+: receive, -: owe)
      amount: shareAmount, // Backward compatibility for existing frontend consumption
      amountPaid: moneyNumber(paidPaisa), // Gateway settlement payments received
      paidByName: payer?.name || old.paidByName || '',
      percentage: row.percentageBps == null ? old.percentage : row.percentageBps / 100,
      paymentStatus, // 'unpaid' | 'partial' | 'paid' | 'creditor' | 'settled'
      reimbursementDue: myDueDebt,
      reimbursementPaid: myPaidDebt,
      reimbursementRemaining: myRemainingDebt,
      isSettled: paymentStatus === 'paid' || paymentStatus === 'settled',
      items: row.itemAssignments.length ? row.itemAssignments.map((assignment) => ({
        _id: assignment.receiptItemId,
        itemName: assignment.receiptItem.name,
        itemPrice: moneyNumber(assignment.receiptItem.unitPricePaisa),
        quantity: Number(assignment.quantity),
        amount: moneyNumber(assignment.amountPaisa),
      })) : (old.items || []),
    };
  });

  return {
    _id: split.id, id: split.id, createdBy: split.createdBy, name: split.name,
    receiptId: split.receiptId, receipt: split.receipt ? toReceiptDto(split.receipt) : null,
    sessionId: split.sessions?.[0]?.id || null,
    groupId: split.group?.id || split.groups?.[0]?.id || null,
    groupName: split.group?.name || split.groups?.[0]?.name || null,
    isRecurring: Boolean(split.recurringBillId),
    draw: drawBehind(split),
    splitType: split.splitType, status: split.status, breakdown,
    contributions: split.contributions && Array.isArray(split.contributions) && split.contributions.length
      ? split.contributions
      : settlementResult.participants.map((p) => ({
          participantId: p.id,
          name: p.name,
          amount: p.paidAmount,
          amountPaisa: p.paidAmountPaisa.toString(),
        })),
    settlement: enrichedSettlement.transfers,
    shopPayment: shopPayment(split),
    isFullySettled: enrichedSettlement.isFullySettled,
    settlementError,
    summary: {
      totalExpense: moneyNumber(totalPaisa),
      totalToSettle: enrichedSettlement.totalDue,
      totalReimbursed: enrichedSettlement.totalPaid,
      totalRemaining: enrichedSettlement.totalRemaining,
      isFullySettled: enrichedSettlement.isFullySettled,
    },
    settlementPayments: (split.settlementPayments || []).map((p) => ({
      id: p.id,
      fromParticipantId: p.fromParticipantId,
      fromName: p.fromParticipant?.displayName || 'Debtor',
      toParticipantId: p.toParticipantId,
      toName: p.toParticipant?.displayName || 'Creditor',
      amount: moneyNumber(p.amountPaisa),
      amountPaisa: p.amountPaisa.toString(),
      method: p.method,
      note: p.note,
      recordedByName: p.recordedByUser?.name || 'Host',
      batchId: p.batchId || null,
      createdAt: p.createdAt,
    })),
    payments: split.payments, totalAmount: moneyNumber(totalPaisa),
    calculatedAt: split.calculatedAt, finalizedAt: split.finalizedAt, notes: split.notes,
    createdAt: split.createdAt, updatedAt: split.updatedAt,
  };
}

async function resolveIdentities(tx, entries) {
  const ids = [...new Set(entries.map((entry) => String(entry?.user?._id || entry?.user || entry?.participant?._id || entry?.participant || entry?._id || entry?.id || '')).filter(Boolean))];
  const users = await tx.user.findMany({ where: { id: { in: ids } } });
  const participants = await tx.participant.findMany({ where: { id: { in: ids } } });
  const userMap = new Map(users.map((row) => [row.id, row]));
  const participantMap = new Map(participants.map((row) => [row.id, row]));
  const identities = [];
  for (const entry of entries) {
    const id = String(entry?.user?._id || entry?.user || entry?.participant?._id || entry?.participant || entry?._id || entry?.id || '');
    const user = userMap.get(id);
    let participant = participantMap.get(id);
    if (!user && !participant) {
      if (!entry?.name) throw new TypeError(`Participant ${id || '(missing)'} was not found`);
      // A friend known only by name gets a record, so their share survives later edits.
      participant = await tx.participant.create({ data: { name: entry.name, email: realEmail(entry.email) || guestEmail() } });
    }
    identities.push({ entry, user, participant });
  }
  return identities;
}

function equalRows(totalPaisa, identities) {
  const keys = identities.map((identity, index) => identity.user?.id || identity.participant?.id || `guest:${index}`);
  const allocations = allocateEvenly(totalPaisa, keys);
  return identities.map((identity, index) => ({ ...identity, amountPaisa: allocations[index].amountPaisa, percentageBps: Math.floor(10000 / identities.length) + (index < 10000 % identities.length ? 1 : 0) }));
}

function legacyBreakdown(rows) {
  return rows.map((row) => ({
    _id: row.id,
    ...(row.userId ? { user: row.userId } : {}),
    ...(row.participantId ? { participant: row.participantId } : {}),
    name: row.displayName, email: row.email || '', amount: moneyNumber(row.amountPaisa),
    amountPaid: 0, paidByName: '', paymentStatus: row.status.toLowerCase(),
    percentage: row.percentageBps == null ? undefined : row.percentageBps / 100, items: row.sourceItems || [],
  }));
}

export async function createSplitRecord(input) {
  return getPrisma().$transaction((tx) => createSplitInside(tx, input), { maxWait: 15000, timeout: 30000 });
}

/** createSplitRecord inside an open transaction; also used for a group's extra and repeating bills. */
export async function createSplitInside(tx, { createdBy, receiptId, splitType, participants, breakdown, name, totalAmount, contributions, groupId = null, recurringBillId = null, createdAt, activity = {} }) {
    const creator = await tx.user.findUnique({ where: { id: createdBy } });
    if (!creator) {
      const err = new TypeError('User account not found or session has expired. Please log in again.');
      err.statusCode = 401;
      throw err;
    }

    let totalPaisa = toPaisa(totalAmount ?? 0);
    let receiptItems = [];
    if (receiptId) {
      const receipt = await tx.receipt.findFirst({ where: { id: receiptId, createdBy }, include: { relationalItems: true } });
      if (!receipt) return { status: 'receipt-not-found' };
      totalPaisa = receipt.totalPaisa ?? toPaisa(receipt.totalAmount);
      receiptItems = receipt.relationalItems;
    }
    const entryId = (entry) => String(entry?.user?._id || entry?.user || entry?._id || entry?.id || '');
    // `participants` is the creator's list of friends; the creator shares the bill too.
    const friends = (participants || []).some((entry) => entryId(entry) === createdBy)
      ? participants
      : [{ _id: createdBy, name: creator.name }, ...(participants || [])];
    const input = breakdown?.length ? breakdown : friends;
    const identities = await resolveIdentities(tx, input);
    const addresses = identities.map((row) => realEmail(row.user?.email || row.participant?.email).toLowerCase()).filter(Boolean);
    if (new Set(addresses).size !== addresses.length) throw new TypeError('Two people have the same email');
    const calculations = calculateSplitRows(splitType || 'equal', totalPaisa, identities.map((identity) => identity.entry));
    const allocated = identities.map((identity, index) => ({ ...identity, ...calculations[index] }));

    // Who paid the merchant: the given contributions, otherwise one payer (the
    // creator, or the first person when the creator is not sharing the bill).
    const defaultPayer = Math.max(0, allocated.findIndex((row) => row.user?.id === createdBy));
    const matchIdOf = (row) => String(row.user?.id || row.participant?.id);
    const allocatedContributions = validateAndAllocateContributions(totalPaisa, contributions || [], { defaultPayerId: matchIdOf(allocated[defaultPayer]) });
    const contribMap = new Map(allocatedContributions.map((c) => [c.participantId, c.amountPaisa]));
    const known = new Set(allocated.map(matchIdOf));
    if (allocatedContributions.some((c) => !known.has(c.participantId))) throw new TypeError('Contributions must come from people in this split');

    const rows = allocated.map((row, sortOrder) => {
      const paidPaisa = contribMap.get(matchIdOf(row)) || 0n;

      return {
        id: randomUUID(),
        userId: row.user?.id || null,
        participantId: row.user ? null : row.participant?.id || null,
        displayName: row.entry.name || row.user?.name || row.participant?.name || 'Participant',
        email: row.user?.email || row.participant?.email || null,
        amountPaisa: row.amountPaisa,
        paidAmountPaisa: paidPaisa,
        percentageBps: row.percentageBps,
        status: 'UNPAID',
        sortOrder,
        sourceItems: row.entry.items || [],
      };
    });

    if ((splitType || 'equal') === 'item_based' && !receiptId) throw new TypeError('Item-based splits require a receipt');
    const databaseRows = rows.map(({ sourceItems: _sourceItems, ...row }) => row);

    const settlementTransfers = calculateSettlement(rows.map((r) => ({
      id: r.id, name: r.displayName, shareAmountPaisa: r.amountPaisa, paidAmountPaisa: r.paidAmountPaisa,
    }))).transfers.map((t) => ({ ...t, amountPaisa: t.amountPaisa.toString() }));

    const split = await tx.split.create({ data: {
      createdBy, name: String(name || '').slice(0, 100), receiptId: receiptId || null, groupId, recurringBillId,
      ...(createdAt ? { createdAt } : {}),
      splitType: splitType || 'equal', status: 'calculated', totalAmount: moneyNumber(totalPaisa), totalPaisa,
      calculatedAt: new Date(), breakdown: legacyBreakdown(rows),
      contributions: allocatedContributions.map((c) => ({
        participantId: c.participantId,
        amount: c.amount,
        amountPaisa: c.amountPaisa.toString(),
      })),
      settlement: settlementTransfers,
      relationalParticipants: { create: databaseRows },
    } });
    if ((splitType || 'equal') === 'item_based') {
      const itemMap = new Map();
      for (const item of receiptItems) {
        itemMap.set(item.id.toLowerCase(), item);
        if (!itemMap.has(item.name.toLowerCase())) itemMap.set(item.name.toLowerCase(), item);
      }
      for (const row of rows) {
        const seen = new Set();
        for (const item of row.sourceItems) {
          const key = String(item?.receiptItemId || item?._id || item?.itemName || item?.name || '').toLowerCase();
          const receiptItem = itemMap.get(key);
          if (!receiptItem) throw new TypeError(`Receipt item ${key || '(missing)'} was not found`);
          if (seen.has(receiptItem.id)) throw new TypeError(`Receipt item ${receiptItem.name} is duplicated for one participant`);
          seen.add(receiptItem.id);
          const quantity = Number(item?.quantity ?? 1);
          const amountPaisa = toPaisa(item?.amount ?? item?.totalPrice ?? Number(item?.itemPrice ?? item?.price) * quantity);
          await tx.splitItemAssignment.create({ data: { splitParticipantId: row.id, receiptItemId: receiptItem.id, quantity, amountPaisa } });
        }
      }
    }
    if (totalPaisa > 0n) await logActivity(tx, { splitId: split.id, groupId, actorId: createdBy, type: activity.type || (recurringBillId ? 'bill_repeated' : 'bill_added'), data: { name: split.name, amount: moneyNumber(totalPaisa), ...activity.data } });
    return { status: 'created', split: await loadSplitDto(tx, split.id) };
}

// Who may read a split: its owner, anyone allocated a share, or an active
// participant of its live session (they join before the host recalculates).
// Nobody reads the bills of a deleted group.
const splitReadableBy = (userId) => ({
  AND: [{ OR: [{ groupId: null }, { group: { isActive: true } }] }],
  OR: [
    { createdBy: userId },
    { relationalParticipants: { some: { userId } } },
    { sessions: { some: { relationalParticipants: { some: { userId, leftAt: null } } } } },
    // Everyone in a group sees all of its bills.
    { group: { relationalMembers: { some: { userId, removedAt: null } } } },
  ],
});

export async function findSplitForUser(id, userId) {
  const split = await getPrisma().split.findFirst({ where: { id, ...splitReadableBy(userId) }, include: includeSplit });
  return toSplitDto(split);
}

export async function canReadSplit(id, userId) {
  const split = await getPrisma().split.findFirst({ where: { id, ...splitReadableBy(userId) }, select: { id: true } });
  return Boolean(split);
}

export async function listSplitsForUser(userId, options = {}) {
  const prisma = getPrisma();
  const page = options.page || 1;
  const limit = options.limit || 20;
  const where = splitReadableBy(userId);
  const [rows, total] = await prisma.$transaction([
    prisma.split.findMany({
      where,
      include: includeSplit,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.split.count({ where }),
  ]);
  const items = rows.map((row) => ({ ...toSplitDto(row), sessionName: row.sessions[0]?.name || '' }));
  return options.withMeta ? { items, total, page, limit } : items;
}

/** Serialise everything that changes a split's shares or money. */
export async function lockSplit(tx, splitId) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`split:${splitId}`})) IS NULL AS "lockAcquired"`;
}

/**
 * Everyone who belongs to a split: live-session participants and group members
 * (a group join does not create a session participant), falling back to the
 * split's own rows for direct splits.
 */
async function splitIdentities(tx, split, existingRows) {
  const { id } = split;
  // Once a group has several bills, each keeps the people it was made for:
  // someone who joins the trip later does not owe for the first dinner.
  const alone = !split.groupId || !existingRows.length || await tx.split.count({ where: { groupId: split.groupId } }) <= 1;
  const [memberships, groupMembers] = !alone ? [[], []] : await Promise.all([
    tx.sessionParticipant.findMany({ where: { session: { splitId: id }, leftAt: null }, include: { user: true, participant: true }, orderBy: { joinedAt: 'asc' } }),
    tx.groupMember.findMany({ where: { group: { splitId: id }, removedAt: null }, include: { user: true }, orderBy: { joinedAt: 'asc' } }),
  ]);
  const identities = [];
  const seen = new Set();
  const add = (displayName, user, participant) => {
    const key = user?.id ? `u:${user.id}` : participant?.id ? `p:${participant.id}` : null;
    if (!key || seen.has(key)) return;
    seen.add(key);
    identities.push({ displayName, user, participant });
  };
  memberships.forEach((row) => add(row.displayName, row.user, row.participant));
  groupMembers.forEach((row) => add(row.user.name, row.user, null));
  if (!identities.length) {
    for (const row of existingRows) {
      let { participant } = row;
      if (!row.user && !participant) {
        // Older name-only rows: give them an identity instead of dropping them.
        participant = await tx.participant.create({ data: { name: row.displayName, email: guestEmail() } });
        await tx.splitParticipant.update({ where: { id: row.id }, data: { participantId: participant.id } });
        row.participantId = participant.id;
      }
      add(row.displayName, row.user, participant);
    }
  }
  return identities;
}

/**
 * Recompute everyone's share. Submitted shares win; otherwise percentage and
 * custom shares are kept whenever they still cover the whole bill (a newcomer
 * starts at zero), and only then does the split fall back to equal.
 */
async function reallocateSplit(tx, split, { totalPaisa, splitType, breakdown = [] }) {
  const id = split.id;
  const existingRows = await tx.splitParticipant.findMany({ where: { splitId: id }, include: { user: true, participant: true }, orderBy: { sortOrder: 'asc' } });
  const identities = await splitIdentities(tx, split, existingRows);
  if (!identities.length) return {};
  let type = String(splitType || split.splitType || 'equal').toLowerCase();
  const hasBreakdown = breakdown.length > 0;
  const idOf = (value) => String(value?._id || value?.id || value || '');
  const submitted = (identity) => breakdown.find((entry) => (identity.user?.id
    ? idOf(entry.user) === identity.user.id
    : idOf(entry.participant) === identity.participant.id));
  const previous = (identity) => existingRows.find((row) => (identity.user?.id ? row.userId === identity.user.id : row.participantId === identity.participant.id));
  const withIdentity = (rows) => rows.map((row, i) => ({ ...identities[i], amountPaisa: row.amountPaisa, percentageBps: row.percentageBps }));
  let allocated;
  if (type === 'percentage') {
    const entries = identities.map((identity) => ({
      percentage: Number(submitted(identity)?.percentage ?? (previous(identity)?.percentageBps ?? 0) / 100) || 0,
    }));
    const sum = entries.reduce((acc, e) => acc + Math.round(e.percentage * 100), 0);
    if (sum === 10000) allocated = withIdentity(calculateSplitRows('percentage', totalPaisa, entries));
    else if (hasBreakdown) throw new TypeError('Percentages must add up to exactly 100%');
  } else if (type === 'custom' || type === 'item_based') {
    const amounts = identities.map((identity) => (hasBreakdown ? toPaisa(submitted(identity)?.amount ?? 0) : previous(identity)?.amountPaisa ?? 0n));
    if (amounts.reduce((sum, paisa) => sum + paisa, 0n) === totalPaisa) {
      allocated = identities.map((identity, i) => ({ ...identity, amountPaisa: amounts[i], percentageBps: null }));
    } else if (hasBreakdown) throw new RangeError('Shares must add up to the bill total');
  }
  if (!allocated) {
    type = 'equal';
    allocated = equalRows(totalPaisa, identities);
  }
  const rows = [];
  for (const [sortOrder, row] of allocated.entries()) {
    const existing = previous(row);
    const values = { displayName: row.displayName || row.user?.name || row.participant?.name || 'Participant', email: row.user?.email || existing?.email || row.participant?.email || null, amountPaisa: row.amountPaisa, percentageBps: row.percentageBps, sortOrder };
    rows.push(existing
      ? await tx.splitParticipant.update({ where: { id: existing.id }, data: values })
      : await tx.splitParticipant.create({ data: { splitId: id, userId: row.user?.id || null, participantId: row.user ? null : row.participant.id, status: 'UNPAID', ...values } }));
  }
  await reconcileSplitParticipants(tx, id, rows.map((r) => r.id), totalPaisa);
  return { splitType: type, breakdown: legacyBreakdown(rows), totalPaisa, status: 'calculated', calculatedAt: new Date() };
}

/** Bring shares in line after someone joined or left. Finalized splits never change. */
export async function syncSplitMembers(splitId) {
  return getPrisma().$transaction(async (tx) => {
    await lockSplit(tx, splitId);
    const split = await tx.split.findUnique({ where: { id: splitId } });
    if (!split || split.status === 'finalized') return false;
    const update = await reallocateSplit(tx, split, { totalPaisa: split.totalPaisa ?? toPaisa(split.totalAmount) });
    await tx.split.update({ where: { id: splitId }, data: update });
    return true;
  });
}

/**
 * The host sets, changes or (with '') removes the address of someone who has no
 * account. Allowed after finalizing: that is when reminders go out.
 */
export async function setSplitPersonEmail({ id, ownerId, splitParticipantId, email }) {
  return getPrisma().$transaction(async (tx) => {
    await lockSplit(tx, id);
    const split = await tx.split.findFirst({ where: { id, createdBy: ownerId }, include: { relationalParticipants: { include: { user: true, participant: true } } } });
    const person = split?.relationalParticipants.find((row) => row.id === splitParticipantId);
    if (!person) return { status: 'not-found' };
    if (person.userId) return { status: 'has-account' };
    if (email && split.relationalParticipants.some((row) => row.id !== person.id && mailAddress(row).toLowerCase() === email)) return { status: 'duplicate-email' };
    const address = { email: email || guestEmail() };
    await tx.splitParticipant.update({ where: { id: person.id }, data: address });
    // The same friend in the group's other bills made by this host.
    if (split.groupId && person.participantId) await tx.splitParticipant.updateMany({ where: { participantId: person.participantId, split: { groupId: split.groupId, createdBy: ownerId } }, data: address });
    return { status: 'saved', split: await loadSplitDto(tx, id) };
  });
}

const shareMap = async (tx, splitId) => JSON.stringify((await tx.splitParticipant.findMany({ where: { splitId }, select: { id: true, amountPaisa: true }, orderBy: { id: 'asc' } })).map((row) => [row.id, String(row.amountPaisa)]));

async function logBillChange(tx, { before, after, sharesBefore, actorId }) {
  const log = (type, data = {}) => logActivity(tx, { splitId: after.id, groupId: after.groupId, actorId, type, data: { name: after.name, amount: after.totalAmount, ...data } });
  if (before.totalAmount !== after.totalAmount) await log(before.totalAmount > 0 ? 'bill_changed' : 'bill_added', { from: before.totalAmount });
  else if (after.totalAmount > 0 && sharesBefore !== await shareMap(tx, after.id)) await log('shares_changed');
}

/** Who a draw about this bill is between: everyone a new calculation of it would include. */
export async function peopleOnSplit(tx, split) {
  const rows = await tx.splitParticipant.findMany({ where: { splitId: split.id }, include: { user: true, participant: true }, orderBy: { sortOrder: 'asc' } });
  return (await splitIdentities(tx, split, rows)).map(({ displayName, user, participant }) => ({
    id: user?.id || participant.id, name: displayName || user?.name || participant?.name || 'Participant', isUser: Boolean(user),
  }));
}

/**
 * Give an existing bill the shares of a draw, and its payer when the draw chose
 * one. The caller holds the lock and has checked that people and total still fit.
 */
export async function applyDrawnShares(tx, { split, ownerId, people, equal, payerId, activity }) {
  const totalPaisa = split.totalPaisa ?? toPaisa(split.totalAmount);
  const update = await reallocateSplit(tx, split, {
    totalPaisa, splitType: equal ? 'equal' : 'custom',
    breakdown: people.map((person) => ({ [person.isUser ? 'user' : 'participant']: person.id, amount: moneyNumber(BigInt(person.amountPaisa)) })),
  });
  await tx.split.update({ where: { id: split.id }, data: update });
  if (payerId) await saveContributions(tx, { id: split.id, ownerId, contributions: [{ participantId: payerId, amount: moneyNumber(totalPaisa) }] });
  await logActivity(tx, { splitId: split.id, groupId: split.groupId, actorId: ownerId, type: activity.type, data: { name: split.name, amount: moneyNumber(totalPaisa), ...activity.data } });
}

export const FINALIZED = () => new AppError(409, 'This split is finalized and can no longer be changed', 'SPLIT_FINALIZED');

export async function updateOwnedSplit({ id, ownerId, data }) {
  const prisma = getPrisma();
  return prisma.$transaction(async (tx) => {
    await lockSplit(tx, id);
    const split = await tx.split.findFirst({ where: { id, createdBy: ownerId } });
    if (!split) return null;
    const changesShares = Boolean(data.receiptId || data.totalAmount !== undefined || data.breakdown?.length || data.splitType);
    if (split.status === 'finalized') {
      if (changesShares || data.status) throw FINALIZED();
      if (data.ensureMembers) return loadSplitDto(tx, id);
    }
    // Finalizing goes through finalizeOwnedSplit (owed totals + session:completed event).
    if (data.status === 'finalized') throw new TypeError('Use the finalize endpoint to finalize a split');
    const update = {};
    if (data.receiptId) {
      const receipt = await tx.receipt.findFirst({ where: { id: data.receiptId, createdBy: ownerId } });
      if (!receipt) throw new TypeError('Receipt not found');
      update.receiptId = receipt.id; update.totalPaisa = receipt.totalPaisa ?? toPaisa(receipt.totalAmount); update.totalAmount = moneyNumber(update.totalPaisa);
    } else if (data.totalAmount !== undefined) {
      update.totalPaisa = toPaisa(data.totalAmount); update.totalAmount = moneyNumber(update.totalPaisa);
    }
    if (data.notes !== undefined) update.notes = String(data.notes).slice(0, 2000);
    const sharesBefore = changesShares ? await shareMap(tx, id) : null;
    if (changesShares || data.ensureMembers) {
      Object.assign(update, await reallocateSplit(tx, split, {
        totalPaisa: update.totalPaisa ?? split.totalPaisa ?? toPaisa(split.totalAmount),
        splitType: data.splitType, breakdown: data.breakdown || [],
      }));
    }
    if (data.status) update.status = String(data.status);
    await tx.split.update({ where: { id }, data: update });
    const after = await loadSplitDto(tx, id);
    if (changesShares) await logBillChange(tx, { before: { totalAmount: split.totalAmount }, after, sharesBefore, actorId: ownerId });
    return after;
  });
}

export async function updateSplitParticipantStatus({ splitId, index, actorId, amountPaid, paymentStatus }) {
  const prisma = getPrisma();
  return prisma.$transaction(async (tx) => {
    const split = await tx.split.findUnique({ where: { id: splitId }, include: { relationalParticipants: { orderBy: { sortOrder: 'asc' } } } });
    if (!split) return { status: 'not-found' };
    const participant = split.relationalParticipants[index];
    if (!participant) return { status: 'bad-index' };
    // Only the host records verified manual payments; a debtor marking their own
    // debt as paid would be self-certification.
    if (split.createdBy !== actorId) return { status: 'forbidden' };
    const paid = amountPaid === undefined ? null : toPaisa(amountPaid);
    if (paid !== null && paid > participant.amountPaisa) throw new RangeError('Paid amount cannot exceed the participant share');
    const nextStatus = paymentStatus ? String(paymentStatus).toUpperCase() : paid >= participant.amountPaisa ? 'PAID' : paid > 0n ? 'PARTIAL' : 'UNPAID';
    if (!['UNPAID', 'PARTIAL', 'PAID'].includes(nextStatus)) throw new TypeError('Invalid payment status');
    if (paid !== null) {
      const note = `manual-status:${participant.id}`;
      const existingAllocation = await tx.paymentAllocation.findFirst({
        where: { splitParticipantId: participant.id, payment: { splitId, method: 'manual-status', note } },
        include: { payment: true },
      });
      if (paid === 0n && existingAllocation) {
        await tx.payment.delete({ where: { id: existingAllocation.paymentId } });
      } else if (paid > 0n && existingAllocation) {
        await tx.payment.update({ where: { id: existingAllocation.paymentId }, data: { amountPaisa: paid, paidByUserId: actorId, status: 'VERIFIED', verifiedAt: new Date() } });
        await tx.paymentAllocation.update({ where: { id: existingAllocation.id }, data: { amountPaisa: paid } });
      } else if (paid > 0n) {
        await tx.payment.create({ data: {
          splitId, paidByUserId: actorId, amountPaisa: paid, method: 'manual-status', status: 'VERIFIED', note, verifiedAt: new Date(),
          allocations: { create: { splitParticipantId: participant.id, amountPaisa: paid } },
        } });
      }
    }
    await tx.splitParticipant.update({ where: { id: participant.id }, data: { status: nextStatus } });
    const legacy = Array.isArray(split.breakdown) ? [...split.breakdown] : [];
    if (legacy[index]) legacy[index] = { ...legacy[index], ...(paid == null ? {} : { amountPaid: moneyNumber(paid) }), paymentStatus: nextStatus.toLowerCase() };
    await tx.split.update({ where: { id: splitId }, data: { breakdown: legacy } });
    return { status: 'updated' };
  }).then(async (result) => ({ ...result, split: result.status === 'updated' ? await findSplitForUser(splitId, actorId) : null }));
}

/** Write down who paid at the shop, inside an open transaction. Returns null when the bill is not theirs. */
async function saveContributions(tx, { id, ownerId, contributions, paid = {} }) {
    await lockSplit(tx, id);
    const split = await tx.split.findFirst({
      where: { id, createdBy: ownerId },
      include: includeSplit,
    });
    if (!split) return null;
    if (split.status === 'finalized') throw FINALIZED();

    const totalPaisa = split.totalPaisa ?? toPaisa(split.totalAmount);
    const allocatedContributions = validateAndAllocateContributions(totalPaisa, contributions, { defaultPayerId: ownerId });

    const contribMap = new Map();
    for (const c of allocatedContributions) {
      contribMap.set(String(c.participantId), c.amountPaisa);
    }

    const participantsForSettlement = [];

    for (const p of split.relationalParticipants) {
      let paidPaisa = 0n;
      if (p.userId && contribMap.has(String(p.userId))) {
        paidPaisa = contribMap.get(String(p.userId));
      } else if (p.participantId && contribMap.has(String(p.participantId))) {
        paidPaisa = contribMap.get(String(p.participantId));
      } else if (contribMap.has(String(p.id))) {
        paidPaisa = contribMap.get(String(p.id));
      }

      await tx.splitParticipant.update({
        where: { id: p.id },
        data: { paidAmountPaisa: paidPaisa },
      });

      participantsForSettlement.push({
        id: p.id,
        name: p.displayName,
        shareAmountPaisa: p.amountPaisa,
        paidAmountPaisa: paidPaisa,
      });
    }

    const settlementResult = calculateSettlement(participantsForSettlement);

    await tx.split.update({
      where: { id },
      data: {
        contributions: allocatedContributions.map((c) => ({
          participantId: c.participantId,
          amount: c.amount,
          amountPaisa: c.amountPaisa.toString(),
          ...paid,
        })),
        settlement: settlementResult.transfers.map((t) => ({
          ...t,
          amountPaisa: t.amountPaisa.toString(),
        })),
        version: { increment: 1 },
      },
    });

    const payers = split.relationalParticipants.filter((p, i) => participantsForSettlement[i].paidAmountPaisa > 0n).map((p) => p.displayName);
    return { split, totalPaisa, payers };
}

export async function updateSplitContributions({ id, ownerId, contributions }) {
  return getPrisma().$transaction(async (tx) => {
    const saved = await saveContributions(tx, { id, ownerId, contributions });
    if (!saved) return { status: 'not-found' };
    const { split, totalPaisa, payers } = saved;
    if (totalPaisa > 0n) await logActivity(tx, { splitId: id, groupId: split.groupId, actorId: ownerId, type: 'payer_changed', data: { name: split.name, payers } });
    return { status: 'updated', split: await loadSplitDto(tx, id) };
  });
}

/** What someone said when they paid the restaurant, or null while nobody has. */
const shopPayment = (split) => (Array.isArray(split.contributions) ? split.contributions : []).find((row) => row.paidAt) || null;

/**
 * "I've paid" for the restaurant's bill, by anyone sharing it. They become the
 * one who paid at the shop, so the others now owe them. The restaurant needs no account.
 */
export async function recordShopPayment({ id, actorId, method }) {
  return getPrisma().$transaction(async (tx) => {
    await lockSplit(tx, id);
    const split = await loadSplitDto(tx, id);
    const me = split?.breakdown.find((row) => row.user?.id === actorId);
    if (!me) throw new AppError(404, 'Split not found', 'SPLIT_NOT_FOUND');
    if (split.status === 'finalized') throw FINALIZED();
    if (split.totalAmount <= 0) throw new AppError(400, 'Add the bill amount first', 'EMPTY_BILL');
    if (split.shopPayment) throw new AppError(409, 'This bill is already paid at the restaurant', 'BILL_ALREADY_PAID');
    // A new payer would turn around debts that people have already paid back.
    if (split.settlementPayments.length) throw new AppError(409, 'Someone has already paid their share back', 'REPAYMENTS_EXIST');
    if (split.draw?.kind === 'LUCKY' && !(me.paidAmount > 0)) throw new AppError(409, 'The wheel picked someone else to pay this bill', 'DRAWN_PAYER');
    await saveContributions(tx, {
      id, ownerId: split.createdBy, contributions: [{ participantId: me.id, amount: split.totalAmount }],
      paid: { method, paidAt: new Date().toISOString(), paidByName: me.name },
    });
    await logActivity(tx, { splitId: id, groupId: split.groupId, actorId, type: 'bill_paid', data: { name: split.name, amount: split.totalAmount, method } });
    return loadSplitDto(tx, id);
  }, { maxWait: 15000, timeout: 30000 });
}

export async function finalizeOwnedSplit(id, ownerId) {
  const prisma = getPrisma();
  const result = await prisma.$transaction(async (tx) => {
    await lockSplit(tx, id);
    const split = await tx.split.findFirst({ where: { id, createdBy: ownerId }, include: { relationalParticipants: true } });
    if (!split) return 'not-found';
    if (split.status === 'finalized') return 'already';
    for (const row of split.relationalParticipants) if (row.participantId) await tx.participant.update({ where: { id: row.participantId }, data: { totalOwed: { increment: moneyNumber(row.amountPaisa) } } });
    await tx.split.update({ where: { id }, data: { status: 'finalized', finalizedAt: new Date() } });
    await logActivity(tx, { splitId: id, groupId: split.groupId, actorId: ownerId, type: 'bill_finished', data: { name: split.name } });
    return 'finalized';
  });
  return { status: result, split: result === 'not-found' ? null : await findSplitForUser(id, ownerId) };
}

export async function deleteOwnedSplit(id, ownerId) {
  const prisma = getPrisma();
  const existing = await prisma.split.findFirst({ where: { id, createdBy: ownerId }, select: { id: true, name: true, groupId: true, totalAmount: true } });
  if (!existing) return 'not-found';
  const [payments, settlements] = await Promise.all([
    prisma.payment.count({ where: { splitId: id } }),
    prisma.settlementPayment.count({ where: { splitId: id } }),
  ]);
  if (payments || settlements) return 'financial-history';
  await prisma.$transaction(async (tx) => {
    if (existing.groupId && existing.totalAmount > 0) await logActivity(tx, { splitId: id, groupId: existing.groupId, actorId: ownerId, type: 'bill_deleted', data: { name: existing.name, amount: existing.totalAmount } });
    await tx.split.delete({ where: { id } });
  });
  return 'deleted';
}

/** Load a split as its DTO (with settlement ledger) inside an open transaction. */
export async function loadSplitDto(tx, id) {
  return toSplitDto(await tx.split.findUnique({ where: { id }, include: includeSplit }));
}

/** Every bill of a group, oldest first. Cancelled bills do not count. */
export async function loadGroupSplits(tx, groupId) {
  const rows = await tx.split.findMany({ where: { groupId, status: { not: 'cancelled' } }, include: includeSplit, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  return rows.map(toSplitDto);
}

/** Outstanding directed debts owed by one split participant, oldest creditor first. */
export function outstandingDebtsOf(splitDto, participantId) {
  return (splitDto?.settlement || [])
    .filter((t) => String(t.fromParticipantId) === String(participantId) && BigInt(t.remainingAmountPaisa || 0) > 0n)
    .map((t) => ({ toParticipantId: t.toParticipantId, remainingPaisa: BigInt(t.remainingAmountPaisa) }));
}
