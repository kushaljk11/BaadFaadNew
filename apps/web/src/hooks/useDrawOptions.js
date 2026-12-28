/**
 * @fileoverview What someone chose for a shuffle or a spin of the wheel, checked
 *               before it is sent. The server checks it again.
 * @module hooks/useDrawOptions
 */
import { useCallback, useState } from "react";
import { t } from "../utills/i18n";

const paisa = (value) => Math.round(Number(value || 0) * 100);

export default function useDrawOptions() {
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [mode, setMode] = useState("SHARE");
  const [safe, setSafe] = useState(() => new Set());
  // Until someone chooses, do what this group did last time.
  const [fairChoice, setFair] = useState(null);
  const [fairBefore, setFairBefore] = useState(false);
  const hearFair = useCallback((value) => setFairBefore(value), []);
  const fair = fairChoice ?? fairBefore;
  const toggleSafe = (id) => setSafe((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });

  /** Why this can not be drawn, or "". `ids` are the people on the bill. */
  const problem = (method, ids, total) => {
    if (method === "lucky") return ids.every((id) => safe.has(id)) ? t("At least one person must be in the draw") : "";
    const [least, most] = [paisa(min), paisa(max)];
    if (least && most && least > most) return t("The least can not be more than the most");
    if (least * ids.length > paisa(total)) return t("The least per person is too much for this bill");
    if (most && most * ids.length < paisa(total)) return t("The most per person is too little to cover this bill");
    return "";
  };

  const body = (method, ids) => (method === "lucky"
    ? { kind: "LUCKY", mode, fair, excluded: ids.filter((id) => safe.has(id)) }
    : { kind: "SHUFFLE", ...(paisa(min) ? { min: Number(min) } : {}), ...(paisa(max) ? { max: Number(max) } : {}) });

  return { min, setMin, max, setMax, mode, setMode, safe, toggleSafe, fair, setFair, hearFair, problem, body };
}
