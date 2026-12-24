import { FaCheck } from "react-icons/fa";
import { Face } from "./kit";

/** Tap a face to include or leave out a person. */
export default function PersonToggle({ name, on, disabled, onClick }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`press flex min-h-13 items-center gap-2 rounded-full border-2 py-1 pl-1.5 pr-4 text-base font-bold disabled:opacity-60 ${
        on ? "border-leaf bg-mint-soft text-ink" : "border-line bg-white text-muted hover:border-leaf/50"
      }`}
    >
      {on ? (
        <span className="flex h-9 w-9 animate-pop items-center justify-center rounded-full bg-leaf text-white"><FaCheck aria-hidden="true" /></span>
      ) : (
        <Face name={name} size="sm" />
      )}
      {String(name).split(" ")[0]}
    </button>
  );
}
