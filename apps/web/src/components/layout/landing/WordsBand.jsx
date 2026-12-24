/**
 * @fileoverview A band of large words that glides sideways without stopping.
 *               It follows the scroll (faster, and backwards when scrolling up),
 *               rests under the mouse, and each phrase acts itself out as it
 *               passes the middle of the screen.
 * @module components/layout/landing/WordsBand
 */
import { useEffect, useRef } from "react";
import { FaCheck } from "react-icons/fa";
import { prefersStill } from "../../../utills/motion";

const COPIES = [0, 1, 2];
const phrase = "act relative flex shrink-0 items-center gap-[0.3em]";
const art = "w-auto max-w-none shrink-0";

function Phrases() {
  return (
    <div className="flex shrink-0 items-center gap-[0.55em] pr-[0.55em]">
      <span className={`${phrase} act-scan`}>
        <span className="relative">Scan it.<span className="absolute -inset-y-[8%] inset-x-0 overflow-hidden"><span className="act-beam" /></span></span>
        <img src="/art/receipt.webp" alt="" width="365" height="433" className={`${art} act-bill h-[1.15em]`} />
      </span>
      <span className={`${phrase} act-split`}>
        <span className="act-halves"><span>Split it.</span><span>Split it.</span></span>
      </span>
      <span className={`${phrase} act-settle`}>
        <span className="act-land">Settle it.</span>
        <span className="act-coin flex h-[0.95em] w-[0.95em] items-center justify-center rounded-full bg-leaf text-[0.8em] text-white"><FaCheck className="h-[0.5em] w-[0.5em]" /></span>
      </span>
      <span className={`${phrase} act-eat`}>
        <span>Eat more {[..."momo."].map((letter, i) => <span key={i} className="act-hop" style={{ animationDelay: `${i * 0.09}s` }}>{letter}</span>)}</span>
        <img src="/art/steamer.webp" alt="" width="470" height="211" className={`${art} act-basket h-[0.9em]`} />
      </span>
    </div>
  );
}

export default function WordsBand() {
  const band = useRef(null);
  const track = useRef(null);

  useEffect(() => {
    if (prefersStill()) return undefined;
    const row = track.current;
    let width = 0;
    let x = 0;
    let speed = 0;
    let scroll = window.scrollY;
    let direction = 1;
    let push = 0;
    let resting = false;
    let raf = 0;
    let before = 0;

    const tick = (time) => {
      const dt = before ? Math.min(0.05, (time - before) / 1000) : 1 / 60;
      before = time;
      const moved = window.scrollY - scroll;
      scroll = window.scrollY;
      if (moved) direction = Math.sign(moved);
      // Everything eases by time, not by frame, so it feels the same on any screen.
      push += (Math.min(900, Math.abs(moved / dt) * 0.35) - push) * (1 - Math.exp(-dt * 6));
      const goal = resting ? 0 : direction * (40 + window.innerWidth * 0.05 + push);
      speed += (goal - speed) * (1 - Math.exp(-dt * 5));
      if (width) x = (((x + speed * dt) % width) + width) % width;
      row.style.transform = `translate3d(${-x}px, 0, 0) skewX(${Math.max(-7, Math.min(7, speed * -0.008))}deg)`;
      raf = requestAnimationFrame(tick);
    };

    const size = new ResizeObserver(() => { width = row.firstElementChild.offsetWidth; });
    size.observe(row.firstElementChild);

    const shown = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(raf);
      before = 0;
      scroll = window.scrollY;
      if (entry.isIntersecting) raf = requestAnimationFrame(tick);
    });
    shown.observe(band.current);

    // A phrase plays while it is in the middle of the screen.
    const middle = new IntersectionObserver((entries) => {
      entries.forEach((entry) => entry.target.classList.toggle("on", entry.isIntersecting));
    }, { rootMargin: "0px -45% 0px -45%" });
    row.querySelectorAll(".act").forEach((el) => middle.observe(el));

    const el = band.current;
    const rest = (event) => { resting = event.type === "pointerenter" && event.pointerType === "mouse"; };
    el.addEventListener("pointerenter", rest);
    el.addEventListener("pointerleave", rest);
    return () => {
      cancelAnimationFrame(raf);
      size.disconnect();
      shown.disconnect();
      middle.disconnect();
      el.removeEventListener("pointerenter", rest);
      el.removeEventListener("pointerleave", rest);
    };
  }, []);

  return (
    <div ref={band} aria-hidden="true" className="overflow-hidden bg-marigold py-7 sm:py-9">
      <div ref={track} className="flex w-max font-display text-[clamp(2.5rem,7.7vw,6.25rem)] font-extrabold leading-none tracking-tight whitespace-nowrap will-change-transform">
        {COPIES.map((n) => <Phrases key={n} />)}
      </div>
    </div>
  );
}
