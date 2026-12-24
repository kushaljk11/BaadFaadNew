/**
 * @fileoverview Automatic refresh for when live updates are unavailable.
 * @module hooks/useAutoRefresh
 */
import { useEffect, useRef } from "react";
import api from "../config/config";
import socket from "../config/socket";

const REFRESH_MS = 5000;

/** Call `refresh` every few seconds while `enabled` and the page is visible, never overlapping. */
function useInterval(refresh, enabled, skip) {
  const ref = useRef({ refresh, skip });
  useEffect(() => {
    ref.current = { refresh, skip };
  }, [refresh, skip]);

  useEffect(() => {
    if (!enabled) return undefined;
    let busy = false;
    const timer = setInterval(async () => {
      if (busy || document.hidden || !navigator.onLine || ref.current.skip?.()) return;
      busy = true;
      try { await ref.current.refresh?.(); } catch { /* retried on the next tick */ } finally { busy = false; }
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [enabled]);
}

const isLive = () => socket.connected;

/** Refresh by polling, but only while Socket.IO is not connected (e.g. the API runs on Vercel). */
export default function useAutoRefresh(refresh, enabled = true) {
  useInterval(refresh, enabled && Boolean(refresh), isLive);
}

/** For people waiting on the host: calls `onReady` once the split has a saved bill. */
export function useWaitForBill(splitId, waiting, onReady) {
  useInterval(async () => {
    const { data } = await api.get(`/splits/${splitId}`);
    if (Number(data?.split?.totalAmount) > 0) onReady();
  }, Boolean(splitId) && waiting);
}
