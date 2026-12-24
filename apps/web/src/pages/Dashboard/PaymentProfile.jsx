/**
 * @fileoverview How friends pay me back: a wallet or bank number and its QR.
 *               The picture stays on this device; only the text in the QR is sent.
 * @module pages/Dashboard/PaymentProfile
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { FaImage } from "react-icons/fa";
import toast from "react-hot-toast";
import api from "../../config/config";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import { ErrorBanner, SkeletonCard } from "../../components/common/primitives";
import { ActionBar, Notice, PageTitle } from "../../components/common/kit";
import LoadingButton from "../../components/common/LoadingButton";
import PayQr from "../../components/common/PayQr";
import { useAuth } from "../../context/authState";
import { t } from "../../utills/i18n";
import { methodName } from "../../utills/payment";
import { readQrPicture } from "../../utills/qr";

const METHODS = ["ESEWA", "KHALTI", "BANK"];

export default function PaymentProfile() {
  const { user } = useAuth();
  const myName = user?.name || "";
  const fileRef = useRef(null);
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/payment-profile");
      setSaved(Boolean(data.data));
      setForm(data.data || { method: "ESEWA", accountName: myName, accountId: "", qrText: "" });
    } catch { setFailed(true); }
  }, [myName]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
    load();
  }, [load]);

  const change = (part) => { setError(""); setForm((old) => ({ ...old, ...part })); };

  const pick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setReading(true);
    try {
      const text = await readQrPicture(file);
      if (!text) setError(t("We could not find a QR code in that picture."));
      else if (text.length > 1500) setError(t("This QR is too big for us. Please type your number instead."));
      else { change({ qrText: text }); toast.success(t("Found the QR code")); }
    } catch { setError(t("We could not read that picture. Try a clearer one.")); }
    setReading(false);
  };

  const save = async () => {
    if (!form.accountId.trim() && !form.qrText) { setError(t("Add your number or your QR first")); return; }
    setSaving("save");
    try {
      await api.put("/payment-profile", form);
      setSaved(true);
      toast.success(t("Saved. Friends who owe you will see it."));
    } catch (err) { setError(t(err.response?.data?.message || "Could not save this. Please try again.")); }
    setSaving("");
  };

  const remove = async () => {
    setSaving("remove");
    try {
      await api.delete("/payment-profile");
      setSaved(false);
      setForm((old) => ({ ...old, accountId: "", qrText: "" }));
      toast.success(t("Removed"));
    } catch { toast.error(t("Could not save this. Please try again.")); }
    setSaving("");
  };

  if (!form) {
    return (
      <DashboardShell backTo="/dashboard">
        {failed ? <ErrorBanner message={t("We could not load this. Check your internet and try again.")} onRetry={() => { setFailed(false); load(); }} /> : <SkeletonCard lines={5} />}
      </DashboardShell>
    );
  }

  const bank = form.method === "BANK";
  return (
    <DashboardShell backTo="/dashboard" hideBottomNav>
      <PageTitle title={t("How friends pay me")}>{t("People who owe you see this when they tap “Pay now”. Nobody else does.")}</PageTitle>

      <section className="card space-y-5">
        <div>
          <p id="method" className="mb-1.5 text-base font-bold">{t("Where do you want the money?")}</p>
          <div className="grid grid-cols-3 gap-2" role="group" aria-labelledby="method">
            {METHODS.map((method) => (
              <button key={method} type="button" aria-pressed={form.method === method} onClick={() => change({ method })} className={`min-h-12 rounded-xl border-2 px-2 text-base ${form.method === method ? "border-leaf bg-mint-soft font-bold" : "border-line font-medium"}`}>
                {methodName(method)}
              </button>
            ))}
          </div>
        </div>
        <label className="block text-base font-bold">
          {t("Name on the account")}
          <input type="text" maxLength={100} autoComplete="name" value={form.accountName} onChange={(e) => change({ accountName: e.target.value })} className="field mt-1.5" />
        </label>
        <label className="block text-base font-bold">
          {bank ? t("Bank and account number") : t("{0} number", [methodName(form.method)])}
          <input type="text" inputMode={bank ? "text" : "tel"} maxLength={60} autoComplete="off" value={form.accountId} onChange={(e) => change({ accountId: e.target.value })} className="field mt-1.5" />
        </label>
        <p className="text-base text-muted">{t("Never type a password, PIN or OTP here. Friends only need your number or QR.")}</p>
      </section>

      <section className="card">
        <h2 className="text-xl">{t("Your QR code")}</h2>
        <p className="mb-4 text-base text-muted">{t("In your wallet or bank app, open your QR, take a screenshot, and choose it here.")}</p>
        {form.qrText && <PayQr profile={{ method: form.method, qrText: form.qrText }} name={form.accountName || myName} />}
        <input ref={fileRef} id="payQrFile" type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label={t("Picture of your QR code")} onChange={pick} />
        <div className="mt-3 grid gap-2">
          <LoadingButton fullWidth variant="outline" loading={reading} loadingText={t("Reading the picture...")} icon={<FaImage aria-hidden="true" />} onClick={() => fileRef.current?.click()}>
            {form.qrText ? t("Choose another picture") : t("Choose the picture")}
          </LoadingButton>
          {form.qrText && <LoadingButton fullWidth variant="ghost" onClick={() => change({ qrText: "" })}>{t("Take the QR away")}</LoadingButton>}
        </div>
      </section>

      {error && <Notice tone="bad" role="alert">{error}</Notice>}
      {saved && <LoadingButton fullWidth variant="ghost" loading={saving === "remove"} onClick={remove}>{t("Remove all of this from BaadFaad")}</LoadingButton>}

      <ActionBar>
        <LoadingButton fullWidth size="lg" loading={saving === "save"} loadingText={t("Saving...")} onClick={save}>{t("Save")}</LoadingButton>
      </ActionBar>
    </DashboardShell>
  );
}
