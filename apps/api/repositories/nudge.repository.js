import { getPrisma } from '../config/prisma.js';
import { fromPaisa } from '../utils/money.js';
import { groupDebtOf } from './groupMoney.repository.js';
import { loadSplitDto, mailAddress, realEmail } from './split.repository.js';
import { webBaseUrl } from '../utils/publicUrl.js';

const moneyNumber = (paisa) => Number(fromPaisa(paisa));
const DAY = 24 * 60 * 60 * 1000;
/** Addresses a host typed belong to people who never signed up, so mail to them is limited. */
const TYPED_PER_ADDRESS = 5;
const TYPED_PER_SENDER = 100;

/** Why a typed address may not be mailed now, or null when it may. */
async function typedAddressBlock(tx, { sender, senderId, address }) {
  if (!realEmail(sender?.email)) return 'sender-unverified';
  const since = { gte: new Date(Date.now() - DAY) };
  const status = { not: 'failed' };
  const [toAddress, fromSender] = await Promise.all([
    tx.nudge.count({ where: { recipientEmail: address, status, createdAt: since } }),
    tx.nudge.count({ where: { senderId, status, createdAt: since } }),
  ]);
  return toAddress >= TYPED_PER_ADDRESS || fromSender >= TYPED_PER_SENDER ? 'daily-limit' : null;
}

const toDto = (row) =>
  row && {
    ...row,
    _id: row.id,
    amount: row.amountPaisa == null ? row.amount : moneyNumber(row.amountPaisa),
    amountPaisa: row.amountPaisa != null ? row.amountPaisa.toString() : null,
  };

async function splitContext(tx, splitParticipantId, senderId) {
  const target = await tx.splitParticipant.findUnique({ where: { id: splitParticipantId }, include: { user: true, participant: true } });
  if (!target) return { status: 'not-found' };

  const split = await loadSplitDto(tx, target.splitId);
  const debts = split.settlement.filter((t) => t.fromParticipantId === target.id && BigInt(t.remainingAmountPaisa) > 0n);
  // Permission first: the split host, or someone this person is linked to as a creditor.
  const isCreditor = debts.some((t) => split.breakdown.find((row) => row.id === t.toParticipantId)?.user?.id === senderId);
  if (split.createdBy !== senderId && !isCreditor) return { status: 'forbidden' };
  const duePaisa = debts.reduce((sum, t) => sum + BigInt(t.remainingAmountPaisa), 0n);
  if (duePaisa <= 0n) return { status: 'settled' };

  const group = await tx.group.findFirst({ where: { OR: [{ splitId: target.splitId }, { bills: { some: { id: target.splitId } } }], isActive: true }, select: { name: true, id: true } });
  const sender = await tx.user.findUnique({ where: { id: senderId }, select: { name: true, email: true } });
  return { status: 'ok', target, split, sender, group, duePaisa };
}

/** The same person over all of a group's bills. */
async function groupContext(tx, { groupId, personId, senderId }) {
  const debt = await groupDebtOf(tx, { groupId, personId, senderId });
  if (debt.status !== 'ok') return debt;
  const target = await tx.splitParticipant.findUnique({ where: { id: debt.splitParticipantId }, include: { user: true, participant: true } });
  const sender = await tx.user.findUnique({ where: { id: senderId }, select: { name: true, email: true } });
  return { status: 'ok', target, split: { id: target.splitId, name: '' }, sender, group: debt.group, duePaisa: debt.duePaisa };
}

