/**
 * @fileoverview A shuffle or lucky pick: the server draws, this only shows the
 *               result and asks for it to be saved or put aside.
 * @module hooks/useDraw
 */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import api from "../config/config";
import { t } from "../utills/i18n";

const reason = (err) => t(err.response?.data?.message || "Could not reach BaadFaad. Check your internet and try again.");

export default function useDraw(groupId) {
  const navigate = useNavigate();
  const [draw, setDraw] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const make = async (body) => {
    setBusy("draw");
    setError("");
    try {
      const { data } = await api.post(`/groups/${groupId}/draws`, body);
      setDraw(data.data);
    } catch (err) { setError(reason(err)); }
    setBusy("");
  };

  /** Safe to try again after a lost answer: the server saves a draw only once. */
  const save = async () => {
    setBusy("save");
    setError("");
    try {
      await api.post(`/groups/${groupId}/draws/${draw.id}/confirm`);
      toast.success(t("Bill added"));
      navigate(`/group/${groupId}/settlement`, { replace: true });
    } catch (err) {
      setError(reason(err));
      // Used up, or someone left: this result can never be saved, so go back to the form.
      if ([404, 409].includes(err.response?.status)) setDraw(null);
      setBusy("");
    }
  };

  const drop = () => {
    // Nothing was saved. If this does not arrive, the draw simply stays unused.
    api.post(`/groups/${groupId}/draws/${draw.id}/cancel`).catch(() => {});
    setDraw(null);
    setError("");
  };

  return { draw, busy, error, setError, make, save, drop };
}
