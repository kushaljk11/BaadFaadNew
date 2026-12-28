/**
 * @fileoverview Top bar: a labelled Back button (or the logo) and your account.
 * @module components/layout/Dashboard/TopBar
 */
import { Link, useNavigate } from "react-router-dom";
import { FaArrowLeft } from "react-icons/fa";
import logo from "@root-assets/Logo-01.png";
import { useAuth } from "../../../context/authState";
import { Face } from "../../common/kit";
import ReminderBell from "./ReminderBell";
import { t } from "../../../utills/i18n";

export default function TopBar({ backTo, onBack, onOpenMore }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const hasBack = Boolean(backTo || onBack);

  return (
    <header className="fixed inset-x-0 top-0 z-40 h-16 border-b border-line bg-white">
      <div className="flex h-full items-center justify-between gap-3 px-3 sm:px-5">
        <div className="flex items-center gap-2">
          <Link to={user ? "/dashboard" : "/"} aria-label={t("BaadFaad home")} className={`min-h-12 items-center gap-2.5 rounded-xl px-1 ${hasBack ? "hidden md:flex" : "flex"}`}>
            <img src={logo} alt="" className="h-9 w-9 object-contain" />
            <span className="font-display text-2xl font-bold">{t("BaadFaad")}</span>
          </Link>
          {hasBack && (
            <button
              type="button"
              onClick={() => (onBack ? onBack() : navigate(backTo))}
              className="flex min-h-12 items-center gap-2.5 rounded-xl px-3 text-base font-bold text-ink hover:bg-page md:ml-6"
            >
              <FaArrowLeft className="text-leaf" aria-hidden="true" /> {t("Back")}
            </button>
          )}
        </div>
        <div className="flex items-center gap-1">
        {user && <ReminderBell userId={String(user._id || user.id)} />}
        <button type="button" onClick={onOpenMore} aria-haspopup="dialog" aria-label={t("Your account and menu")} className="flex min-h-12 items-center gap-2.5 rounded-xl px-2 hover:bg-page">
          <span className="hidden max-w-40 truncate text-sm font-medium sm:inline">{user?.name || t("Guest")}</span>
          <Face name={user?.name || "Guest"} size="sm" />
        </button>
        </div>
      </div>
    </header>
  );
}
