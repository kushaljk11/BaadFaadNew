/** A menu row that turns something on or off. */
export default function Switch({ icon: Icon, label, on, onClick, className = "", lang }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={className}>
      <Icon className="shrink-0 text-lg text-leaf" aria-hidden="true" />
      <span className="flex-1 text-left" lang={lang}>{label}</span>
      <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-leaf" : "bg-[#8fa59b]"}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-[left] ${on ? "left-6" : "left-1"}`} />
      </span>
    </button>
  );
}
