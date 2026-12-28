/**
 * @fileoverview Write one reminder: choose a mood and a personality, pick a
 *               message or type one, see it as they will, and send it now or later.
 * @module pages/group/Remind
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { FaPaperPlane, FaPen, FaRegClock, FaShareAlt } from "react-icons/fa";
import toast from "react-hot-toast";
import api from "../../config/config";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import { ErrorBanner, SkeletonCard } from "../../components/common/primitives";
import { ActionBar, Dialog, Face, Notice, PageTitle } from "../../components/common/kit";
import LoadingButton from "../../components/common/LoadingButton";
import ShareButtons from "../../components/common/ShareButtons";
import { PersonalityPicker, Pill, ReminderBubble } from "../../components/reminder/ReminderParts";
import { useAuth } from "../../context/authState";
import { formatNPR } from "../../utills/formatNPR";
import { t } from "../../utills/i18n";
import { firstName } from "../../utills/payment";
import { fillMessage, language, localInput, MAX_MESSAGE, PLACEHOLDERS, sentText, TYPES, whenText } from "../../utills/reminders";

const HOUR = 3_600_000;

function Composer({ groupId, group, person, options, onChanged }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const lang = language();
  const { templates, preferences } = options;
  const favourite = templates.find((row) => row.id === preferences.defaultTemplateId);
  const [type, setType] = useState(favourite?.type || "FUNNY");
  const [personality, setPersonality] = useState(favourite?.personality || preferences.personality);
  const [chosen, setChosen] = useState(favourite?.id || null);
  const [text, setText] = useState("");
  const [expenseId, setExpenseId] = useState("");
  const [isLater, setIsLater] = useState(false);
  const [when, setWhen] = useState(() => localInput(new Date(Date.now() + 24 * HOUR)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sharing, setSharing] = useState(false);
  const field = useRef(null);

  const back = `/group/${groupId}/nudge`;
  const expense = person.expenses.find((row) => row.id === expenseId);
  const amount = expense ? expense.amount : person.amount;
  const suggestions = templates.filter((row) => row.type === type && row.personality === personality);
  const template = suggestions.find((row) => row.id === chosen) || suggestions[0];
  const isCustom = type === "CUSTOM";
  const fill = (words) => fillMessage(words, { name: person.name, amount, group: group.name, expense: expense?.name, sender: user?.name || "" });
  const message = isCustom ? fill(text.trim()) : fill(template[lang]);
  const canPlan = !["NO_ACCOUNT", "OFF", "PLANNED"].includes(person.blocked);
  const canSend = canPlan && (isLater || !person.blocked);

  const insert = (word) => {
    const el = field.current;
    const at = el?.selectionStart ?? text.length;
    const next = `${text.slice(0, at)}${word}${text.slice(el?.selectionEnd ?? at)}`;
    if (next.length > MAX_MESSAGE) return;
    setText(next);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + word.length, at + word.length); });
  };

  const send = async () => {
    if (isCustom && !text.trim()) { setError(t("Write a message first")); field.current?.focus(); return; }
    if (isLater && !(new Date(when) > new Date())) { setError(t("Choose a time that has not passed yet")); return; }
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/reminders", {
        groupId, personId: person.id, language: lang, ...(expenseId ? { expenseId } : {}),
        ...(isCustom ? { message: text } : { templateId: template.id }),
        ...(isLater ? { scheduledAt: new Date(when).toISOString() } : {}),
      });
      const row = data.data;
      toast.success(row.status === "SENT" ? sentText(person.name, row.emailed) : isLater ? t("Planned for {0}", [whenText(row.scheduledAt)]) : t("It is quiet time for {0}. They get it at {1}.", [firstName(person.name), whenText(row.scheduledAt)]));
      navigate(back, { replace: true });
    } catch (err) {
      setError(t(err.response?.data?.message || "Could not send the reminder."));
      setBusy(false);
      if (err.response) onChanged();
    }
  };

  return (
    <>
      <PageTitle title={t("Remind {0}", [person.name])}>{t("Keep it kind. A little fun makes it easier.")}</PageTitle>

      <section className="card" aria-label={t("Who and how much")}>
        <div className="flex items-center gap-4">
          <Face name={person.name} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-bold wrap-anywhere">{person.name}</p>
            <p className="text-sm text-muted wrap-anywhere">{group.name}</p>
          </div>
          <p className="shrink-0 text-right">
            <span className="block font-display text-2xl font-bold text-chilli">{formatNPR(amount)}</span>
            <span className="block text-sm text-muted">{t("still to pay")}</span>
          </p>
        </div>
        {person.expenses.length > 0 && (
          <div className="mt-4">
            <label htmlFor="about" className="mb-1.5 block text-base font-bold">{t("What is it about?")}</label>
            <select id="about" className="field" value={expenseId} onChange={(e) => setExpenseId(e.target.value)}>
              <option value="">{t("Everything, {0}", [formatNPR(person.amount)])}</option>
              {person.expenses.map((row) => <option key={row.id} value={row.id}>{row.name}, {formatNPR(row.amount)}</option>)}
            </select>
          </div>
        )}
        <p className="mt-3 border-t border-line pt-3 text-sm text-muted wrap-anywhere">
          {person.last ? t("Last reminder: {0}. “{1}”", [whenText(person.last.sentAt), person.last.message]) : t("You have not reminded them here yet.")}
        </p>
      </section>

      {person.blocked === "NO_ACCOUNT" && <Notice>{t("{0} is not in the app. Send the message in a chat instead.", [firstName(person.name)])}</Notice>}
      {person.blocked === "OFF" && <Notice>{t("{0} has turned reminders off. You can still send the message in a chat.", [firstName(person.name)])}</Notice>}
      {person.blocked === "PLANNED" && <Notice>{t("A reminder is already planned for {0}.", [whenText(person.planned.scheduledAt)])}</Notice>}
      {person.blocked === "WAIT" && !isLater && <Notice>{t("You reminded them not long ago. You can send the next one from {0}, or plan it now.", [whenText(person.nextAt)])}</Notice>}

      <section aria-labelledby="mood">
        <h2 id="mood" className="mb-3 text-2xl">{t("What kind of message?")}</h2>
        <div role="group" aria-labelledby="mood" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {TYPES.map((row) => <Pill key={row.id} emoji={row.emoji} selected={type === row.id} onClick={() => { setType(row.id); setError(""); }}>{t(row.label)}</Pill>)}
        </div>
      </section>

      {isCustom ? (
        <section>
          <label htmlFor="words" className="mb-1.5 block text-xl font-bold">{t("Your message")}</label>
          <textarea id="words" ref={field} rows={4} maxLength={MAX_MESSAGE} className="field" value={text} onChange={(e) => { setText(e.target.value); setError(""); }} aria-invalid={Boolean(error)} aria-describedby="words-help" />
          <p id="words-help" className="mt-1 text-sm text-muted">{t("Tap a word below and we fill it in for you.")} {text.length}/{MAX_MESSAGE}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {PLACEHOLDERS.map(([word, label]) => <button key={word} type="button" onClick={() => insert(word)} className="press min-h-12 rounded-xl border-2 border-line bg-white px-4 text-sm font-bold hover:border-leaf">+ {t(label)}</button>)}
          </div>
        </section>
      ) : (
        <>
          <section>
            <h2 id="personality" className="mb-3 text-2xl">{t("Who should say it?")}</h2>
            <PersonalityPicker value={personality} onChange={setPersonality} labelledBy="personality" />
          </section>
          <section>
            <h2 id="messages" className="mb-3 text-2xl">{t("Pick a message")}</h2>
            <div role="group" aria-labelledby="messages" className="space-y-2">
              {suggestions.map((row) => (
                <button key={row.id} type="button" aria-pressed={row === template} onClick={() => setChosen(row.id)} className={`press block w-full rounded-2xl border-2 p-4 text-left text-base wrap-anywhere ${row === template ? "border-leaf bg-mint-soft font-bold" : "border-line bg-white font-medium hover:border-leaf/50"}`}>{fill(row[lang])}</button>
              ))}
            </div>
            <LoadingButton variant="ghost" className="mt-2" icon={<FaPen aria-hidden="true" />} onClick={() => { setText(template[lang]); setType("CUSTOM"); }}>{t("Change the words")}</LoadingButton>
          </section>
        </>
      )}

      <section className="card" aria-labelledby="preview">
        <h2 id="preview" className="mb-3 text-xl">{t("This is what they see")}</h2>
        <div aria-live="polite">
          <ReminderBubble senderName={user?.name || t("You")} message={message || "…"} amount={amount} about={expense ? `${expense.name}, ${group.name}` : group.name} />
        </div>
      </section>

      {canPlan && (
        <section>
          <h2 id="when" className="mb-3 text-2xl">{t("When?")}</h2>
          <div role="group" aria-labelledby="when" className="grid grid-cols-2 gap-2">
            <Pill selected={!isLater} onClick={() => { setIsLater(false); setError(""); }}>{t("Now")}</Pill>
            <Pill selected={isLater} onClick={() => { setIsLater(true); setError(""); }}>{t("Later")}</Pill>
          </div>
          {isLater && (
            <div className="mt-3">
              <label htmlFor="date" className="mb-1.5 block text-base font-bold">{t("Day and time")}</label>
              <input id="date" type="datetime-local" className="field" value={when} min={localInput(new Date())} onChange={(e) => { setWhen(e.target.value); setError(""); }} />
              <p className="mt-1 text-sm text-muted">{t("If they pay before then, we do not send it.")}</p>
            </div>
          )}
        </section>
      )}

      {canPlan && <LoadingButton fullWidth variant="outline" icon={<FaShareAlt aria-hidden="true" />} disabled={!message} onClick={() => setSharing(true)}>{t("Send it in WhatsApp, Viber…")}</LoadingButton>}
      {error && <Notice tone="bad" role="alert">{error}</Notice>}

      <ActionBar>
        {canPlan ? (
          <LoadingButton fullWidth size="lg" loading={busy} loadingText={t("Sending...")} disabled={!canSend} icon={isLater ? <FaRegClock aria-hidden="true" /> : <FaPaperPlane aria-hidden="true" />} onClick={send}>{isLater ? t("Plan the reminder") : t("Send reminder")}</LoadingButton>
        ) : (
          <LoadingButton fullWidth size="lg" disabled={!message} icon={<FaShareAlt aria-hidden="true" />} onClick={() => setSharing(true)}>{t("Send it in WhatsApp, Viber…")}</LoadingButton>
        )}
      </ActionBar>

      {sharing && (
        <Dialog title={t("Remind {0}", [person.name])} onClose={() => setSharing(false)}>
          {/* A link only helps people who can open this group. */}
          <ShareButtons text={message} url={person.blocked === "NO_ACCOUNT" ? "" : `${window.location.origin}/group/${groupId}/settlement`} />
        </Dialog>
      )}
    </>
  );
}

export default function Remind() {
  const { groupId, personId } = useParams();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState("");

  const load = useCallback(async () => {
    try {
      const [overview, options] = await Promise.all([api.get(`/reminders/groups/${groupId}`), api.get("/reminders/options")]);
      setData({ ...overview.data.data, options: options.data.data });
      setFailed("");
    } catch (err) { setFailed(err.response?.status === 404 ? "missing" : "error"); }
  }, [groupId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
    load();
  }, [load]);

  const person = data?.people.find((row) => row.id === personId);
  return (
    <DashboardShell backTo={`/group/${groupId}/nudge`} hideBottomNav>
      {!data && failed === "missing" ? <Notice tone="warn" role="alert">{t("This group is not here any more, or you are not in it.")}</Notice>
        : !data && failed ? <ErrorBanner message={t("We could not load this group. Check your internet and try again.")} onRetry={load} />
        : !data ? <><SkeletonCard lines={3} /><SkeletonCard lines={5} /></>
        : !person ? <Notice tone="good" role="status">{t("This person owes you nothing right now.")}</Notice>
        : <Composer groupId={groupId} group={data.group} person={person} options={data.options} onChanged={load} />}
    </DashboardShell>
  );
}
