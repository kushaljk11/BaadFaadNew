/**
 * @fileoverview A group's bills, debts and payments, kept fresh by live events
 *               or, where those are not available, by asking every few seconds.
 * @module hooks/useGroupBalance
 */
import { useCallback, useEffect, useState } from "react";
import api from "../config/config";
import { useSplitEvents } from "./useSessionSocket";

export default function useGroupBalance(groupId, { live = true } = {}) {
  const [balance, setBalance] = useState(null);
  const [state, setState] = useState("loading");

  const refresh = useCallback(async () => {
    try {
      const { data } = await api.get(`/groups/${groupId}/balance`);
      setBalance(data.data);
      setState("ready");
    } catch (err) {
      console.error("Failed to load group:", err);
      // Deleted, or no longer a member. Otherwise keep showing what we have when only a refresh failed.
      setState((now) => (err.response?.status === 404 ? "missing" : now === "ready" ? now : "failed"));
    }
  }, [groupId]);

  useEffect(() => { refresh(); }, [refresh]);
  useSplitEvents(live ? groupId : null, null, refresh, { poll: live });
  return { balance, state, refresh };
}
