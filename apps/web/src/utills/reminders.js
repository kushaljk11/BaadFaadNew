/**
 * @fileoverview Names, faces and small rules of payment reminders. Messages come
 *               from the server, which also fills them in when they are sent.
 * @module utills/reminders
 */
import { formatDate, isNepali, t } from "./i18n.js";

export const TYPES = [
  { id: "FUNNY", emoji: "😂", label: "Funny" },
  { id: "FRIENDLY", emoji: "👋", label: "Friendly" },
  { id: "POLITE", emoji: "🙏", label: "Polite" },
  { id: "CUSTOM", emoji: "✍️", label: "My own words" },
];
export const PERSONALITIES = [
  { id: "COMEDIAN", emoji: "🤡", label: "The Comedian", hint: "Jokes and memes" },
  { id: "COOL_FRIEND", emoji: "😎", label: "The Cool Friend", hint: "Relaxed and warm" },
  { id: "POLITE_ONE", emoji: "🎩", label: "The Polite One", hint: "Respectful and calm" },
  { id: "MOTIVATOR", emoji: "💪", label: "The Motivator", hint: "Full of energy" },
];
export const REACTIONS = ["😂", "👍", "🙏", "❤️"];
export const PLACEHOLDERS = [["{name}", "Their name"], ["{amount}", "Amount"], ["{group}", "Group"], ["{expense}", "Bill"], ["{sender}", "Your name"]];
export const MAX_MESSAGE = 280;

export const language = () => (isNepali() ? "ne" : "en");
export const typeOf = (id) => TYPES.find((type) => type.id === id) || TYPES[3];

/** The same filling-in the server does, for the preview. */
export function fillMessage(template, { name, amount, group, expense, sender }) {
  const values = {
    name: String(name || "").split(" ")[0],
    amount: Number(amount).toLocaleString("en-NP", { minimumFractionDigits: Math.round(amount * 100) % 100 ? 2 : 0, maximumFractionDigits: 2 }),
    group, expense: expense || (isNepali() ? "हाम्रो साझा बिल" : "our shared bills"), sender,
  };
  return String(template).replace(/\{(\w+)\}/g, (whole, key) => (Object.hasOwn(values, key) ? values[key] : whole));
}

/** What to say once a reminder went out. */
export const sentText = (name, emailed) => (emailed ? t("Reminder sent to {0}, by email too", [name]) : t("Reminder sent to {0}", [name]));

export const whenText = (value) =>
  `${formatDate(value, { year: false })}, ${new Date(value).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true })}`;

/** A Date as a datetime-local field writes it, on the reader's own clock. */
export const localInput = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
