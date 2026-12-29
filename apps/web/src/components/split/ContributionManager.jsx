/**
 * @fileoverview "Who paid at the shop?" Pay the restaurant from here, or one tap when a single person paid;
 *               typed amounts when several people did.
 * @module components/split/ContributionManager
 */

import { useState, useEffect, useMemo } from "react";
import api from "../../config/config";
import toast from "react-hot-toast";
import { formatNPR } from "../../utills/formatNPR";
import { getContributionSummary } from "../../utills/calculationEngine";
import LoadingButton from "../common/LoadingButton";
import PersonToggle from "../common/PersonToggle";
import { Face, Notice } from "../common/kit";
import PaySteps from "./PaySteps";
import { firstName, methodName } from "../../utills/payment";
import { t } from "../../utills/i18n";

const idOf = (p) =>
  String(p._id || p.id || p.user?._id || p.user?.id || p.participant?._id || p.participant?.id || "");

/** Pay the restaurant's bill now, or see who already did. */
function PayRestaurant({ split, me, onUpdated }) {
  const [open, setOpen] = useState(false);
  const paid = split.shopPayment;
  if (paid) return <Notice tone="good" className="mb-4">{t("{0} paid the restaurant ({1}).", [<strong>{firstName(paid.paidByName)}</strong>, methodName(paid.method)])}</Notice>;
  // After a repayment, or when the wheel chose someone else, the payer can not change this way.
  const allowed = me && split.status !== "finalized" && !split.settlementPayments?.length && !(split.draw?.kind === "LUCKY" && !(me.paidAmount > 0));
  if (!allowed) return null;
  const save = async ({ method }) => {
    const { data } = await api.post(`/splits/${split._id}/bill-paid`, { method });
    toast.success(t("Payment saved"));
    setOpen(false);
    await onUpdated?.(data?.split);
  };
  return (
    <div className="mb-5 border-b border-line pb-5">
      <h2 className="text-xl">{t("Not paid yet?")}</h2>
      <p className="mb-3 text-base text-muted">{t("Pay the whole bill now. Your friends then owe you their share.")}</p>
      <LoadingButton fullWidth onClick={() => setOpen(true)}>{t("Pay the restaurant")}</LoadingButton>
      {open && <PaySteps title={t("Pay the restaurant")} amount={Number(split.totalAmount)} onPaid={save} onClose={() => setOpen(false)} />}
    </div>
  );
}

