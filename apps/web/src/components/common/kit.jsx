/**
 * @fileoverview Building blocks shared by every signed-in screen.
 *
 * House rules, so the app stays usable at 8 and at 80:
 *  - one main action per screen, in the ActionBar
 *  - a person is always a face + a name, in the same colour on every screen
 *  - never rely on colour alone: money always says "pay" or "get" in words
 *
 * @module components/common/kit
 */
import { useEffect, useRef } from "react";
import { FaCheck, FaTimes, FaExclamationTriangle, FaInfoCircle } from "react-icons/fa";
import { getInitials } from "../../utills/helper";
import { t } from "../../utills/i18n";

const FACE_COLORS = [
  "bg-[#bff3d9] text-[#064a31]",
  "bg-[#ffe08a] text-[#5c3d00]",
  "bg-[#ffcdbd] text-[#7a200b]",
  "bg-[#c9dcff] text-[#173a7a]",
  "bg-[#e6d2ff] text-[#4a2180]",
  "bg-[#c4eef2] text-[#0b4a52]",
];

const FACE_SIZES = {
  sm: "h-9 w-9 text-xs",
  md: "h-12 w-12 text-sm",
  lg: "h-14 w-14 text-base",
};

/** The same name always gets the same colour. */
const colorOf = (name) =>
  FACE_COLORS[[...String(name)].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % FACE_COLORS.length];

export function Face({ name = "?", size = "md", className = "" }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full font-bold ${FACE_SIZES[size]} ${colorOf(name)} ${className}`}
    >
      {getInitials(name)}
    </span>
  );
}

export function Faces({ names = [], max = 4 }) {
  const extra = names.length - max;
  return (
    <span className="flex items-center -space-x-1" aria-hidden="true">
      {names.slice(0, max).map((name, i) => (
        <Face key={i} name={name} size="sm" className="ring-2 ring-white" />
      ))}
      {extra > 0 && (
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-page text-xs font-bold text-muted ring-2 ring-white">
          +{extra}
        </span>
      )}
    </span>
  );
}

export function PageTitle({ title, children, aside }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="min-w-0 flex-1 basis-64">
        <h1 className="text-3xl text-ink">{title}</h1>
        {children && <p className="mt-1 text-base text-muted">{children}</p>}
      </div>
      {aside}
    </div>
  );
}

const STEPS = ["Name", "Friends", "Bill", "Share", "Pay"];

/** Shows where you are while splitting one bill. `step` counts from 1. */
export function FlowSteps({ step }) {
  return (
    <ol aria-label={t("Steps to split a bill")} className="flex gap-1.5">
      {STEPS.map((label, i) => {
        const done = i + 1 < step;
        const now = i + 1 === step;
        return (
          <li key={label} aria-current={now ? "step" : undefined} className="flex-1">
            <span className={`block h-2 rounded-full ${done || now ? "bg-leaf" : "bg-line"}`} />
            <span className={`mt-1 flex items-center justify-center gap-1 text-xs ${now ? "font-bold text-leaf-dark" : "font-medium text-muted"}`}>
              {done && <FaCheck className="text-[0.625rem]" aria-label={t("Done")} />}
              {t(label)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const NOTICE = {
  info: ["bg-white border-line text-ink", FaInfoCircle],
  warn: ["bg-marigold-soft border-marigold text-ink", FaExclamationTriangle],
  bad: ["bg-chilli-soft border-chilli/40 text-chilli", FaExclamationTriangle],
  good: ["bg-mint-soft border-leaf/30 text-leaf-dark", FaCheck],
};

export function Notice({ tone = "info", role, className = "", children }) {
  const [style, Icon] = NOTICE[tone];
  return (
    <div role={role} className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm font-medium ${style} ${className}`}>
      <Icon className="mt-1 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** A large tappable option. Selected state is shown by colour, border and a tick. */
export function Choice({ icon: Icon, title, hint, selected, className = "", children, ...rest }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 press p-3 text-left disabled:opacity-60 ${
        selected ? "border-leaf bg-mint-soft" : "border-line bg-white hover:border-leaf/50"
      } ${className}`}
      {...rest}
    >
      {children}
      {Icon && (
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg ${selected ? "bg-leaf text-white" : "bg-page text-leaf"}`}>
          <Icon aria-hidden="true" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold leading-snug text-ink">{t(title)}</span>
        {hint && <span className="block text-sm leading-snug text-muted">{t(hint)}</span>}
      </span>
      <span
        aria-hidden="true"
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs ${selected ? "bg-leaf text-white" : "border-2 border-line"}`}
      >
        {selected && <FaCheck className="animate-pop" />}
      </span>
    </button>
  );
}

/** The one main action of a screen, always within thumb reach. */
export function ActionBar({ children, note }) {
  return (
    <>
      <div className="h-28 print:hidden" aria-hidden="true" />
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:left-64 print:hidden">
        <div className="mx-auto flex max-w-3xl items-center gap-4">
          {note && <div className="min-w-0 shrink-0 max-w-[45%]">{note}</div>}
          <div className="min-w-0 flex-1">{children}</div>
        </div>
      </div>
    </>
  );
}

export function Progress({ value, label }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} className="h-3 overflow-hidden rounded-full bg-page ring-1 ring-line">
      <div className="h-full rounded-full bg-leaf transition-[width] duration-500" style={{ width: `${value}%` }} />
    </div>
  );
}

/** Native <dialog>: traps focus, closes on Escape, returns focus afterwards. */
export function Dialog({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el.open) el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className="mx-auto mb-0 mt-auto w-full max-w-lg rounded-t-3xl animate-peek bg-white p-0 text-ink backdrop:bg-ink/60 sm:m-auto sm:rounded-3xl"
    >
      <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-2xl">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t("Close")} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-page text-ink hover:bg-line">
            <FaTimes aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
