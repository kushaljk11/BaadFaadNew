import { getPrisma } from '../config/prisma.js';
import { fromPaisa } from '../utils/money.js';
import { loadSplitDto, realEmail } from './split.repository.js';
import { webBaseUrl } from '../utils/publicUrl.js';

const moneyNumber = (paisa) => Number(fromPaisa(paisa));
const toDto = (row) =>
  row && {
    ...row,
    _id: row.id,
    amount: row.amountPaisa == null ? row.amount : moneyNumber(row.amountPaisa),
    amountPaisa: row.amountPaisa != null ? row.amountPaisa.toString() : null,
  };

async function splitContext(tx, splitParticipantId, senderId) {
  const target = await tx.splitParticipant.findUnique({ where: { id: splitParticipantId }, include: { user: true } });
  if (!target) return { status: 'not-found' };

  const split = await loadSplitDto(tx, target.splitId);
  const debts = split.settlement.filter((t) => t.fromParticipantId === target.id && BigInt(t.remainingAmountPaisa) > 0n);
  // Permission first: the split host, or someone this person is linked to as a creditor.
  const isCreditor = debts.some((t) => split.breakdown.find((row) => row.id === t.toParticipantId)?.user?.id === senderId);
  if (split.createdBy !== senderId && !isCreditor) return { status: 'forbidden' };
  const duePaisa = debts.reduce((sum, t) => sum + BigInt(t.remainingAmountPaisa), 0n);
  if (duePaisa <= 0n) return { status: 'settled' };

  const group = await tx.group.findFirst({ where: { splitId: target.splitId, isActive: true }, select: { name: true, id: true } });
  const sender = await tx.user.findUnique({ where: { id: senderId }, select: { name: true } });
  return { status: 'ok', target, split, sender, group, duePaisa };
}

export async function reserveNudge({ senderId, splitParticipantId, currency = 'NPR', dueDate = 'soon' }) {
  const prisma = getPrisma();
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`${senderId}:${splitParticipantId}`})) IS NULL AS "lockAcquired"`;
    const context = await splitContext(tx, splitParticipantId, senderId);
    if (context.status !== 'ok') return context;
    const cooldownMinutes = Math.max(1, Number(process.env.NUDGE_COOLDOWN_MINUTES) || 15);
    const recent = await tx.nudge.findFirst({ where: {
      senderId, splitParticipantId, status: { in: ['pending', 'sent'] },
      createdAt: { gte: new Date(Date.now() - cooldownMinutes * 60000) },
    } });
    if (recent) return { status: 'throttled', retryAfterSeconds: Math.max(1, Math.ceil((recent.createdAt.getTime() + cooldownMinutes * 60000 - Date.now()) / 1000)) };
    const nudge = await tx.nudge.create({ data: {
      senderId, splitParticipantId, recipientName: context.target.displayName,
      // Only people with a verified account are mailed, never an address someone typed.
      recipientEmail: realEmail(context.target.user?.email), senderName: context.sender?.name || 'Group Host',
      groupName: context.group?.name || context.split.name || 'Split', amount: moneyNumber(context.duePaisa), amountPaisa: context.duePaisa,
      currency: String(currency || 'NPR').slice(0, 3), dueDate: String(dueDate || 'soon').slice(0, 100),
      payLink: `${webBaseUrl()}${context.group ? `/group/${context.group.id}/settlement` : `/split/calculated?splitId=${context.split.id}`}`, status: 'pending',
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
  const where = { senderId };
  const prisma = getPrisma();
  const [rows, total] = await prisma.$transaction([
    prisma.nudge.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
    prisma.nudge.count({ where }),
  ]);
  const items = rows.map(toDto);
  return options.withMeta ? { items, total, page, limit } : items;
}

export async function getOwnedSplitSummary(splitId, senderId) {
  const dto = await loadSplitDto(getPrisma(), splitId);
  if (!dto || dto.createdBy !== senderId) return null;
  return {
    groupName: dto.name || 'Split',
    totalAmount: dto.totalAmount,
    breakdown: dto.breakdown.map((row) => ({
      name: row.name,
      email: realEmail(row.user?.email),
      share: row.shareAmount,
      amountPaid: row.paidAmount,
      balanceDue: row.reimbursementRemaining,
    })),
  };
}