export default function ContributionManager({
  split,
  participants = [],
  totalAmount = 0,
  isHost = false,
  me = null,
  onUpdated,
}) {
  const [payerMode, setPayerMode] = useState("single"); // 'single' | 'multiple'
  const [singlePayerId, setSinglePayerId] = useState("");
  const [multiDrafts, setMultiDrafts] = useState({});
  const [saving, setSaving] = useState(false);
  // True while the host has unsaved edits; incoming realtime refreshes must not wipe them.
  const [dirty, setDirty] = useState(false);

  // Only re-initialise when the saved contributions actually change, not on
  // every refetch (each one produces new array identities).
  const savedSignature = participants
    .map((p) => `${p._id || p.id || p.user?._id || ""}:${Number(p.paidAmount || 0)}`)
    .join("|") + `#${totalAmount}`;

  // Initialize from the participants' recorded merchant contributions
  useEffect(() => {
    if (!participants || participants.length === 0 || dirty) return;

    // The API lists every participant in split.contributions (most with 0),
    // so count only real payers.
    const nonZeroContribs = participants.filter((p) => Number(p.paidAmount || 0) > 0);

    if (nonZeroContribs.length > 1) {
      setPayerMode("multiple");
      const drafts = {};
      participants.forEach((p) => {
        const id = String(p._id || p.id || p.user?._id || p.user?.id || p.participant?._id || p.participant?.id || "");
        drafts[id] = Number(p.paidAmount || 0);
      });
      setMultiDrafts(drafts);
    } else {
      setPayerMode("single");
      const firstPayer = nonZeroContribs[0] || participants[0];
      const initialPayerId = String(
        firstPayer?._id || firstPayer?.id || firstPayer?.user?._id || firstPayer?.user?.id || ""
      );
      setSinglePayerId(initialPayerId);
      const drafts = {};
      participants.forEach((p) => {
        const id = String(p._id || p.id || p.user?._id || p.user?.id || p.participant?._id || p.participant?.id || "");
        drafts[id] = id === initialPayerId ? totalAmount : 0;
      });
      setMultiDrafts(drafts);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedSignature, dirty]);

  const currentContributions = useMemo(() => {
    if (payerMode === "single") {
      return participants.map((p) => {
        const id = String(p._id || p.id || p.user?._id || p.user?.id || p.participant?._id || p.participant?.id || "");
        return {
          participantId: id,
          amount: id === singlePayerId ? totalAmount : 0,
        };
      });
    }

    return participants.map((p) => {
      const id = String(p._id || p.id || p.user?._id || p.user?.id || p.participant?._id || p.participant?.id || "");
      return {
        participantId: id,
        amount: Number(multiDrafts[id] ?? 0),
      };
    });
  }, [payerMode, singlePayerId, multiDrafts, participants, totalAmount]);

  const summary = useMemo(() => {
    return getContributionSummary(totalAmount, currentContributions);
  }, [totalAmount, currentContributions]);

  // Tapping a face saves straight away: there is nothing else to fill in.
  const handleSinglePayerChange = (newPayerId) => {
    if (newPayerId === singlePayerId && !dirty && participants.some((p) => idOf(p) === newPayerId && Number(p.paidAmount || 0) > 0)) return;
    setDirty(true);
    setSinglePayerId(newPayerId);
    const drafts = Object.fromEntries(participants.map((p) => [idOf(p), idOf(p) === newPayerId ? totalAmount : 0]));
    setMultiDrafts(drafts);
    handleSave(participants.map((p) => ({ participantId: idOf(p), amount: drafts[idOf(p)] })));
  };

  const handleMultiAmountChange = (participantId, val) => {
    const num = Math.max(0, Number(val) || 0);
    setDirty(true);
    setMultiDrafts((prev) => ({
      ...prev,
      [participantId]: num,
    }));
  };

  const handleSave = async (contributions = currentContributions) => {
    const check = getContributionSummary(totalAmount, contributions);
    if (!check.isExact) {
      toast.error(
        check.remaining > 0
          ? t("{0} is still missing", [formatNPR(check.remaining)])
          : t("That is {0} too much", [formatNPR(Math.abs(check.remaining))])
      );
      return;
    }

    if (!split?._id && !split?.id) return;
    const splitId = split._id || split.id;

    setSaving(true);
    try {
      const payload = {
        contributions: contributions.map((c) => ({
          participantId: c.participantId,
          amount: c.amount,
        })),
      };

      const res = await api.put(`/splits/${splitId}/contributions`, payload);
      toast.success(t("Saved who paid"));
      // Refresh first: clearing `dirty` re-reads the saved payer from the props.
      if (onUpdated) await onUpdated(res.data?.split);
      setDirty(false);
    } catch (err) {
      console.error("Failed to save contributions:", err);
      toast.error(t(err.response?.data?.message) || t("Could not save who paid"));
      // Show what is really saved rather than the choice that failed.
      if (payerMode === "single") setDirty(false);
    } finally {
      setSaving(false);
    }
  };

  const nameOf = (p) => p.name || p.displayName || p.user?.name || p.participant?.name || "Friend";
  const payers = participants.filter((p) => Number(p.paidAmount || 0) > 0);

  if (!isHost) {
    return (
      <section className="card">
        {split && <PayRestaurant split={split} me={me} onUpdated={onUpdated} />}
        <h2 className="text-xl">{t("Who paid at the shop?")}</h2>
        {payers.length === 0 ? (
          <p className="mt-1 text-base text-muted">{t("Not chosen yet.")}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {payers.map((p, i) => (
              <li key={i} className="flex items-center gap-3">
                <Face name={nameOf(p)} />
                <span className="min-w-0 flex-1 text-base font-bold wrap-break-word">{nameOf(p)}</span>
                <span className="text-base font-bold">{formatNPR(p.paidAmount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  return (
    <section className="card">
      {split && !dirty && <PayRestaurant split={split} me={me} onUpdated={onUpdated} />}
      <h2 className="text-xl">{t("Who paid at the shop?")}</h2>
      <p className="text-base text-muted">
        {payerMode === "single" ? t("Tap the person who paid the whole bill.") : t("Type how much each person paid.")}
      </p>

      {payerMode === "single" ? (
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t("Who paid the whole bill")}>
          {participants.map((p, i) => {
            const id = idOf(p);
            return (
              <PersonToggle key={id || i} name={nameOf(p)} on={id === singlePayerId && (dirty || payers.length > 0)} disabled={saving || p._missingFromBreakdown} onClick={() => handleSinglePayerChange(id)} />
            );
          })}
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {participants.map((p, i) => {
            const id = idOf(p);
            return (
              <li key={id || i} className="flex items-center gap-3 py-2">
                <Face name={nameOf(p)} />
                <span className="min-w-0 flex-1 text-base font-bold wrap-break-word">{nameOf(p)}</span>
                <label className="flex shrink-0 items-center gap-1.5 text-lg font-bold">
                  <span aria-hidden="true">रु</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    aria-label={t("Amount {0} paid", [nameOf(p)])}
                    value={multiDrafts[id] || ""}
                    placeholder="0"
                    onChange={(e) => handleMultiAmountChange(id, e.target.value)}
                    className="field w-28! px-2! text-right font-bold!"
                  />
                </label>
              </li>
            );
          })}
        </ul>
      )}

      {payerMode === "multiple" && dirty && !summary.isExact && (
        <Notice tone="warn" className="mt-3" role="status">
          {t("{0} The bill is {1}.", [summary.remaining > 0 ? t("{0} is still missing.", [formatNPR(summary.remaining)]) : t("That is {0} too much.", [formatNPR(Math.abs(summary.remaining))]), formatNPR(summary.total)])}
        </Notice>
      )}
      {payerMode === "multiple" && dirty && (
        <LoadingButton fullWidth className="mt-3" loading={saving} loadingText={t("Saving...")} disabled={!summary.isExact} onClick={() => handleSave()}>
          {t("Save who paid")}
        </LoadingButton>
      )}

      {participants.length > 1 && (
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            if (payerMode === "single") {
              setDirty(true);
              setPayerMode("multiple");
            } else {
              // Nobody is chosen until someone is tapped.
              setDirty(true);
              setSinglePayerId("");
              setPayerMode("single");
            }
          }}
          className="mt-3 min-h-12 text-base font-bold text-leaf-dark underline underline-offset-4"
        >
          {payerMode === "single" ? t("More than one person paid") : t("Only one person paid")}
        </button>
      )}
    </section>
  );
}
