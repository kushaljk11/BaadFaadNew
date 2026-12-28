/**
 * @fileoverview Every way to share a bill. The same cards, in the same words, on
 *               each screen that asks "How do you want to share it?".
 * @module utills/shareMethods
 */
import { FaBalanceScale, FaCrown, FaDice, FaEdit, FaListUl, FaPercentage } from "react-icons/fa";

const METHODS = {
  equal: { icon: FaBalanceScale, title: "Everyone pays the same", hint: "The easiest way" },
  item_based: { icon: FaListUl, title: "Pay for what you ate", hint: "Tap who had each item" },
  custom: { icon: FaEdit, title: "Type the amounts", hint: "You decide each share" },
  percentage: { icon: FaPercentage, title: "By percent", hint: "For example 60% and 40%" },
  shuffle: { icon: FaDice, title: "BaadFaad Shuffle", hint: "Chance decides who pays how much" },
  lucky: { icon: FaCrown, title: "Lucky Payer", hint: "A wheel picks who pays" },
};

export const ALL_METHODS = Object.keys(METHODS);
export const methodOf = (id) => METHODS[id];

/** Chosen by chance on the server, so there is nothing to type or save by hand. */
export const isDraw = (id) => id === "shuffle" || id === "lucky";
/** Which card a saved draw belongs to. */
export const methodOfDraw = (draw) => (draw.kind === "SHUFFLE" ? "shuffle" : "lucky");

const key = (splitId) => `splitMethod:${splitId}`;
/** A way chosen before the bill had an amount, used once it has one. */
export const rememberMethod = (splitId, id) => { try { localStorage.setItem(key(splitId), id); } catch { /* storage unavailable */ } };
export const recallMethod = (splitId) => { try { const id = localStorage.getItem(key(splitId)); return METHODS[id] ? id : null; } catch { return null; } };
export const forgetMethod = (splitId) => { try { localStorage.removeItem(key(splitId)); } catch { /* storage unavailable */ } };
