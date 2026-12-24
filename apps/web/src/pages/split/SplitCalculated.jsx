/**
 * @fileoverview Step 5 of splitting a bill: what you pay or get, and who pays who.
 *               Extras (labels, round numbers, big spender) are folded away.
 * @module pages/split/SplitCalculated
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import { FaChevronDown, FaClock, FaTrophy } from "react-icons/fa";
import esewaLogo from "@root-assets/esewa.png";
import khaltiLogo from "@root-assets/khalti.png";
import api from "../../config/config";
import toast from "react-hot-toast";
import useSessionSocket, { useSplitEvents } from "../../hooks/useSessionSocket";
import { useAuth } from "../../context/authState";
import { formatNPR } from "../../utills/formatNPR";
import { SkeletonCard, StatusBadge } from "../../components/common/primitives";
import { ActionBar, Choice, Dialog, Face, FlowSteps, Notice, PageTitle } from "../../components/common/kit";
import { Confetti, CountUp } from "../../components/common/motion";
import LoadingButton from "../../components/common/LoadingButton";
import TransferList from "../../components/split/TransferList";
import { listNames } from "../../utills/balance";
import { buildPath, queryParam } from "../../utills/helper";
import { t } from "../../utills/i18n";

const WALLETS = [
  { id: "esewa", name: "eSewa", logo: esewaLogo },
  { id: "khalti", name: "Khalti", logo: khaltiLogo },
];

export default function SplitCalculated() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const [cleanRoundMode, setCleanRoundMode] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState("esewa");
  const [tags, setTags] = useState(["Dinner", "Fuel", "Night Out", "Movies", "Travel"]);
  const [selectedTags, setSelectedTags] = useState([]);
  const tagsLoadedRef = useRef(false);
  const [showAddTag, setShowAddTag] = useState(false);
  const [newTag, setNewTag] = useState("");
  const [finishing, setFinishing] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);

  // Table Timer state
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);

  const splitId = queryParam(searchParams, "splitId");
  const sessionId = queryParam(searchParams, "sessionId");
  const type = searchParams.get("type");
  const groupId = queryParam(searchParams, "groupId");
  const [split, setSplit] = useState(null);
  // Friends settle on the group page, where all of their bills are added up.
  const homeGroupId = groupId || split?.groupId || null;

  const fetchSplit = useCallback(async () => {
    try {
      if (splitId) {
        const splitRes = await api.get(`/splits/${splitId}`);
        const latest = splitRes.data.split;
        setSplit(latest);
        // Tags are stored as the split's note, which the dashboard shows.
        if (!tagsLoadedRef.current) {
          tagsLoadedRef.current = true;
          const saved = String(latest?.notes || "").split(",").map((tag) => tag.trim()).filter(Boolean);
          setSelectedTags(saved);
          setTags((current) => [...new Set([...current, ...saved])]);
        }
      }
    } catch {
      toast.error(t("We could not load this bill"), { id: "load-split" });
    }
  }, [splitId]);

  useEffect(() => {
    fetchSplit();
  }, [fetchSplit]);

  // The host is the split's creator.
  const isHost = Boolean(split?.createdBy) && String(split.createdBy) === String(user?._id || user?.id || "");

  // Socket: listen for real-time navigation events (in case host pushes further)
  const onHostNavigate = useCallback(
    (data) => {
      if (data?.path) navigate(data.path);
    },
    [navigate]
  );
  const roomId = sessionId || split?.sessionId || groupId || split?.groupId || null;
  useSessionSocket(roomId, null, onHostNavigate, null, fetchSplit);
  useSplitEvents(roomId, splitId, fetchSplit);

  // ── Table Timer: track elapsed time from lobby start ──
  useEffect(() => {
    const startStr = sessionId && localStorage.getItem(`timer_start_${sessionId}`);
    if (!startStr) return;

    setTimerRunning(true);
    const startTime = parseInt(startStr, 10);

    const tick = () => setElapsedSeconds(Math.floor((Date.now() - startTime) / 1000));
    tick(); // initial
    const interval = setInterval(tick, 1000);

    return () => clearInterval(interval);
  }, [sessionId]);

  const formatTimer = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  const getTimerMessage = (secs) => {
    if (secs < 30) return t("Lightning fast! Faster than opening a calculator.");
    if (secs < 60) return t("Under a minute! No awkward silence at the table.");
    if (secs < 120) return t("Quick work! Manual math would've taken 5x longer.");
    if (secs < 300) return t("Still faster than arguing over who had what!");
    return t("Worth the wait — no friendships harmed!");
  };

  const normalizeId = (v) => {
    if (!v) return "";
    if (typeof v === "string") return v;
    if (typeof v === "object") return String(v._id || v.id || "");
    return String(v);
  };
  const currentUserId = normalizeId(user?._id || user?.id);

  // Derived from API data
  const totalAmount = split?.totalAmount || 0;
  const breakdown = split?.breakdown || [];
  const settlements = split?.settlement || [];

  // Find my participant entry
  const myEntry = currentUserId ? breakdown.find((b) => normalizeId(b.user) === currentUserId) : undefined;
  const myRowId = normalizeId(myEntry?._id);

  const myShare = myEntry ? (cleanRoundMode ? Math.round(myEntry.amount / 10) * 10 : myEntry.amount) : 0;
  // merchantContribution = what this person paid the restaurant;
  // reimbursementRemaining = what they still owe others after repayments.
  const contributionOf = (b) => Number(b?.merchantContribution ?? b?.paidAmount ?? 0);
  const myPaid = myEntry ? contributionOf(myEntry) : 0;
  const myNet = myEntry ? (myEntry.netBalance !== undefined ? myEntry.netBalance : (myPaid - myShare)) : 0;
  const myDue = myNet < 0
    ? Number(myEntry?.reimbursementRemaining ?? Math.abs(myNet))
    : 0;
  const myReceivable = myNet > 0 ? myNet : 0;

  // Find the "big spender" / highest contributor
  const bigSpender = breakdown.length
    ? breakdown.reduce((max, b) => {
        return contributionOf(b) > contributionOf(max) ? b : max;
      }, breakdown[0])
    : null;
  const bigSpenderPaid = bigSpender ? contributionOf(bigSpender) : 0;
  const bigSpenderName = bigSpenderPaid > 0
    ? bigSpender.name || bigSpender.user?.name || bigSpender.participant?.name || "Someone"
    : null;

  // Build participant list with real backend data
  const participants = breakdown.map((b) => {
    const name = b.name || b.user?.name || b.participant?.name || "Participant";
    const amountPaid = contributionOf(b);
    const share = cleanRoundMode ? Math.round(b.amount / 10) * 10 : b.amount;
    const netBalance = b.netBalance !== undefined ? b.netBalance : (amountPaid - share);
    const balanceDue = netBalance < 0 ? Number(b.reimbursementRemaining ?? Math.abs(netBalance)) : 0;
    const paymentStatus = b.paymentStatus || (netBalance >= 0 ? "paid" : "unpaid");
    return {
      name,
      share,
      amountPaid,
      netBalance,
      balanceDue,
      paymentStatus,
    };
  });

  const saveTags = async (next) => {
    const before = selectedTags;
    setSelectedTags(next);
    try {
      await api.put(`/splits/${splitId}`, { notes: next.join(", ") });
    } catch {
      setSelectedTags(before);
      toast.error(t("Could not save the label"));
    }
  };

  const handleToggleTag = (tag) =>
    saveTags(selectedTags.includes(tag) ? selectedTags.filter((t) => t !== tag) : [...selectedTags, tag]);

  const handleAddNewTag = () => {
    const tag = newTag.replace(/,/g, " ").trim();
    if (tag && !tags.includes(tag)) {
      setTags([...tags, tag]);
      saveTags([...selectedTags, tag]);
      setNewTag("");
      setShowAddTag(false);
    }
  };

  const handleFinish = async () => {
    if (!split?._id || !isHost) {
      navigate("/dashboard");
      return;
    }
    setFinishing(true);
    try {
      await api.post(`/splits/${split._id}/finalize`);
      toast.success(t("Bill finished"));

      if (homeGroupId) {
        navigate(`/group/${homeGroupId}/settlement`);
      } else {
        navigate("/dashboard");
      }
    } catch (err) {
      toast.error(t(err?.response?.data?.message) || t("Could not finish the bill. Please try again."));
    } finally {
      setFinishing(false);
    }
  };

  const handleProceedToPay = () => {
    if (myNet < 0 && myDue <= 0) {
      toast.success(t("You've paid back everything you owe. Nothing left to pay!"));
      return;
    }
    if (myNet >= 0) {
      toast.success(myNet === 0 ? t("You are all settled up! Nothing to pay.") : t("You should receive {0}, no payment required.", [formatNPR(myReceivable)]));
      return;
    }

    const payable = myDue;
    if (!payable || payable <= 0) {
      toast.error(t("No payable balance due found"));
      return;
    }

    const params = new URLSearchParams({
      amount: String(payable),
      gateway: selectedPayment,
      splitId: splitId || "",
      sessionId: sessionId || "",
      type: type || "",
      groupId: groupId || "",
    });

    navigate(`/payment?${params.toString()}`);
  };

  const owedTo = listNames(settlements.filter((t) => normalizeId(t.fromParticipantId) === myRowId && Number(t.remainingAmount) > 0).map((t) => t.toName));
  const stillToGet = settlements
    .filter((t) => Boolean(myRowId) && normalizeId(t.toParticipantId) === myRowId)
    .reduce((sum, t) => sum + Number(t.remainingAmount || 0), 0);

  if (!split) {
    return (
      <DashboardShell hideBottomNav backTo="/dashboard">
        <SkeletonCard lines={3} />
        <SkeletonCard lines={5} />
      </DashboardShell>
    );
  }

  return (
    <DashboardShell hideBottomNav backTo={buildPath("/split/breakdown", { splitId, sessionId, type, groupId })}>
      <FlowSteps step={5} />

      {split.settlementError ? (
        <>
          <PageTitle title={t("Who pays who")} />
          <Notice tone="warn" role="alert">{t("{0}. The person who made this bill needs to fix it.", [t(split.settlementError)])}</Notice>
        </>
      ) : (
        <>
          <section className={`rounded-3xl p-6 text-center text-white ${myDue > 0 ? "bg-chilli" : "bg-leaf"}`}>
            <h1 className="text-2xl">
              {myDue > 0 ? t("You pay {0}", [owedTo || t("your friends")]) : stillToGet > 0 ? t("You will get back") : t("You are all done")}
            </h1>
            {myDue > 0 || stillToGet > 0 ? (
              <p className="mt-1 font-display text-5xl font-bold wrap-break-word"><CountUp value={myDue > 0 ? myDue : stillToGet} /></p>
            ) : (
              <><Confetti /><img src="/art/party.webp" alt="" className="mx-auto mt-3 w-full max-w-sm animate-pop" /></>
            )}
            {myEntry && (
              <p className="mt-2 text-base">
                {t("Your share is {0}. {1}", [formatNPR(myShare), myPaid > 0 ? t("You paid {0} at the shop.", [formatNPR(myPaid)]) : t("You paid nothing at the shop.")])}
              </p>
            )}
          </section>

          {homeGroupId && settlements.length > 0 && (
            <LoadingButton fullWidth variant="outline" onClick={() => navigate(`/group/${homeGroupId}/settlement`)}>{t("See all bills and payments")}</LoadingButton>
          )}

          {myDue > 0 && !homeGroupId && (
            <section className="card">
              <h2 className="text-xl">{t("How do you want to pay?")}</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {WALLETS.map((w) => (
                  <Choice key={w.id} title={w.name} selected={selectedPayment === w.id} onClick={() => setSelectedPayment(w.id)}>
                    <img src={w.logo} alt="" className="h-11 w-11 shrink-0 object-contain" />
                  </Choice>
                ))}
              </div>
              <p className="mt-3 text-sm text-muted">{t("Paid in cash? Tell {0}, and they can mark it as paid.", [owedTo || t("your friend")])}</p>
            </section>
          )}

          <section aria-labelledby="who">
            <h2 id="who" className="mb-3 text-2xl">{t("Who pays who")}</h2>
            {settlements.length === 0 ? (
              <div className="card text-center text-base">{t("Everyone paid their own part. Nobody owes anything.")}</div>
            ) : (
              <TransferList transfers={settlements} myRowId={myRowId} />
            )}
          </section>
        </>
      )}

      <details className="card group">
        <summary className="flex min-h-12 items-center justify-between gap-3 text-lg font-bold">
          {t("See the details")}
          <FaChevronDown className="shrink-0 text-leaf transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="mt-4 space-y-6 border-t border-line pt-4">
          <p className="flex justify-between gap-3 text-lg font-bold"><span>{t("The whole bill")}</span><span>{formatNPR(totalAmount)}</span></p>

          <ul className="divide-y divide-line">
            {participants.map((p, i) => (
              <li key={i} className="flex flex-wrap items-center gap-3 py-3">
                <Face name={p.name} />
                <span className="min-w-0 flex-1 basis-32">
                  <span className="block text-base font-bold wrap-break-word">{p.name}</span>
                  <span className="block text-sm text-muted">{t("Share {0}, paid {1} at the shop", [formatNPR(p.share), formatNPR(p.amountPaid)])}</span>
                </span>
                <StatusBadge status={p.balanceDue > 0 ? p.paymentStatus : "settled"} />
              </li>
            ))}
          </ul>

          <button
            type="button"
            role="switch"
            aria-checked={cleanRoundMode}
            onClick={() => setCleanRoundMode(!cleanRoundMode)}
            className="flex min-h-14 w-full items-center justify-between gap-4 text-left"
          >
            <span>
              <span className="block text-base font-bold">{t("Show round numbers")}</span>
              <span className="block text-sm text-muted">{t("Shows shares to the nearest रु 10. What people pay stays exact.")}</span>
            </span>
            <span aria-hidden="true" className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${cleanRoundMode ? "bg-leaf" : "bg-[#8fa59b]"}`}>
              <span className={`absolute top-1 h-6 w-6 rounded-full bg-white transition-[left] ${cleanRoundMode ? "left-7" : "left-1"}`} />
            </span>
          </button>

          {bigSpenderName && (
            <p className="flex items-center gap-3 rounded-2xl bg-marigold-soft p-4 text-base">
              <FaTrophy className="shrink-0 text-2xl text-[#8a5c00]" aria-hidden="true" />
              <span>{t("{0} paid the most: {1}.", [<strong>{bigSpenderName}</strong>, formatNPR(bigSpenderPaid)])}</span>
            </p>
          )}

          {timerRunning && (
            <p className="flex items-center gap-3 text-base">
              <FaClock className="shrink-0 text-2xl text-leaf" aria-hidden="true" />
              <span><strong>{formatTimer(elapsedSeconds)}</strong> {getTimerMessage(elapsedSeconds)}</span>
            </p>
          )}

          {isHost && (
            <div>
              <h3 className="text-lg">{t("What was this for?")}</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={selectedTags.includes(tag)}
                    onClick={() => handleToggleTag(tag)}
                    className={`min-h-12 rounded-full border-2 px-4 text-base font-medium ${selectedTags.includes(tag) ? "border-leaf bg-mint-soft font-bold" : "border-line"}`}
                  >
                    {t(tag)}
                  </button>
                ))}
                {!showAddTag && (
                  <button type="button" onClick={() => setShowAddTag(true)} className="min-h-12 rounded-full px-4 text-base font-bold text-leaf-dark underline underline-offset-4">
                    {t("Add another")}
                  </button>
                )}
              </div>
              {showAddTag && (
                <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); handleAddNewTag(); }}>
                  <input type="text" aria-label={t("New label")} value={newTag} onChange={(e) => setNewTag(e.target.value)} placeholder={t("Birthday")} className="field min-w-0" autoFocus />
                  <LoadingButton type="submit" variant="secondary">{t("Add")}</LoadingButton>
                </form>
              )}
            </div>
          )}
        </div>
      </details>

      {isHost && split.status !== "finalized" && (
        <div className={myDue > 0 ? "card" : "text-center"}>
          {myDue > 0 && (
            <LoadingButton fullWidth variant="outline" loading={finishing} onClick={() => setConfirmFinish(true)}>{t("Finish this bill")}</LoadingButton>
          )}
          <p className="mt-2 text-sm text-muted">{t("Finishing locks the bill so it cannot be changed. You can still mark people as paid.")}</p>
        </div>
      )}

      {confirmFinish && (
        <Dialog title={t("Finish this bill?")} onClose={() => setConfirmFinish(false)}>
          <p className="text-base">{t("After this, nobody can change the bill or the shares. You can still mark people as paid.")}</p>
          <div className="mt-5 grid gap-3">
            <LoadingButton fullWidth size="lg" onClick={() => { setConfirmFinish(false); handleFinish(); }}>{t("Yes, finish it")}</LoadingButton>
            <LoadingButton fullWidth variant="outline" onClick={() => setConfirmFinish(false)}>{t("Not yet")}</LoadingButton>
          </div>
        </Dialog>
      )}

      <ActionBar>
        {myDue > 0 && !split.settlementError && homeGroupId ? (
          <LoadingButton fullWidth size="lg" onClick={() => navigate(`/group/${homeGroupId}/settlement`)}>{t("Pay {0}", [owedTo || t("your friends")])}</LoadingButton>
        ) : myDue > 0 && !split.settlementError ? (
          <LoadingButton fullWidth size="lg" onClick={handleProceedToPay}>
            {t("Pay {0} with {1}", [formatNPR(myDue), WALLETS.find((w) => w.id === selectedPayment).name])}
          </LoadingButton>
        ) : isHost && split.status !== "finalized" ? (
          <LoadingButton fullWidth size="lg" loading={finishing} loadingText={t("Finishing...")} onClick={() => setConfirmFinish(true)}>{t("Finish this bill")}</LoadingButton>
        ) : (
          <LoadingButton fullWidth size="lg" onClick={() => navigate("/dashboard")}>{t("Go to home")}</LoadingButton>
        )}
      </ActionBar>
    </DashboardShell>
  );
}
