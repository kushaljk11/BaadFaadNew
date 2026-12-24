import { getPrisma } from '../config/prisma.js';
import { fromPaisa, toPaisa } from '../utils/money.js';
import { loadSplitDto, lockSplit, outstandingDebtsOf } from './split.repository.js';
import { saveRepaymentStatus } from './settlementPayment.repository.js';
import { logActivity } from './activity.repository.js';

// How long an unfinished checkout reserves the debt it is paying.
const CHECKOUT_WINDOW_MS = 10 * 60_000;

const amountNumber = (paisa) => Number(fromPaisa(paisa));

export async function reserveGatewayTransaction({ userId, splitId, productId, productName, gateway, amount, idempotencyKey }) {
  const prisma = getPrisma();
  const amountPaisa = toPaisa(amount);
  if (amountPaisa <= 0n) throw new TypeError('Amount must be greater than 0');
  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true } });
      if (!user) return { status: 'user-not-found' };
      let participant = null;
      if (splitId) {
        await lockSplit(tx, splitId);
        if (await tx.transaction.findFirst({ where: { OR: [{ product_id: productId }, { idempotencyKey }] }, select: { id: true } })) return { status: 'duplicate' };
        participant = await tx.splitParticipant.findFirst({ where: { splitId, userId }, select: { id: true } });
        if (!participant) return { status: 'split-forbidden' };
        // What this user may pay is their remaining net debt to creditors (after
        // cash/manual settlements), not their gross share: a creditor owes nothing.
        const debts = outstandingDebtsOf(await loadSplitDto(tx, splitId), participant.id);
        const remaining = debts.reduce((sum, d) => sum + d.remainingPaisa, 0n);
        if (remaining <= 0n) return { status: 'nothing-due' };
        if (amountPaisa > remaining) return { status: 'amount-exceeds-due' };
        // Another tab may already be paying this debt.
        const open = await tx.transaction.aggregate({
          where: { splitId, userId, status: 'PENDING', createdAt: { gt: new Date(Date.now() - CHECKOUT_WINDOW_MS) } }, _sum: { amountPaisa: true },
        });
        if (amountPaisa > remaining - (open._sum.amountPaisa ?? 0n)) return { status: 'checkout-open' };
      }
      const transaction = await tx.transaction.create({ data: {
        userId, splitId: splitId || null, customerDetails: { name: user.name, email: user.email },
        product_name: String(productName || 'Split Settlement').slice(0, 200), product_id: productId,
        amount: amountNumber(amountPaisa), amountPaisa, payment_gateway: gateway,
        idempotencyKey, status: 'PENDING', currency: 'NPR',
      } });
      return { status: 'reserved', transaction, user };
    });
  } catch (error) {
    if (error?.code === 'P2002') return { status: 'duplicate' };
    throw error;
  }
}

/** Remember the provider's payment id, so only that payment can complete this transaction. */
export async function setProviderReference({ productId, userId, reference }) {
  await getPrisma().transaction.updateMany({ where: { product_id: productId, userId }, data: { providerTransactionId: reference } });
}

export async function releasePendingTransaction({ productId, userId }) {
  return getPrisma().transaction.deleteMany({ where: { product_id: productId, userId, status: 'PENDING', failureReason: null } });
}

export async function findOwnedTransaction(productId, userId) {
  return getPrisma().transaction.findFirst({ where: { product_id: productId, userId } });
}

