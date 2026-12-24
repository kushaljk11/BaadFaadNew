/**
 * @fileoverview Menu opened from the bottom tabs or the account picture:
 *               who you are, text size, help and sign out.
 * @module components/layout/Dashboard/MoreSheet
 */
import { Link, useNavigate } from "react-router-dom";
import { FaSignOutAlt, FaSignInAlt, FaInfoCircle, FaQuestionCircle } from "react-icons/fa";
import { useAuth } from "../../../context/authState";
import { Dialog, Face } from "../../common/kit";
import TextSizeButton from "./TextSizeButton";

const row = "flex min-h-14 w-full items-center gap-4 rounded-2xl px-4 text-base font-medium text-ink hover:bg-page";

export default function MoreSheet({ onClose }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const isGuest = !user?.email || /@local$/i.test(user.email);

  return (
    <Dialog title="Menu" onClose={onClose}>
      {user && (
        <div className="mb-3 flex items-center gap-3 rounded-2xl bg-page p-4">
          <Face name={user.name} />
          <div className="min-w-0">
            <p className="truncate text-base font-bold">{user.name || "You"}</p>
            <p className="truncate text-sm text-muted">{isGuest ? "Using BaadFaad as a guest" : user.email}</p>
          </div>
        </div>
      )}
      <TextSizeButton className={row} />
      <Link to="/contact" onClick={onClose} className={row}><FaQuestionCircle className="text-lg text-leaf" aria-hidden="true" />Get help</Link>
      <Link to="/about" onClick={onClose} className={row}><FaInfoCircle className="text-lg text-leaf" aria-hidden="true" />About BaadFaad</Link>
      {user ? (
        <button
          type="button"
          onClick={() => { onClose(); logout(); navigate("/"); }}
          className={`${row} mt-2 border-t border-line text-chilli`}
        >
          <FaSignOutAlt className="text-lg" aria-hidden="true" />Sign out
        </button>
      ) : (
        <Link to="/login" onClick={onClose} className={row}><FaSignInAlt className="text-lg text-leaf" aria-hidden="true" />Sign in</Link>
      )}
    </Dialog>
  );
}
