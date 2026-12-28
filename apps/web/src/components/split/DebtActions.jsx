/**
 * @fileoverview The buttons under one "who pays who" row: pay, say it was paid,
 *               and answer someone who says they paid.
 * @module components/split/DebtActions
 */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { FaBell } from "react-icons/fa";
import toast from "react-hot-toast";
import api from "../../config/config";
import LoadingButton from "../common/LoadingButton";
import { t } from "../../utills/i18n";
import { formatNPR } from "../../utills/formatNPR";
import { firstName, methodName } from "../../utills/payment";

async function answerClaim({ groupId, claimId, decision }) {
  try {
    await api.post(`/groups/${groupId}/claims/${claimId}/${decision}`);
    toast.success(t({ confirm: "Payment saved", reject: "We told them it has not arrived", cancel: "Taken back" }[decision]));
  } catch (err) {
    toast.error(t(err.response?.data?.message || "Could not save this. Please try again."));
  }
}

export function ClaimAnswer({ groupId, claimId, onDone }) {
  const [busy, setBusy] = useState("");
  const answer = async (decision) => {
    setBusy(decision);
    await answerClaim({ groupId, claimId, decision });
    setBusy("");
    // Refresh even after a refusal: someone else may have answered already.
    onDone();
  };
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <LoadingButton fullWidth loading={busy === "confirm"} disabled={Boolean(busy)} loadingText={t("Saving...")} onClick={() => answer("confirm")}>{t("Yes, it arrived")}</LoadingButton>
      <LoadingButton fullWidth variant="outline" loading={busy === "reject"} disabled={Boolean(busy)} loadingText={t("Saving...")} onClick={() => answer("reject")}>{t("No, not yet")}</LoadingButton>
    </div>
  );
}

export default function DebtActions({ groupId, debt, pays, gets, canRemind, onPay, onReceived, onDone }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const { claim } = debt;
  const pending = claim?.status === "PENDING";
  const payer = firstName(debt.fromName);
  const receiver = firstName(debt.toName);

  if (pending && debt.canRecord) {
    return (
      <div className="w-full">
        <p className="mb-3 text-base">
          {t("{0} says they paid {1} ({2}). Did it arrive?", [<strong>{payer}</strong>, formatNPR(claim.amount), methodName(claim.method)])}
          {claim.note && <span className="block text-sm text-muted wrap-anywhere">{claim.note}</span>}
        </p>
        <ClaimAnswer groupId={groupId} claimId={claim.id} onDone={onDone} />
      </div>
    );
  }
  if (pending && pays) {
    return (
      <div className="w-full">
        <p className="text-base">{t("You said you paid {0}. Waiting for {1} to say it arrived.", [formatNPR(claim.amount), <strong>{receiver}</strong>])}</p>
        <LoadingButton
          className="mt-2" variant="outline" loading={busy}
          onClick={async () => { setBusy(true); await answerClaim({ groupId, claimId: claim.id, decision: "cancel" }); setBusy(false); onDone(); }}
        >
          {t("I did not pay yet")}
        </LoadingButton>
      </div>
    );
  }
  if (!pays && !debt.canRecord && (pending || !canRemind)) return pending ? <p className="text-base text-muted">{t("Waiting for {0} to say it arrived.", [receiver])}</p> : null;
  return (
    <div className="w-full">
      {pays && claim?.status === "REJECTED" && <p className="mb-3 text-base font-bold text-chilli">{t("{0} says your {1} has not arrived. Please check together.", [receiver, formatNPR(claim.amount)])}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        {pays && <LoadingButton fullWidth onClick={onPay}>{t("Pay now")}</LoadingButton>}
        {debt.canRecord && (
          <LoadingButton fullWidth variant={pays ? "outline" : "primary"} onClick={onReceived}>{gets ? t("I got the money") : t("Mark as paid")}</LoadingButton>
        )}
        {canRemind && (
          <LoadingButton fullWidth variant="outline" icon={<FaBell aria-hidden="true" />} aria-label={t("Remind {0}", [debt.fromName])} onClick={() => navigate(`/group/${groupId}/remind/${debt.from}`)}>{t("Remind")}</LoadingButton>
        )}
      </div>
    </div>
  );
}
