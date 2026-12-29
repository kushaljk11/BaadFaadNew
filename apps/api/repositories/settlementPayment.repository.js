import { getPrisma } from '../config/prisma.js';
import { fromPaisa, toPaisa } from '../utils/money.js';
import { loadSplitDto, lockSplit } from './split.repository.js';
import { logActivity } from './activity.repository.js';

const moneyNumber = (paisa) => Number(fromPaisa(paisa));
const STATUS = { unpaid: 'UNPAID', partial: 'PARTIAL' };

/** Store each person's repayment progress from the settlement ledger. */
export async function saveRepaymentStatus(tx, splitDto, participantId) {
  const row = splitDto.breakdown.find((entry) => entry.id === participantId);
  if (row) await tx.splitParticipant.update({ where: { id: participantId }, data: { status: STATUS[row.paymentStatus] || 'PAID' } });
}

export async function recordSettlementPayment({
  splitId,
  actorId,
  fromParticipantId,
  toParticipantId,
  amount,
  amountPaisa: explicitPaisa,
  method = 'CASH',
  note = '',
}) {
  const paymentAmountPaisa = explicitPaisa !== undefined ? BigInt(explicitPaisa) : toPaisa(amount);
  if (paymentAmountPaisa <= 0n) {
    return { status: 'invalid-amount', message: 'Payment amount must be greater than zero' };
  }

  return getPrisma().$transaction(async (tx) => {
    await lockSplit(tx, splitId);
    const split = await loadSplitDto(tx, splitId);
    if (!split) return { status: 'not-found', message: 'Split not found' };

    const from = split.breakdown.find((row) => row.id === String(fromParticipantId));
    const to = split.breakdown.find((row) => row.id === String(toParticipantId));
    if (!from || !to) return { status: 'participant-not-found', message: 'Participant not found in this split' };
    if (from.id === to.id) return { status: 'self-payment', message: 'Cannot record payment to self' };
    if (split.createdBy !== actorId && ![from.user?.id, to.user?.id].includes(actorId)) {
      return { status: 'forbidden', message: 'Only the split host or the two people in this payment can record it' };
    }
    if (split.settlementError) return { status: 'unbalanced', message: `${split.settlementError}. Fix the split before recording payments.` };

    const debt = split.settlement.find((t) => t.fromParticipantId === from.id && t.toParticipantId === to.id);
    if (!debt) return { status: 'no-debt', message: `${from.name} has no outstanding debt obligation to ${to.name}` };
    const remainingPaisa = BigInt(debt.remainingAmountPaisa);
    if (remainingPaisa === 0n) return { status: 'already-settled', message: 'This debt obligation has already been fully paid' };
    if (paymentAmountPaisa > remainingPaisa) {
      return {
        status: 'exceeds-remaining',
        message: `Payment amount (${moneyNumber(paymentAmountPaisa)} Rs) exceeds remaining balance (${moneyNumber(remainingPaisa)} Rs)`,
        remaining: moneyNumber(remainingPaisa),
      };
    }

    const payment = await tx.settlementPayment.create({
      data: {
        splitId,
        fromParticipantId: from.id,
        toParticipantId: to.id,
        amountPaisa: paymentAmountPaisa,
        method: String(method || 'CASH').toUpperCase(),
        note: String(note || '').slice(0, 500),
        recordedByUserId: actorId,
      },
    });
    const refreshed = await loadSplitDto(tx, splitId);
    await saveRepaymentStatus(tx, refreshed, from.id);
    await logActivity(tx, { splitId, groupId: split.groupId, actorId, type: 'payment', data: { from: from.name, to: to.name, amount: moneyNumber(paymentAmountPaisa), method: payment.method } });
    return {
      status: 'success',
      payment: refreshed.settlementPayments.find((row) => row.id === payment.id),
      split: refreshed,
    };
  });
}

export async function listSettlementPayments(splitId) {
  return (await loadSplitDto(getPrisma(), splitId))?.settlementPayments || [];
}
