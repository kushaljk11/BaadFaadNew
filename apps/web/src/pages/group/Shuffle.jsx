/**
 * @fileoverview BaadFaad Shuffle: chance decides how much of a bill each person
 *               pays. Shown first, shuffled again if wanted, saved only on request.
 * @module pages/group/Shuffle
 */
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { FaDice, FaDiceFive, FaDiceFour, FaDiceOne, FaDiceSix, FaDiceThree, FaDiceTwo } from "react-icons/fa";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import { ErrorBanner, SkeletonCard } from "../../components/common/primitives";
import { ActionBar, Notice, PageTitle } from "../../components/common/kit";
import LoadingButton from "../../components/common/LoadingButton";
import MoneyInput from "../../components/common/MoneyInput";
import { BillBasics, PeopleTaps, ResultHeading, ShareCard, TotalCheck } from "../../components/group/DrawParts";
import useDraw from "../../hooks/useDraw";
import useGroupBalance from "../../hooks/useGroupBalance";
import { useAuth } from "../../context/authState";
import { formatNPR } from "../../utills/formatNPR";
import { t } from "../../utills/i18n";
import { prefersStill } from "../../utills/motion";

const DICE = [FaDiceOne, FaDiceThree, FaDiceFive, FaDiceTwo, FaDiceSix, FaDiceFour];
const ROLL_MS = 1500;
const paisa = (value) => Math.round(Number(value || 0) * 100);

/** A die that keeps showing another side while it tumbles. */
function Die({ start = 0, className = "" }) {
  const [side, setSide] = useState(start);
  useEffect(() => {
    if (prefersStill()) return undefined;
    const timer = setInterval(() => setSide((now) => now + 1), 140);
    return () => clearInterval(timer);
  }, []);
  const Side = DICE[side % DICE.length];
  return <span aria-hidden="true" className={`tumble inline-block ${className}`}><Side /></span>;
}

/** Mounted again for every draw, so each one rolls before it is shown. */
function Result({ draw, payerName, waiting, onShown }) {
  const [rolling, setRolling] = useState(() => !prefersStill());
  useEffect(() => {
    if (!rolling) { onShown(); return undefined; }
    const timer = setTimeout(() => setRolling(false), ROLL_MS);
    return () => clearTimeout(timer);
  }, [rolling, onShown]);
  const hide = rolling || waiting;
  return (
    <>
      <p className="sr-only" role="status">
        {hide ? t("Shuffling...") : draw.people.map((person) => `${person.name}: ${formatNPR(person.amount)}`).join(", ")}
      </p>
      <ul className="grid gap-3 sm:grid-cols-2" aria-busy={hide}>
        {draw.people.map((person, i) => (
          <ShareCard
            key={person.id} person={person} total={draw.amount} delay={Math.min(i, 12) * 70}
            note={person.id === draw.payerId ? t("Paid at the shop") : null}
            hidden={hide ? <Die start={i} className="text-3xl" /> : null}
          />
        ))}
      </ul>
      {!hide && (
        <>
          <TotalCheck people={draw.people} total={draw.amount} />
          {draw.people.length > 1 && <p className="text-base text-muted">{t("{0} paid at the shop. The others pay their share back.", [<strong>{payerName}</strong>])}</p>}
        </>
      )}
    </>
  );
}

