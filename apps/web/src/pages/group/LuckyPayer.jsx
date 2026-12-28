/**
 * @fileoverview Lucky Payer: a wheel picks who pays the bill, either for
 *               everyone to pay back or as a treat.
 * @module pages/group/LuckyPayer
 */
import { useCallback, useState } from "react";
import { useParams } from "react-router-dom";
import { FaGift, FaSyncAlt, FaUserFriends } from "react-icons/fa";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import Switch from "../../components/layout/Dashboard/Switch";
import { ErrorBanner, SkeletonCard } from "../../components/common/primitives";
import { ActionBar, Choice, Face, Notice, PageTitle } from "../../components/common/kit";
import { Confetti } from "../../components/common/motion";
import LoadingButton from "../../components/common/LoadingButton";
import { BillBasics, PeopleTaps, ResultHeading, ShareCard, TotalCheck } from "../../components/group/DrawParts";
import LuckyHistory from "../../components/group/LuckyHistory";
import LuckyWheel from "../../components/group/LuckyWheel";
import useDraw from "../../hooks/useDraw";
import useGroupBalance from "../../hooks/useGroupBalance";
import { formatNPR } from "../../utills/formatNPR";
import { t } from "../../utills/i18n";
import { firstName } from "../../utills/payment";

const flip = (set) => (id) => set((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });

/** First the wheel, then the person it stopped at. Mounted again for every draw. */
function Pick({ draw, onShown }) {
  const [landed, setLanded] = useState(false);
  const who = firstName(draw.payerName);
  if (!landed) {
    return (
      <>
        <ResultHeading className="text-center text-3xl">{t("Who is it going to be?")}</ResultHeading>
        <LuckyWheel people={draw.people.filter((person) => person.canBePicked)} winnerId={draw.payerId} onDone={() => { setLanded(true); onShown(); }} />
        {draw.fair && draw.people.some((person) => !person.canBePicked) && <p className="text-center text-base text-muted">{t("Only people whose turn is still to come are on the wheel.")}</p>}
      </>
    );
  }
  return (
    <>
      <section className="rounded-3xl bg-leaf p-6 text-center text-white">
        <Confetti />
        <img src="/art/crown.webp" alt="" className="mx-auto h-24 w-auto animate-pop object-contain" />
        <Face name={draw.payerName} size="lg" className="mx-auto mt-2 animate-pop ring-4 ring-white" />
        <ResultHeading className="mt-3 text-3xl wrap-anywhere">{t("{0} pays today!", [draw.payerName])}</ResultHeading>
        <p className="mt-1 font-display text-5xl font-bold wrap-break-word">{formatNPR(draw.amount)}</p>
        <p className="mt-1 text-base wrap-anywhere">{draw.name}</p>
      </section>
      {draw.mode === "TREAT" ? (
        <Notice tone="good">{t("This is a treat from {0}. Nobody owes anything.", [<strong>{who}</strong>])}</Notice>
      ) : (
        <section aria-labelledby="shares">
          <h2 id="shares" className="mb-3 text-2xl">{t("Everyone's share")}</h2>
          <ul className="mb-3 grid gap-3 sm:grid-cols-2">
            {draw.people.map((person) => <ShareCard key={person.id} person={person} total={draw.amount} note={person.id === draw.payerId ? t("Pays at the shop") : t("Pays {0} back", [who])} />)}
          </ul>
          <TotalCheck people={draw.people} total={draw.amount} />
        </section>
      )}
    </>
  );
}

