/** Billing days are Nepal calendar days (UTC+5:45), stored as midnight UTC. */
const NEPAL_OFFSET_MS = (5 * 60 + 45) * 60_000;
const DAY = 86_400_000;

export const nepalToday = (now = new Date()) => new Date(Math.floor((now.getTime() + NEPAL_OFFSET_MS) / DAY) * DAY);

/** The billing day after `current`. Months keep the day of `startOn`: 31 Jan, 28 Feb, 31 Mar. */
export function nextBillingDay(frequency, startOn, current) {
  if (frequency === 'WEEKLY') return new Date(current.getTime() + 7 * DAY);
  const [year, month] = [current.getUTCFullYear(), current.getUTCMonth() + 1];
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(startOn.getUTCDate(), lastDay)));
}

/** Midday in Nepal, so the bill shows on its own day wherever it is read. */
export const billedAt = (day) => new Date(day.getTime() + DAY / 2 - NEPAL_OFFSET_MS);
