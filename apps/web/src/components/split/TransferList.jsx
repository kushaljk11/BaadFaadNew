import { FaArrowRight, FaCheckCircle } from "react-icons/fa";
import { Face } from "../common/kit";
import { t } from "../../utills/i18n";
import { formatNPR } from "../../utills/formatNPR";

const first = (name) => String(name || "Friend").split(" ")[0];

/** Whole sentences, because word order changes between languages. */
function whoPays({ pays, gets, done, from, to }) {
  if (pays) return done ? t("You paid {0}", [to]) : t("You pay {0}", [to]);
  if (gets) return done ? t("{0} paid you", [from]) : t("{0} pays you", [from]);
  return done ? t("{0} paid {1}", [from, to]) : t("{0} pays {1}", [from, to]);
}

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
      {transfers.map((row) => {
        const pays = Boolean(myRowId) && String(row.fromParticipantId) === String(myRowId);
        const gets = Boolean(myRowId) && String(row.toParticipantId) === String(myRowId);
        const left = Number(row.remainingAmount ?? row.amount ?? 0);
        const paid = Number(row.paidAmount || 0);
        const done = row.status === "PAID" || left <= 0;
        const buttons = !done && actions?.(row, { pays, gets });
        return (
          <li key={`${row.fromParticipantId}-${row.toParticipantId}-${row.fromName}`} className={`rounded-2xl border-2 p-4 ${done ? "border-line bg-page" : pays ? "border-chilli/50 bg-chilli-soft" : gets ? "border-leaf/40 bg-mint-soft" : "border-line bg-white"}`}>
            <div className="flex items-center gap-3">
              <span className="flex shrink-0 items-center gap-1.5" aria-hidden="true">
                <Face name={row.fromName} />
                <span className="relative flex w-9 items-center justify-center">
                  <FaArrowRight className="text-sm text-muted" />
                  {!done && <span className="coin-trip motion-reduce:hidden" />}
                </span>
                <Face name={row.toName} />
              </span>
              <p className="min-w-0 flex-1 text-base leading-snug wrap-break-word">
                {whoPays({ pays, gets, done, from: <strong>{first(row.fromName)}</strong>, to: <strong>{first(row.toName)}</strong> })}
                <span className="block font-display text-2xl font-bold">{formatNPR(done ? paid || row.dueAmount || row.amount : left)}</span>
              </p>
              {done && <FaCheckCircle className="shrink-0 animate-pop text-3xl text-leaf" aria-label={t("Done")} />}
            </div>
            {!done && paid > 0 && <p className="mt-2 text-sm text-muted">{t("{0} already paid.", [formatNPR(paid)])}</p>}
            {buttons && <div className="mt-3 flex flex-col gap-2 sm:flex-row">{buttons}</div>}
          </li>
        );
      })}
    </ul>
  );
}
