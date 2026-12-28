/**
 * @fileoverview Reminders I got, with everything I can do about them, and the
 *               history of those I sent.
 * @module pages/reminders/Reminders
 */
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { FaCog, FaRegClock } from "react-icons/fa";
import toast from "react-hot-toast";
import api from "../../config/config";
import socket from "../../config/socket";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import { EmptyState, ErrorBanner, SkeletonCard } from "../../components/common/primitives";
import { Dialog, Face, PageTitle } from "../../components/common/kit";
import LoadingButton from "../../components/common/LoadingButton";
import { PushOffer } from "../../components/reminder/PushSwitch";
import { Pill, ReminderBubble } from "../../components/reminder/ReminderParts";
import { refreshBell } from "../../hooks/useReminderBell";
import { formatNPR } from "../../utills/formatNPR";
import { buildPath } from "../../utills/helper";
import { t } from "../../utills/i18n";
import { REACTIONS, typeOf, whenText } from "../../utills/reminders";

const SNOOZE = [[60, "In 1 hour"], [180, "In 3 hours"], [1440, "Tomorrow"], [4320, "In 3 days"]];
const CLOSED = { SETTLED: "Not sent: it was paid", SENDER: "You took it back", LEFT: "Not sent: someone left the group", TURNED_OFF: "Not sent: they turned reminders off", ERROR: "Could not be sent" };
const failed = (err) => toast.error(t(err.response?.data?.message || "Could not save this. Please try again."));

function Received({ row, onChange, onSnooze }) {
  const navigate = useNavigate();
  const react = async (reaction) => {
    try {
      await api.put(`/reminders/${row.id}/reaction`, { reaction });
      onChange({ ...row, reaction });
    } catch (err) { failed(err); }
  };
  return (
    <li className={`card ${row.isNew ? "border-2 border-leaf!" : ""}`}>
      <ReminderBubble senderName={row.senderName} message={row.message} amount={row.amount} about={row.expenseName ? `${row.expenseName}, ${row.groupName}` : row.groupName} />
      <p className="mt-1 pl-15 text-sm text-muted">
        {row.isNew && <strong className="mr-2 text-leaf-dark">{t("New")}</strong>}{whenText(row.sentAt)}
      </p>
      <div role="group" aria-label={t("React to {0}", [row.senderName])} className="mt-3 flex gap-2">
        {REACTIONS.map((emoji) => (
          <button key={emoji} type="button" aria-label={emoji} aria-pressed={row.reaction === emoji} onClick={() => react(row.reaction === emoji ? null : emoji)} className={`press flex h-12 min-w-12 flex-1 items-center justify-center rounded-2xl border-2 text-xl sm:flex-none sm:px-5 ${row.reaction === emoji ? "border-leaf bg-mint-soft" : "border-line bg-white hover:border-leaf/50"}`}>{emoji}</button>
        ))}
      </div>
      {row.left > 0 ? (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <LoadingButton fullWidth onClick={() => navigate(buildPath(`/group/${row.groupId}/settlement`, { pay: row.senderId }))}>{t("Settle now")}</LoadingButton>
          <LoadingButton fullWidth variant="outline" icon={<FaRegClock aria-hidden="true" />} onClick={() => onSnooze(row)}>{t("Remind me later")}</LoadingButton>
        </div>
      ) : <p className="mt-3 rounded-2xl bg-mint-soft px-4 py-3 text-base font-bold text-leaf-dark">{t("Nothing left to pay here")}</p>}
      {row.expenseId && <Link to={buildPath("/split/breakdown", { splitId: row.expenseId, groupId: row.groupId })} className="mt-2 flex min-h-12 items-center justify-center text-base font-bold text-leaf">{t("See the bill")}</Link>}
    </li>
  );
}

function Sent({ row, onCancelled }) {
  const [busy, setBusy] = useState(false);
  const type = typeOf(row.reminderType);
  const planned = row.status === "SCHEDULED";
  const cancel = async () => {
    setBusy(true);
    try { await api.post(`/reminders/${row.id}/cancel`); } catch (err) { failed(err); }
    onCancelled();
  };
  return (
    <li className="card">
      <div className="flex items-center gap-3">
        <Face name={row.receiverName} />
        <p className="min-w-0 flex-1 text-lg font-bold leading-snug wrap-anywhere">{t("To {0}", [row.receiverName])}<span className="block text-sm font-medium text-muted">{row.expenseName ? `${row.expenseName}, ${row.groupName}` : row.groupName}</span></p>
        <p className="shrink-0 font-display text-xl font-bold">{formatNPR(row.amount)}</p>
      </div>
      <p className="mt-3 rounded-2xl bg-page px-4 py-3 text-base whitespace-pre-line wrap-anywhere">{row.message}</p>
      <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-full bg-page px-3 py-1 font-bold text-muted"><span aria-hidden="true">{type.emoji}</span> {t(type.label)}</span>
        {row.origin === "AUTO" && <span className="rounded-full bg-page px-3 py-1 font-bold text-muted">{t("Automatic")}</span>}
        <span className={`rounded-full px-3 py-1 font-bold ${row.status === "SENT" ? "bg-mint-soft text-leaf-dark" : planned ? "bg-marigold-soft text-[#6b4700]" : "bg-chilli-soft text-chilli"}`}>
          {row.status === "SENT" ? (row.readAt ? t("Read {0}", [whenText(row.readAt)]) : t("Delivered")) : planned ? t("Goes out {0}", [whenText(row.scheduledAt)]) : t(CLOSED[row.closedReason] || "Cancelled")}
        </span>
        {row.emailed && <span className="rounded-full bg-page px-3 py-1 font-bold text-muted">{t("Emailed too")}</span>}
        {row.reaction && <span className="text-xl" role="img" aria-label={t("They reacted {0}", [row.reaction])}>{row.reaction}</span>}
      </p>
      <p className="mt-2 text-sm text-muted">{row.sentAt ? t("From {0}, sent {1}", [row.senderName, whenText(row.sentAt)]) : t("From {0}, written {1}", [row.senderName, whenText(row.createdAt)])}</p>
      {planned && <LoadingButton fullWidth className="mt-3" variant="outline" loading={busy} onClick={cancel}>{t("Do not send it")}</LoadingButton>}
    </li>
  );
}

