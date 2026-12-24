/**
 * @fileoverview Home. Answers three questions, in this order:
 *               1. Do I owe anyone, or does anyone owe me?
 *               2. What can I do here? (split a bill, join a friend)
 *               3. What happened with my bills?
 *
 * @module pages/Dashboard/Home
 */
import { useState, useEffect } from "react";
import { FaReceipt, FaArrowUp, FaArrowDown, FaCheck, FaChevronRight } from "react-icons/fa";
import { Link } from "react-router-dom";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import api from "../../config/config";
import { formatNPR } from "../../utills/formatNPR";
import { myBalance, listNames } from "../../utills/balance";
import { EmptyState, ErrorBanner, SplitCardSkeleton, BalanceCardSkeleton } from "../../components/common/primitives";
import { CountUp } from "../../components/common/motion";
import { Faces } from "../../components/common/kit";
import { useAuth } from "../../context/authState";
import { buildPath } from "../../utills/helper";

const RECENT = 8;

function Balance({ kind, amount, people }) {
  const pay = kind === "pay";
  const Icon = amount <= 0 ? FaCheck : pay ? FaArrowUp : FaArrowDown;
  const active = amount > 0;
  return (
    <div className={`rounded-3xl p-5 ${!active ? "border border-line bg-white" : pay ? "bg-chilli text-white" : "bg-leaf text-white"}`}>
      <p className="flex items-center gap-2.5 text-base font-bold">
        <span className={`flex h-9 w-9 items-center justify-center rounded-full ${active ? "bg-white/20" : "bg-mint-soft text-leaf"}`}>
          <Icon aria-hidden="true" />
        </span>
        {pay ? "You need to pay" : "You will get"}
      </p>
      <p className="mt-2 font-display text-4xl font-bold wrap-break-word"><CountUp value={amount} /></p>
      <p className={`text-base ${active ? "text-white" : "text-muted"}`}>
        {active ? `${pay ? "to" : "from"} ${listNames(people)}` : pay ? "You owe nobody" : "Nobody owes you"}
      </p>
    </div>
  );
}

/** One short sentence that says where this bill stands for the reader. */
function statusOf(split, userId) {
  if (Number(split.totalAmount || 0) <= 0) return { text: "Add the bill", style: "bg-marigold-soft text-[#6b4700]" };
  const { pay, get } = myBalance(split, userId);
  if (pay > 0) return { text: `You pay ${formatNPR(pay)}`, style: "bg-chilli-soft text-chilli" };
  if (get > 0) return { text: `You get ${formatNPR(get)}`, style: "bg-mint-soft text-leaf-dark" };
  if (split.isFullySettled) return { text: "All done", style: "bg-page text-muted" };
  return { text: "Nothing for you to pay", style: "bg-page text-muted" };
}

const routeOf = (split) => {
  const params = {
    splitId: split._id,
    sessionId: split.sessionId,
    groupId: split.groupId,
    type: split.groupId ? "group" : split.sessionId ? "session" : null,
  };
  // A split without a bill has nothing to show yet, so go straight to adding it.
  return buildPath(Number(split.totalAmount || 0) > 0 ? "/split/breakdown" : "/split/scan", params);
};

