/**
 * @file utils/reminderText.js
 * @description Words and times of a reminder: checking what people type, filling
 * in placeholders, and quiet hours. No database here.
 */
import { AppError } from './errors.js';
import { fromPaisa } from './money.js';

export const PLACEHOLDERS = ['name', 'amount', 'group', 'expense', 'sender'];
export const MAX_REMINDER_LENGTH = 280;
const NO_EXPENSE = { en: 'our shared bills', ne: 'हाम्रो साझा बिल' };

// Control characters, and invisible ones that can hide or turn around text.
// Joiners (200C, 200D) stay: Nepali letters and emoji are built with them.
// eslint-disable-next-line no-control-regex
const HIDDEN = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
const LINK = /(?:https?:|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|co|me|ly|app|link|xyz|info|np)\b)/i;

/** The message as it will be kept, or an error that says what to change. */
export function cleanMessage(value) {
  const text = String(value ?? '').normalize('NFC').replace(/\r\n?/g, '\n').replace(HIDDEN, '')
    .replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!text) throw new AppError(400, 'Write a message first', 'EMPTY_MESSAGE');
  if (text.length > MAX_REMINDER_LENGTH) throw new AppError(400, 'This message is too long', 'MESSAGE_TOO_LONG');
  if (LINK.test(text)) throw new AppError(400, 'Links are not allowed in a reminder', 'LINK_IN_MESSAGE');
  const unknown = [...text.matchAll(/\{(\w*)\}/g)].some(([, key]) => !PLACEHOLDERS.includes(key));
  if (unknown) throw new AppError(400, 'Only {name}, {amount}, {group}, {expense} and {sender} can be filled in', 'UNKNOWN_PLACEHOLDER');
  return text;
}

/** "1,250" or "1,250.50" */
export function amountText(paisa) {
  const [rupees, fraction] = fromPaisa(paisa).split('.');
  return `${Number(rupees).toLocaleString('en-NP')}${fraction === '00' ? '' : `.${fraction}`}`;
}

/** Filled in one pass, so a name that looks like "{amount}" stays a name. */
export function fillMessage(template, { name, amountPaisa, group, expense, sender, language = 'en' }) {
  const values = {
    name: String(name || '').split(' ')[0], amount: amountText(amountPaisa), group,
    expense: expense || NO_EXPENSE[language] || NO_EXPENSE.en, sender,
  };
  return template.replace(/\{(\w+)\}/g, (whole, key) => (Object.hasOwn(values, key) ? values[key] : whole));
}

export function isTimeZone(value) {
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
}

/** When the receiver's quiet hours end, or null when it is not quiet now. */
export function quietUntil(preference, now = new Date()) {
  const { quietStart: start, quietEnd: end, timeZone } = preference || {};
  if (start == null || end == null || start === end) return null;
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((part) => [part.type, Number(part.value)]));
  const minute = parts.hour * 60 + parts.minute;
  const quiet = start < end ? minute >= start && minute < end : minute >= start || minute < end;
  if (!quiet) return null;
  const left = (end - minute + 1440) % 1440;
  return new Date(Math.floor(now.getTime() / 60_000) * 60_000 + left * 60_000);
}
