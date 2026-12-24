/**
 * @fileoverview The nine features, each shown doing its job in a small scene
 *               that plays when it is first seen and again on hover.
 * @module components/layout/landing/FeatureTiles
 */
import { useState } from "react";
import { FaBolt, FaCheck, FaEnvelope } from "react-icons/fa";
import { Face } from "../../common/kit";
import { useInView } from "../../../utills/motion";

function Tile({ title, desc, className, i, wide, children }) {
  const [ref, seen] = useInView(0.3);
  const [run, setRun] = useState(0);
  return (
    <li
      ref={ref}
      data-seen={seen}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") setRun((n) => n + 1); }}
      className={`deal flex min-h-80 flex-col justify-between gap-5 overflow-hidden rounded-[2rem] p-6 sm:p-7 ${wide ? "lg:flex-row lg:items-center" : ""} ${className}`}
      style={{ "--from-r": `${i % 2 ? 6 : -6}deg`, "--from-x": `${i % 2 ? 40 : -40}px` }}
    >
      <div className={wide ? "lg:w-1/2" : ""}>
        <h3 className="text-2xl">{title}</h3>
        <p className="mt-1 text-base">{desc}</p>
      </div>
      <div key={run} aria-hidden="true" className={`flex min-h-36 items-end justify-center ${wide ? "lg:w-1/2 lg:items-center" : ""} ${seen ? "play" : ""}`}>{children}</div>
    </li>
  );
}

export default function FeatureTiles() {
  return (
    <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-6">
      <Tile i={0} wide className="bg-leaf-dark text-white lg:col-span-3" title="Silent Split Mode" desc="Scan a single QR and everyone joins the room instantly. No typing numbers or search drama.">
        <span className="relative">
          <img src="/art/phone.webp" alt="" loading="lazy" className="h-60 w-auto" />
          <span className="v-scan absolute inset-x-[-14%] inset-y-0"><span className="block h-1.5 rounded-full bg-marigold" /></span>
        </span>
      </Tile>

      <Tile i={1} wide className="bg-[#ffd9cd] lg:col-span-3" title="Smart Guilt Calculator" desc="Detects if you're overpaying > 20 % and warns you. Tracks repeat payers so no one gets exploited.">
        <span className="flex h-52 items-end gap-3">
          {[["Regan", 40], ["You", 92], ["Asha", 46]].map(([name, height], n) => (
            <span key={name} className="flex h-full flex-col items-center justify-end gap-2">
              {n === 1 && <span className="v-drop whitespace-nowrap rounded-full bg-chilli px-3 py-1 text-xs font-bold text-white" style={{ animationDelay: "0.7s" }}>Too much</span>}
              <span className={`v-grow w-16 rounded-t-2xl ${n === 1 ? "bg-chilli" : "bg-[#f09a80]"}`} style={{ height: `${height * 0.65}%`, animationDelay: `${n * 0.12}s` }} />
              <span className="text-sm font-bold">{name}</span>
            </span>
          ))}
        </span>
      </Tile>

      <Tile i={2} className="bg-marigold lg:col-span-2" title="Round-Off Logic" desc="Automatically rounds to the nearest Rs 10 so nobody has to deal with small-change drama.">
        <span className="block h-[1em] overflow-hidden font-display text-[3.85rem] font-extrabold leading-none">
          <span className="v-roll block"><span className="block h-[1em]">847</span><span className="block h-[1em]">850</span></span>
        </span>
      </Tile>

      <Tile i={3} className="bg-ink text-white lg:col-span-2" title="Table Timer" desc="Tracks how long your group has been splitting. Gamified messages keep the energy alive.">
        <span className="relative h-36 w-36">
          <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90">
            <circle cx="18" cy="18" r="15.9" fill="none" stroke="#2b5444" strokeWidth="3.6" />
            <circle className="v-ring" cx="18" cy="18" r="15.9" fill="none" stroke="#2af5a0" strokeWidth="3.6" strokeLinecap="round" pathLength="100" strokeDasharray="100" strokeDashoffset="28" />
          </svg>
          <span className="v-hand absolute bottom-1/2 left-1/2 -ml-1 h-11 w-2 origin-bottom rounded-full bg-marigold" />
          <span className="absolute left-1/2 top-1/2 -ml-2 -mt-2 h-4 w-4 rounded-full bg-white" />
        </span>
      </Tile>

      <Tile i={4} className="bg-[#c9dcff] pb-0! lg:col-span-2" title="Big Spender Badge" desc="The person with the highest share gets crowned. Friendly flex with a golden badge.">
        <img src="/art/crown.webp" alt="" loading="lazy" className="v-drop -mb-8 h-56 w-auto" />
      </Tile>

      <Tile i={5} className="bg-mint-soft lg:col-span-2" title="Last Time You Paid" desc="Never forget who covered the last round of chiya. Keeps a running tab for the whole squad.">
        <span className="w-full space-y-2">
          {[["Ujwal", "Today"], ["Samana", "Friday"], ["Regan", "Last week"]].map(([name, when], n) => (
            <span key={name} className="v-slide flex items-center gap-3 rounded-full bg-white p-1.5 pr-5 text-base" style={{ animationDelay: `${n * 0.14}s` }}>
              <Face name={name} size="sm" /><strong className="flex-1">{name}</strong><span className="text-sm">{when}</span>
            </span>
          ))}
        </span>
      </Tile>

      <Tile i={6} wide className="bg-[#e6d2ff] lg:col-span-4" title="Awkwardness Shield" desc="Send anonymous nudge reminders to friends who forgot to pay. We play the bad guy, not you.">
        <span className="v-slide w-full max-w-xs rounded-3xl rounded-br-md bg-white p-5 text-ink">
          <span className="flex items-center gap-2.5 text-base font-bold"><FaEnvelope className="text-[#7a3fd0]" /> BaadFaad</span>
          <span className="mt-2 block text-base">Hi Rojash! रु 640 from Momo Night is still waiting for you.</span>
        </span>
      </Tile>

      <Tile i={7} wide className="bg-[#c4eef2] lg:col-span-3" title="Breakup Safe Mode" desc="Instantly settle everything and clear the history with one tap. Clean slate for everyone involved.">
        <span className="w-full space-y-3">
          {["Movie tickets", "Pizza", "Taxi home"].map((name, n) => (
            <span key={name} className="relative flex items-center justify-between rounded-2xl bg-white px-4 py-3 text-base font-bold">
              {name}<FaCheck className="text-leaf" />
              <span className="v-sweep absolute left-3 right-12 top-1/2 h-1 origin-left rounded-full bg-leaf" style={{ animationDelay: `${0.4 + n * 0.25}s` }} />
            </span>
          ))}
        </span>
      </Tile>

      <Tile i={8} wide className="bg-leaf text-white lg:col-span-3" title="Install as App" desc="Works offline, installs on your home screen like a native app. Full PWA experience, zero app-store hassle.">
        <span className="grid grid-cols-3 gap-3 rounded-3xl bg-leaf-dark p-5">
          {Array.from({ length: 9 }, (_, n) => (
            n === 4
              ? <img key={n} src="/Logo-01.png" alt="" className="v-drop h-16 w-16 rounded-2xl bg-white object-contain p-2" style={{ animationDelay: "0.35s" }} />
              : <span key={n} className="flex h-16 w-16 items-center justify-center rounded-2xl bg-leaf text-xl text-mint">{n === 8 && <FaBolt />}</span>
          ))}
        </span>
      </Tile>
    </ul>
  );
}
