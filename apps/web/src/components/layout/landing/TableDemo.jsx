/**
 * @fileoverview The logo, brought to life: friends around a round table that is
 *               cut into equal shares. Tap a friend to add or remove them.
 * @module components/layout/landing/TableDemo
 */
import { useState } from "react";
import { Face } from "../../common/kit";
import PersonToggle from "../../common/PersonToggle";
import { formatNPR } from "../../../utills/formatNPR";

const FRIENDS = ["Ujwal", "Rojash", "Samana", "Regan", "Kushal"];
const BILL = 4250;

export default function TableDemo() {
  const [here, setHere] = useState(FRIENDS);
  const slice = 360 / here.length;
  const toggle = (name) =>
    setHere((now) => {
      const next = now.includes(name) ? now.filter((n) => n !== name) : FRIENDS.filter((n) => n === name || now.includes(n));
      return next.length ? next : now; // Somebody has to pay.
    });

  return (
    <div className="rounded-[2rem] bg-white p-5 text-ink sm:p-7">
      <p className="text-center font-display text-xl font-bold">Dinner cost {formatNPR(BILL)}. Who was there?</p>

      <div className="relative mx-auto my-4 aspect-square w-full max-w-80" aria-hidden="true">
        <div
          className="absolute inset-[13%] rounded-full"
          style={{
            background: here.length > 1
              ? `repeating-conic-gradient(from ${-slice / 2}deg, #fff 0 3deg, var(--color-mint) 3deg ${slice}deg)`
              : "var(--color-mint)",
          }}
        />
        <div className="absolute inset-[27%] flex flex-col items-center justify-center rounded-full bg-white text-center">
          <span className="font-display text-3xl font-bold leading-none">{formatNPR(BILL / here.length)}</span>
          <span className="mt-1 text-sm">each</span>
        </div>
        {here.map((name, i) => {
          const angle = ((i * slice - 90) * Math.PI) / 180;
          return (
            <span
              key={name}
              className="absolute -translate-x-1/2 -translate-y-1/2 transition-[left,top] duration-700 ease-smooth"
              style={{ left: `${50 + 41 * Math.cos(angle)}%`, top: `${50 + 41 * Math.sin(angle)}%` }}
            >
              <Face name={name} size="lg" className="ring-4 ring-white" />
            </span>
          );
        })}
      </div>

      <div className="flex flex-wrap justify-center gap-2" role="group" aria-label="Who was at dinner">
        {FRIENDS.map((name) => (
          <PersonToggle key={name} name={name} on={here.includes(name)} onClick={() => toggle(name)} />
        ))}
      </div>
      <p className="sr-only" aria-live="polite">
        {here.length} {here.length === 1 ? "person pays" : "people pay"} {formatNPR(BILL / here.length)} each
      </p>
    </div>
  );
}
