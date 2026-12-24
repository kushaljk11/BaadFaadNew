/**
 * @fileoverview Header for the public pages: logo, four links and one button.
 *               On phones the links live in a menu.
 * @module components/layout/landing/Topbar
 */
import logo from "@root-assets/Logo-01.png";
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { FaBars } from "react-icons/fa";
import { Dialog } from "../../common/kit";

const button = "flex min-h-12 items-center justify-center rounded-2xl bg-leaf px-6 text-base font-bold text-white hover:bg-leaf-dark";

export default function Topbar() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const base = pathname === "/" ? "" : "/";
  const startTo = localStorage.getItem("token") ? "/dashboard" : "/login";
  const close = () => setIsMenuOpen(false);

  const links = (className) => (
    <>
      <a href={`${base}#features`} onClick={close} className={className}>Features</a>
      <a href={`${base}#how-it-works`} onClick={close} className={className}>How it works</a>
      <Link to="/about" onClick={close} className={className}>About</Link>
      <Link to="/contact" onClick={close} className={className}>Contact</Link>
    </>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white">
      <div className="mx-auto flex h-18 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link to="/" aria-label="BaadFaad home" className="flex min-h-12 items-center gap-2.5">
          <img src={logo} alt="" className="h-10 w-10 object-contain" />
          <span className="font-display text-2xl font-bold">BaadFaad</span>
        </Link>
        <nav aria-label="Main menu" className="hidden items-center gap-1 lg:flex">
          {links("flex min-h-12 items-center rounded-xl px-4 text-base font-medium hover:bg-page")}
        </nav>
        <div className="flex items-center gap-2">
          <Link to={startTo} className={`${button} hidden sm:flex`}>Start splitting</Link>
          <button type="button" aria-haspopup="dialog" onClick={() => setIsMenuOpen(true)} className="flex min-h-12 items-center gap-2.5 rounded-2xl border-2 border-line px-4 text-base font-bold lg:hidden">
            <FaBars aria-hidden="true" /> Menu
          </button>
        </div>
      </div>
      {isMenuOpen && (
        <Dialog title="Menu" onClose={close}>
          <nav aria-label="Menu" className="mb-4">
            {links("flex min-h-14 items-center rounded-2xl px-4 text-lg font-medium hover:bg-page")}
          </nav>
          <Link to={startTo} onClick={close} className={`${button} min-h-15 text-lg`}>Start splitting</Link>
        </Dialog>
      )}
    </header>
  );
}
