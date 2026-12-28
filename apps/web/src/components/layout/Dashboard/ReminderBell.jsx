/**
 * @fileoverview The bell in the top bar, and a short message when a reminder arrives.
 * @module components/layout/Dashboard/ReminderBell
 */
import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { FaBell } from "react-icons/fa";
import toast from "react-hot-toast";
import useReminderBell from "../../../hooks/useReminderBell";
import { t } from "../../../utills/i18n";

/** The newest reminder this tab has already spoken about. */
let announced = null;

export default function ReminderBell({ userId }) {
  const { count, latest } = useReminderBell(userId);
  const { pathname } = useLocation();
  const open = pathname === "/reminders";

  useEffect(() => {
    if (!latest || latest.id === announced) return;
    announced = latest.id;
    if (!open) toast(<span className="wrap-anywhere"><strong>{latest.senderName}:</strong> {latest.message}</span>, { icon: "🔔", duration: 6000 });
  }, [latest, open]);

  return (
    <Link to="/reminders" aria-label={count ? t("Reminders, {0} new", [count]) : t("Reminders")} className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl hover:bg-page">
      <FaBell className="text-xl text-leaf" aria-hidden="true" />
      {count > 0 && <span aria-hidden="true" className="absolute right-0.5 top-0.5 flex h-6 min-w-6 animate-pop items-center justify-center rounded-full bg-chilli px-1 text-xs font-bold text-white">{count > 9 ? "9+" : count}</span>}
    </Link>
  );
}
