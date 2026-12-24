/**
 * @fileoverview Someone's payment QR, drawn again from the text inside it, with
 *               their number. Most people open this on the phone they pay with, so
 *               the picture can be saved and opened from the wallet app.
 * @module components/common/PayQr
 */
import { useEffect, useState } from "react";
import { FaCopy, FaDownload } from "react-icons/fa";
import QRCode from "qrcode";
import toast from "react-hot-toast";
import { t } from "../../utills/i18n";
import { methodName } from "../../utills/payment";

const link = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-base font-bold text-leaf-dark underline underline-offset-4";

export function CopyLine({ label, value, copyAs = value }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(copyAs);
      toast.success(t("Copied"));
    } catch { toast.error(t("Could not copy. Please select the text and copy it.")); }
  };
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-page py-1 pl-4 pr-1">
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-muted">{label}</span>
        <span className="block text-lg font-bold wrap-anywhere">{value}</span>
      </span>
      <button type="button" onClick={copy} aria-label={t("Copy {0}", [label])} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-xl text-leaf">
        <FaCopy aria-hidden="true" />
      </button>
    </div>
  );
}

export default function PayQr({ profile, name }) {
  const [picture, setPicture] = useState(null);
  useEffect(() => {
    let current = true;
    if (!profile.qrText) return undefined;
    QRCode.toDataURL(profile.qrText, { errorCorrectionLevel: "M", margin: 3, width: 600 })
      .then((url) => { if (current) setPicture(url); })
      .catch(() => { if (current) setPicture(null); });
    return () => { current = false; };
  }, [profile.qrText]);

  return (
    <div className="space-y-3">
      {profile.qrText && picture && (
        <div className="text-center">
          <div className="mx-auto w-full max-w-60 rounded-3xl bg-marigold p-3">
            <img src={picture} alt={t("{0} QR code of {1}", [methodName(profile.method), name])} className="aspect-square w-full rounded-2xl bg-white" />
          </div>
          <a href={picture} download={`${methodName(profile.method)}-QR.png`} className={link}>
            <FaDownload aria-hidden="true" />{t("Save this QR")}
          </a>
        </div>
      )}
      {profile.accountName && <CopyLine label={t("Name on the account")} value={profile.accountName} />}
      {profile.accountId && <CopyLine label={profile.method === "BANK" ? t("Bank account number") : t("{0} number", [methodName(profile.method)])} value={profile.accountId} />}
    </div>
  );
}
