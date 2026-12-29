/**
 * @fileoverview Step 4 of splitting a bill: who paid at the shop, how to share
 *               it (chance may decide), and what each person's share is. The person who made the
 *               split can change it until it is finished.
 * @module pages/split/SplitBreakdown
 */

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  FaCrown,
  FaDice,
  FaReceipt,
  FaRegPaperPlane,
} from "react-icons/fa";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import api from "../../config/config";
import toast from "react-hot-toast";
import useSessionSocket, { emitHostNavigate, useSplitEvents } from "../../hooks/useSessionSocket";
import { formatNPR } from "../../utills/formatNPR";
import {
  ConnectionPill,
  EmptyState,
  ErrorBanner,
  SkeletonCard,
} from "../../components/common/primitives";
import LoadingButton from "../../components/common/LoadingButton";
import PersonToggle from "../../components/common/PersonToggle";
import { ActionBar, Dialog, Face, FlowSteps, Notice, PageTitle } from "../../components/common/kit";
import { DrawNote } from "../../components/group/DrawParts";
import DrawOptions from "../../components/group/DrawOptions";
import DrawResult from "../../components/group/DrawResult";
import LuckyHistory from "../../components/group/LuckyHistory";
import ContributionManager from "../../components/split/ContributionManager";
import MethodPicker from "../../components/split/MethodPicker";
import useDraw from "../../hooks/useDraw";
import useDrawOptions from "../../hooks/useDrawOptions";
import { queryParam, buildPath } from "../../utills/helper";
import {
  calculateEqualSplit,
  calculatePercentageSplit,
  calculateCustomSplit,
  calculateItemSplit,
} from "../../utills/calculationEngine";
import { t } from "../../utills/i18n";
import { forgetMethod, isDraw, methodOfDraw, recallMethod } from "../../utills/shareMethods";

/** How the bill is shared, once nobody is changing it. */
const savedMethod = (split) => (split.draw ? methodOfDraw(split.draw) : split.splitType === "item_based" ? "equal" : split.splitType);

