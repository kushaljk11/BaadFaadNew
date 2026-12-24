/**
 * @fileoverview Opens every page at its top, and returns to the same place on
 *               Back and Forward.
 * @module components/common/ScrollKeeper
 */
import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const places = new Map();

export default function ScrollKeeper() {
  const { pathname, key } = useLocation();
  const type = useNavigationType();
  const last = useRef(pathname);

  useLayoutEffect(() => {
    if (last.current !== pathname) {
      last.current = pathname;
      window.scrollTo({ top: type === "POP" ? places.get(key) || 0 : 0, behavior: "instant" });
    }
    const note = () => places.set(key, window.scrollY);
    window.addEventListener("scroll", note, { passive: true });
    return () => window.removeEventListener("scroll", note);
  }, [pathname, key, type]);

  useEffect(() => {
    // The browser moves the page before the new one is drawn, so it only helps on reload.
    const manual = () => { window.history.scrollRestoration = "manual"; };
    const auto = () => { window.history.scrollRestoration = "auto"; };
    manual();
    window.addEventListener("pageshow", manual);
    window.addEventListener("pagehide", auto);
    return () => { auto(); window.removeEventListener("pageshow", manual); window.removeEventListener("pagehide", auto); };
  }, []);

  return null;
}