export default function Home() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [splits, setSplits] = useState([]);
  const [attempt, setAttempt] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const userId = user?._id || user?.id;

  useEffect(() => {
    let active = true;
    api.get("/splits", { params: { limit: 100 } })
      .then((res) => { if (active) { setSplits(res.data.splits || []); setFailed(false); } })
      .catch((err) => { console.error("Dashboard fetch error:", err); if (active) setFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);

  const total = splits.reduce((sum, split) => {
    const b = myBalance(split, userId);
    return {
      pay: sum.pay + b.pay,
      get: sum.get + b.get,
      payTo: [...sum.payTo, ...b.payTo],
      getFrom: [...sum.getFrom, ...b.getFrom],
    };
  }, { pay: 0, get: 0, payTo: [], getFrom: [] });

  const firstName = user?.name ? user.name.split(" ")[0] : "friend";

  return (
    <DashboardShell>
      <div className="flex items-end justify-between gap-3 overflow-hidden">
        <h1 className="pb-3 text-3xl sm:text-4xl">Namaste, {firstName}</h1>
        <img src="/art/friends.webp" alt="" className="-mb-5 w-40 animate-peek sm:-mb-7 sm:w-64" />
      </div>

      {failed && (
        <ErrorBanner
          message="We could not load your bills. Check your internet and try again."
          onRetry={() => { setLoading(true); setFailed(false); setAttempt((n) => n + 1); }}
        />
      )}

      {!failed && (
        <section aria-label="Your money" className="grid gap-3 sm:grid-cols-2">
          {loading ? (
            <><BalanceCardSkeleton /><BalanceCardSkeleton /></>
          ) : (
            <>
              <Balance kind="pay" amount={total.pay} people={total.payTo} />
              <Balance kind="get" amount={total.get} people={total.getFrom} />
            </>
          )}
        </section>
      )}

      <section aria-labelledby="actions">
        <h2 id="actions" className="mb-3 text-2xl">What do you want to do?</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            { to: "/split/create", art: "receipt", title: "Split a bill", hint: "Share the cost with friends", style: "bg-marigold" },
            { to: "/join-session", art: "phone", title: "Join a friend", hint: "Scan their QR code or use a link", style: "bg-[#c9dcff]" },
          ].map(({ to, art, title, hint, style }) => (
            <Link key={to} to={to} className={`press group flex min-h-32 items-center gap-4 overflow-hidden rounded-3xl p-4 ${style}`}>
              <img src={`/art/${art}.webp`} alt="" className="-my-2 h-28 w-24 shrink-0 object-contain transition-[scale,rotate] duration-500 ease-spring group-hover:scale-110 group-hover:-rotate-6" />
              <span className="min-w-0 flex-1">
                <span className="block font-display text-2xl font-bold">{title}</span>
                <span className="block text-sm">{hint}</span>
              </span>
              <FaChevronRight aria-hidden="true" />
            </Link>
          ))}
        </div>
      </section>

      <section aria-labelledby="bills">
        <h2 id="bills" className="mb-3 text-2xl">Your bills</h2>
        {loading ? (
          <div className="space-y-3"><SplitCardSkeleton /><SplitCardSkeleton /></div>
        ) : splits.length === 0 ? (
          !failed && (
            <div className="card">
              <EmptyState
                icon={FaReceipt}
                art="steamer"
                heading="No bills yet"
                description="Had momo with friends? Tap “Split a bill” and we will do the maths."
              />
            </div>
          )
        ) : (
          <ul className="space-y-3">
            {(showAll ? splits : splits.slice(0, RECENT)).map((split) => {
              const title = split.name || split.sessionName || split.notes || split.receipt?.restaurant || "Bill";
              const people = split.breakdown?.length ? split.breakdown : split.participants || [];
              const names = people.map((p) => p.name || p.user?.name || p.participant?.name || "Friend");
              const amount = Number(split.totalAmount || 0);
              const status = statusOf(split, userId);
              return (
                <li key={split._id || split.id}>
                  <Link to={routeOf(split)} className="card flex flex-col gap-3 transition-colors hover:border-leaf">
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block text-lg font-bold leading-snug wrap-break-word">{title}</span>
                        <span className="block text-sm text-muted">
                          {split.createdAt ? new Date(split.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) : "Recent"}
                        </span>
                      </span>
                      {amount > 0 && <span className="shrink-0 font-display text-xl font-bold">{formatNPR(amount)}</span>}
                    </span>
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <Faces names={names} />
                      <span className={`rounded-full px-3.5 py-1.5 text-sm font-bold ${status.style}`}>{status.text}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {!showAll && splits.length > RECENT && (
          <button type="button" onClick={() => setShowAll(true)} className="mt-3 min-h-13 w-full rounded-2xl border-2 border-line bg-white text-base font-bold hover:border-leaf">
            Show all {splits.length} bills
          </button>
        )}
      </section>
    </DashboardShell>
  );
}
