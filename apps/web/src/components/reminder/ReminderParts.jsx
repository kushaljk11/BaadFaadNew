/**
 * @fileoverview Pieces shared by the screens that write, show and set up reminders.
 * @module components/reminder/ReminderParts
 */
import { Face } from "../common/kit";
import { t } from "../../utills/i18n";
import { formatNPR } from "../../utills/formatNPR";
import { PERSONALITIES } from "../../utills/reminders";

/** A small choice with an emoji. Colour, border and aria-pressed show what is chosen. */
export function Pill({ emoji, selected, children, ...rest }) {
  return (
    <button type="button" aria-pressed={selected} className={`press flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 px-3 py-2 text-base ${selected ? "border-leaf bg-mint-soft font-bold" : "border-line bg-white font-medium hover:border-leaf/50"}`} {...rest}>
      {emoji && <span aria-hidden="true">{emoji}</span>}
      <span className="min-w-0">{children}</span>
    </button>
  );
}

export function PersonalityPicker({ value, onChange, labelledBy }) {
  return (
    <div role="group" aria-labelledby={labelledBy} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {PERSONALITIES.map((row) => (
        <button key={row.id} type="button" aria-pressed={value === row.id} onClick={() => onChange(row.id)} className={`press flex flex-col items-center gap-1 rounded-2xl border-2 p-3 text-center ${value === row.id ? "border-leaf bg-mint-soft" : "border-line bg-white hover:border-leaf/50"}`}>
          <span className="text-4xl" aria-hidden="true">{row.emoji}</span>
          <span className="text-base font-bold leading-snug">{t(row.label)}</span>
          <span className="text-sm leading-snug text-muted">{t(row.hint)}</span>
        </button>
      ))}
    </div>
  );
}

/** A reminder the way the receiver sees it. Text only: it is never read as HTML. */
export function ReminderBubble({ senderName, message, amount, about }) {
  return (
    <div className="flex items-start gap-3">
      <Face name={senderName} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold wrap-anywhere">{senderName}</p>
        <p className="mt-1 rounded-2xl rounded-tl-sm bg-marigold-soft px-4 py-3 text-lg font-medium whitespace-pre-line wrap-anywhere">{message}</p>
        <p className="mt-2 text-sm text-muted wrap-anywhere"><strong className="text-ink">{formatNPR(amount)}</strong>, {about}</p>
      </div>
    </div>
  );
}
