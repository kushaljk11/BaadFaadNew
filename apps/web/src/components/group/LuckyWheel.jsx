/**
 * @fileoverview The wheel. The server has already picked; the wheel only turns
 *               to that person, and shows exactly the people who could be picked.
 * @module components/group/LuckyWheel
 */
import { useEffect, useRef, useState } from "react";
import { faceColor } from "../../utills/faces";
import { getInitials } from "../../utills/helper";
import { t } from "../../utills/i18n";
import { prefersStill } from "../../utills/motion";
import { firstName } from "../../utills/payment";

const SPIN_MS = 4200;
const R = 96;
const at = (degrees) => { const a = (degrees * Math.PI) / 180; return `${(R * Math.sin(a)).toFixed(3)} ${(-R * Math.cos(a)).toFixed(3)}`; };
const short = (name) => { const letters = [...name]; return letters.length > 8 ? `${letters.slice(0, 7).join("")}…` : name; };

export default function LuckyWheel({ people, winnerId, onDone }) {
  const step = 360 / people.length;
  // Stop somewhere inside the slice, not always in its middle.
  const [nudge] = useState(() => (Math.random() - 0.5) * 0.7);
  const place = people.findIndex((person) => person.id === winnerId);
  const turn = 360 * 6 - (place + 0.5 + nudge) * step;
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; }, [onDone]);
  useEffect(() => {
    const timer = setTimeout(() => done.current(), prefersStill() ? 0 : SPIN_MS + 500);
    return () => clearTimeout(timer);
  }, []);

  const size = people.length <= 6 ? 13 : people.length <= 12 ? 12 : people.length <= 24 ? 8 : 5;
  return (
    <div role="img" aria-label={t("A wheel with everyone who can be picked")} className="relative mx-auto aspect-square w-full max-w-sm">
      <svg viewBox="-100 -100 200 200" aria-hidden="true" className="wheel-spin h-full w-full" style={{ "--turn": `${turn}deg`, "--spin-time": `${SPIN_MS}ms` }}>
        <circle r="100" fill="#0c3326" />
        {people.map((person, i) => {
          const [fill, ink] = faceColor(person.name);
          const middle = (i + 0.5) * step;
          return (
            <g key={person.id}>
              {people.length === 1
                ? <circle r={R} fill={fill} />
                : <path d={`M0 0 L${at(i * step)} A${R} ${R} 0 ${step > 180 ? 1 : 0} 1 ${at((i + 1) * step)} Z`} fill={fill} stroke="#fff" strokeWidth={people.length > 24 ? 0.8 : 2} />}
              {people.length <= 50 && (
                <text transform={`rotate(${middle}) translate(0 -72)`} textAnchor="middle" dominantBaseline="middle" fontSize={size} fontWeight="700" fill={ink}>
                  {people.length <= 6 ? short(firstName(person.name)) : getInitials(person.name)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <span aria-hidden="true" className="absolute left-1/2 top-1/2 flex h-1/5 w-1/5 -translate-1/2 items-center justify-center rounded-full border-4 border-white bg-marigold text-2xl font-bold">रु</span>
      <svg viewBox="0 0 30 34" aria-hidden="true" className="absolute -top-3 left-1/2 w-9 -translate-x-1/2"><path d="M3 3h24L15 31z" fill="#ad3015" stroke="#fff" strokeWidth="3" strokeLinejoin="round" /></svg>
    </div>
  );
}
