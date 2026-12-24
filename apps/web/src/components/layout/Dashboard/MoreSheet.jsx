/**
 * @fileoverview Menu opened from the bottom tabs or the account picture:
 *               who you are, text size, help and sign out.
 * @module components/layout/Dashboard/MoreSheet
 */
import { Link, useNavigate } from "react-router-dom";
import { FaSignOutAlt, FaSignInAlt, FaInfoCircle, FaQuestionCircle, FaWallet } from "react-icons/fa";
import { useAuth } from "../../../context/authState";
import { Dialog, Face } from "../../common/kit";
import { LanguageButton } from "./LocaleButtons";
import TextSizeButton from "./TextSizeButton";
import { t } from "../../../utills/i18n";

const row = "flex min-h-14 w-full items-center gap-4 rounded-2xl px-4 text-base font-medium text-ink hover:bg-page";

export default function MoreSheet({ onClose }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const isGuest = !user?.email || /@local$/i.test(user.email);

  return (
    <Dialog title={t("Menu")} onClose={onClose}>
      {user && (
        <div className="mb-3 flex items-center gap-3 rounded-2xl bg-page p-4">
          <Face name={user.name} />
          <div className="min-w-0">
            <p className="truncate text-base font-bold">{user.name || t("You")}</p>
            <p className="truncate text-sm text-muted">{isGuest ? t("Using BaadFaad as a guest") : user.email}</p>
          </div>
        </div>
      )}
      {user && <Link to="/pay-me" onClick={onClose} className={row}><FaWallet className="text-lg text-leaf" aria-hidden="true" />{t("How friends pay me")}</Link>}
      <LanguageButton className={row} />
      <TextSizeButton className={row} />
      <Link to="/help" onClick={onClose} className={row}><FaQuestionCircle className="text-lg text-leaf" aria-hidden="true" />{t("Get help")}</Link>
      <Link to="/about" onClick={onClose} className={row}><FaInfoCircle className="text-lg text-leaf" aria-hidden="true" />{t("About BaadFaad")}</Link>
      <p className="flex gap-6 px-4 text-sm text-muted">
        <Link to="/privacy" onClick={onClose} className="flex min-h-12 items-center underline underline-offset-4">{t("Privacy")}</Link>
        <Link to="/terms" onClick={onClose} className="flex min-h-12 items-center underline underline-offset-4">{t("Rules")}</Link>
      </p>
      {user ? (
        <button
          type="button"
          onClick={() => { onClose(); logout(); navigate("/"); }}
          className={`${row} mt-2 border-t border-line text-chilli`}
        >
          <FaSignOutAlt className="text-lg" aria-hidden="true" />{t("Sign out")}
        </button>
      ) : (
        <Link to="/login" onClick={onClose} className={row}><FaSignInAlt className="text-lg text-leaf" aria-hidden="true" />{t("Sign in")}</Link>
      )}
    </Dialog>
  );
}
