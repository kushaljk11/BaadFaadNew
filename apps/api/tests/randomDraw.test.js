import test from 'node:test';
import assert from 'node:assert/strict';
import { groupDrawBody } from '../validation/schemas.js';
import { peopleStillToPay, pickOne, randomShares } from '../utils/randomDraw.js';

const sum = (list) => list.reduce((total, part) => total + part, 0n);
const code = (value) => (error) => error.status === 400 && error.code === value;

function check({ totalPaisa, count, minPaisa = null, maxPaisa = null, different = true }) {
  const shares = randomShares({ totalPaisa, count, minPaisa, maxPaisa });
  assert.equal(shares.length, count);
  assert.equal(sum(shares), totalPaisa);
  for (const share of shares) {
    assert.ok(share > 0n && share >= (minPaisa ?? 1n) && share <= (maxPaisa ?? totalPaisa), `${share} is outside the limits`);
  }
  if (different) assert.equal(new Set(shares).size, count, `not all different: ${shares}`);
  return shares;
}

test('shares always add up exactly, are all different, and nobody gets nothing', () => {
  for (const [totalPaisa, count] of [[100000n, 2], [100001n, 3], [33333n, 7], [1000000n, 50], [10000000000n, 100], [12345n, 1], [3n, 2]]) {
    for (let i = 0; i < 200; i += 1) check({ totalPaisa, count });
  }
});

test('a whole-rupee bill gives whole-rupee shares, and falls back to paisa when rupees do not fit', () => {
  for (let i = 0; i < 200; i += 1) assert.ok(check({ totalPaisa: 100000n, count: 4 }).every((share) => share % 100n === 0n));
  check({ totalPaisa: 200n, count: 3 });
  assert.ok(check({ totalPaisa: 100050n, count: 4 }).some((share) => share % 100n !== 0n));
});

test('least and most per person are kept, even when they leave almost no room', () => {
  for (let i = 0; i < 300; i += 1) {
    check({ totalPaisa: 100000n, count: 4, minPaisa: 10000n, maxPaisa: 40000n });
    check({ totalPaisa: 100000n, count: 4, minPaisa: 24998n });
    check({ totalPaisa: 100000n, count: 3, maxPaisa: 33400n });
    check({ totalPaisa: 99999n, count: 5, minPaisa: 19990n, maxPaisa: 20010n });
    check({ totalPaisa: 60n, count: 3, minPaisa: 19n, maxPaisa: 21n });
  }
  // Only one answer is possible, so they can not differ.
  assert.deepEqual(check({ totalPaisa: 90000n, count: 3, minPaisa: 30000n, different: false }), [30000n, 30000n, 30000n]);
  assert.equal(sum(check({ totalPaisa: 90001n, count: 3, minPaisa: 30000n, different: false })), 90001n);
});

test('limits that can not work are refused with a reason', () => {
  const bill = { totalPaisa: 100000n, count: 4 };
  assert.throws(() => randomShares({ ...bill, minPaisa: 25001n }), code('MIN_TOO_HIGH'));
  assert.throws(() => randomShares({ ...bill, maxPaisa: 24999n }), code('MAX_TOO_LOW'));
  assert.throws(() => randomShares({ ...bill, minPaisa: 300n, maxPaisa: 200n }), code('LIMITS_CROSSED'));
  assert.throws(() => randomShares({ totalPaisa: 3n, count: 4 }), code('MIN_TOO_HIGH'));
  assert.throws(() => randomShares({ totalPaisa: 0n, count: 4 }), code('INVALID_AMOUNT'));
  assert.throws(() => randomShares({ totalPaisa: 100n, count: 0 }), code('NO_PEOPLE'));
});

test('shuffling again changes the result, and no place in the list is favoured', () => {
  const seen = new Set();
  const totals = [0, 0, 0, 0];
  const rounds = 8000;
  for (let i = 0; i < rounds; i += 1) {
    const shares = randomShares({ totalPaisa: 100000n, count: 4 });
    if (i < 50) seen.add(String(shares));
    shares.forEach((share, place) => { totals[place] += Number(share); });
  }
  assert.ok(seen.size > 45);
  // Everyone's average is a quarter; 5% is far beyond what chance explains here.
  for (const total of totals) assert.ok(Math.abs(total / rounds / 25000 - 1) < 0.05, `average ${total / rounds}`);
});

test('everyone in the draw can be picked', () => {
  const picked = { a: 0, b: 0, c: 0 };
  for (let i = 0; i < 6000; i += 1) picked[pickOne(['a', 'b', 'c'])] += 1;
  for (const times of Object.values(picked)) assert.ok(Math.abs(times - 2000) < 250, `picked ${times}`);
});

test('taking turns waits until everyone has paid', () => {
  const all = ['a', 'b', 'c'];
  assert.deepEqual(peopleStillToPay(all, []), all);
  assert.deepEqual(peopleStillToPay(all, ['a']), ['b', 'c']);
  assert.deepEqual(peopleStillToPay(all, ['a', 'c']), ['b']);
  assert.deepEqual(peopleStillToPay(all, ['a', 'c', 'b']), all);
  assert.deepEqual(peopleStillToPay(all, ['a', 'c', 'b', 'c']), ['a', 'b']);
  assert.deepEqual(peopleStillToPay(all, ['a', 'a', 'gone', 'b']), ['c'], 'repeats and people who left do not end a round');
  assert.deepEqual(peopleStillToPay(['a', 'b', 'new'], ['a', 'b', 'a', 'b']), ['new']);
  assert.deepEqual(peopleStillToPay(['a'], ['a', 'a']), ['a'], 'someone can always be picked');
});

test('a draw accepts no results from the phone, and no fractions of a paisa', () => {
  const id = '3f0c3a52-6c07-4d43-8f4e-0f6f7f0f5a11';
  const lucky = groupDrawBody.parse({ kind: 'LUCKY', name: 'Tea', amount: 100.55, people: [id], mode: 'TREAT', payerId: id, shares: [1] });
  assert.deepEqual(Object.keys(lucky).sort(), ['amount', 'excluded', 'fair', 'kind', 'mode', 'name', 'people']);
  const shuffle = { kind: 'SHUFFLE', name: 'Tea', amount: 100, people: [id], payerId: id };
  assert.equal(groupDrawBody.safeParse(shuffle).success, true);
  for (const change of [{ amount: 0 }, { amount: -5 }, { amount: 10.005 }, { min: 1.234 }, { max: -1 }, { people: [] }, { people: ['x'] }, { kind: 'OTHER' }]) {
    assert.equal(groupDrawBody.safeParse({ ...shuffle, ...change }).success, false, JSON.stringify(change));
  }
});
