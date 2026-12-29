/**
 * @fileoverview Paying outside BaadFaad, the same for a friend and a restaurant:
 *               choose eSewa, Khalti or a QR code, pay there, come back and tap
 *               "I've paid". A wallet opens in a new tab so this page stays put.
 * @module components/split/PaySteps
 */
import { useState } from "react";
import { FaCheck, FaExternalLinkAlt, FaMoneyBillWave, FaQrcode } from "react-icons/fa";
import toast from "react-hot-toast";
import esewaLogo from "@root-assets/esewa.png";
import khaltiLogo from "@root-assets/khalti.png";
import { Dialog, Notice } from "../common/kit";
import LoadingButton from "../common/LoadingButton";
import MoneyInput from "../common/MoneyInput";
import PayQr, { CopyLine } from "../common/PayQr";
import { t } from "../../utills/i18n";
import { formatNPR } from "../../utills/formatNPR";
import { WALLET_SITES, methodName } from "../../utills/payment";

const option = (on) => `press flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 p-3 text-left ${on ? "border-leaf bg-mint-soft" : "border-line bg-white hover:border-leaf/50"}`;

function OptionText({ title, hint }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block text-base font-bold leading-snug">{title}</span>
      <span className="block text-sm leading-snug text-muted">{hint}</span>
    </span>
  );
}

/**
 * @param {string} title
 * @param {number} amount - What is left to pay.
 * @param {string} [name] - The friend's full name; leave out for a restaurant.
 * @param {object} [profile] - How the friend wants to be paid, with their QR.
 * @param {(payment: {amount: number, method: string}) => Promise<void>} onPaid
 */
export default function PaySteps({ title, amount: due, name, profile, onPaid, onClose }) {
  const [method, setMethod] = useState(null);
  const [typed, setTyped] = useState(null);
  const [saving, setSaving] = useState(false);
  const amount = typed ?? String(due);
  const site = WALLET_SITES[method];

  const save = async () => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) { toast.error(t("Type how much was paid")); return; }
    if (value > due) { toast.error(t("Only {0} is left to pay", [formatNPR(due)])); return; }
    setSaving(true);
    try {
      await onPaid({ amount: value, method });
    } catch (err) {
      toast.error(t(err.response?.data?.message || "Could not save this. Please try again."));
      setSaving(false);
    }
  };

  return (
    <Dialog title={title} onClose={onClose}>
      <div className="space-y-5">
        <CopyLine label={t("Amount")} value={formatNPR(due)} copyAs={String(due)} />

        <div role="group" aria-labelledby="pay-with">
          <h3 id="pay-with" className="mb-3 text-xl">{t("How do you want to pay?")}</h3>
          <div className="grid gap-3">
            {[["ESEWA", esewaLogo], ["KHALTI", khaltiLogo]].map(([id, logo]) => (
              <a key={id} href={WALLET_SITES[id]} target="_blank" rel="noopener noreferrer" onClick={() => setMethod(id)} className={option(method === id)}>
                <img src={logo} alt="" className="h-11 w-11 shrink-0 object-contain" />
                <OptionText title={methodName(id)} hint={t("Opens in a new tab")} />
                {method === id ? <FaCheck className="shrink-0 text-leaf" aria-hidden="true" /> : <FaExternalLinkAlt className="shrink-0 text-leaf" aria-hidden="true" />}
              </a>
            ))}
            {[["QR", FaQrcode, t("Scan a QR code"), name ? t("Use any wallet or bank app") : t("Scan the restaurant's QR with any wallet or bank app")], ["CASH", FaMoneyBillWave, t("Cash"), t("Hand over the money")]].map(([id, Icon, label, hint]) => (
              <button key={id} type="button" aria-pressed={method === id} onClick={() => setMethod(id)} className={option(method === id)}>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-page text-lg text-leaf"><Icon aria-hidden="true" /></span>
                <OptionText title={label} hint={hint} />
                {method === id && <FaCheck className="shrink-0 text-leaf" aria-hidden="true" />}
              </button>
            ))}
          </div>
        </div>

        {method && (
          <section className="space-y-4 border-t border-line pt-5" aria-live="polite">
            {site && (
              <p className="text-base">
                {t("Pay in {0}, then come back here.", [<strong>{methodName(method)}</strong>])}{" "}
                <a href={site} target="_blank" rel="noopener noreferrer" className="font-bold text-leaf-dark underline underline-offset-4">{t("Open {0} again", [methodName(method)])}</a>
              </p>
            )}
            {method === "ESEWA" && <p className="text-sm text-muted">{t("eSewa sends money only from its phone app. On a computer, use the app on your phone.")}</p>}
            {name && method !== "CASH" && (profile
              ? <PayQr profile={profile} name={name} />
              : <Notice>{t("{0} has not added a QR yet. Ask to see theirs, or ask for their number.", [name.split(" ")[0]])}</Notice>)}
            {!name && method === "QR" && <p className="text-base">{t("Open your wallet app, scan the QR on the counter and pay {0}.", [<strong>{formatNPR(due)}</strong>])}</p>}
            {typed !== null && <MoneyInput label={t("Money you paid")} value={typed} onChange={setTyped} required />}
            <LoadingButton fullWidth size="lg" loading={saving} loadingText={t("Saving...")} onClick={save}>{t("I've paid {0}", [formatNPR(amount)])}</LoadingButton>
            <p className="text-center text-sm text-muted">{t("Tap this only after the money has gone. Everyone's balance changes right away.")}</p>
            {name && typed === null && (
              <button type="button" onClick={() => setTyped(String(due))} className="min-h-12 w-full text-base font-bold text-leaf-dark underline underline-offset-4">{t("I paid only part of it")}</button>
            )}
          </section>
        )}
      </div>
    </Dialog>
  );
}
