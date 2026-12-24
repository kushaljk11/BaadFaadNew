import { t } from "./i18n.js";

/**
 * What one person still has to pay, or will get back, on a split.
 * Reads the settlement ledger, so repayments already made are counted.
 */
const idOf = (v) => (v && typeof v === "object" ? String(v._id || v.id || "") : String(v || ""));

export function myBalance(split, userId) {
  const mine = (split?.breakdown || []).find((entry) => {
    const id = idOf(entry.user) || String(entry.participantId || entry._id || "");
    return userId && id === String(userId);
  });
  const result = { pay: 0, get: 0, payTo: [], getFrom: [] };
  if (!mine) return result;
  const myRow = String(mine._id || "");
  (split.settlement || []).forEach((t) => {
    const left = Number(t.remainingAmount || 0);
    if (left <= 0) return;
    if (String(t.fromParticipantId) === myRow) {
      result.pay += left;
      if (t.toName) result.payTo.push(t.toName);
    } else if (String(t.toParticipantId) === myRow) {
      result.get += left;
      if (t.fromName) result.getFrom.push(t.fromName);
    }
  });
  return result;
}

/**
 * What one person has to pay and will get over all their bills. Bills of one
 * group are set against each other per friend, exactly as the group page does.
 */
export function myTotals(splits, userId) {
  const nets = new Map();
  (splits || []).forEach((split) => {
    const people = new Map((split.breakdown || []).map((row) => [String(row._id || ""), idOf(row.user) || idOf(row.participant) || String(row._id || "")]));
    const mine = [...people].find(([, person]) => userId && person === String(userId))?.[0];
    if (!mine) return;
    (split.settlement || []).forEach((debt) => {
      const [from, to] = [String(debt.fromParticipantId), String(debt.toParticipantId)];
      const left = Math.round(Number(debt.remainingAmount || 0) * 100);
      if (left <= 0 || (from !== mine && to !== mine)) return;
      const other = from === mine ? to : from;
      const key = `${split.groupId || split._id}|${people.get(other) || other}`;
      const row = nets.get(key) || { name: from === mine ? debt.toName : debt.fromName, paisa: 0 };
      row.paisa += from === mine ? -left : left;
      nets.set(key, row);
    });
  });
  const result = { pay: 0, get: 0, payTo: [], getFrom: [] };
  nets.forEach(({ name, paisa }) => {
    if (paisa < 0) { result.pay -= paisa; if (name) result.payTo.push(name); }
    if (paisa > 0) { result.get += paisa; if (name) result.getFrom.push(name); }
  });
  return { ...result, pay: result.pay / 100, get: result.get / 100 };
}

/** ["Asha Rai", "Bikash KC"] -> "Asha and Bikash" */
export function listNames(names) {
  const first = [...new Set(names)].map((n) => String(n).split(" ")[0]);
  if (first.length <= 2) return first.length === 2 ? t("{0} and {1}", first) : first[0] || "";
  return t("{0} and {1} more", [first.slice(0, 2).join(", "), first.length - 2]);
}
