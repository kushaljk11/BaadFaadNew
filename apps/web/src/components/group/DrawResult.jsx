/**
 * @fileoverview The result of a shuffle or a spin, as a screen of its own: the
 *               dice roll or the wheel turns, then it can be saved or not.
 * @module components/group/DrawResult
 */
import { useCallback, useEffect, useState } from "react";
import { FaDice, FaDiceFive, FaDiceFour, FaDiceOne, FaDiceSix, FaDiceThree, FaDiceTwo } from "react-icons/fa";
import DashboardShell from "../layout/Dashboard/DashboardShell";
import { ActionBar, Face, Notice } from "../common/kit";
import LoadingButton from "../common/LoadingButton";
import { Confetti } from "../common/motion";
import { ResultHeading, ShareCard, TotalCheck } from "./DrawParts";
import LuckyWheel from "./LuckyWheel";
import { formatNPR } from "../../utills/formatNPR";
import { t } from "../../utills/i18n";
import { prefersStill } from "../../utills/motion";
import { firstName } from "../../utills/payment";

const DICE = [FaDiceOne, FaDiceThree, FaDiceFive, FaDiceTwo, FaDiceSix, FaDiceFour];
const ROLL_MS = 1500;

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
function Shares({ draw, note, waiting, onShown }) {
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
          <ShareCard key={person.id} person={person} total={draw.amount} delay={Math.min(i, 12) * 70} hidden={hide ? <Die start={i} className="text-3xl" /> : null} />
        ))}
      </ul>
      {!hide && (
        <>
          <TotalCheck people={draw.people} total={draw.amount} />
          {note && <p className="text-base text-muted">{note}</p>}
        </>
      )}
    </>
  );
}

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

/**
 * `drawing` comes from useDraw. `note` is said under shuffled shares, `listed` is
 * whether unused picks can be seen by a group.
 */
export default function DrawResult({ drawing, onAgain, saveLabel, note, listed }) {
  const { draw, busy, error, save, drop } = drawing;
  const [shownId, setShownId] = useState(null);
  const lucky = draw.kind === "LUCKY";
  const shown = shownId === draw.id && busy !== "draw";
  const onShown = useCallback(() => setShownId(draw.id), [draw.id]);
  return (
    <DashboardShell onBack={drop} hideBottomNav>
      {lucky ? <Pick key={draw.id} draw={draw} onShown={onShown} /> : (
        <>
          <div>
            <ResultHeading className="text-3xl">{t("Who pays what")}</ResultHeading>
            <p className="mt-1 text-base text-muted wrap-anywhere">{draw.name}, {formatNPR(draw.amount)}. {t("Nothing is saved yet.")}</p>
          </div>
          <Shares key={draw.id} draw={draw} note={note} waiting={busy === "draw"} onShown={onShown} />
          <div className="grid gap-3 sm:grid-cols-2">
            <LoadingButton fullWidth variant="outline" icon={<FaDice aria-hidden="true" />} loading={busy === "draw"} loadingText={t("Shuffling...")} disabled={!shown || Boolean(busy)} onClick={onAgain}>{t("Shuffle again")}</LoadingButton>
            <LoadingButton fullWidth variant="ghost" disabled={Boolean(busy)} onClick={drop}>{t("Go back")}</LoadingButton>
          </div>
        </>
      )}
      {error && <Notice tone="bad" role="alert">{error}</Notice>}
      {lucky && shown && (
        <>
          <p className="text-base text-muted">{listed ? t("Nothing is saved yet. A pick you do not use still shows in the list of picks.") : t("Nothing is saved yet.")}</p>
          <LoadingButton fullWidth variant="outline" disabled={Boolean(busy)} onClick={drop}>{t("Do not use this pick")}</LoadingButton>
        </>
      )}
      {(!lucky || shown) && (
        <ActionBar>
          <LoadingButton fullWidth size="lg" loading={busy === "save"} loadingText={t("Saving...")} disabled={!shown || Boolean(busy)} onClick={save}>{saveLabel}</LoadingButton>
        </ActionBar>
      )}
    </DashboardShell>
  );
}
