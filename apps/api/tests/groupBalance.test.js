import test from 'node:test';
import assert from 'node:assert/strict';
import { groupDebts, planRepayment } from '../utils/groupBalance.js';
import { billedAt, nepalToday, nextBillingDay } from '../utils/nepalDate.js';

const bill = (id, debts) => ({
  id, settlementError: null,
  breakdown: ['a', 'b', 'c'].map((p) => ({ id: `${id}-${p}`, user: { id: p } })),
  settlement: debts.map(([from, to, paisa]) => ({ fromParticipantId: `${id}-${from}`, toParticipantId: `${id}-${to}`, remainingAmountPaisa: String(paisa) })),
});

test('debts between two people cancel out and are never moved to a third', () => {
  const debts = groupDebts([bill('1', [['a', 'b', 50000], ['c', 'b', 1000]]), bill('2', [['b', 'a', 20000]])]);
  assert.deepEqual(debts.map((d) => [d.from, d.to, d.paisa]), [['a', 'b', 30000n], ['c', 'b', 1000n]]);
});

test('equal debts in both directions leave nothing to pay', () => {
  assert.deepEqual(groupDebts([bill('1', [['a', 'b', 700]]), bill('2', [['b', 'a', 700]])]), []);
});

test('a repayment settles what cancels out, then the oldest bills', () => {
  const splits = [bill('1', [['a', 'b', 500]]), bill('2', [['b', 'a', 200]]), bill('3', [['a', 'b', 300]])];
  const [debt] = groupDebts(splits);
  assert.equal(debt.paisa, 600n);
  const part = planRepayment(debt, 400n, 'CASH');
  const total = (rows, method, splitId) => rows.filter((r) => r.method === method && (!splitId || r.splitId === splitId)).reduce((n, r) => n + r.amountPaisa, 0n);
  assert.equal(total(part, 'OFFSET', '2'), 200n);
  assert.equal(total(part, 'OFFSET', '1'), 200n);
  assert.equal(total(part, 'CASH', '1'), 300n);
  assert.equal(total(part, 'CASH', '3'), 100n);
  assert.throws(() => planRepayment(debt, 601n, 'CASH'), RangeError);
  assert.throws(() => planRepayment(debt, 0n, 'CASH'), RangeError);
});

test('billing days follow the Nepal calendar day and keep the day of the month', () => {
  assert.equal(nepalToday(new Date('2026-01-31T18:14:00Z')).toISOString(), '2026-01-31T00:00:00.000Z');
  assert.equal(nepalToday(new Date('2026-01-31T18:16:00Z')).toISOString(), '2026-02-01T00:00:00.000Z');
  const start = new Date('2026-01-31T00:00:00Z');
  const feb = nextBillingDay('MONTHLY', start, start);
  assert.equal(feb.toISOString().slice(0, 10), '2026-02-28');
  assert.equal(nextBillingDay('MONTHLY', start, feb).toISOString().slice(0, 10), '2026-03-31');
  assert.equal(nextBillingDay('MONTHLY', start, new Date('2026-12-31T00:00:00Z')).toISOString().slice(0, 10), '2027-01-31');
  assert.equal(nextBillingDay('WEEKLY', start, start).toISOString().slice(0, 10), '2026-02-07');
  assert.deepEqual(nepalToday(billedAt(feb)), feb);
});
