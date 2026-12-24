/**
 * @fileoverview Mobile bottom tabs. Every tab has an icon and a word.
 * @module components/layout/Dashboard/BottomNav
 */
import { NavLink } from "react-router-dom";
import { FaHome, FaPlus, FaUsers, FaBars, FaQrcode } from "react-icons/fa";
import { t } from "../../../utills/i18n";

const tab = "press flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-xs";
const tabClass = ({ isActive }) => `${tab} ${isActive ? "font-bold text-leaf-dark bg-mint-soft" : "font-medium text-muted"}`;

export default function BottomNav({ onOpenMore, menuOpen }) {
  return (
    <nav
      aria-label={t("Main menu")}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white px-1.5 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] md:hidden"
    >
      <div className="mx-auto flex max-w-md items-end gap-1">
        <NavLink to="/dashboard" className={tabClass}><FaHome className="text-xl" aria-hidden="true" />{t("Home")}</NavLink>
        <NavLink to="/join-session" className={tabClass}><FaQrcode className="text-xl" aria-hidden="true" />{t("Join")}</NavLink>
        <NavLink to="/split/create" className="flex flex-1 flex-col items-center gap-1 pb-1.5 text-xs font-bold text-leaf-dark">
          <span className="press -mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-leaf text-xl text-white ring-4 ring-white">
            <FaPlus aria-hidden="true" />
          </span>
          {t("Split")}
        </NavLink>
        <NavLink to="/group" className={tabClass}><FaUsers className="text-xl" aria-hidden="true" />{t("Groups")}</NavLink>
        <button type="button" onClick={onOpenMore} aria-haspopup="dialog" aria-expanded={menuOpen} className={`${tab} font-medium text-muted`}>
          <FaBars className="text-xl" aria-hidden="true" />{t("Menu")}
        </button>
      </div>
    </nav>
  );
}