export default function Shuffle() {
  const { groupId } = useParams();
  const { user } = useAuth();
  const me = String(user?._id || user?.id || "");
  const { balance, state, refresh } = useGroupBalance(groupId, { live: false });
  const { draw, busy, error, setError, make, save, drop } = useDraw(groupId);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [out, setOut] = useState(() => new Set());
  const [payerId, setPayerId] = useState(me);
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [shownId, setShownId] = useState(null);

  const back = `/group/${groupId}/settlement`;
  if (state !== "ready") {
    return (
      <DashboardShell backTo={back} hideBottomNav>
        {state === "loading" ? <SkeletonCard lines={5} /> : <ErrorBanner message={t("We could not load this group. Check your internet and try again.")} onRetry={refresh} />}
      </DashboardShell>
    );
  }

  const everyone = balance.people.filter((person) => person.isMember || !person.hasAccount);
  const chosen = everyone.filter((person) => !out.has(person.id));
  const payer = chosen.find((person) => person.id === payerId) || chosen[0];
  const edit = (set) => (value) => { set(value); setError(""); };
  const toggle = (id) => {
    setError("");
    setOut((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  };

  const problem = () => {
    const [total, least, most] = [paisa(amount), paisa(min), paisa(max)];
    if (!name.trim()) return t("Type what it was for");
    if (total <= 0) return t("Type how much it was");
    if (!chosen.length) return t("Choose who shares it");
    if (least && most && least > most) return t("The least can not be more than the most");
    if (least * chosen.length > total) return t("The least per person is too much for this bill");
    if (most && most * chosen.length < total) return t("The most per person is too little to cover this bill");
    return "";
  };
  const shuffle = () => {
    const wrong = problem();
    if (wrong) { setError(wrong); return; }
    make({
      kind: "SHUFFLE", name: name.trim(), amount: Number(amount), payerId: payer.id, people: chosen.map((person) => person.id),
      ...(paisa(min) ? { min: Number(min) } : {}), ...(paisa(max) ? { max: Number(max) } : {}),
    });
  };

  if (draw) {
    const shown = shownId === draw.id && busy !== "draw";
    return (
      <DashboardShell onBack={drop} hideBottomNav>
        <div>
          <ResultHeading className="text-3xl">{t("Who pays what")}</ResultHeading>
          <p className="mt-1 text-base text-muted wrap-anywhere">{draw.name}, {formatNPR(draw.amount)}. {t("Nothing is saved yet.")}</p>
        </div>
        <Result key={draw.id} draw={draw} payerName={draw.payerName} waiting={busy === "draw"} onShown={() => setShownId(draw.id)} />
        <div className="grid gap-3 sm:grid-cols-2">
          <LoadingButton fullWidth variant="outline" icon={<FaDice aria-hidden="true" />} loading={busy === "draw"} loadingText={t("Shuffling...")} disabled={!shown || Boolean(busy)} onClick={shuffle}>{t("Shuffle again")}</LoadingButton>
          <LoadingButton fullWidth variant="ghost" disabled={Boolean(busy)} onClick={drop}>{t("Change the bill")}</LoadingButton>
        </div>
        {error && <Notice tone="bad" role="alert">{error}</Notice>}
        <ActionBar>
          <LoadingButton fullWidth size="lg" loading={busy === "save"} loadingText={t("Saving...")} disabled={!shown || Boolean(busy)} onClick={save}>{t("Save this bill")}</LoadingButton>
        </ActionBar>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell backTo={back} hideBottomNav>
      <PageTitle title={t("BaadFaad Shuffle")}>{t("Roll the dice: chance decides how much each person pays.")}</PageTitle>
      <BillBasics name={name} amount={amount} onName={edit(setName)} onAmount={edit(setAmount)} />

      <section className="card space-y-5">
        <PeopleTaps title={t("Who shares it?")} hint={t("Tap a name to take them out.")} people={everyone} out={out} onToggle={toggle} />
        {chosen.length > 0 && (
          <div>
            <label htmlFor="payer" className="mb-1.5 block text-base font-bold">{t("Who paid at the shop?")}</label>
            <select id="payer" value={payer.id} onChange={(e) => setPayerId(e.target.value)} className="field">
              {chosen.map((person) => <option key={person.id} value={person.id}>{person.id === me ? t("{0} (you)", [person.name]) : person.name}</option>)}
            </select>
          </div>
        )}
      </section>

      <section className="card">
        <h2 className="text-xl">{t("Set limits")}</h2>
        <p className="text-base text-muted">{t("Only if you want: the least and the most one person can get.")}</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <MoneyInput label={t("Least per person")} value={min} onChange={edit(setMin)} />
          <MoneyInput label={t("Most per person")} value={max} onChange={edit(setMax)} />
        </div>
      </section>

      {error && <Notice tone="bad" role="alert">{error}</Notice>}
      <ActionBar>
        <LoadingButton fullWidth size="lg" icon={<FaDice aria-hidden="true" />} loading={busy === "draw"} loadingText={t("Shuffling...")} onClick={shuffle}>{t("Shuffle the bill")}</LoadingButton>
      </ActionBar>
    </DashboardShell>
  );
}
