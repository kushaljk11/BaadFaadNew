/**
 * @fileoverview Turn notifications on this device on or off, in settings and as
 *               an offer above the inbox.
 * @module components/reminder/PushSwitch
 */
import { useEffect, useState } from "react";
import { FaMobileAlt } from "react-icons/fa";
import toast from "react-hot-toast";
import LoadingButton from "../common/LoadingButton";
import Switch from "../layout/Dashboard/Switch";
import { t } from "../../utills/i18n";
import { pushState, turnOffPush, turnOnPush } from "../../utills/push";

function usePush() {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { pushState().then(setState, () => setState("unsupported")); }, []);
  const change = async (on) => {
    setBusy(true);
    try {
      if (on) {
        const now = await turnOnPush();
        setState(now);
        if (now === "on") toast.success(t("Notifications are on"));
      } else { await turnOffPush(); setState("off"); }
    } catch { toast.error(t("Notifications could not be changed. Please try again.")); }
    setBusy(false);
  };
  return { state, busy, change };
}

export default function PushSwitch({ className }) {
  const { state, busy, change } = usePush();
  if (!state) return null;
  const why = state === "blocked" ? t("Notifications are blocked. Allow them for BaadFaad in your browser settings.")
    : state === "unsupported" ? t("This browser can not show notifications. On an iPhone, add BaadFaad to the home screen first.") : "";
  if (why) return <p className="flex items-start gap-4 py-3 text-base text-muted"><FaMobileAlt className="mt-1 shrink-0 text-lg text-leaf" aria-hidden="true" /><span>{why}</span></p>;
  return <Switch icon={FaMobileAlt} label={t("Notifications on this device")} on={state === "on"} onClick={() => !busy && change(state !== "on")} className={className} />;
}

/** Shown only where it can be turned on with one tap. */
export function PushOffer() {
  const { state, busy, change } = usePush();
  if (state !== "off") return null;
  return (
    <section className="card flex flex-col gap-3 sm:flex-row sm:items-center" aria-label={t("Notifications on this device")}>
      <p className="min-w-0 flex-1 text-base"><strong className="block">{t("Get told right away")}</strong>{t("We show new reminders on this device, even when BaadFaad is closed.")}</p>
      <LoadingButton loading={busy} onClick={() => change(true)}>{t("Turn on")}</LoadingButton>
    </section>
  );
}
