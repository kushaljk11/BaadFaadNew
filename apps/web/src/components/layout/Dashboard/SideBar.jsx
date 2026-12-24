/**
 * @fileoverview Desktop side menu (hidden on phones, where BottomNav is used).
 * @module components/layout/Dashboard/SideBar
 */
import { NavLink } from "react-router-dom";
import { FaHome, FaPlus, FaUsers, FaInfoCircle, FaQuestionCircle, FaQrcode, FaWallet } from "react-icons/fa";
import { LanguageButton } from "./LocaleButtons";
import TextSizeButton from "./TextSizeButton";
import { t } from "../../../utills/i18n";

const row = "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-base";
const links = [
  { label: "Home", icon: FaHome, to: "/dashboard" },
  { label: "Join a friend", icon: FaQrcode, to: "/join-session" },
  { label: "My groups", icon: FaUsers, to: "/group" },
  { label: "How friends pay me", icon: FaWallet, to: "/pay-me" },
];
const more = [
  { label: "Get help", icon: FaQuestionCircle, to: "/help" },
  { label: "About BaadFaad", icon: FaInfoCircle, to: "/about" },
];

const Item = ({ label, icon: Icon, to }) => (
  <NavLink to={to} className={({ isActive }) => `${row} ${isActive ? "bg-mint-soft font-bold text-leaf-dark" : "font-medium text-ink hover:bg-page"}`}>
    <Icon className="shrink-0 text-lg text-leaf" aria-hidden="true" />
    {t(label)}
  </NavLink>
);

export default function SideBar() {
  return (
    <aside aria-label={t("Side menu")} className="fixed bottom-0 left-0 top-16 z-30 hidden w-64 flex-col justify-between overflow-y-auto border-r border-line bg-white p-4 md:flex">
      <nav aria-label={t("Main menu")} className="space-y-1">
        <NavLink to="/split/create" className="mb-4 flex min-h-14 items-center justify-center gap-3 rounded-2xl bg-leaf px-4 text-base font-bold text-white hover:bg-leaf-dark">
          <FaPlus aria-hidden="true" /> {t("Split a bill")}
        </NavLink>
        {links.map((l) => <Item key={l.to} {...l} />)}
      </nav>
      <div className="space-y-1 border-t border-line pt-3">
        <LanguageButton className={`${row} font-medium text-ink hover:bg-page`} />
        <TextSizeButton className={`${row} font-medium text-ink hover:bg-page`} />
        {more.map((l) => <Item key={l.to} {...l} />)}
      </div>
    </aside>
  );
}
