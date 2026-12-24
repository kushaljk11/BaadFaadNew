/**
 * @fileoverview Nepali or English, and Nepali (BS) or English (AD) dates.
 *
 * Text is looked up by its English sentence: t("Pay {0}", [name]). A sentence
 * without a translation stays English. Values are numbered because Nepali puts
 * them in a different order. App remounts its screens when a choice changes, so
 * t() needs no hook; call it while rendering, never at the top of a file.
 *
 * @module utills/i18n
 */
import { createElement, Fragment, useSyncExternalStore } from "react";
import NepaliDate from "nepali-date-converter";
import ne from "./ne.js";

const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } };
const LANG = "baadfaad:lang";
const DATES = "baadfaad:dates";

let lang = read(LANG) === "ne" ? "ne" : "en";
// Nepali readers get Nepali dates unless they choose otherwise.
let bs = (read(DATES) || (lang === "ne" ? "bs" : "ad")) === "bs";
const listeners = new Set();
const showLang = () => { if (typeof document !== "undefined") document.documentElement.lang = lang; };
const changed = () => { showLang(); listeners.forEach((tell) => tell()); };
showLang();

export const isNepali = () => lang === "ne";
export const isBsDates = () => bs;
export function setNepali(on) {
  lang = on ? "ne" : "en";
  bs = on;
  write(LANG, lang);
  write(DATES, bs ? "bs" : "ad");
  changed();
}
export function setBsDates(on) {
  bs = on;
  write(DATES, on ? "bs" : "ad");
  changed();
}

/** Changes whenever the language or the calendar does; used as a React key. */
export const useLocaleKey = () =>
  useSyncExternalStore((tell) => { listeners.add(tell); return () => listeners.delete(tell); }, () => `${lang}${bs}`);

/**
 * @param {string} text - The English sentence, with {0}, {1}... for values.
 * @param {Array} [values] - Text, numbers or React elements.
 * @returns {string|Array} A string, or React nodes when a value is an element.
 */
export function t(text, values) {
  const sentence = lang === "ne" && Object.hasOwn(ne, text) ? ne[text] : text;
  if (!values) return sentence;
  const parts = String(sentence).split(/\{(\d+)\}/).map((part, i) => (i % 2 ? values[part] ?? "" : part));
  if (parts.every((part) => typeof part !== "object")) return parts.join("");
  return parts.map((part, i) => createElement(Fragment, { key: i }, part));
}

const BS_MONTHS = {
  ne: ["वैशाख", "जेठ", "असार", "साउन", "भदौ", "असोज", "कात्तिक", "मंसिर", "पुस", "माघ", "फागुन", "चैत"],
  en: ["Baisakh", "Jestha", "Asar", "Saun", "Bhadau", "Asoj", "Kartik", "Mangsir", "Poush", "Magh", "Falgun", "Chait"],
};
const nepaliDigits = (value) => String(value).replace(/\d/g, (d) => "०१२३४५६७८९"[d]);

/** "2026-01-31" is a calendar day; anything else is a moment, shown in the reader's time zone. */
const toDate = (value) => {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(value);
};

/** "9 Poush 2083", "९ पुस २०८३" or "24 December 2026". */
export function formatDate(value, { year = true } = {}) {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return "";
  if (bs) {
    try {
      const day = new NepaliDate(date).getBS();
      const text = `${day.date} ${BS_MONTHS[lang][day.month]}${year ? ` ${day.year}` : ""}`;
      return lang === "ne" ? nepaliDigits(text) : text;
    } catch { /* outside the converter's years: show the English date */ }
  }
  return date.toLocaleDateString(lang === "ne" ? "ne-NP-u-ca-gregory" : "en-GB", { day: "numeric", month: "long", ...(year ? { year: "numeric" } : {}) });
}
