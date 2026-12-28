import { FaCheck } from "react-icons/fa";
import { t } from "../../utills/i18n";
import { ALL_METHODS, methodOf } from "../../utills/shareMethods";

/** Small enough that every way to share fits on a phone at once. */
function Tile({ id, selected, ...rest }) {
  const { icon: Icon, title, hint } = methodOf(id);
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`press flex flex-col rounded-2xl border-2 p-3 text-left disabled:opacity-60 ${selected ? "border-leaf bg-mint-soft" : "border-line bg-white hover:border-leaf/50"}`}
      {...rest}
    >
      <span className="mb-2 flex w-full items-start justify-between" aria-hidden="true">
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl text-lg ${selected ? "bg-leaf text-white" : "bg-page text-leaf"}`}><Icon /></span>
        <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${selected ? "bg-leaf text-white" : "border-2 border-line"}`}>{selected && <FaCheck className="animate-pop" />}</span>
      </span>
      <span className="text-base font-bold leading-snug text-ink wrap-anywhere">{t(title)}</span>
      <span className="mt-0.5 text-sm leading-snug text-muted">{t(hint)}</span>
    </button>
  );
}

/** "How do you want to share it?" One tap on a card; what it needs opens below. */
export default function MethodPicker({ methods = ALL_METHODS, value, onChange, disabled, children }) {
  return (
    <section className="card">
      <h2 id="how" className="text-xl">{t("How do you want to share it?")}</h2>
      <div role="group" aria-labelledby="how" className={`mt-3 grid grid-cols-2 gap-2 sm:gap-3 ${methods.length % 3 ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
        {methods.map((id) => <Tile key={id} id={id} selected={value === id} disabled={disabled} onClick={() => onChange(id)} />)}
      </div>
      {children && <div className="mt-5 border-t border-line pt-5">{children}</div>}
    </section>
  );
}
