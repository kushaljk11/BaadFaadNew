/**
 * @fileoverview Send a ready-made message through the chat app people really use.
 * @module components/common/ShareButtons
 */
import { useState } from "react";
import { FaCheck, FaCopy, FaShareAlt, FaViber, FaWhatsapp } from "react-icons/fa";
import toast from "react-hot-toast";
import { t } from "../../utills/i18n";

const button = "press flex min-h-13 items-center justify-center gap-2.5 rounded-2xl border-2 border-line bg-white px-3 text-base font-bold hover:border-leaf";

export default function ShareButtons({ text, url = "" }) {
  const [copied, setCopied] = useState(false);
  const message = url ? `${text}\n${url}` : text;
  const encoded = encodeURIComponent(message);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error(t("Could not copy. Please select the text and copy it."));
    }
  };

  return (
    <div className="space-y-4">
      <p className="rounded-2xl bg-page p-4 text-base whitespace-pre-line wrap-anywhere">{message}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <a href={`https://wa.me/?text=${encoded}`} target="_blank" rel="noopener noreferrer" className={button}>
          <FaWhatsapp className="text-2xl text-leaf" aria-hidden="true" />WhatsApp
        </a>
        <a href={`viber://forward?text=${encoded}`} className={button}>
          <FaViber className="text-2xl text-[#7360f2]" aria-hidden="true" />Viber
        </a>
        {typeof navigator.share === "function" && (
          <button type="button" className={button} onClick={() => navigator.share({ text: message }).catch(() => {})}>
            <FaShareAlt className="text-leaf" aria-hidden="true" />{t("Messenger and more")}
          </button>
        )}
        <button type="button" className={button} onClick={copy}>
          {copied ? <FaCheck className="text-leaf" aria-hidden="true" /> : <FaCopy className="text-leaf" aria-hidden="true" />}
          <span aria-live="polite">{copied ? t("Copied") : t("Copy the message")}</span>
        </button>
      </div>
    </div>
  );
}