export async function reserveNudge({ senderId, splitParticipantId: rowId, groupId, personId, currency = 'NPR', dueDate = 'soon' }) {
  const prisma = getPrisma();
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`${senderId}:${personId || rowId}`})) IS NULL AS "lockAcquired"`;
    const context = groupId ? await groupContext(tx, { groupId, personId, senderId }) : await splitContext(tx, rowId, senderId);
    if (context.status !== 'ok') return context;
    const splitParticipantId = context.target.id;
    // One reminder per person, whichever of the group's bills it was sent about.
    const samePerson = groupId ? (await tx.splitParticipant.findMany({ where: { split: { groupId }, OR: [{ userId: personId }, { participantId: personId }] }, select: { id: true } })).map((row) => row.id) : [splitParticipantId];
    const cooldownMinutes = Math.max(1, Number(process.env.NUDGE_COOLDOWN_MINUTES) || 15);
    const recent = await tx.nudge.findFirst({ where: {
      senderId, splitParticipantId: { in: samePerson }, status: { in: ['pending', 'sent'] },
      createdAt: { gte: new Date(Date.now() - cooldownMinutes * 60000) },
    } });
    if (recent) return { status: 'throttled', retryAfterSeconds: Math.max(1, Math.ceil((recent.createdAt.getTime() + cooldownMinutes * 60000 - Date.now()) / 1000)) };
    const address = mailAddress(context.target);
    const typed = !context.target.user;
    const blocked = typed && address ? await typedAddressBlock(tx, { sender: context.sender, senderId, address }) : null;
    if (blocked) return { status: blocked };
    const nudge = await tx.nudge.create({ data: {
      senderId, splitParticipantId, recipientName: context.target.displayName,
      recipientEmail: address, senderName: context.sender?.name || 'Group Host',
      groupName: context.group?.name || context.split.name || 'Split', amount: moneyNumber(context.duePaisa), amountPaisa: context.duePaisa,
      currency: String(currency || 'NPR').slice(0, 3), dueDate: String(dueDate || 'soon').slice(0, 100),
      // The page needs an account in this split, so a link would only turn others away.
      payLink: typed ? '' : `${webBaseUrl()}${context.group ? `/group/${context.group.id}/settlement` : `/split/calculated?splitId=${context.split.id}`}`, status: 'pending',
    } });
    return { status: 'reserved', nudge: toDto(nudge) };
  });
}

export async function setNudgeDelivery({ id, senderId, status, errorMessage = null }) {
  const result = await getPrisma().nudge.updateMany({ where: { id, senderId }, data: { status, errorMessage } });
  return result.count ? getOwnedNudge(id, senderId) : null;
}

export async function getOwnedNudge(id, senderId) {
  return toDto(await getPrisma().nudge.findFirst({ where: { id, senderId } }));
}

export async function listOwnedNudges(senderId, options = {}) {
  const page = options.page || 1;
  const limit = options.limit || 20;
  const where = { senderId, status: { not: 'summary' } };
  const prisma = getPrisma();
  const [rows, total] = await prisma.$transaction([
    prisma.nudge.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
    prisma.nudge.count({ where }),
  ]);
  const items = rows.map(toDto);
  return options.withMeta ? { items, total, page, limit } : items;
}

/**
 * The summary to mail to everyone in a split. Mail to typed addresses is written
 * down (status "summary") so it counts towards their daily limit.
 */
export async function getOwnedSplitSummary(splitId, senderId) {
  return getPrisma().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`summary:${senderId}`})) IS NULL AS "lockAcquired"`;
    const dto = await loadSplitDto(tx, splitId);
    if (!dto || dto.createdBy !== senderId) return null;
    const sender = await tx.user.findUnique({ where: { id: senderId }, select: { name: true, email: true } });
    const groupName = dto.name || 'Split';
    const breakdown = [];
    let blocked = null;
    for (const row of dto.breakdown) {
      let { email } = row;
      if (email && !row.user) {
        const reason = await typedAddressBlock(tx, { sender, senderId, address: email });
        if (reason) { blocked = reason; email = ''; }
        else {
          await tx.nudge.create({ data: {
            senderId, splitParticipantId: row.id, recipientName: row.name, recipientEmail: email, senderName: sender.name,
            groupName, amount: row.reimbursementRemaining, payLink: '', status: 'summary',
          } });
        }
      }
      breakdown.push({ name: row.name, email, share: row.shareAmount, amountPaid: row.paidAmount, balanceDue: row.reimbursementRemaining });
    }
    return { groupName, senderName: sender?.name || '', totalAmount: dto.totalAmount, breakdown, blocked };
  });
}
