/**
 * @fileoverview Navigation for the public pages: a rounded bar that floats over
 *               the page. A highlight rests on the page you are on and glides to
 *               the link you point at. Phones get a menu that fills the screen.
 * @module components/layout/landing/Topbar
 */
import logo from "@root-assets/Logo-01.png";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { FaTimes } from "react-icons/fa";

const PAGES = [["/features", "Features"], ["/how-it-works", "How it works"], ["/help", "Help"], ["/about", "About"], ["/contact", "Contact"]];

// Each page draws its own bar. Remembering the spot lets the highlight glide
// from the last page's link to the new one.
let lastSpot = null;

function Links() {
  const nav = useRef(null);
  const [spot, setSpot] = useState(lastSpot);

  const rest = useCallback((link) => {
    const el = link?.offsetWidth ? link : nav.current?.querySelector("[aria-current]");
    lastSpot = el?.offsetWidth ? { left: el.offsetLeft, width: el.offsetWidth } : null;
    setSpot(lastSpot);
  }, []);

  useEffect(() => {
    // Runs once at the start, and again when fonts or "Bigger text" change the widths.
    const watcher = new ResizeObserver(() => rest());
    watcher.observe(nav.current);
    return () => watcher.disconnect();
  }, [rest]);

  return (
    <nav ref={nav} aria-label="Main menu" onPointerLeave={() => rest()} onBlur={() => rest()} className="relative hidden items-center lg:flex">
      <span aria-hidden="true" className={`absolute inset-y-0 left-0 rounded-full bg-mint-soft transition-[translate,width,scale] duration-500 ease-smooth ${spot ? "" : "scale-0"}`} style={spot ? { translate: `${spot.left}px 0`, width: spot.width } : undefined} />
      {PAGES.map(([to, name]) => (
        <NavLink key={to} to={to} onPointerEnter={(e) => rest(e.currentTarget)} onFocus={(e) => rest(e.currentTarget)} className="relative flex min-h-12 items-center rounded-full px-5 text-base font-semibold aria-[current]:text-leaf-dark">
          {name}
        </NavLink>
      ))}
    </nav>
  );
}

function FullMenu({ onClose, startTo }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el.open) el.showModal();
    // Turning a tablet sideways brings the full bar back, so the menu closes.
    const wide = window.matchMedia("(min-width: 64rem)");
    wide.addEventListener("change", onClose);
    return () => { wide.removeEventListener("change", onClose); el.close(); };
  }, [onClose]);

  return (
    <dialog ref={ref} aria-label="Menu" onCancel={(e) => { e.preventDefault(); onClose(); }} className="pointer-events-auto m-0 h-dvh max-h-none w-full max-w-none animate-drop overflow-y-auto bg-leaf-dark p-0 text-white">
      <div className="flex min-h-full flex-col px-3 pt-3">
        <div className="flex h-16 shrink-0 items-center justify-between pl-4 pr-2">
          <Link to="/" onClick={onClose} className="flex min-h-12 items-center font-display text-xl font-bold">BaadFaad</Link>
          <button type="button" onClick={onClose} className="press flex min-h-12 items-center gap-2.5 rounded-full bg-white px-5 text-base font-bold text-ink">
            <FaTimes aria-hidden="true" /> Close
          </button>
        </div>
        <nav aria-label="Menu" className="settle my-auto px-4 py-6">
          {PAGES.map(([to, name]) => (
            <NavLink key={to} to={to} onClick={onClose} className="flex min-h-15 items-center font-display text-4xl font-extrabold tracking-tight aria-[current]:text-marigold">{name}</NavLink>
          ))}
        </nav>
        <div className="shrink-0 px-1 text-center">
          <Link to={startTo} onClick={onClose} className="press flex min-h-15 items-center justify-center rounded-full bg-marigold px-8 text-lg font-bold text-ink">Start splitting</Link>
          <img src="/art/friends.webp" alt="" className="mx-auto mt-6 w-64 animate-peek" />
        </div>
      </div>
    </dialog>
  );
}

export default function Topbar() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const close = useCallback(() => setIsMenuOpen(false), []);
  const startTo = localStorage.getItem("token") ? "/dashboard" : "/login";

  return (
    <header data-bar className="pointer-events-none fixed inset-x-0 top-0 z-40 px-3 pt-3 sm:px-6">
      <div className="pointer-events-auto mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 rounded-full bg-white pl-4 pr-2 text-ink shadow-[0_6px_24px_rgb(12_43_33/0.16)]">
        <Link to="/" aria-label="BaadFaad home" className="group flex min-h-12 items-center gap-2.5 rounded-full">
          <img src={logo} alt="" className="h-9 w-9 object-contain transition-[rotate] duration-700 ease-spring group-hover:rotate-90" />
          <span className="font-display text-xl font-bold">BaadFaad</span>
        </Link>
        <Links />
        <div className="flex items-center gap-2">
          <Link to={startTo} className="press hidden min-h-12 items-center rounded-full bg-leaf px-6 text-base font-bold text-white hover:bg-leaf-dark sm:flex">Start splitting</Link>
          <button type="button" aria-haspopup="dialog" onClick={() => setIsMenuOpen(true)} className="press group flex min-h-12 items-center gap-3 rounded-full bg-mint-soft px-5 text-base font-bold lg:hidden">
            <span aria-hidden="true" className="grid w-5 gap-1.5">
              <span className="h-0.5 rounded-full bg-ink" />
              <span className="h-0.5 w-3/5 rounded-full bg-ink transition-[width] group-hover:w-full" />
            </span>
            Menu
          </button>
        </div>
      </div>
      {isMenuOpen && <FullMenu onClose={close} startTo={startTo} />}
    </header>
  );
}