export default function LuckyPayer() {
  const { groupId } = useParams();
  const { balance, state, refresh } = useGroupBalance(groupId, { live: false });
  const { draw, busy, error, setError, make, save, drop } = useDraw(groupId);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState("SHARE");
  const [out, setOut] = useState(() => new Set());
  const [safe, setSafe] = useState(() => new Set());
  // Until someone chooses, do what this group did last time.
  const [fairChoice, setFairChoice] = useState(null);
  const [fairBefore, setFairBefore] = useState(false);
  const [shownId, setShownId] = useState(null);
  const hearFair = useCallback((value) => setFairBefore(value), []);
  const fair = fairChoice ?? fairBefore;

  const back = `/group/${groupId}/settlement`;
  if (state !== "ready") {
    return (
      <DashboardShell backTo={back} hideBottomNav>
        {state === "loading" ? <SkeletonCard lines={5} /> : <ErrorBanner message={t("We could not load this group. Check your internet and try again.")} onRetry={refresh} />}
      </DashboardShell>
    );
  }

  if (draw) {
    const shown = shownId === draw.id;
    return (
      <DashboardShell onBack={drop} hideBottomNav>
        <Pick key={draw.id} draw={draw} onShown={() => setShownId(draw.id)} />
        {error && <Notice tone="bad" role="alert">{error}</Notice>}
        {shown && (
          <>
            <p className="text-base text-muted">{t("Nothing is saved yet. A pick you do not use still shows in the list of picks.")}</p>
            <LoadingButton fullWidth variant="outline" disabled={Boolean(busy)} onClick={drop}>{t("Do not use this pick")}</LoadingButton>
            <ActionBar>
              <LoadingButton fullWidth size="lg" loading={busy === "save"} loadingText={t("Saving...")} onClick={save}>{t("Yes, save this bill")}</LoadingButton>
            </ActionBar>
          </>
        )}
      </DashboardShell>
    );
  }

  const everyone = balance.people.filter((person) => person.isMember || !person.hasAccount);
  const chosen = everyone.filter((person) => !out.has(person.id));
  const edit = (set) => (value) => { set(value); setError(""); };
  const problem = () => {
    if (!name.trim()) return t("Type what it was for");
    if (Math.round(Number(amount || 0) * 100) <= 0) return t("Type how much it was");
    if (!chosen.length) return t("Choose who is in");
    if (chosen.every((person) => safe.has(person.id))) return t("At least one person must be in the draw");
    return "";
  };
  const spin = () => {
    const wrong = problem();
    if (wrong) { setError(wrong); return; }
    make({
      kind: "LUCKY", name: name.trim(), amount: Number(amount), mode, fair,
      people: chosen.map((person) => person.id), excluded: chosen.filter((person) => safe.has(person.id)).map((person) => person.id),
    });
  };

  return (
    <DashboardShell backTo={back} hideBottomNav>
      <PageTitle title={t("Lucky Payer")}>{t("Spin the wheel to see who pays the bill.")}</PageTitle>
      <BillBasics name={name} amount={amount} onName={edit(setName)} onAmount={edit(setAmount)} />

      <section className="card">
        <h2 id="mode" className="text-xl">{t("What happens after?")}</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2" role="group" aria-labelledby="mode">
          <Choice icon={FaUserFriends} title="One pays, everyone shares" hint="The others pay their share back later." selected={mode === "SHARE"} onClick={() => setMode("SHARE")} />
          <Choice icon={FaGift} title="It is a treat" hint="One person pays it all. Nobody owes anything." selected={mode === "TREAT"} onClick={() => setMode("TREAT")} />
        </div>
      </section>

      <section className="card space-y-5">
        <PeopleTaps title={t("Who is in?")} hint={t("Tap a name to take them out.")} people={everyone} out={out} onToggle={edit(flip(setOut))} />
        {chosen.length > 0 && (
          <div className="border-t border-line pt-5">
            <PeopleTaps title={t("Who can be picked?")} hint={t("Tap a name to keep them off the wheel. They stay on the bill.")} people={chosen} out={safe} onToggle={edit(flip(setSafe))} />
          </div>
        )}
        <div className="border-t border-line pt-3">
          <Switch icon={FaSyncAlt} label={t("Take turns")} on={fair} onClick={() => setFairChoice(!fair)} className="flex min-h-14 w-full items-center gap-3 rounded-xl text-base font-bold" />
          <p className="text-base text-muted">{t("Nobody is picked again until everyone has had a turn.")}</p>
        </div>
      </section>

      {error && <Notice tone="bad" role="alert">{error}</Notice>}
      <LuckyHistory groupId={groupId} onFair={hearFair} />
      <ActionBar>
        <LoadingButton fullWidth size="lg" loading={busy === "draw"} loadingText={t("Picking...")} onClick={spin}>{t("Who's paying today?")}</LoadingButton>
      </ActionBar>
    </DashboardShell>
  );
}
