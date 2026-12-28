/**
 * @fileoverview Remind people who still have to pay: by chat, which always
 *               works, or by email. The owner can set the email of friends who
 *               were added by name.
 * @module pages/group/Nudge
 */
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FaBolt, FaCheckCircle, FaChevronDown, FaHistory, FaPaperPlane, FaPen, FaShareAlt } from "react-icons/fa";
import toast from "react-hot-toast";
import api from "../../config/config";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import { ErrorBanner, SkeletonCard } from "../../components/common/primitives";
import { Dialog, Face, PageTitle, Progress } from "../../components/common/kit";
import LoadingButton from "../../components/common/LoadingButton";
import ShareButtons from "../../components/common/ShareButtons";
import { Pill } from "../../components/reminder/ReminderParts";
import useGroupBalance from "../../hooks/useGroupBalance";
import { useAuth } from "../../context/authState";
import { formatNPR } from "../../utills/formatNPR";
import { t } from "../../utills/i18n";
import { firstName, reminderText } from "../../utills/payment";
import { language, sentText, whenText } from "../../utills/reminders";
import { isEmail } from "../../utills/email";

const AUTO = [[null, "Off"], [1, "After 1 day"], [3, "After 3 days"], [7, "After 7 days"]];

/** Remind whoever owes me by itself, until they pay. */
function AutoReminders({ groupId, days, onSaved }) {
  const [busy, setBusy] = useState(false);
  const choose = async (everyDays) => {
    setBusy(true);
    try {
      await api.put(`/reminders/groups/${groupId}/auto`, { everyDays, language: language() });
      toast.success(everyDays ? t("Automatic reminders are on") : t("Automatic reminders are off"));
      await onSaved();
    } catch (err) { toast.error(t(err.response?.data?.message || "Could not save this. Please try again.")); }
    setBusy(false);
  };
  return (
    <section className="card" aria-labelledby="auto">
      <h2 id="auto" className="text-xl">{t("Remind them automatically")}</h2>
      <p className="mb-3 text-base text-muted">{t("Only friends who owe you. We wait until they have read the last one, and stop when they pay.")}</p>
      <div role="group" aria-labelledby="auto" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {AUTO.map(([value, label]) => <Pill key={label} selected={days === value} disabled={busy} onClick={() => choose(value)}>{t(label)}</Pill>)}
      </div>
    </section>
  );
}

/** What happened with the last or next reminder to one person. */
function ReminderNote({ info }) {
  const { last, planned } = info;
  if (!last && !planned) return null;
  return (
    <p className="mt-3 text-sm text-muted">
      {planned ? t("Next reminder goes out {0}.", [whenText(planned.scheduledAt)]) : last.readAt ? t("Reminded {0}. They have read it.", [whenText(last.sentAt)]) : t("Reminded {0}. Not read yet.", [whenText(last.sentAt)])}
      {last?.reaction && !planned && ` ${last.reaction}`}
    </p>
  );
}

