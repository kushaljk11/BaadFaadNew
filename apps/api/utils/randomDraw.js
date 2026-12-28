/**
 * @file utils/randomDraw.js
 * @description Chance for money: random shares of a bill, and who pays next.
 * Everything is whole paisa (bigint) and uses the operating system's secure
 * random numbers, so a result can not be guessed or nudged by a phone.
 */
import { randomInt } from 'node:crypto';
import { AppError } from './errors.js';

const wrong = (message, code) => new AppError(400, message, code);

/** A random whole number from `low` to `high`, both included. */
const between = (low, high) => low + BigInt(randomInt(Number(high - low) + 1));

export const pickOne = (list) => list[randomInt(list.length)];

function mixUp(list) {
  const mixed = [...list];
  for (let i = mixed.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
  }
  return mixed;
}

/**
 * `count` random numbers from `low` to `high` that add up to `total`. Each one
 * is drawn evenly around the average of what is left, which always leaves an
 * amount the rest can still share within the same limits.
 */
function randomParts(total, count, low, high) {
  const parts = [];
  let left = total;
  for (let people = BigInt(count); people > 1n; people -= 1n) {
    const twice = 2n * left;
    const least = (twice + people - 1n) / people - high;
    const most = twice / people - low;
    const part = between(least > low ? least : low, most < high ? most : high);
    parts.push(part);
    left -= part;
  }
  return [...parts, left];
}

/**
 * The same, with every number different, or null when that is impossible.
 * Numbers in order are all different when each is raised by its place (0, 1, 2...).
 */
function differentParts(total, count, low, high) {
  const n = BigInt(count);
  const raised = (n * (n - 1n)) / 2n;
  const top = high - (n - 1n);
  const base = total - raised;
  if (top < low || base < n * low || base > n * top) return null;
  return randomParts(base, count, low, top)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((part, place) => part + BigInt(place));
}

/**
 * Random shares, in paisa, that add up to the bill exactly. Nobody gets nothing.
 * Shares are all different whenever the limits allow it, and whole rupees when
 * the bill is.
 * @param {{ totalPaisa: bigint, count: number, minPaisa?: bigint|null, maxPaisa?: bigint|null }} input
 * @returns {bigint[]}
 */
export function randomShares({ totalPaisa, count, minPaisa = null, maxPaisa = null }) {
  if (!Number.isInteger(count) || count < 1) throw wrong('Choose who shares it', 'NO_PEOPLE');
  if (totalPaisa <= 0n) throw wrong('Type how much it was', 'INVALID_AMOUNT');
  const n = BigInt(count);
  const low = minPaisa && minPaisa > 0n ? minPaisa : 1n;
  const high = maxPaisa === null || maxPaisa > totalPaisa ? totalPaisa : maxPaisa;
  if (maxPaisa !== null && maxPaisa < low) throw wrong('The least can not be more than the most', 'LIMITS_CROSSED');
  if (n * low > totalPaisa) throw wrong(minPaisa ? 'The least per person is too much for this bill' : 'This bill is too small for so many people', 'MIN_TOO_HIGH');
  if (n * high < totalPaisa) throw wrong('The most per person is too little to cover this bill', 'MAX_TOO_LOW');

  const whole = totalPaisa % 100n === 0n
    ? differentParts(totalPaisa / 100n, count, (low + 99n) / 100n, high / 100n)?.map((rupees) => rupees * 100n)
    : null;
  return mixUp(whole || differentParts(totalPaisa, count, low, high) || randomParts(totalPaisa, count, low, high));
}

/**
 * Who may be picked when everyone takes turns: those who have not paid since
 * the last time all of them had. A newcomer is asked before anyone's next turn.
 * @param {string[]} eligible - People in this draw who may be picked.
 * @param {string[]} winners - Earlier payers, oldest first.
 * @returns {string[]} never empty when `eligible` is not
 */
export function peopleStillToPay(eligible, winners) {
  const waiting = new Set(eligible);
  for (const id of winners) {
    waiting.delete(id);
    if (!waiting.size) eligible.forEach((person) => waiting.add(person));
  }
  return eligible.filter((id) => waiting.has(id));
}
