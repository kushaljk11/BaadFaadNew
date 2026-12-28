/**
 * @fileoverview Everyone the wheel has picked in this group, also when the pick
 *               was not used, so nobody can quietly spin until they like it.
 * @module components/group/LuckyHistory
 */
import { useCallback, useEffect, useState } from "react";
import api from "../../config/config";
import LoadingButton from "../common/LoadingButton";
import { Face } from "../common/kit";
import { formatNPR } from "../../utills/formatNPR";
import { formatDate, t } from "../../utills/i18n";

/** `onFair` hears whether this group took turns last time. */
export default function LuckyHistory({ groupId, onFair }) {
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(1);
  const [state, setState] = useState("loading");
  const [more, setMore] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/groups/${groupId}/draws`, { params: { page: 1, limit: Math.min(100, page * 10) } });
      setRows(data.data || []);
      setMore((data.pagination?.total || 0) > page * 10 && page < 10);
      onFair(Boolean(data.fair));
      setState("ready");
    } catch { setState((now) => (now === "ready" ? now : "failed")); }
  }, [groupId, page, onFair]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
    load();
  }, [load]);

  return (
    <section className="card" aria-labelledby="picked-before">
      <h2 id="picked-before" className="text-xl">{t("Picked before")}</h2>
      {state === "loading" && <p className="py-3 text-base text-muted">{t("Loading...")}</p>}
      {state === "failed" && <div className="mt-3"><LoadingButton variant="outline" onClick={load}>{t("Try again")}</LoadingButton></div>}
      {state === "ready" && !rows.length && <p className="py-2 text-base text-muted">{t("Nobody yet. The first pick shows up here.")}</p>}
      <ul className="divide-y divide-line">
        {rows.map((row) => {
          const used = row.status === "CONFIRMED" && row.splitId;
          return (
            <li key={row.id} className="flex items-center gap-3 py-3">
              <Face name={row.payerName} />
              <span className="min-w-0 flex-1">
                <span className="block text-base font-bold wrap-anywhere">{row.payerName}</span>
                <span className="block text-sm text-muted wrap-anywhere">{row.name}, {formatNPR(row.amount)}{row.mode === "TREAT" && `, ${t("a treat")}`}</span>
                <span className="block text-sm text-muted">{t("{0}, drawn by {1}", [formatDate(row.createdAt), row.drawnByName || t("Someone")])}</span>
              </span>
              <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold ${used ? "bg-mint-soft text-leaf-dark" : "bg-page text-muted"}`}>
                {used ? t("Paid") : row.status === "CONFIRMED" ? t("Bill deleted") : t("Not used")}
              </span>
            </li>
          );
        })}
      </ul>
      {more && <LoadingButton fullWidth variant="outline" onClick={() => setPage((n) => n + 1)}>{t("Show more")}</LoadingButton>}
    </section>
  );
}
