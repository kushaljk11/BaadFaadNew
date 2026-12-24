/**
 * @fileoverview One group: who still pays who, and every payment made so far.
 *               Money paid at the shop and money paid back between friends are
 *               separate records. The group's owner, or whoever is owed, can
 *               mark money as received; never more than what is left.
 * @module pages/group/Settlement
 */
import { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import api from "../../config/config";
import toast from "react-hot-toast";
import { FaBell, FaPrint } from "react-icons/fa";
import { ErrorBanner, SkeletonCard, StatusBadge } from "../../components/common/primitives";
import { Dialog, Face, Notice, PageTitle, Progress } from "../../components/common/kit";
import { Confetti } from "../../components/common/motion";
import LoadingButton from "../../components/common/LoadingButton";
import MoneyInput from "../../components/common/MoneyInput";
import TransferList from "../../components/split/TransferList";
import { buildPath } from "../../utills/helper";
import { formatNPR } from "../../utills/formatNPR";
import { useSplitEvents } from "../../hooks/useSessionSocket";

const METHOD_NAMES = { CASH: "Cash", MANUAL: "Bank", ESEWA: "eSewa", KHALTI: "Khalti" };

const normalizeId = (v) => {
  if (!v) return "";
  if (typeof v === "string") return v;
  if (typeof v === "object") return String(v._id || v.id || "");
  return String(v);
};

export default function Settlement() {
  const navigate = useNavigate();
  const { groupId } = useParams();
  const [group, setGroup] = useState(null);
  const [split, setSplit] = useState(null);
  const [loading, setLoading] = useState(true);

  // Payment Recording Modal State
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedTransfer, setSelectedTransfer] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [paymentNote, setPaymentNote] = useState("");
  const [submittingPayment, setSubmittingPayment] = useState(false);

  const storedUser = JSON.parse(localStorage.getItem("user") || "{}");
  const currentUserId = normalizeId(storedUser?._id || storedUser?.id || "");

  const breakdown = useMemo(() => split?.breakdown || [], [split?.breakdown]);
  const myRowId = currentUserId ? normalizeId(breakdown.find((b) => normalizeId(b.user) === currentUserId)?._id) : "";
  const settlements = useMemo(() => split?.settlement || [], [split?.settlement]);
  const paymentHistory = useMemo(() => split?.settlementPayments || [], [split?.settlementPayments]);

  const isGroupHost = useMemo(() => {
    const hostId = normalizeId(group?.createdBy?._id || group?.createdBy || split?.createdBy);
    return Boolean(currentUserId && hostId && String(currentUserId) === String(hostId));
  }, [group?.createdBy, split?.createdBy, currentUserId]);

  const fetchGroupAndSplit = useCallback(async () => {
    try {
      const groupRes = await api.get(`/groups/${groupId}`);
      const groupData = groupRes.data?.data || groupRes.data;
      setGroup(groupData);

      const splitId = groupData?.splitId;
      if (splitId) {
        const splitRes = await api.get(`/splits/${splitId}`);
        setSplit(splitRes.data?.split || splitRes.data);
      }
    } catch (err) {
      console.error("Failed to load group settlement data:", err);
      toast.error("We could not load this group", { id: "load-settlement" });
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    if (groupId) fetchGroupAndSplit();
  }, [groupId, fetchGroupAndSplit]);

  // Real-time synchronization: join the group room and refetch on this split's events.
  useSplitEvents(groupId, split?._id || group?.splitId || null, fetchGroupAndSplit, { poll: true });

  // Settlement-specific financial totals
  const totalExpense = split?.summary?.totalExpense ?? (split?.totalAmount || 0);
  const totalToSettle = split?.summary?.totalToSettle ?? 0;
  const totalReimbursed = split?.summary?.totalReimbursed ?? 0;
  const totalRemaining = split?.summary?.totalRemaining ?? 0;
  const isFullySettled = split?.isFullySettled || (totalToSettle > 0 && totalRemaining === 0);

  const settlementPct = split?.settlementError ? 0 : totalToSettle > 0
    ? Math.min(100, Math.round((totalReimbursed / totalToSettle) * 100))
    : 100;

  // Map participant breakdown with explicit separation of layers
  const participants = useMemo(() => {
    return breakdown.map((b, index) => {
      const participantId = normalizeId(b.participantId || b._id || b.id);
      const userId = normalizeId(b.user?._id || b.user?.id || b.user);
      const name = b.name || b.user?.name || b.participant?.name || "Participant";
      const email = b.email || b.user?.email || "";

      // Layer A: Expense Share (Obligation)
      const expenseShare = b.expenseShare ?? b.shareAmount ?? b.amount ?? 0;

      // Layer B: Merchant Contribution (Original payment to restaurant/shop)
      const merchantContribution = b.merchantContribution ?? b.paidAmount ?? 0;

      // Layer C: Net balance (+: Creditor, -: Debtor, 0: Settled)
      const netBalance = b.netBalance !== undefined ? b.netBalance : (merchantContribution - expenseShare);

      // Layer D: Reimbursement Progress
      const reimbursementDue = b.reimbursementDue !== undefined ? b.reimbursementDue : (netBalance < 0 ? Math.abs(netBalance) : 0);
      const reimbursementPaid = b.reimbursementPaid !== undefined ? b.reimbursementPaid : 0;
      const reimbursementRemaining = b.reimbursementRemaining !== undefined ? b.reimbursementRemaining : Math.max(0, reimbursementDue - reimbursementPaid);

      // Status
      let status = "settled";
      if (netBalance > 0) {
        status = "creditor";
      } else if (netBalance < 0) {
        if (reimbursementPaid <= 0) {
          status = "unpaid";
        } else if (reimbursementRemaining <= 0) {
          status = "paid";
        } else {
          status = "partial";
        }
      }

      return {
        index,
        participantId,
        userId,
        name,
        email,
        expenseShare,
        merchantContribution,
        netBalance,
        reimbursementDue,
        reimbursementPaid,
        reimbursementRemaining,
        status,
      };
    });
  }, [breakdown]);

  // Open Record Payment modal
  const handleOpenPaymentModal = (transfer) => {
    setSelectedTransfer(transfer);
    setPaymentAmount(String(transfer.remainingAmount));
    setPaymentMethod("CASH");
    setPaymentNote("");
    setPaymentModalOpen(true);
  };

  // Close modal
  const handleClosePaymentModal = () => {
    setPaymentModalOpen(false);
    setSelectedTransfer(null);
    setPaymentAmount("");
    setPaymentNote("");
  };

  // Record manual/cash reimbursement payment
  const handleRecordPayment = async (e) => {
    if (e) e.preventDefault();
    if (!selectedTransfer || !split?._id) return;

    const numAmount = Number(paymentAmount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      toast.error("Type how much was paid");
      return;
    }

    if (numAmount > selectedTransfer.remainingAmount) {
      toast.error(`Only ${formatNPR(selectedTransfer.remainingAmount)} is left to pay`);
      return;
    }

    setSubmittingPayment(true);
    try {
      const res = await api.post(`/splits/${split._id}/settlement-payments`, {
        fromParticipantId: selectedTransfer.fromParticipantId,
        toParticipantId: selectedTransfer.toParticipantId,
        amount: numAmount,
        method: paymentMethod,
        note: paymentNote.trim(),
      });

      toast.success("Payment saved");
      if (res.data?.split) {
        setSplit(res.data.split);
      } else {
        await fetchGroupAndSplit();
      }
      handleClosePaymentModal();
    } catch (err) {
      console.error("Failed to record settlement payment:", err);
      toast.error(err.response?.data?.message || "Could not save the payment");
    } finally {
      setSubmittingPayment(false);
    }
  };

  const handleContinueToNudge = () => {
    navigate(`/group/${groupId}/nudge`);
  };

  if (loading) {
    return (
      <DashboardShell backTo="/group">
        <SkeletonCard lines={3} />
        <SkeletonCard lines={5} />
      </DashboardShell>
    );
  }

  if (!group) {
    return (
      <DashboardShell backTo="/group">
        <ErrorBanner message="We could not load this group. Check your internet and try again." onRetry={() => { setLoading(true); fetchGroupAndSplit(); }} />
      </DashboardShell>
    );
  }

  const openTransfers = settlements.some((t) => Number(t.remainingAmount) > 0);

  return (
    <DashboardShell backTo="/group">
      {group.image && <img src={group.image} alt="" className="h-40 w-full rounded-3xl object-cover" />}
      <PageTitle title={group.name || "Group"}>
        {participants.length} {participants.length === 1 ? "person" : "people"}
      </PageTitle>

      {split?.settlementError ? (
        <Notice tone="warn" role="alert">{split.settlementError}. The person who made this bill needs to fix it before anyone pays.</Notice>
      ) : isFullySettled ? (
        <section className="rounded-3xl bg-leaf p-6 text-center text-white">
          <Confetti />
          <img src="/art/party.webp" alt="" className="mx-auto w-full max-w-sm animate-pop" />
          <h2 className="mt-3 text-3xl">Everyone has paid</h2>
          <p className="text-base">Nobody owes anything in this group.</p>
        </section>
      ) : totalToSettle > 0 && (
        <section className="card" aria-label="Progress">
          <p className="text-base"><strong>{formatNPR(totalReimbursed)}</strong> of {formatNPR(totalToSettle)} is paid back</p>
          <div className="my-3"><Progress value={settlementPct} label="Paid back so far" /></div>
          <p className="font-display text-2xl font-bold">{formatNPR(totalRemaining)} left to pay</p>
        </section>
      )}

      <section aria-labelledby="who">
        <h2 id="who" className="mb-3 text-2xl">Who pays who</h2>
        {settlements.length === 0 ? (
          !split?.settlementError && (
            <div className="card text-center">
              <p className="text-base">{Number(totalExpense) > 0 ? "Nobody owes anything." : "There is no bill in this group yet."}</p>
              {!(Number(totalExpense) > 0) && isGroupHost && group.splitId && (
                <LoadingButton className="mt-4" onClick={() => navigate(buildPath("/split/scan", { splitId: group.splitId, sessionId: split?.sessionId, type: "group", groupId }))}>
                  Add the bill
                </LoadingButton>
              )}
            </div>
          )
        ) : (
          <TransferList
            transfers={settlements}
            myRowId={myRowId}
            actions={(t, me) => {
              const canRecord = isGroupHost || me.gets;
              if (!me.pays && !canRecord) return null;
              return (
                <>
                  {me.pays && (
                    <LoadingButton
                      fullWidth
                      onClick={() => navigate(`/payment?amount=${t.remainingAmount}&gateway=esewa&splitId=${split?._id || ""}&groupId=${groupId}`)}
                    >
                      Pay now
                    </LoadingButton>
                  )}
                  {canRecord && (
                    <LoadingButton fullWidth variant={me.pays ? "outline" : "primary"} onClick={() => handleOpenPaymentModal(t)}>
                      {me.gets ? "I got the money" : "Mark as paid"}
                    </LoadingButton>
                  )}
                </>
              );
            }}
          />
        )}
      </section>

      {openTransfers && (
        <LoadingButton fullWidth variant="outline" icon={<FaBell aria-hidden="true" />} onClick={handleContinueToNudge}>
          Remind people to pay
        </LoadingButton>
      )}

      <section aria-label="Everyone in this bill" className="card">
        <h2 className="text-xl">The whole bill: {formatNPR(totalExpense)}</h2>
        {participants.length === 0 ? (
          <p className="py-4 text-base text-muted">Nobody is in this bill yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {participants.map((person) => (
              <li key={person.participantId || person.index} className="flex flex-wrap items-center gap-3 py-3">
                <Face name={person.name} />
                <span className="min-w-0 flex-1 basis-32">
                  <span className="block text-base font-bold wrap-break-word">
                    {person.name}
                    {String(person.userId) === String(currentUserId) && <span className="font-medium text-muted"> (you)</span>}
                  </span>
                  <span className="block text-sm text-muted">
                    Share {formatNPR(person.expenseShare)}, paid {formatNPR(person.merchantContribution)} at the shop
                  </span>
                </span>
                <StatusBadge status={person.status} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Payments so far" className="card">
        <h2 className="text-xl">Payments so far</h2>
        {paymentHistory.length === 0 ? (
          <p className="mt-1 text-base text-muted">No payments yet. They show up here.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {paymentHistory.map((entry) => (
              <li key={entry.id} className="flex items-start justify-between gap-3 py-3">
                <span className="min-w-0">
                  <span className="block text-base wrap-break-word"><strong>{entry.fromName}</strong> paid <strong>{entry.toName}</strong></span>
                  <span className="block text-sm text-muted">
                    {new Date(entry.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}, {METHOD_NAMES[entry.method] || entry.method}
                  </span>
                  {entry.note && <span className="block text-sm text-muted wrap-break-word">{entry.note}</span>}
                  {entry.recordedByName && <span className="block text-sm text-muted">Added by {entry.recordedByName}</span>}
                </span>
                <span className="shrink-0 text-lg font-bold text-leaf-dark">{formatNPR(entry.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <LoadingButton fullWidth variant="ghost" icon={<FaPrint aria-hidden="true" />} onClick={() => window.print()}>
        Print or save as PDF
      </LoadingButton>

      {paymentModalOpen && selectedTransfer && (
        <Dialog title="How much was paid?" onClose={handleClosePaymentModal}>
          <form onSubmit={handleRecordPayment} className="space-y-5">
            <p className="text-base">
              <strong>{selectedTransfer.fromName}</strong> owes <strong>{selectedTransfer.toName}</strong> {formatNPR(selectedTransfer.remainingAmount)}.
            </p>
            <MoneyInput
              label="Money received"
              value={paymentAmount}
              onChange={setPaymentAmount}
              helperText="Change this if only part of it was paid."
              required
            />
            <div>
              <p id="how-paid" className="mb-1.5 text-base font-bold">How was it paid?</p>
              <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="how-paid">
                {Object.entries(METHOD_NAMES).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={paymentMethod === value}
                    onClick={() => setPaymentMethod(value)}
                    className={`min-h-12 rounded-xl border-2 px-3 text-base ${paymentMethod === value ? "border-leaf bg-mint-soft font-bold" : "border-line font-medium"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="modalNote" className="mb-1.5 block text-base font-bold">Note (you can skip this)</label>
              <input id="modalNote" type="text" maxLength={500} value={paymentNote} onChange={(e) => setPaymentNote(e.target.value)} className="field" />
            </div>
            <LoadingButton type="submit" fullWidth size="lg" loading={submittingPayment} loadingText="Saving...">
              Yes, {formatNPR(paymentAmount)} was paid
            </LoadingButton>
          </form>
        </Dialog>
      )}
    </DashboardShell>
  );
}
