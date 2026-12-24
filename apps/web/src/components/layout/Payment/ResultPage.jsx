import { FaCheck, FaExclamation, FaSpinner, FaTimes } from "react-icons/fa";

const TONES = {
  good: ["bg-leaf text-white", FaCheck],
  bad: ["bg-chilli text-white", FaTimes],
  warn: ["bg-marigold text-ink", FaExclamation],
  wait: ["bg-mint-soft text-leaf", FaSpinner],
};

/** Full-page answer to "did it work?": one big sign, one sentence, one button. */
export default function ResultPage({ tone, title, children, details, actions }) {
  const [style, Icon] = TONES[tone];
  return (
    <main className="flex min-h-screen items-center justify-center bg-page px-4 py-10">
      <div role={tone === "wait" ? "status" : undefined} className="card w-full max-w-md py-8! text-center">
        <span className={`mx-auto flex h-24 w-24 items-center justify-center rounded-full text-5xl ${style}`}>
          <Icon className={tone === "wait" ? "animate-spin" : ""} aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-3xl">{title}</h1>
        <p className="mt-2 text-base text-muted">{children}</p>
        {details}
        {actions && <div className="mt-7 grid gap-3">{actions}</div>}
      </div>
    </main>
  );
}
