/**
 * @fileoverview 404 page for unknown routes.
 * @module pages/NotFound
 */
import { Link } from "react-router-dom";
import ResultPage from "../components/layout/Payment/ResultPage";

export default function NotFound() {
  const isLoggedIn = Boolean(localStorage.getItem("token"));
  return (
    <ResultPage
      tone="warn"
      art="lost"
      title="We can't find this page"
      actions={
        <Link to={isLoggedIn ? "/dashboard" : "/"} className="flex min-h-15 items-center justify-center rounded-2xl bg-leaf px-6 text-lg font-bold text-white hover:bg-leaf-dark">
          Go to home
        </Link>
      }
    >
      The link may be old or typed wrong. Ask your friend to send it again.
    </ResultPage>
  );
}
