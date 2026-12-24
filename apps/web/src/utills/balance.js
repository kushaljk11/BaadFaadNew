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

/** ["Asha Rai", "Bikash KC"] -> "Asha and Bikash" */
export function listNames(names) {
  const first = [...new Set(names)].map((n) => String(n).split(" ")[0]);
  if (first.length <= 2) return first.join(" and ");
  return `${first.slice(0, 2).join(", ")} and ${first.length - 2} more`;
}
