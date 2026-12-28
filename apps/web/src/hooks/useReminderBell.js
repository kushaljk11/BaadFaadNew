/**
 * @fileoverview How many new reminders there are, shared by every screen. Live
 *               when a socket is open or this device gets notifications; otherwise
 *               asked for every half minute.
 * @module hooks/useReminderBell
 */
import { useEffect, useSyncExternalStore } from "react";
import api from "../config/config";
import socket from "../config/socket";
import { keepPush } from "../utills/push";

const EVERY_MS = 30_000;
let state = { user: null, count: 0, latest: null };
let askedAt = 0;
const listeners = new Set();
const set = (next) => { state = next; listeners.forEach((tell) => tell()); };
const subscribe = (tell) => { listeners.add(tell); return () => listeners.delete(tell); };

/** Ask now, e.g. after reading some. */
export async function refreshBell() {
  const { user } = state;
  if (!user) return;
  askedAt = Date.now();
  try {
    const { data } = await api.get("/reminders/unseen");
    if (state.user === user) set({ user, count: data.data?.count || 0, latest: data.data?.latest || null });
  } catch { /* asked again soon */ }
}

export default function useReminderBell(userId) {
  useEffect(() => {
    // Someone else signed in on this device: forget what the last person had.
    if (state.user !== userId) { askedAt = 0; set({ user: userId, count: 0, latest: null }); }
    if (!userId) return undefined;
    const askIfOld = () => { if (!document.hidden && navigator.onLine && Date.now() - askedAt >= EVERY_MS) refreshBell(); };
    askIfOld();
    keepPush(userId);
    // The service worker says so when a notification came in.
    const onWorker = (event) => { if (event.data?.type === "reminder") refreshBell(); };
    navigator.serviceWorker?.addEventListener("message", onWorker);
    const timer = setInterval(askIfOld, 5000);
    document.addEventListener("visibilitychange", askIfOld);
    socket.on("reminder:new", refreshBell);
    socket.on("reminder:updated", refreshBell);
    return () => {
      clearInterval(timer);
      navigator.serviceWorker?.removeEventListener("message", onWorker);
      document.removeEventListener("visibilitychange", askIfOld);
      socket.off("reminder:new", refreshBell);
      socket.off("reminder:updated", refreshBell);
    };
  }, [userId]);
  return useSyncExternalStore(subscribe, () => state);
}
