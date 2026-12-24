/**
 * @fileoverview Installing BaadFaad as an app. The browser offers this once,
 *               soon after the first page opens, so it is caught here (main.jsx
 *               loads this file) and kept for whichever page needs it.
 * @module utills/install
 */
import { useSyncExternalStore } from "react";

let state = { offer: null, installed: window.matchMedia("(display-mode: standalone)").matches };
const listeners = new Set();
const set = (change) => { state = { ...state, ...change }; listeners.forEach((tell) => tell()); };

window.addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); set({ offer: event }); });
window.addEventListener("appinstalled", () => set({ offer: null, installed: true }));

const subscribe = (tell) => { listeners.add(tell); return () => listeners.delete(tell); };
export const useInstall = () => useSyncExternalStore(subscribe, () => state);

/** Shows the browser's own install question. An offer can be used only once. */
export async function install() {
  const { offer } = state;
  if (!offer) return;
  set({ offer: null });
  offer.prompt();
  const { outcome } = await offer.userChoice;
  if (outcome === "accepted") set({ installed: true });
}
