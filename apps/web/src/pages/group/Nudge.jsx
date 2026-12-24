/**
 * @fileoverview Remind people who still have to pay, and set the email of
 *               friends who were added by name.
 * @module pages/group/Nudge
 */
import { useState, useEffect, useMemo } from "react";
import { useParams } from "react-router-dom";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import api from "../../config/config";
import toast from "react-hot-toast";
import { SkeletonCard } from "../../components/common/primitives";
import { Face, PageTitle, Progress } from "../../components/common/kit";
import LoadingButton from "../../components/common/LoadingButton";
import { FaCheckCircle, FaPaperPlane } from "react-icons/fa";
import { formatNPR } from "../../utills/formatNPR";
import { isEmail, realEmail } from "../../utills/email";

/** One field for the address of a friend who has no account. */
function EmailForm({ member, onSave, onCancel }) {
  const [value, setValue] = useState(member.email);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const fieldId = `email-${member.splitParticipantId}`;

  const submit = async (event) => {
    event.preventDefault();
    const email = value.trim().toLowerCase();
    if (!isEmail(email)) { setError("This email does not look right. Please check it."); return; }
    setSaving(true);
    const problem = await onSave(member, email);
    if (problem) { setError(problem); setSaving(false); }
  };

  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor={fieldId} className="block text-base font-bold">Email of {member.name}</label>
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
        <LoadingButton type="submit" fullWidth variant="outline" loading={saving} loadingText="Saving...">Save email</LoadingButton>
        {onCancel && <button type="button" onClick={onCancel} className="min-h-12 px-3 text-base font-bold text-leaf">Cancel</button>}
      </div>
    </form>
  );
}