export default function Reminders() {
  const [params, setParams] = useSearchParams();
  const box = params.get("box") === "sent" ? "sent" : "received";
  const [result, setResult] = useState({ box: null, rows: [], total: 0 });
  const [pages, setPages] = useState(1);
  const [error, setError] = useState(false);
  const [snoozing, setSnoozing] = useState(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/reminders", { params: { box, page: 1, limit: Math.min(100, pages * 20) } });
      const unseen = box === "received" ? data.data.filter((row) => row.unseen).map((row) => row.id) : [];
      // What was new stays marked while this page is open, though it now counts as read.
      setResult((old) => {
        const wasNew = new Set(old.rows.filter((row) => row.isNew).map((row) => row.id));
        return { box, total: data.pagination.total, rows: data.data.map((row) => ({ ...row, isNew: row.unseen || wasNew.has(row.id) })) };
      });
      setError(false);
      if (unseen.length) { await api.post("/reminders/read", { ids: unseen }); refreshBell(); }
    } catch { setError(true); }
  }, [box, pages]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
    load();
    socket.on("reminder:new", load);
    socket.on("reminder:updated", load);
    return () => { socket.off("reminder:new", load); socket.off("reminder:updated", load); };
  }, [load]);

  const show = (next) => { setPages(1); setParams(next === "sent" ? { box: "sent" } : {}, { replace: true }); };
  const change = (row) => setResult((old) => ({ ...old, rows: old.rows.map((one) => (one.id === row.id ? row : one)) }));
  const snooze = async (minutes) => {
    const { id } = snoozing;
    setSnoozing(null);
    try {
      await api.post(`/reminders/${id}/snooze`, { minutes });
      setResult((old) => ({ ...old, total: old.total - 1, rows: old.rows.filter((row) => row.id !== id) }));
      toast.success(t("We will show it again later"));
      refreshBell();
    } catch (err) { failed(err); }
  };

  const ready = result.box === box;
  return (
    <DashboardShell backTo="/dashboard">
      <PageTitle title={t("Reminders")} aside={<Link to="/reminders/settings" className="press flex min-h-12 items-center gap-2 rounded-xl border-2 border-line bg-white px-4 text-sm font-bold hover:border-leaf"><FaCog className="text-leaf" aria-hidden="true" />{t("Settings")}</Link>} />
      <div role="group" aria-label={t("Which reminders")} className="grid grid-cols-2 gap-2">
        <Pill selected={box === "received"} onClick={() => show("received")}>{t("For me")}</Pill>
        <Pill selected={box === "sent"} onClick={() => show("sent")}>{t("Sent by me")}</Pill>
      </div>
      {box === "received" && <PushOffer />}
      {error && <ErrorBanner message={t("We could not load your reminders. Check your internet and try again.")} onRetry={load} />}
      {!ready ? !error && <><SkeletonCard lines={3} /><SkeletonCard lines={3} /></> : result.rows.length === 0 ? (
        <div className="card"><EmptyState heading={box === "sent" ? t("You have not sent any") : t("No reminders. Nice!")} description={box === "sent" ? t("Open a group and tap “Remind” next to a friend who owes you.") : t("When a friend reminds you to pay, it shows up here.")} /></div>
      ) : (
        <ul className="space-y-3">
          {result.rows.map((row) => (box === "sent" ? <Sent key={row.id} row={row} onCancelled={load} /> : <Received key={row.id} row={row} onChange={change} onSnooze={setSnoozing} />))}
        </ul>
      )}
      {ready && result.total > result.rows.length && result.rows.length < 100 && <LoadingButton fullWidth variant="outline" onClick={() => setPages((n) => n + 1)}>{t("Show more")}</LoadingButton>}
      {snoozing && (
        <Dialog title={t("Remind me later")} onClose={() => setSnoozing(null)}>
          <p className="mb-4 text-base">{t("{0} will not see that you waited.", [snoozing.senderName])}</p>
          <div className="grid grid-cols-2 gap-2">{SNOOZE.map(([minutes, label]) => <LoadingButton key={minutes} variant="outline" onClick={() => snooze(minutes)}>{t(label)}</LoadingButton>)}</div>
        </Dialog>
      )}
    </DashboardShell>
  );
}
