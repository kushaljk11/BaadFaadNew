/**
 * @fileoverview Layout for every signed-in screen: top bar, desktop side menu,
 *               mobile bottom tabs and one centred reading column.
 * @module components/layout/Dashboard/DashboardShell
 *
 * @param {string} [backTo] - Shows a "Back" button that goes to this path.
 * @param {() => void} [onBack] - Overrides what "Back" does.
 * @param {boolean} [hideBottomNav] - For step-by-step screens with their own ActionBar.
 */
import { useState } from "react";
import SideBar from "./SideBar";
import TopBar from "./TopBar";
import BottomNav from "./BottomNav";
import MoreSheet from "./MoreSheet";

export default function DashboardShell({ children, backTo, onBack, hideBottomNav = false }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-page text-ink">
      <TopBar backTo={backTo} onBack={onBack} onOpenMore={() => setMenuOpen(true)} />
      <SideBar />
      {menuOpen && <MoreSheet onClose={() => setMenuOpen(false)} />}

      <main className={`pt-16 md:pl-64 ${hideBottomNav ? "pb-8" : "pb-28 md:pb-12"}`}>
        <div className="settle mx-auto w-full max-w-3xl space-y-6 px-4 py-5 sm:px-6 sm:py-8">{children}</div>
      </main>

      {!hideBottomNav && <BottomNav onOpenMore={() => setMenuOpen(true)} menuOpen={menuOpen} />}
    </div>
  );
}