export default function Nudge() {
  const { groupId } = useParams();
  const [rawMembers, setMembers] = useState([]);
  const [sentIds, setSentIds] = useState(() => new Set());
  const [group, setGroup] = useState(null);
  const [splitData, setSplitData] = useState(null);
  const [sendingAll, setSendingAll] = useState(false);
  const [sendingId, setSendingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);

  const storedUser = JSON.parse(localStorage.getItem("user") || "{}");
  const currentUserId = storedUser?._id || storedUser?.id || "";

  const isHost = String(group?.createdBy?._id || group?.createdBy || "") === String(currentUserId);
  const myParticipant = (splitData?.breakdown || []).find(
    (b) => String(b.user?._id || b.user?.id || b.user || b._id || "") === String(currentUserId)
  );
  const isCreditor = Number(myParticipant?.netBalance || 0) > 0;
  const canCurrentUserNudge = isHost || isCreditor;

  useEffect(() => {
    const fetchData = async () => {
      try {
        // If we have a groupId, fetch group and its split to get breakdown
        if (groupId) {
          const groupRes = await api.get(`/groups/${groupId}`);
          const groupData = groupRes.data?.data || groupRes.data;
          setGroup(groupData);

          const splitId = groupData?.splitId;
          if (splitId) {
            const splitRes = await api.get(`/splits/${splitId}`);
            const split = splitRes.data?.split || splitRes.data;
            setSplitData(split);
            const breakdown = split?.breakdown || [];
            const memberEmailById = new Map(
              (groupData?.members || []).map((m) => [String(m?._id || m?.id || ""), String(m?.email || "").trim()])
            );

            const mapped = breakdown.map((b) => {
              const participantId = String(
                b.user?._id || b.user || b.participant?._id || b.participant || b._id || ""
              );
              const name = b.name || b.user?.name || b.participant?.name || "Participant";
              const email = realEmail(b.email || b.user?.email || memberEmailById.get(participantId));
              const share = b.expenseShare ?? b.shareAmount ?? b.amount ?? 0;
              const merchantPaid = b.merchantContribution ?? b.paidAmount ?? 0;
              const netBalance = b.netBalance !== undefined ? b.netBalance : (merchantPaid - share);
              const isDebtor = netBalance < 0;
              const due = isDebtor
                ? (b.reimbursementRemaining !== undefined ? b.reimbursementRemaining : Math.abs(netBalance))
                : 0;
              const isSettled = !isDebtor || due <= 0 || b.paymentStatus === "paid";
              return {
                _id: b._id || participantId,
                hasAccount: Boolean(b.user),
                splitParticipantId: b._id,
                name,
                email,
                share,
                paid: merchantPaid,
                reimbursementPaid: b.reimbursementPaid || 0,
                due,
                netBalance,
                paidByName: b.paidByName || '',
                status: isSettled ? (netBalance > 0 ? "Creditor (To Receive)" : "Fully Settled") : "Pending Reimbursement",
                amount: formatNPR(due),
                pending: !isSettled,
              };
            });
            setMembers(mapped);
          }
        } else {
          // Fallback: get participants from API
          const res = await api.get("/participants");
          const participantList = res.data?.participants || res.data || [];
          const mapped = participantList.map((p) => ({
            _id: p._id,
            name: p.name,
            email: p.email || "",
            share: p.share || 0,
            paid: p.paid || 0,
            due: Math.max(0, (p.share || 0) - (p.paid || 0)),
            status: p.isHost ? "Fully Settled" : "Pending Payment",
            amount: formatNPR(Math.max(0, (p.share || 0) - (p.paid || 0))),
            pending: !p.isHost,
          }));
          setMembers(mapped);
        }
      } catch (err) {
        console.error("Failed to fetch data:", err);
        toast.error("We could not load this group");
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [groupId]);

  // Derive each member's action at render time so it reflects the loaded
  // group/split (and therefore who is allowed to nudge).
  const members = useMemo(() => rawMembers.map((m) => {
    let action = "remind";
    if (!m.pending) action = "settled";
    else if (sentIds.has(m._id)) action = "sent";
    else if (!canCurrentUserNudge) action = "not-allowed";
    else if (!realEmail(m.email)) action = "no-email";
    return { ...m, action };
  }), [rawMembers, sentIds, canCurrentUserNudge]);

  const isSplitHost = String(splitData?.createdBy || "") === String(currentUserId);
  const canEditEmail = (member) => isSplitHost && !member.hasAccount && Boolean(member.splitParticipantId);

  /** Returns what went wrong, or "" when the address was saved. */
  const saveEmail = async (member, email) => {
    try {
      await api.put(`/splits/${splitData._id}/people/${member.splitParticipantId}/email`, { email });
      setMembers((prev) => prev.map((m) => (m._id === member._id ? { ...m, email } : m)));
      setEditingId(null);
      toast.success(`Email saved for ${member.name}`);
      return "";
    } catch (err) {
      return err?.response?.data?.message || "We could not save this email. Please try again.";
    }
  };

  const handleSendNudge = async (member, { silent = false } = {}) => {
    if (!member.email) {
      toast.error(`${member.name} has no email address`);
      return false;
    }
    if (member.action === "settled" || member.action === "sent") return false;

    if (!canCurrentUserNudge) {
      toast.error("Only the host or someone who is owed money can send nudges.");
      return false;
    }

    const nudgeAmount = member.due || member.share || 0;
    if (nudgeAmount <= 0) {
      toast.error(`${member.name} has nothing left to pay`);
      return false;
    }

    setSendingId(member._id);
    try {
      const response = await api.post(
        "/nudge/send",
        {
          splitParticipantId: member.splitParticipantId,
          currency: group?.defaultCurrency || "NPR",
        },
        {
          timeout: 60000,
        },
      );

      const delivered = response?.data?.delivered !== false;
      if (!delivered) {
        toast.error(response?.data?.message || `The reminder did not reach ${member.name}`);
        return false;
      }

      setSentIds((prev) => new Set(prev).add(member._id));
      if (!silent) toast.success(`Reminder sent to ${member.name}`);
      return true;
    } catch (err) {
      console.error("Failed to send nudge:", err);
      if (err?.code === "ECONNABORTED") {
        toast.error(`That took too long. Try ${member.name} again in a moment.`);
      } else {
        toast.error(err?.response?.data?.message || `Could not send the reminder to ${member.name}`);
      }
      return false;
    } finally {
      setSendingId(null);
    }
  };

  const handleNudgeAll = async () => {
    setSendingAll(true);
    const pending = members.filter((m) => m.pending && m.action === "remind");
    if (pending.length === 0) {
      toast("There is nobody to remind");
      setSendingAll(false);
      return;
    }

    if (!canCurrentUserNudge) {
      toast.error("Only the host or someone who is owed money can send nudges.");
      setSendingAll(false);
      return;
    }

    let deliveredCount = 0;
    let failedCount = 0;
    for (const member of pending) {
      const delivered = await handleSendNudge(member, { silent: true });
      if (delivered) deliveredCount++;
      else failedCount++;
    }
    if (deliveredCount > 0) {
      toast.success(`Reminder sent to ${deliveredCount} ${deliveredCount > 1 ? "people" : "person"}`);
    }
    if (failedCount > 0) {
      toast.error(`${failedCount} reminder${failedCount > 1 ? "s" : ""} could not be sent`);
    }
    setSendingAll(false);
  };

  // What friends owe each other, and how much of it has been paid back.
  const settledBalance = members.reduce((sum, m) => sum + Number(m.reimbursementPaid || 0), 0);
  const totalBalance = settledBalance + members.reduce((sum, m) => sum + Number(m.due || 0), 0);

  const backTo = groupId ? `/group/${groupId}/settlement` : "/group";

  if (loading) {
    return (
      <DashboardShell backTo={backTo}>
        <SkeletonCard lines={3} />
        <SkeletonCard lines={5} />
      </DashboardShell>
    );
  }

  const pending = members.filter((m) => m.pending);
  const settled = members.filter((m) => !m.pending);
  const canRemindAll = pending.filter((m) => m.action === "remind").length > 1;

  return (
    <DashboardShell backTo={backTo}>
      <PageTitle title="Remind people to pay">
        We send them a kind email with your name and what is left to pay.
      </PageTitle>

      <section className="card" aria-label="Progress">
        <p className="text-base"><strong>{formatNPR(settledBalance)}</strong> of {formatNPR(totalBalance)} is paid back</p>
        <div className="mt-3"><Progress value={totalBalance > 0 ? Math.round((settledBalance / totalBalance) * 100) : 100} label="Paid back so far" /></div>
      </section>

      <section aria-labelledby="waiting">
        <h2 id="waiting" className="mb-3 text-2xl">Still to pay</h2>
        {pending.length === 0 ? (
          <div className="rounded-3xl bg-leaf p-6 text-center text-white">
            <FaCheckCircle className="mx-auto text-5xl" aria-hidden="true" />
            <p className="mt-2 font-display text-2xl font-bold">Everyone has paid</p>
          </div>
        ) : (
          <ul className="space-y-3">
            {pending.map((member, idx) => (
              <li key={`${member._id || "member"}-${idx}`} className="card">
                <div className="flex items-center gap-3">
                  <Face name={member.name} />
                  <p className="min-w-0 flex-1 text-lg font-bold leading-snug wrap-anywhere">
                    {member.name}
                    {member.email && isSplitHost && <span className="block text-sm font-medium text-muted">{member.email}</span>}
                  </p>
                  <p className="shrink-0 font-display text-xl font-bold text-chilli">{member.amount}</p>
                </div>
                <div className="mt-3">
                  {canEditEmail(member) && (member.action === "no-email" || editingId === member._id) ? (
                    <EmailForm member={member} onSave={saveEmail} onCancel={editingId === member._id ? () => setEditingId(null) : null} />
                  ) : member.action === "remind" ? (
                    <LoadingButton
                      fullWidth
                      loading={sendingId === member._id}
                      loadingText="Sending..."
                      disabled={sendingAll}
                      aria-label={`Send reminder to ${member.name}`}
                      icon={<FaPaperPlane aria-hidden="true" />}
                      onClick={() => handleSendNudge(member)}
                    >
                      Send reminder
                    </LoadingButton>
                  ) : member.action === "sent" ? (
                    <p className="flex min-h-12 items-center justify-center gap-2 text-base font-bold text-leaf-dark"><FaCheckCircle aria-hidden="true" />Reminder sent</p>
                  ) : (
                    <p className="text-base text-muted">
                      {member.action === "no-email" ? "No email address. Ask them yourself." : "Only the person who made the bill, or someone who gets money back, can send this."}
                    </p>
                  )}
                  {member.action === "remind" && editingId !== member._id && canEditEmail(member) && (
                    <button type="button" onClick={() => setEditingId(member._id)} aria-label={`Change the email of ${member.name}`} className="mt-1 min-h-12 w-full text-base font-bold text-leaf">
                      Change email
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {canRemindAll && (
          <LoadingButton fullWidth className="mt-3" variant="outline" loading={sendingAll} loadingText="Sending..." onClick={handleNudgeAll} aria-label="Send reminder to everyone who has not paid">
            Remind everyone
          </LoadingButton>
        )}
      </section>

      {settled.length > 0 && (
        <section aria-labelledby="done" className="card">
          <h2 id="done" className="text-xl">Nothing to pay</h2>
          <ul className="mt-2 divide-y divide-line">
            {settled.map((member, idx) => (
              <li key={idx} className="flex min-h-16 items-center gap-3 py-2">
                <Face name={member.name} />
                <span className="min-w-0 flex-1 text-base font-bold wrap-break-word">{member.name}</span>
                <FaCheckCircle className="shrink-0 text-2xl text-leaf" aria-label="Done" />
              </li>
            ))}
          </ul>
        </section>
      )}
    </DashboardShell>
  );
}