export async function completeGatewayTransaction({ productId, userId, paidAmountPaisa, providerTransactionId, providerResponse }) {
  const prisma = getPrisma();
  return prisma.$transaction(async (tx) => {
    const transaction = await tx.transaction.findFirst({ where: { product_id: productId, userId } });
    if (!transaction) return { status: 'not-found' };
    if (transaction.status === 'COMPLETED') return { status: 'already', transaction };
    if (transaction.splitId) await lockSplit(tx, transaction.splitId);
    const requested = transaction.amountPaisa ?? toPaisa(transaction.amount);
    if (paidAmountPaisa !== requested) return { status: 'amount-mismatch', transaction };
    const claimed = await tx.transaction.updateMany({
      where: { id: transaction.id, status: { not: 'COMPLETED' } },
      data: { status: 'COMPLETED', paidAmountPaisa, providerTransactionId: providerTransactionId || null, providerResponse, completedAt: new Date(), failureReason: null },
    });
    if (!claimed.count) return { status: 'already', transaction };
    if (transaction.splitId) {
      const participant = await tx.splitParticipant.findFirst({ where: { splitId: transaction.splitId, userId } });
      if (!participant) throw new Error('Transaction split participant no longer exists');
      const debtsBefore = await loadSplitDto(tx, transaction.splitId);
      await tx.payment.create({ data: {
        splitId: transaction.splitId, paidByUserId: userId, amountPaisa: paidAmountPaisa,
        method: transaction.payment_gateway, status: 'VERIFIED', note: `gateway:${transaction.id}`, verifiedAt: new Date(),
        allocations: { create: { splitParticipantId: participant.id, amountPaisa: paidAmountPaisa } },
      } });

      // Record the repayment in the settlement ledger, spread across the
      // creditors this participant actually owes (computed before this payment).
      const portions = [];
      let left = paidAmountPaisa;
      for (const debt of outstandingDebtsOf(debtsBefore, participant.id)) {
        if (left <= 0n) break;
        const portion = left < debt.remainingPaisa ? left : debt.remainingPaisa;
        portions.push({ toParticipantId: debt.toParticipantId, amountPaisa: portion });
        left -= portion;
      }
      if (left > 0n) {
        // Paid more than is owed (e.g. an old checkout finished late). Credit all
        // of it, so the ledger shows what must be handed back.
        const others = debtsBefore.breakdown.filter((row) => row.id !== participant.id);
        const receiver = portions[0]?.toParticipantId
          || debtsBefore.settlementPayments.find((row) => row.fromParticipantId === participant.id)?.toParticipantId
          || others.sort((a, b) => b.paidAmount - a.paidAmount)[0]?.id;
        const same = portions.find((row) => row.toParticipantId === receiver);
        if (same) same.amountPaisa += left;
        else if (receiver) portions.push({ toParticipantId: receiver, amountPaisa: left });
      }
      const nameOf = (id) => debtsBefore.breakdown.find((row) => row.id === id)?.name || '';
      for (const portion of portions) {
        await logActivity(tx, { splitId: transaction.splitId, groupId: debtsBefore.groupId, actorId: userId, type: 'payment', data: { from: nameOf(participant.id), to: nameOf(portion.toParticipantId), amount: amountNumber(portion.amountPaisa), method: transaction.payment_gateway.toUpperCase() } });
        await tx.settlementPayment.create({
          data: {
            splitId: transaction.splitId, fromParticipantId: participant.id, ...portion,
            method: transaction.payment_gateway.toUpperCase(), note: `gateway:${transaction.id}`, recordedByUserId: userId,
          },
        });
      }
      await saveRepaymentStatus(tx, await loadSplitDto(tx, transaction.splitId), participant.id);
    }
    return { status: 'completed', transaction: await tx.transaction.findUnique({ where: { id: transaction.id } }) };
  });
}

export async function failGatewayTransaction({ productId, userId, reason, providerResponse }) {
  const prisma = getPrisma();
  const existing = await prisma.transaction.findFirst({ where: { product_id: productId, userId } });
  if (!existing) return 'not-found';
  if (existing.status === 'COMPLETED') return 'completed';
  // Conditional, so a payment confirmed at the same moment is never overwritten.
  const updated = await prisma.transaction.updateMany({
    where: { id: existing.id, status: { not: 'COMPLETED' } },
    data: { status: 'FAILED', failureReason: String(reason || 'Provider did not confirm payment').slice(0, 500), providerResponse },
  });
  return updated.count ? 'failed' : 'completed';
}