export default function SplitBreakdown() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [split, setSplit] = useState(null);
  const [groupMembers, setGroupMembers] = useState([]);
  const [notifying, setNotifying] = useState(false);
  const [settlingId, setSettlingId] = useState(null);
  const [confirmRow, setConfirmRow] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);

  // Dynamic split method controls
  const [activeMethod, setActiveMethod] = useState("equal");
  const [percentageDrafts, setPercentageDrafts] = useState({});
  const [customDrafts, setCustomDrafts] = useState({});
  // item index -> array of participant indexes sharing that item (default: everyone)
  const [itemAssignments, setItemAssignments] = useState({});
  const [methodDirty, setMethodDirty] = useState(false);
  const [savingMethod, setSavingMethod] = useState(false);

  const ensureMembersRequestedRef = useRef(new Set());
  // Read inside fetchSplit without making it a dependency (otherwise the first
  // keystroke in a draft would refetch everything and resubscribe sockets).
  const methodDirtyRef = useRef(false);
  useEffect(() => {
    methodDirtyRef.current = methodDirty;
  }, [methodDirty]);

  const splitId = queryParam(searchParams, "splitId");
  const sessionId = queryParam(searchParams, "sessionId");
  const type = searchParams.get("type");
  const groupId = queryParam(searchParams, "groupId");
  const roomId = type === "group" ? groupId : sessionId;

  const storedUser = JSON.parse(localStorage.getItem("user") || "{}");
  const currentUserId = storedUser?._id || storedUser?.id;

  const fetchSplit = useCallback(async () => {
    try {
      if (splitId) {
        const splitRes = await api.get(`/splits/${splitId}`, {
          headers: { "Cache-Control": "no-cache" },
        });
        const latestSplit = splitRes.data.split;
        setSplit(latestSplit);
        setLoadFailed(false);
        if (latestSplit.splitType && !methodDirtyRef.current) {
          // Method picked at creation time (applied once the bill total exists).
          const preferred = recallMethod(splitId);
          if (preferred && latestSplit.splitType === "equal" && Number(latestSplit.totalAmount) > 0) {
            setActiveMethod(preferred);
            setMethodDirty(true);
            forgetMethod(splitId);
          } else {
            setActiveMethod(savedMethod(latestSplit));
          }
        }
        return latestSplit;
      }
    } catch {
      setLoadFailed(true);
      toast.error(t("We could not load this bill"), { id: "load-split" });
    }
    return null;
  }, [splitId]);

  useEffect(() => {
    const fetchData = async () => {
      const latestSplit = await fetchSplit();

      try {
        if (type === "group" && splitId && groupId) {
          const groupRes = await api.get(`/groups/${groupId}`);
          const grp = groupRes.data.data || groupRes.data;
          const members = grp.members || [];
          setGroupMembers(members);

          const currentBreakdown = (latestSplit && latestSplit.breakdown) || [];
          const listed = new Set(currentBreakdown.map((b) => String(b.user?._id || "")));
          const ensureKey = `${splitId}:${groupId}`;
          if (
            latestSplit?.status !== "finalized" &&
            members.some((m) => !listed.has(String(m._id || m.id || m))) &&
            !ensureMembersRequestedRef.current.has(ensureKey)
          ) {
            try {
              ensureMembersRequestedRef.current.add(ensureKey);
              await api.post(`/splits/${splitId}/ensure-members`);
              await fetchSplit();
            } catch (e) {
              console.warn("ensure-members non-fatal:", e);
            }
          }
        }
      } catch (e) {
        console.warn("Failed to load group members", e);
      }
    };
    fetchData();
  }, [splitId, type, groupId, fetchSplit]);

  // The host is the split's creator.
  const isHost = Boolean(currentUserId && split?.createdBy) && String(split.createdBy) === String(currentUserId);
  // A finalized split is a record: it can be paid back, not changed.
  const canEdit = isHost && split?.status !== "finalized";

  const onHostNavigate = useCallback(
    (data) => {
      if (data?.path) navigate(data.path);
    },
    [navigate]
  );

  const onParticipantJoined = useCallback(
    (data) => {
      if (data?.participants) fetchSplit();
    },
    [fetchSplit]
  );

  const { connectionStatus } = useSessionSocket(
    roomId || sessionId,
    onParticipantJoined,
    onHostNavigate,
    null,
    fetchSplit
  );

  useSplitEvents(roomId || sessionId, splitId, fetchSplit);

  const totalAmount = Number(split?.totalAmount || 0);
  const breakdown = useMemo(() => split?.breakdown || [], [split?.breakdown]);

  // Merge group members if needed
  const mergedParticipants = useMemo(() => {
    if (type === "group" && groupMembers && groupMembers.length > 0) {
      const equalShare =
        totalAmount > 0
          ? Math.round((totalAmount / groupMembers.length) * 100) / 100
          : 0;
      // The breakdown also holds friends without an account, who are not group members.
      const listed = new Set(breakdown.map((b) => String(b.user?._id || b.user || "")));
      const missing = split?.status === "finalized" ? [] : groupMembers.filter((m) => !listed.has(String(m._id || m.id || m)));
      return [...breakdown, ...missing.map((m) => {
        return {
          name: m.fullName || m.name || m.email || "Participant",
          amount: equalShare,
          amountPaid: 0,
          paymentStatus: "unpaid",
          email: m.email || "",
          _missingFromBreakdown: true,
        };
      })];
    }
    return breakdown;
  }, [type, groupMembers, breakdown, totalAmount, split?.status]);

  const participantCount = mergedParticipants.length;
  // (Re)initialize drafts from the saved split whenever the member list
  // changes, unless the host is in the middle of editing.
  useEffect(() => {
    if (participantCount > 0 && !methodDirtyRef.current) {
      const evenPct = Math.round((100 / participantCount) * 100) / 100;
      const initialPcts = {};
      const initialCustoms = {};
      mergedParticipants.forEach((p, idx) => {
        initialPcts[idx] = p.percentage || evenPct;
        initialCustoms[idx] = p.amount || 0;
      });
      setPercentageDrafts(initialPcts);
      setCustomDrafts(initialCustoms);
    }
  }, [participantCount, mergedParticipants]);

  // Receipt line items (for the "By item" method).
  const billItems = useMemo(() => (split?.receipt?.items || []).map((item, index) => {
    const quantity = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
    return {
      index,
      name: item.name || "Item",
      quantity,
      lineTotal: Math.round(Number(item.price || 0) * quantity * 100) / 100,
      isCharge: /^vat & service charge$/i.test(String(item.name || "")),
    };
  }), [split?.receipt?.items]);

  // Items assigned to someone while entering the bill.
  useEffect(() => {
    if (!billItems.length || !mergedParticipants.length) return;
    const key = `itemAssignments:${splitId}`;
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      if (!saved) return;
      localStorage.removeItem(key);
      const personId = (p) => String(p.user?._id || p.participant?._id || p._id || "");
      setItemAssignments(Object.fromEntries(Object.entries(saved).flatMap(([index, ids]) => {
        const people = mergedParticipants.flatMap((p, i) => (ids.includes(personId(p)) ? [i] : []));
        return people.length ? [[index, people]] : [];
      })));
    } catch { /* start with everyone sharing everything */ }
  }, [billItems, mergedParticipants, splitId]);

  const toggleItemAssignee = (itemIndex, participantIndex) => {
    setItemAssignments((prev) => {
      const current = prev[itemIndex] ?? mergedParticipants.map((_, i) => i);
      const next = current.includes(participantIndex)
        ? current.filter((i) => i !== participantIndex)
        : [...current, participantIndex].sort((a, b) => a - b);
      return { ...prev, [itemIndex]: next };
    });
    setMethodDirty(true);
  };

  // Derived calculation based on chosen method
  const calculationResult = useMemo(() => {
    if (participantCount === 0 || totalAmount <= 0) return null;

    if (activeMethod === "equal") {
      const rows = calculateEqualSplit(totalAmount, mergedParticipants);
      return { type: "equal", rows, isValid: true, error: null };
    }

    if (activeMethod === "percentage") {
      const entries = mergedParticipants.map((p, idx) => ({
        participant: p,
        percentage: Number(percentageDrafts[idx] ?? 0),
      }));
      const res = calculatePercentageSplit(totalAmount, entries);
      return {
        type: "percentage",
        rows: res.rows,
        isValid: res.isValid,
        error: res.errorMessage,
        totalPct: res.totalPercentage,
        remainingPct: res.remainingPercentage,
      };
    }

    if (activeMethod === "custom") {
      const entries = mergedParticipants.map((p, idx) => ({
        participant: p,
        amount: Number(customDrafts[idx] ?? 0),
      }));
      const res = calculateCustomSplit(totalAmount, entries);
      return {
        type: "custom",
        rows: res.rows,
        isValid: res.isExact,
        error: res.errorMessage,
        totalAllocated: res.totalAllocated,
        remainingAmount: res.remainingAmount,
      };
    }

    if (activeMethod === "item_based") {
      const everyone = mergedParticipants.map((_, i) => String(i));
      const items = billItems.filter((item) => !item.isCharge).map((item) => ({
        ...item,
        price: item.lineTotal,
        assigned: (itemAssignments[item.index] ?? everyone).map(String),
      }));
      // VAT/service charge lines and paisa rounding are spread in proportion
      // to what each person ordered.
      const itemsTotal = items.reduce((sum, item) => sum + item.price, 0);
      const charges = Math.round((totalAmount - itemsTotal) * 100) / 100;
      const res = calculateItemSplit(items, everyone, { serviceCharge: Math.max(0, charges), discount: Math.max(0, -charges) });
      const rows = res.rows.map((row) => ({ ...row, amount: Number(row.share) }));
      const unassigned = res.unassignedItems.length;
      return {
        type: "item_based",
        rows,
        isValid: items.length > 0 && unassigned === 0,
        error: items.length === 0
          ? "This bill has no list of items. Pick another way to share it."
          : unassigned
            ? `${unassigned} item${unassigned > 1 ? "s have" : " has"} nobody. Tap who had ${unassigned > 1 ? "them" : "it"}.`
            : null,
      };
    }

    return null;
  }, [activeMethod, totalAmount, mergedParticipants, participantCount, percentageDrafts, customDrafts, billItems, itemAssignments]);

  // Record that a debtor has paid back everything they still owe, across each
  // creditor they owe (directed transfers from the settlement ledger).
  const canConfirmRepayment = (row) => {
    if (isHost) return true;
    const myRow = breakdown.find((b) => String(b.user?._id || "") === String(currentUserId));
    return Boolean(myRow) && (split?.settlement || []).some(
      (t) => String(t.fromParticipantId) === String(row._id) && String(t.toParticipantId) === String(myRow._id) && Number(t.remainingAmount) > 0
    );
  };

  const handleMarkRepaid = async (row) => {
    const owed = (split?.settlement || []).filter(
      (t) => String(t.fromParticipantId) === String(row._id) && Number(t.remainingAmount) > 0
    );
    if (!owed.length) return;
    setSettlingId(row._id);
    try {
      for (const debt of owed) {
        await api.post(`/splits/${splitId}/settlement-payments`, {
          fromParticipantId: debt.fromParticipantId,
          toParticipantId: debt.toParticipantId,
          amount: Number(debt.remainingAmount),
          method: "CASH",
          note: "Marked as received from the split breakdown",
        });
      }
      toast.success(t("{0} marked as paid", [row.name || t("Payment")]));
      await fetchSplit();
    } catch (err) {
      toast.error(t(err.response?.data?.message) || t("Could not record the repayment"));
      await fetchSplit();
    } finally {
      setSettlingId(null);
    }
  };

  const handleSaveMethod = async () => {
    if (!calculationResult?.isValid) {
      toast.error(calculationResult?.error || t("Check the shares first"));
      return;
    }
    setSavingMethod(true);
    try {
      const idOf = (v) => (v && typeof v === "object" ? v._id || v.id : v) || undefined;
      // Send only what the API needs to identify each person and their share.
      const newBreakdown = mergedParticipants.map((p, idx) => ({
        user: idOf(p.user),
        participant: idOf(p.participant),
        name: p.name,
        amount: calculationResult.rows[idx]?.amount ?? p.amount,
        ...(activeMethod === "percentage"
          ? { percentage: Number(calculationResult.rows[idx]?.percentage ?? percentageDrafts[idx] ?? 0) }
          : {}),
      }));

      await api.put(`/splits/${splitId}`, {
        // Item assignments are persisted as the exact amounts they produce.
        splitType: activeMethod === "item_based" ? "custom" : activeMethod,
        totalAmount,
        breakdown: newBreakdown,
      });

      setMethodDirty(false);
      await fetchSplit();
      toast.success(t("Shares saved"));
    } catch (err) {
      toast.error(t(err.response?.data?.message) || t("Could not save the shares"));
    } finally {
      setSavingMethod(false);
    }
  };

  const handleNotifyAll = async () => {
    if (!split?._id || breakdown.length === 0) {
      toast.error(t("No split data to notify about"));
      return;
    }

    setNotifying(true);
    const toastId = toast.loading(t("Sending emails..."));

    try {
      const { data } = await api.post("/nudge/split-summary", { splitId: split._id });
      toast.dismiss(toastId);
      if (!data.sent) toast.error(t("The emails could not be sent. Please try again later."));
      else if (data.failed) toast(t("Sent to {0} of {1} people. The rest could not be delivered.", [data.sent, data.totalRecipients]));
      else toast.success(data.sent === 1 ? t("Summary sent to 1 person") : t("Summary sent to {0} people", [data.sent]));
    } catch (err) {
      toast.dismiss(toastId);
      toast.error(t(err.response?.data?.message) || t("Could not send the emails"));
    } finally {
      setNotifying(false);
    }
  };

  const handleContinue = () => {
    const targetPath = buildPath("/split/calculated", { splitId, sessionId, type, groupId });
    if (roomId) emitHostNavigate(roomId, targetPath);
    navigate(targetPath);
  };

  const nameOf = (row, i) => row.name || row.user?.name || row.participant?.name || `Friend ${i + 1}`;
  const chooseMethod = (method) => {
    setActiveMethod(method);
    setMethodDirty(true);
    drawing.setError("");
  };
  const isEmpty = Boolean(split) && totalAmount <= 0;

  const drawing = useDraw(`/splits/${splitId}`, (saved) => {
    setSplit(saved);
    setActiveMethod(savedMethod(saved));
    setMethodDirty(false);
    toast.success(t("Shares saved"));
  });
  const drawOptions = useDrawOptions();
  const byChance = isDraw(activeMethod);
  const personId = (row) => String(row.user?._id || row.participant?._id || row._id || "");
  const drawPeople = breakdown.map((row, i) => ({ id: personId(row), name: nameOf(row, i) }));
  const drawIds = drawPeople.map((person) => person.id);
  const makeDraw = () => {
    const wrong = drawOptions.problem(activeMethod, drawIds, totalAmount);
    if (wrong) drawing.setError(wrong); else drawing.make(drawOptions.body(activeMethod, drawIds));
  };

  if (!split) {
    return (
      <DashboardShell hideBottomNav backTo="/dashboard">
        {loadFailed || !splitId ? (
          <ErrorBanner message={t("We could not open this bill. Check your internet and try again.")} onRetry={splitId ? fetchSplit : undefined} />
        ) : (
          <><SkeletonCard lines={3} /><SkeletonCard lines={5} /></>
        )}
      </DashboardShell>
    );
  }

  if (isEmpty) {
    return (
      <DashboardShell backTo="/dashboard">
        <PageTitle title={split.name || t("Your bill")} />
        <div className="card">
          <EmptyState
            icon={FaReceipt}
            art="receipt"
            heading={t("There is no bill here yet")}
            description={isHost ? t("Take a photo of it, or type what you bought.") : t("Your friend has not added it yet.")}
            action={isHost && (
              <LoadingButton size="lg" onClick={() => navigate(buildPath("/split/scan", { splitId, sessionId, type, groupId }))}>
                {t("Add the bill")}
              </LoadingButton>
            )}
          />
        </div>
      </DashboardShell>
    );
  }

  if (drawing.draw) return <DrawResult drawing={drawing} onAgain={makeDraw} listed={Boolean(split.groupId)} saveLabel={t("Save these shares")} note={t("Whoever paid at the shop gets the others' shares back.")} />;

  return (
    <DashboardShell hideBottomNav backTo="/dashboard">
      <FlowSteps step={4} />
      <PageTitle title={t("Share the bill")} aside={<ConnectionPill status={connectionStatus} />}>
        {split.name ? `${split.name}. ` : ""}{participantCount === 1 ? t("{0} for 1 person.", [formatNPR(totalAmount)]) : t("{0} for {1} people.", [formatNPR(totalAmount), participantCount])}
      </PageTitle>

      {split.settlementError && (
        <Notice tone="warn" role="alert">
          {t(split.settlementError)}. {canEdit ? t("Choose who paid and how to share it again.") : t("Ask the person who made this bill to fix it.")}
        </Notice>
      )}

      <DrawNote draw={split.draw} />

      {canEdit && (
        <MethodPicker value={activeMethod} disabled={savingMethod || Boolean(drawing.busy)} onChange={chooseMethod}>
          {byChance ? (
            <>
              <DrawOptions method={activeMethod} options={drawOptions} people={drawPeople} turns={Boolean(split.groupId)} onChange={() => { drawing.setError(""); setMethodDirty(true); }} />
              {!methodDirty && (
                <LoadingButton fullWidth className="mt-4" variant="outline" icon={activeMethod === "lucky" ? <FaCrown aria-hidden="true" /> : <FaDice aria-hidden="true" />} loading={drawing.busy === "draw"} loadingText={activeMethod === "lucky" ? t("Picking...") : t("Shuffling...")} onClick={makeDraw}>
                  {activeMethod === "lucky" ? t("Spin again") : t("Shuffle again")}
                </LoadingButton>
              )}
            </>
          ) : activeMethod === "item_based" && billItems.some((item) => !item.isCharge) && (
            <>
              <p className="text-base font-bold">{t("Tap who had each item")}</p>
              <p className="text-sm text-muted">{t("Tax and service are shared fairly by what each person ordered.")}</p>
              <ul className="mt-3 space-y-5">
                {billItems.filter((item) => !item.isCharge).map((item) => {
                  const assigned = itemAssignments[item.index] ?? mergedParticipants.map((_, i) => i);
                  return (
                    <li key={item.index}>
                      <p className="mb-2 flex items-baseline justify-between gap-3 text-base font-bold">
                        <span className="min-w-0 wrap-break-word">{item.name}</span>
                        <span className="shrink-0">{formatNPR(item.lineTotal)}</span>
                      </p>
                      <div className="flex flex-wrap gap-2" role="group" aria-label={t("Who shared {0}", [item.name])}>
                        {mergedParticipants.map((person, pIdx) => (
                          <PersonToggle key={pIdx} name={nameOf(person, pIdx)} on={assigned.includes(pIdx)} disabled={savingMethod} onClick={() => toggleItemAssignee(item.index, pIdx)} />
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </MethodPicker>
      )}
      {drawing.error && <Notice tone="bad" role="alert">{drawing.error}</Notice>}

      {/* The wheel decides who pays, so there is nobody to choose. */}
      {!(canEdit && methodDirty && activeMethod === "lucky") && (
        <ContributionManager
          split={split}
          participants={mergedParticipants}
          totalAmount={totalAmount}
          isHost={canEdit}
          me={methodDirty ? null : breakdown.find((row) => String(row.user?._id || "") === String(currentUserId || "-"))}
          onUpdated={() => fetchSplit()}
        />
      )}

      {/* Not decided yet: the old shares would look like the result. */}
      {!(canEdit && methodDirty && byChance) && <section aria-labelledby="shares" className="card">
        <h2 id="shares" className="mb-2 text-xl">{t("Each person's share")}</h2>
        {canEdit && calculationResult && !calculationResult.isValid && (
          <Notice tone="warn" className="mb-3" role="status">{calculationResult.error}</Notice>
        )}
        <ul className="divide-y divide-line">
          {mergedParticipants.map((b, i) => {
            const name = nameOf(b, i);
            const share = calculationResult?.rows[i]?.amount ?? Number(b.shareAmount ?? b.amount ?? 0);
            const paidBill = Number(b.paidAmount ?? 0);
            const net = b.netBalance !== undefined ? Number(b.netBalance) : paidBill - share;
            const owes = net < 0 ? Number(b.reimbursementRemaining ?? Math.abs(net)) : 0;
            const gets = (split.settlement || [])
              .filter((t) => String(t.toParticipantId) === String(b._id))
              .reduce((sum, t) => sum + Number(t.remainingAmount || 0), 0);
            const paidBack = Number(b.reimbursementPaid || 0);
            const isMe = String(b.user?._id || "") === String(currentUserId || "-");

            return (
              <li key={i} className="py-3">
                <div className="flex items-center gap-3">
                  <Face name={name} />
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-bold leading-snug wrap-break-word">{name}{isMe && <span className="font-medium text-muted"> {t("(you)")}</span>}</p>
                    {/* Balances are for the saved split, so hide them while it is being changed. */}
                    {!methodDirty && (
                      <p className={`text-sm font-bold ${owes > 0 ? "text-chilli" : "text-leaf-dark"}`}>
                        {owes > 0 ? t("Has to pay {0}", [formatNPR(owes)]) : gets > 0 ? t("Gets back {0}", [formatNPR(gets)]) : t("All done")}
                        {owes > 0 && paidBack > 0 && <span className="font-medium text-muted">{t(". Paid {0} so far", [formatNPR(paidBack)])}</span>}
                      </p>
                    )}
                  </div>

                  {canEdit && (activeMethod === "percentage" || activeMethod === "custom") ? (
                    <label className="flex shrink-0 items-center gap-1.5 text-lg font-bold">
                      {activeMethod === "custom" && <span aria-hidden="true">रु</span>}
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step={activeMethod === "percentage" ? "0.1" : "1"}
                        max={activeMethod === "percentage" ? "100" : undefined}
                        aria-label={activeMethod === "percentage" ? t("Percent for {0}", [name]) : t("Amount for {0}", [name])}
                        value={(activeMethod === "percentage" ? percentageDrafts : customDrafts)[i] ?? ""}
                        onChange={(e) => {
                          const setDrafts = activeMethod === "percentage" ? setPercentageDrafts : setCustomDrafts;
                          setDrafts((drafts) => ({ ...drafts, [i]: e.target.value }));
                          setMethodDirty(true);
                        }}
                        className="field w-24! px-2! text-right font-bold! sm:w-28!"
                      />
                      {activeMethod === "percentage" && <span aria-hidden="true">%</span>}
                    </label>
                  ) : (
                    <p className="shrink-0 font-display text-xl font-bold">{formatNPR(share)}</p>
                  )}
                </div>

                {!methodDirty && owes > 0 && b._id && !b._missingFromBreakdown && canConfirmRepayment(b) && (
                  <button
                    type="button"
                    onClick={() => setConfirmRow({ row: b, name, owes })}
                    disabled={settlingId === b._id}
                    className="mt-2 min-h-12 w-full rounded-xl border-2 border-line px-4 text-base font-bold hover:border-leaf disabled:opacity-50 sm:ml-15 sm:w-auto"
                  >
                    {settlingId === b._id ? t("Saving...") : t("{0} has paid", [name.split(" ")[0]])}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>}

      {canEdit && activeMethod === "lucky" && split.groupId && <LuckyHistory groupId={split.groupId} onFair={drawOptions.hearFair} />}

      {isHost && !methodDirty && (
        <LoadingButton fullWidth variant="outline" loading={notifying} loadingText={t("Sending...")} onClick={handleNotifyAll} icon={<FaRegPaperPlane aria-hidden="true" />}>
          {t("Email everyone their share")}
        </LoadingButton>
      )}

      {confirmRow && (
        <Dialog title={t("Has {0} paid?", [confirmRow.name.split(" ")[0]])} onClose={() => setConfirmRow(null)}>
          <p className="text-base">{t("This marks {0} from {1} as paid in cash. Only say yes if the money has been received.", [<strong>{formatNPR(confirmRow.owes)}</strong>, confirmRow.name])}</p>
          <div className="mt-5 grid gap-3">
            <LoadingButton fullWidth size="lg" onClick={() => { const { row } = confirmRow; setConfirmRow(null); handleMarkRepaid(row); }}>
              {t("Yes, {0} received", [formatNPR(confirmRow.owes)])}
            </LoadingButton>
            <LoadingButton fullWidth variant="outline" onClick={() => setConfirmRow(null)}>{t("Not yet")}</LoadingButton>
          </div>
        </Dialog>
      )}

      <ActionBar>
        {canEdit && methodDirty && byChance ? (
          <LoadingButton fullWidth size="lg" icon={activeMethod === "lucky" ? <FaCrown aria-hidden="true" /> : <FaDice aria-hidden="true" />} loading={drawing.busy === "draw"} loadingText={activeMethod === "lucky" ? t("Picking...") : t("Shuffling...")} onClick={makeDraw}>
            {activeMethod === "lucky" ? t("Spin the wheel") : t("Shuffle the bill")}
          </LoadingButton>
        ) : canEdit && methodDirty ? (
          <LoadingButton fullWidth size="lg" loading={savingMethod} loadingText={t("Saving...")} disabled={!calculationResult?.isValid} onClick={handleSaveMethod}>
            {t("Save these shares")}
          </LoadingButton>
        ) : (
          <LoadingButton fullWidth size="lg" onClick={handleContinue}>{t("Next: who pays who")}</LoadingButton>
        )}
      </ActionBar>
    </DashboardShell>
  );
}