/** One field for the address of a friend who has no account. */
function EmailForm({ person, onSave, onCancel }) {
  const [value, setValue] = useState(person.email);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const fieldId = `email-${person.id}`;

  const submit = async (event) => {
    event.preventDefault();
    const email = value.trim().toLowerCase();
    if (!isEmail(email)) { setError(t("This email does not look right. Please check it.")); return; }
    setSaving(true);
    const problem = await onSave(person, email);
    if (problem) setError(problem);
    setSaving(false);
  };

  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor={fieldId} className="block text-base font-bold">{t("Email of {0}", [person.name])}</label>
      <input
        id={fieldId}
        type="email"
        maxLength={320}
        autoComplete="off"
        autoCapitalize="none"
        className="field mt-1"
        value={value}
        onChange={(e) => { setValue(e.target.value); setError(""); }}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${fieldId}-error` : undefined}
      />
      {error && <p id={`${fieldId}-error`} role="alert" className="mt-2 text-base font-bold text-chilli">{error}</p>}
      <div className="mt-3 flex gap-3">
        <LoadingButton type="submit" fullWidth variant="outline" loading={saving} loadingText={t("Saving...")}>{t("Save email")}</LoadingButton>
        <button type="button" onClick={onCancel} className="min-h-12 px-3 text-base font-bold text-leaf">{t("Cancel")}</button>
      </div>
    </form>
  );
}

export default function Nudge() {
  const { groupId } = useParams();
  const { user } = useAuth();
  const me = String(user?._id || user?.id || "");
  const { balance, state, refresh } = useGroupBalance(groupId);
  const [sent, setSent] = useState(() => new Set());
  const [sending, setSending] = useState(null);
  const [sendingAll, setSendingAll] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [sharing, setSharing] = useState(null);
  const [reminders, setReminders] = useState(null);
  const navigate = useNavigate();
  // Without this the page still shares and emails, as it did before.
  const loadReminders = useCallback(() => api.get(`/reminders/groups/${groupId}`).then((res) => setReminders(res.data.data)).catch(() => {}), [groupId]);
  useEffect(() => { loadReminders(); }, [loadReminders]);
  const backTo = `/group/${groupId}/settlement`;

  if (state !== "ready") {
    return (
      <DashboardShell backTo={backTo}>
        {state === "loading" ? <><SkeletonCard lines={3} /><SkeletonCard lines={5} /></> : <ErrorBanner message={t("We could not load this group. Check your internet and try again.")} onRetry={refresh} />}
      </DashboardShell>
    );
  }

  const { group, people, debts, totals } = balance;
  // The owner may remind anyone; others only the people who owe them.
  const mine = debts.filter((debt) => debt.from !== me && (group.isOwner || debt.to === me));
  const waiting = people
    .map((person) => ({ ...person, owes: mine.filter((debt) => debt.from === person.id) }))
    .filter((person) => person.owes.length)
    .map((person) => ({ ...person, due: person.owes.reduce((sum, debt) => sum + debt.amount, 0) }));
  const all = totals.paid + totals.left;
  const canEmail = waiting.filter((person) => person.canEmail && !sent.has(person.id));

  /** Returns what went wrong, or "" when the address was saved. */
  const saveEmail = async (person, email) => {
    try {
      await api.put(`/splits/${person.emailRow.splitId}/people/${person.emailRow.splitParticipantId}/email`, { email });
      await refresh();
      setEditingId(null);
      toast.success(t("Email saved for {0}", [person.name]));
      return "";
    } catch (err) {
      return t(err?.response?.data?.message || "We could not save this email. Please try again.");
    }
  };

  /** Returns what went wrong, or "" when the reminder was sent. */
  const send = async (person) => {
    setSending(person.id);
    try {
      const { data } = await api.post("/nudge/send", { groupId, personId: person.id }, { timeout: 60000 });
      if (data?.delivered === false) return t(data.message || "Could not send the reminder.");
      setSent((old) => new Set(old).add(person.id));
      return "";
    } catch (err) {
      if (err?.code === "ECONNABORTED") return t("That took too long. Try {0} again in a moment.", [person.name]);
      return t(err?.response?.data?.message || "Could not send the reminder.");
    } finally { setSending(null); }
  };

  const quickRemind = async (person) => {
    setSending(person.id);
    try {
      const { data } = await api.post("/reminders", { groupId, personId: person.id, quick: true, language: language() });
      toast.success(data.data.status === "SENT" ? sentText(person.name, data.data.emailed) : t("It is quiet time for {0}. They get it at {1}.", [firstName(person.name), whenText(data.data.scheduledAt)]));
    } catch (err) { toast.error(t(err.response?.data?.message || "Could not send the reminder.")); }
    await loadReminders();
    setSending(null);
  };

  const sendOne = async (person) => {
    const problem = await send(person);
    if (problem) toast.error(problem); else toast.success(t("Reminder sent to {0}", [person.name]));
  };

  const sendAll = async () => {
    setSendingAll(true);
    const failed = [];
    for (const person of canEmail) if (await send(person)) failed.push(person.name);
    setSendingAll(false);
    if (failed.length < canEmail.length) toast.success(t("Reminders sent"));
    if (failed.length) toast.error(t("Could not remind {0}", [failed.join(", ")]));
  };

  const messageFor = (person) => ({
    text: reminderText({
      name: person.name, amount: person.due, about: group.name,
      sender: [...new Set(person.owes.map((debt) => debt.toName))].join(", "),
    }),
    // The page needs an account in this group, so a link would only turn others away.
    url: person.hasAccount && person.isMember ? `${window.location.origin}${backTo}` : "",
  });

  return (
    <DashboardShell backTo={backTo}>
      <PageTitle title={t("Remind people to pay")}>{t("Send a kind message here, in the app you both use, or by email.")}</PageTitle>
      <Link to="/reminders?box=sent" className="flex min-h-12 items-center gap-2 text-base font-bold text-leaf"><FaHistory aria-hidden="true" />{t("Reminders you sent")}</Link>

      <section className="card" aria-label={t("Progress")}>
        <p className="text-base">{t("{0} of {1} is paid back", [<strong>{formatNPR(totals.paid)}</strong>, formatNPR(all)])}</p>
        <div className="mt-3"><Progress value={all > 0 ? Math.round((totals.paid / all) * 100) : 100} label={t("Paid back so far")} /></div>
      </section>

      <section aria-labelledby="waiting">
        <h2 id="waiting" className="mb-3 text-2xl">{t("Still to pay")}</h2>
        {waiting.length === 0 ? (
          <div className="rounded-3xl bg-leaf p-6 text-center text-white">
            <FaCheckCircle className="mx-auto text-5xl" aria-hidden="true" />
            <p className="mt-2 font-display text-2xl font-bold">{debts.length ? t("Nobody owes you anything") : t("Everyone has paid")}</p>
          </div>
        ) : (
          <ul className="space-y-3">
            {waiting.map((person) => {
              const info = reminders?.people.find((row) => row.id === person.id);
              const inApp = info && info.blocked !== "NO_ACCOUNT";
              const others = (
                <div className="mt-3 space-y-2">
                  <LoadingButton fullWidth icon={<FaShareAlt aria-hidden="true" />} aria-label={t("Remind {0} in a chat", [person.name])} onClick={() => setSharing(person)}>
                    {t("Remind in WhatsApp, Viber…")}
                  </LoadingButton>
                  {editingId === person.id ? (
                    <EmailForm person={person} onSave={saveEmail} onCancel={() => setEditingId(null)} />
                  ) : sent.has(person.id) ? (
                    <p className="flex min-h-12 items-center justify-center gap-2 text-base font-bold text-leaf-dark"><FaCheckCircle aria-hidden="true" />{t("Reminder sent")}</p>
                  ) : person.canEmail ? (
                    <LoadingButton fullWidth variant="outline" loading={sending === person.id} loadingText={t("Sending...")} disabled={sendingAll} aria-label={t("Email a reminder to {0}", [person.name])} icon={<FaPaperPlane aria-hidden="true" />} onClick={() => sendOne(person)}>
                      {t("Send an email")}
                    </LoadingButton>
                  ) : null}
                  {editingId !== person.id && person.emailRow && (
                    <button type="button" onClick={() => setEditingId(person.id)} aria-label={person.email ? t("Change the email of {0}", [person.name]) : t("Add the email of {0}", [person.name])} className="min-h-12 w-full text-base font-bold text-leaf">
                      {person.email ? t("Change email") : t("Add an email")}
                    </button>
                  )}
                </div>
              );
              return (
              <li key={person.id} className="card">
                <div className="flex items-center gap-3">
                  <Face name={person.name} />
                  <p className="min-w-0 flex-1 text-lg font-bold leading-snug wrap-anywhere">
                    {person.name}
                    {person.email && <span className="block text-sm font-medium text-muted">{person.email}</span>}
                  </p>
                  <p className="shrink-0 font-display text-xl font-bold text-chilli">{formatNPR(person.due)}</p>
                </div>
                {info && <ReminderNote info={info} />}
                {info && (
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <LoadingButton fullWidth variant={inApp ? "primary" : "outline"} icon={<FaPen aria-hidden="true" />} aria-label={t("Write a reminder to {0}", [person.name])} onClick={() => navigate(`/group/${groupId}/remind/${person.id}`)}>{t("Write a reminder")}</LoadingButton>
                    {inApp && <LoadingButton fullWidth variant="outline" loading={sending === person.id} loadingText={t("Sending...")} disabled={Boolean(info.blocked) || sendingAll} icon={<FaBolt aria-hidden="true" />} aria-label={t("Quick reminder to {0}", [person.name])} onClick={() => quickRemind(person)}>{t("Quick reminder")}</LoadingButton>}
                  </div>
                )}
                {inApp ? (
                  <details className="group mt-2">
                    <summary className="flex min-h-12 items-center justify-center gap-2 text-base font-bold text-leaf">{t("Other ways")}<FaChevronDown className="text-sm transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
                    {others}
                  </details>
                ) : others}
              </li>
              );
            })}
          </ul>
        )}
        {canEmail.length > 1 && (
          <LoadingButton fullWidth className="mt-3" variant="outline" loading={sendingAll} loadingText={t("Sending...")} onClick={sendAll}>{t("Email everyone")}</LoadingButton>
        )}
      </section>

      {reminders && (reminders.isOwed || reminders.autoDays) && <AutoReminders groupId={groupId} days={reminders.autoDays} onSaved={loadReminders} />}

      {sharing && (
        <Dialog title={t("Remind {0}", [sharing.name])} onClose={() => setSharing(null)}>
          <ShareButtons {...messageFor(sharing)} />
        </Dialog>
      )}
    </DashboardShell>
  );
}
