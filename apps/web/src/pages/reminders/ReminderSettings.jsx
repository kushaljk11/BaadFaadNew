/**
 * @fileoverview How I like to send reminders, and which ones I am willing to get.
 *               Every change is saved at once.
 * @module pages/reminders/ReminderSettings
 */
import { useCallback, useEffect, useState } from "react";
import { FaBell, FaEnvelope, FaMoon, FaSyncAlt } from "react-icons/fa";
import toast from "react-hot-toast";
import api from "../../config/config";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import Switch from "../../components/layout/Dashboard/Switch";
import { ErrorBanner, SkeletonCard } from "../../components/common/primitives";
import { PageTitle } from "../../components/common/kit";
import PushSwitch from "../../components/reminder/PushSwitch";
import { PersonalityPicker } from "../../components/reminder/ReminderParts";
import { t } from "../../utills/i18n";
import { fillMessage, language } from "../../utills/reminders";

const GAPS = [[6, "Every 6 hours"], [24, "Once a day"], [72, "Every 3 days"], [168, "Once a week"]];
const toTime = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const toMinutes = (time) => { const [hours, minutes] = time.split(":").map(Number); return hours * 60 + minutes; };
const row = "flex min-h-14 w-full items-center gap-4 py-2 text-base font-bold";

export default function ReminderSettings() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try { setData((await api.get("/reminders/options")).data.data); setFailed(false); } catch { setFailed(true); }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
    load();
  }, [load]);

  if (!data) return <DashboardShell backTo="/reminders">{failed ? <ErrorBanner message={t("We could not load your settings. Check your internet and try again.")} onRetry={load} /> : <><SkeletonCard lines={4} /><SkeletonCard lines={4} /></>}</DashboardShell>;

  const { templates, preferences: my } = data;
  const save = async (change) => {
    setData((old) => ({ ...old, preferences: { ...old.preferences, ...change } }));
    try { await api.put("/reminders/preferences", change); } catch (err) {
      toast.error(t(err.response?.data?.message || "Could not save this. Please try again."));
      load();
    }
  };
  const quiet = my.quietStart !== null;
  // Quiet hours are read on the clock of the phone they were set on.
  const saveQuiet = (quietStart, quietEnd) => save({ quietStart, quietEnd, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kathmandu" });
  const example = (template) => fillMessage(template[language()], { name: t("Friend"), amount: 500, group: t("our group"), sender: "" });

  return (
    <DashboardShell backTo="/reminders">
      <PageTitle title={t("Reminder settings")}>{t("Changes are saved right away.")}</PageTitle>
      <section className="card space-y-5">
        <h2 className="text-2xl">{t("When I remind friends")}</h2>
        <div>
          <p id="style" className="mb-2 text-base font-bold">{t("My style")}</p>
          <PersonalityPicker value={my.personality} onChange={(personality) => save({ personality, defaultTemplateId: null })} labelledBy="style" />
        </div>
        <div>
          <label htmlFor="usual" className="mb-1.5 block text-base font-bold">{t("My usual message")}</label>
          <select id="usual" className="field" value={my.defaultTemplateId || ""} onChange={(e) => save({ defaultTemplateId: e.target.value || null })}>
            <option value="">{t("Pick one that fits my style")}</option>
            {templates.filter((one) => one.personality === my.personality || one.id === my.defaultTemplateId).map((one) => <option key={one.id} value={one.id}>{example(one)}</option>)}
          </select>
          <p className="mt-1 text-sm text-muted">{t("Used for quick and automatic reminders.")}</p>
        </div>
      </section>
      <section className="card">
        <h2 className="mb-2 text-2xl">{t("When friends remind me")}</h2>
        <Switch icon={FaBell} label={t("Get reminders in the app")} on={my.notificationsEnabled} onClick={() => save({ notificationsEnabled: !my.notificationsEnabled })} className={row} />
        {my.notificationsEnabled && (
          <>
            <PushSwitch className={row} />
            <Switch icon={FaEnvelope} label={t("Also by email")} on={my.emailEnabled} onClick={() => save({ emailEnabled: !my.emailEnabled })} className={row} />
            <Switch icon={FaSyncAlt} label={t("Automatic ones too")} on={my.acceptAutomatic} onClick={() => save({ acceptAutomatic: !my.acceptAutomatic })} className={row} />
            <Switch icon={FaMoon} label={t("Quiet hours")} on={quiet} onClick={() => (quiet ? saveQuiet(null, null) : saveQuiet(22 * 60, 7 * 60))} className={row} />
            {quiet && (
              <div className="mb-3 grid grid-cols-2 gap-3">
                <label className="text-base font-bold">{t("From")}<input type="time" className="field mt-1" value={toTime(my.quietStart)} onChange={(e) => e.target.value && saveQuiet(toMinutes(e.target.value), my.quietEnd)} /></label>
                <label className="text-base font-bold">{t("Until")}<input type="time" className="field mt-1" value={toTime(my.quietEnd)} onChange={(e) => e.target.value && saveQuiet(my.quietStart, toMinutes(e.target.value))} /></label>
                <p className="col-span-2 text-sm text-muted">{t("Reminders wait until the quiet hours are over.")}</p>
              </div>
            )}
            <label htmlFor="gap" className="mb-1.5 mt-2 block text-base font-bold">{t("One friend may remind me at most")}</label>
            <select id="gap" className="field" value={my.minGapHours} onChange={(e) => save({ minGapHours: Number(e.target.value) })}>
              {GAPS.map(([hours, label]) => <option key={hours} value={hours}>{t(label)}</option>)}
            </select>
          </>
        )}
      </section>
    </DashboardShell>
  );
}
