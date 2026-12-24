import { FaArrowRight, FaCheckCircle } from "react-icons/fa";
import { Face } from "../common/kit";
import { formatNPR } from "../../utills/formatNPR";

const first = (name) => String(name || "Friend").split(" ")[0];

/**
 * "Who pays who", drawn as face -> face with the amount and one plain sentence.
 *
 * @param {object[]} transfers - Rows of the settlement ledger.
 * @param {string} [myRowId] - The reader's own row, so it can say "You".
 * @param {(transfer: object, me: {pays: boolean, gets: boolean}) => React.ReactNode} [actions]
 */
export default function TransferList({ transfers, myRowId, actions }) {
  return (
    <ul className="space-y-3">
      {transfers.map((t, i) => {
        const pays = Boolean(myRowId) && String(t.fromParticipantId) === String(myRowId);
        const gets = Boolean(myRowId) && String(t.toParticipantId) === String(myRowId);
        const left = Number(t.remainingAmount ?? t.amount ?? 0);
        const paid = Number(t.paidAmount || 0);
        const done = t.status === "PAID" || left <= 0;
        const buttons = !done && actions?.(t, { pays, gets });
        return (
          <li key={i} className={`rounded-2xl border-2 p-4 ${done ? "border-line bg-page" : pays ? "border-chilli/50 bg-chilli-soft" : gets ? "border-leaf/40 bg-mint-soft" : "border-line bg-white"}`}>
            <div className="flex items-center gap-3">
              <span className="flex shrink-0 items-center gap-1.5" aria-hidden="true">
                <Face name={t.fromName} />
                <span className="relative flex w-9 items-center justify-center">
                  <FaArrowRight className="text-sm text-muted" />
                  {!done && <span className="coin-trip motion-reduce:hidden" />}
                </span>
                <Face name={t.toName} />
              </span>
              <p className="min-w-0 flex-1 text-base leading-snug wrap-break-word">
                <strong>{pays ? "You" : first(t.fromName)}</strong> {done ? "paid" : pays ? "pay" : "pays"} <strong>{gets ? "you" : first(t.toName)}</strong>
                <span className="block font-display text-2xl font-bold">{formatNPR(done ? paid || t.dueAmount || t.amount : left)}</span>
              </p>
              {done && <FaCheckCircle className="shrink-0 animate-pop text-3xl text-leaf" aria-label="Done" />}
            </div>
            {!done && paid > 0 && <p className="mt-2 text-sm text-muted">{formatNPR(paid)} already paid.</p>}
            {buttons && <div className="mt-3 flex flex-col gap-2 sm:flex-row">{buttons}</div>}
          </li>
        );
      })}
    </ul>
  );
}
