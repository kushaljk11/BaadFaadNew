/**
 * @file utils/groupBalance.js
 * @description What people in a group owe each other over all of its bills.
 *
 * Debts between the same two people are set against each other: if Asha owes
 * Bikash 500 for dinner and Bikash owes Asha 200 for the taxi, Asha pays 300.
 * Debts are never moved to a third person, so everyone pays somebody whose bill
 * they really shared, and each repayment maps back onto real bills.
 */

/** One person across bills: their account, or the record of a friend without one. */
export const personIdOf = (row) => String(row.user?.id || row.participant?.id || row.id);

/** Every unpaid debt in these bills (oldest first), with the people behind the rows. */
function openDebts(splits) {
  return splits.flatMap((split) => {
    if (split.settlementError) return [];
    const person = new Map(split.breakdown.map((row) => [row.id, personIdOf(row)]));
    return split.settlement
      .filter((t) => BigInt(t.remainingAmountPaisa) > 0n)
      .map((t) => ({
        splitId: split.id, fromRowId: t.fromParticipantId, toRowId: t.toParticipantId,
        from: person.get(t.fromParticipantId), to: person.get(t.toParticipantId), paisa: BigInt(t.remainingAmountPaisa),
      }));
  });
}

const sum = (rows) => rows.reduce((total, row) => total + row.paisa, 0n);

/** @returns {{ from: string, to: string, paisa: bigint, forward: object[], back: object[] }[]} largest first */
export function groupDebts(splits) {
  const pairs = new Map();
  for (const debt of openDebts(splits)) {
    const key = [debt.from, debt.to].sort().join('|');
    pairs.set(key, [...(pairs.get(key) || []), debt]);
  }
  const debts = [];
  for (const rows of pairs.values()) {
    const [a, b] = [rows[0].from, rows[0].to];
    const ab = rows.filter((row) => row.from === a);
    const ba = rows.filter((row) => row.from === b);
    const net = sum(ab) - sum(ba);
    if (net > 0n) debts.push({ from: a, to: b, paisa: net, forward: ab, back: ba });
    else if (net < 0n) debts.push({ from: b, to: a, paisa: -net, forward: ba, back: ab });
  }
  return debts.sort((x, y) => (x.paisa === y.paisa ? `${x.from}${x.to}`.localeCompare(`${y.from}${y.to}`) : x.paisa > y.paisa ? -1 : 1));
}

/**
 * Turn a repayment of `paisa` on one debt into rows for the bills' ledgers.
 * What the two owed each other cancels out first (method OFFSET, no money
 * moves), then the money pays the oldest bills.
 */
export function planRepayment(debt, paisa, method) {
  if (paisa <= 0n || paisa > debt.paisa) throw new RangeError('Repayment is larger than the debt');
  const rows = [];
  const take = (debts, amount, how) => {
    let left = amount;
    for (const row of debts) {
      const part = left < row.paisa ? left : row.paisa;
      if (part <= 0n) continue;
      rows.push({ splitId: row.splitId, fromParticipantId: row.fromRowId, toParticipantId: row.toRowId, amountPaisa: part, method: how });
      row.paisa -= part;
      left -= part;
    }
  };
  const forward = debt.forward.map((row) => ({ ...row }));
  const back = debt.back.map((row) => ({ ...row }));
  const offset = sum(back);
  take(back, offset, 'OFFSET');
  take(forward, offset, 'OFFSET');
  take(forward, paisa, method);
  return rows;
}
