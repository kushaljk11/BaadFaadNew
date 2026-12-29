/**
 * @fileoverview A group's history in plain sentences: who did what, and when.
 * @module components/group/ActivityList
 */
import { useCallback, useEffect, useState } from "react";
import api from "../../config/config";
import LoadingButton from "../common/LoadingButton";
import { formatDate, t } from "../../utills/i18n";
import { formatNPR } from "../../utills/formatNPR";
import { methodName } from "../../utills/payment";

const strong = (text) => <strong>{text}</strong>;

/** One history row as a sentence. Unknown types show nothing rather than something wrong. */
function sentence({ type, actorName, data }) {
  const who = strong(actorName || t("Someone"));
  const bill = strong(data.name || t("a bill"));
  const sum = formatNPR(data.amount);
  switch (type) {
    case "bill_added": return t("{0} added {1}, {2}", [who, bill, sum]);
    case "bill_shuffled": return t("{0} shuffled {1}, {2}", [who, bill, sum]);
    case "bill_lucky":
      if (data.wasThere) return data.mode === "TREAT" ? t("{0} spun the wheel for {1}, {2}. It picked {3} to treat everyone.", [who, bill, sum, strong(data.payer)]) : t("{0} spun the wheel for {1}, {2}. It picked {3} to pay.", [who, bill, sum, strong(data.payer)]);
      return data.mode === "TREAT" ? t("{0} added {1}, {2}. The wheel picked {3} to treat everyone.", [who, bill, sum, strong(data.payer)]) : t("{0} added {1}, {2}. The wheel picked {3} to pay.", [who, bill, sum, strong(data.payer)]);
    case "bill_repeated": return t("{0} was added by itself, {1}", [bill, sum]);
    case "bill_changed": return t("{0} changed {1} from {2} to {3}", [who, bill, formatNPR(data.from), sum]);
    case "shares_changed": return t("{0} changed who pays what in {1}", [who, bill]);
    case "payer_changed": return t("{0} set who paid {1}: {2}", [who, bill, (data.payers || []).join(", ")]);
    case "bill_paid": return t("{0} paid the restaurant for {1}, {2} ({3})", [who, bill, sum, methodName(data.method)]);
    case "bill_finished": return t("{0} finished {1}", [who, bill]);
    case "bill_deleted": return t("{0} deleted {1}, {2}", [who, bill, sum]);
    case "payment": return t("{0} paid {1} {2} ({3}). Saved by {4}", [strong(data.from), strong(data.to), sum, methodName(data.method), actorName || t("Someone")]);
    case "claim_sent": return t("{0} says they paid {1} {2}", [who, strong(data.to), sum]);
    case "claim_rejected": return t("{0} says {1} from {2} has not arrived", [who, sum, strong(data.from)]);
    case "claim_cancelled": return t("{0} took back “I paid {1}”", [who, sum]);
    case "joined": return t("{0} joined", [who]);
    case "removed": return t("{0} removed {1}", [who, strong(data.name)]);
    case "repeat_started": return data.frequency === "WEEKLY" ? t("{0} made {1} repeat every week", [who, bill]) : t("{0} made {1} repeat every month", [who, bill]);
    case "repeat_stopped": return actorName ? t("{0} stopped repeating {1}", [who, bill]) : t("{0} stopped repeating because someone left", [bill]);
    default: return null;
  }
}

/** `version` changes when the group does, so the newest rows are read again. */
export default function ActivityList({ groupId, version }) {
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(1);
  const [state, setState] = useState("loading");
  const [more, setMore] = useState(false);

  const load = useCallback(async () => {
    try {
      const limit = Math.min(100, page * 20);
      const { data } = await api.get(`/groups/${groupId}/activity`, { params: { page: 1, limit } });
      setRows(data.data || []);
      setMore((data.pagination?.total || 0) > limit && limit < 100);
      setState("ready");
    } catch { setState((now) => (now === "ready" ? now : "failed")); }
  }, [groupId, page]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
    load();
  }, [load, version]);

  if (state === "loading") return <p className="py-3 text-base text-muted">{t("Loading...")}</p>;
  if (state === "failed") return <LoadingButton variant="outline" onClick={load}>{t("Try again")}</LoadingButton>;
  if (!rows.length) return <p className="py-3 text-base text-muted">{t("Nothing has happened yet.")}</p>;
  return (
    <>
      <ol className="divide-y divide-line">
        {rows.map((row) => {
          const text = sentence(row);
          return text && (
            <li key={row.id} className="py-3">
              <p className="text-base wrap-anywhere">{text}</p>
              <p className="text-sm text-muted">{formatDate(row.createdAt)}, {new Date(row.createdAt).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true })}</p>
            </li>
          );
        })}
      </ol>
      {more && <LoadingButton fullWidth variant="outline" onClick={() => setPage((n) => n + 1)}>{t("Show more")}</LoadingButton>}
    </>
  );
}
