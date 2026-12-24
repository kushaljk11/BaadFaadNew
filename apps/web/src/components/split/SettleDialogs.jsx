/**
 * @fileoverview The two sides of paying someone back:
 *               the one who owes says "I paid", the one who is owed says "I got it".
 * @module components/split/SettleDialogs
 */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import api from "../../config/config";
import { Dialog, Notice } from "../common/kit";
import LoadingButton from "../common/LoadingButton";
import MoneyInput from "../common/MoneyInput";
import PayQr, { CopyLine } from "../common/PayQr";
import { t } from "../../utills/i18n";
import { formatNPR } from "../../utills/formatNPR";
import { PAY_METHODS, firstName, methodName } from "../../utills/payment";
import { buildPath } from "../../utills/helper";

/** Amount, how, and a note; shared by both sides. */
function PaymentForm({ debt, method: startMethod, label, confirm, onSave }) {
  const [amount, setAmount] = useState(String(debt.amount));
  const [method, setMethod] = useState(startMethod);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) { toast.error(t("Type how much was paid")); return; }
    if (value > debt.amount) { toast.error(t("Only {0} is left to pay", [formatNPR(debt.amount)])); return; }
    setSaving(true);
    try {
      await onSave({ amount: value, method, note: note.trim() });
    } catch (err) {
      toast.error(t(err.response?.data?.message || "Could not save this. Please try again."));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <MoneyInput label={label} value={amount} onChange={setAmount} helperText={t("Change this if only part of it was paid.")} required />
      <div>
        <p id="how-paid" className="mb-1.5 text-base font-bold">{t("How was it paid?")}</p>
        <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="how-paid">
          {PAY_METHODS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={method === value}
              onClick={() => setMethod(value)}
              className={`min-h-12 rounded-xl border-2 px-3 text-base ${method === value ? "border-leaf bg-mint-soft font-bold" : "border-line font-medium"}`}
            >
              {methodName(value)}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label htmlFor="payNote" className="mb-1.5 block text-base font-bold">{t("Note (you can skip this)")}</label>
        <input id="payNote" type="text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} className="field" />
      </div>
      <LoadingButton type="submit" fullWidth size="lg" loading={saving} loadingText={t("Saving...")}>{confirm(formatNPR(amount))}</LoadingButton>
    </form>
  );
}

/** For the person who owes. Nothing counts as paid until the other side agrees. */
export function PayDialog({ groupId, debt, onClose, onSaved }) {
  const navigate = useNavigate();
  const name = firstName(debt.toName);
  const save = async (payment) => {
    await api.post(`/groups/${groupId}/claims`, { to: debt.to, ...payment });
    toast.success(t("We told {0}. They will say when it arrives.", [name]));
    onSaved();
  };
  return (
    <Dialog title={t("Pay {0}", [name])} onClose={onClose}>
      <div className="space-y-5">
        <CopyLine label={t("Amount")} value={formatNPR(debt.amount)} copyAs={String(debt.amount)} />
        {debt.payTo ? (
          <PayQr profile={debt.payTo} name={debt.toName} />
        ) : (
          <Notice>{t("{0} has not added a QR yet. Ask for one, or pay in cash.", [name])}</Notice>
        )}
        <div className="border-t border-line pt-5">
          <h3 className="mb-3 text-xl">{t("Paid? Tell {0}", [name])}</h3>
          <PaymentForm debt={debt} method={debt.payTo?.method || "CASH"} label={t("Money you paid")} confirm={(sum) => t("I paid {0}", [sum])} onSave={save} />
        </div>
        {debt.checkoutSplitId && (
          <button
            type="button"
            className="min-h-12 w-full text-base font-bold text-leaf-dark underline underline-offset-4"
            onClick={() => navigate(buildPath("/payment", { amount: debt.amount, gateway: "esewa", splitId: debt.checkoutSplitId, groupId }))}
          >
            {t("Pay through BaadFaad with eSewa or Khalti")}
          </button>
        )}
      </div>
    </Dialog>
  );
}

/** For the person who got the money, or the group's owner. */
export function ReceivedDialog({ groupId, debt, onClose, onSaved }) {
  const save = async (payment) => {
    await api.post(`/groups/${groupId}/payments`, { from: debt.from, to: debt.to, ...payment });
    toast.success(t("Payment saved"));
    onSaved();
  };
  return (
    <Dialog title={t("How much was paid?")} onClose={onClose}>
      <p className="mb-5 text-base">
        {t("{0} owes {1} {2}.", [<strong>{debt.fromName}</strong>, <strong>{debt.toName}</strong>, formatNPR(debt.amount)])}
      </p>
      <PaymentForm debt={debt} method="CASH" label={t("Money received")} confirm={(sum) => t("Yes, {0} was paid", [sum])} onSave={save} />
    </Dialog>
  );
}
