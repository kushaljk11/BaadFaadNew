/**
 * @fileoverview A shuffle or lucky pick: the server draws, this only shows the
 *               result and asks for it to be saved or put aside.
 * @module hooks/useDraw
 */
import { useState } from "react";
import api from "../config/config";
import { t } from "../utills/i18n";

const reason = (err) => t(err.response?.data?.message || "Could not reach BaadFaad. Check your internet and try again.");

/** `path` is the group that gets a new bill, or the bill that is drawn for: "/groups/1" or "/splits/1". */
export default function useDraw(path, onSaved) {
  const [draw, setDraw] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const make = async (body) => {
    setBusy("draw");
    setError("");
    try {
      const { data } = await api.post(`${path}/draws`, body);
      setDraw(data.data);
    } catch (err) { setError(reason(err)); }
    setBusy("");
  };

  /** Safe to try again after a lost answer: the server saves a draw only once. */
  const save = async () => {
    setBusy("save");
    setError("");
    try {
      const { data } = await api.post(`${path}/draws/${draw.id}/confirm`);
      setDraw(null);
      onSaved(data.split);
    } catch (err) {
      setError(reason(err));
      // Used up, or someone left: this result can never be saved, so go back to the form.
      if ([404, 409].includes(err.response?.status)) setDraw(null);
    }
    setBusy("");
  };

  /** Nothing was saved. An unused draw stays unused, and the next one replaces it. */
  const drop = () => {
    if (path.startsWith("/groups/")) api.post(`${path}/draws/${draw.id}/cancel`).catch(() => {});
    setDraw(null);
    setError("");
  };

  return { draw, busy, error, setError, make, save, drop };
}
