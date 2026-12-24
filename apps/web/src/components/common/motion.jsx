/**
 * @fileoverview Small motion helpers. All of them stay still for people who
 *               have asked their device to reduce motion.
 * @module components/common/motion
 */
import { useEffect, useRef, useState } from "react";
import { prefersStill } from "../../utills/motion";
import { formatNPR } from "../../utills/formatNPR";

/** Rupees that count up to their value, and on to a new one if it changes. */
export function CountUp({ value, duration = 800 }) {
  const goal = Number(value) || 0;
  const shown = useRef(0);
  const [now, setNow] = useState(() => (prefersStill() ? goal : 0));
  useEffect(() => {
    if (prefersStill()) return undefined;
    const from = shown.current;
    let id;
    let start;
    const step = (time) => {
      start ??= time;
      const t = Math.min(1, (time - start) / duration);
      shown.current = t === 1 ? goal : Math.round(from + (goal - from) * (1 - (1 - t) ** 4));
      setNow(shown.current);
      if (t < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [goal, duration]);
  return formatNPR(prefersStill() ? goal : now);
}

const COLORS = ["#ffc83d", "#2af5a0", "#ff6b4a", "#4d8dff", "#a46bff", "#ffffff"];
const PIECES = Array.from({ length: 70 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  background: COLORS[i % COLORS.length],
  animationDelay: `${((i * 53) % 100) / 110}s`,
  animationDuration: `${2 + ((i * 29) % 100) / 70}s`,
  "--drift": `${((i * 71) % 160) - 80}px`,
  "--spin": `${360 + ((i * 97) % 720)}deg`,
}));

/** One burst of confetti that falls once and is gone. */
export function Confetti() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 overflow-hidden motion-reduce:hidden print:hidden">
      {PIECES.map((style, i) => <span key={i} className="confetti" style={style} />)}
    </div>
  );
}
