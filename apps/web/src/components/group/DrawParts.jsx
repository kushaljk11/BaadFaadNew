/**
 * @fileoverview Pieces shared by BaadFaad Shuffle and Lucky Payer.
 * @module components/group/DrawParts
 */
import { useEffect, useRef } from "react";
import { FaCheckCircle, FaExclamationTriangle } from "react-icons/fa";
import MoneyInput from "../common/MoneyInput";
import PersonToggle from "../common/PersonToggle";
import { Face, Notice } from "../common/kit";
import { firstName } from "../../utills/payment";
import { formatNPR } from "../../utills/formatNPR";
import { faceColor } from "../../utills/faces";
import { t } from "../../utills/i18n";

/** What it was for and how much. */
export function BillBasics({ name, amount, onName, onAmount }) {
  return (
    <section className="card space-y-5">
      <div>
        <label htmlFor="billName" className="mb-1.5 block text-base font-bold">{t("What was it for?")}</label>
        <input id="billName" type="text" maxLength={100} value={name} onChange={(e) => onName(e.target.value)} className="field" />
      </div>
      <MoneyInput label={t("How much was it?")} value={amount} onChange={onAmount} />
    </section>
  );
}

/** Tap people in or out. `out` is a Set of the ids left out. */
export function PeopleTaps({ title, hint, people, out, onToggle }) {
  return (
    <div role="group" aria-label={title}>
      <h2 className="text-xl">{title}</h2>
      <p className="text-base text-muted">{hint}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {people.map((person) => <PersonToggle key={person.id} name={person.name} on={!out.has(person.id)} onClick={() => onToggle(person.id)} />)}
      </div>
    </div>
  );
}

/** Moves the keyboard and screen reader to a result that has replaced the form. */
export function ResultHeading({ children, className = "" }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.focus(); }, []);
  return <h1 ref={ref} tabIndex={-1} className={`outline-none! ${className}`}>{children}</h1>;
}

/** One person's part of the bill, in their own colour. `hidden` while it is still being drawn. */
export function ShareCard({ person, total, hidden = null, delay = 0, note }) {
  const [background, color] = faceColor(person.name);
  const part = total > 0 ? (person.amount / total) * 100 : 0;
  return (
    <li className="rounded-2xl p-4" style={{ background, color }}>
      <div className="flex items-center gap-3">
        <Face name={person.name} className="ring-3 ring-white" />
        <span className="min-w-0 flex-1 text-base font-bold leading-snug wrap-anywhere">
          {person.name}
          {note && <span className="block text-sm font-medium">{note}</span>}
        </span>
        {hidden || <span className="shrink-0 animate-pop font-display text-2xl font-bold" style={{ animationDelay: `${delay}ms` }}>{formatNPR(person.amount)}</span>}
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/70" aria-hidden="true">
        <div className="h-full rounded-full bg-current transition-[width] duration-700" style={{ width: hidden ? 0 : `${part}%`, transitionDelay: `${delay}ms` }} />
      </div>
    </li>
  );
}

/** Adds the shown shares up again, in paisa, and says whether they make the bill. */
export function TotalCheck({ people, total }) {
  const paisa = (value) => Math.round(value * 100);
  const shared = people.reduce((sum, person) => sum + paisa(person.amount), 0);
  const right = shared === paisa(total);
  const Icon = right ? FaCheckCircle : FaExclamationTriangle;
  return (
    <p className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-base font-bold ${right ? "bg-mint-soft text-leaf-dark" : "bg-chilli-soft text-chilli"}`}>
      <Icon className="shrink-0 text-xl" aria-hidden="true" />
      <span>{t("{0} of {1} is shared.", [formatNPR(shared / 100), formatNPR(total)])} {right ? t("It adds up") : t("It does not add up")}</span>
    </p>
  );
}

/** Says on a bill that luck decided it, and whether it was a treat. */
export function DrawNote({ draw }) {
  if (!draw) return null;
  const payer = <strong>{firstName(draw.payerName)}</strong>;
  return (
    <Notice tone={draw.mode === "TREAT" ? "good" : "info"}>
      {draw.mode === "TREAT" ? t("This is a treat from {0}. Nobody owes anything.", [payer])
        : draw.kind === "LUCKY" ? t("The wheel picked {0} to pay this bill. Everyone shares it.", [payer])
        : t("BaadFaad Shuffle chose these shares by chance.")}
    </Notice>
  );
}
