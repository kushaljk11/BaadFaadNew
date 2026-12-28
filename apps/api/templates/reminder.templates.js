/**
 * @file templates/reminder.templates.js
 * @description The email copy of a reminder in the app. Returns { subject, text, html }.
 *
 * It carries the sender's own message, in the language it was written in. Like
 * the nudge email it reads like a note between friends and shows real links: a
 * big button and a large amount look like phishing to spam filters.
 */
import { escapeHtml } from '../utils/escapeHtml.js';

const oneLine = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

const WORDS = {
  en: {
    subject: (sender, about) => `${sender} sent you a reminder about ${about}`,
    hello: (name) => `Hi ${name},`,
    says: (sender) => `${sender} says:`,
    left: (amount, about) => `Left to pay: NPR ${amount} (${about})`,
    pay: 'See the bill and settle it here:',
    why: 'You got this email because you share bills with them on BaadFaad. If you have already paid, please let them know. To stop these emails, open your reminder settings:',
  },
  ne: {
    subject: (sender, about) => `${sender} ले ${about} बारे सम्झाउनुभयो`,
    hello: (name) => `नमस्ते ${name},`,
    says: (sender) => `${sender} भन्नुहुन्छ:`,
    left: (amount, about) => `तिर्न बाँकी: रु ${amount} (${about})`,
    pay: 'बिल हेर्न र हिसाब मिलाउन यहाँ जानुहोस्:',
    why: 'BaadFaad मा उहाँसँग बिल बाँड्नुभएकाले यो इमेल आएको हो। तिरिसक्नुभएको भए उहाँलाई भनिदिनुहोस्। यस्ता इमेल बन्द गर्न सम्झनाको सेटिङ खोल्नुहोस्:',
  },
};

/**
 * @param {{ receiverName: string, senderName: string, message: string, amount: string, groupName: string,
 *   expenseName?: string, language?: string, payLink: string, settingsLink: string }} reminder
 */
export default function createReminderTemplate({ receiverName, senderName, message, amount, groupName, expenseName, language, payLink, settingsLink }) {
  const words = WORDS[language] || WORDS.en;
  const sender = oneLine(senderName) || 'BaadFaad';
  const group = oneLine(groupName);
  const bill = oneLine(expenseName);
  const about = bill ? `${bill}, ${group}` : group;
  const hello = words.hello(oneLine(receiverName));
  const left = words.left(amount, about);
  const link = (url, color) => `<a href="${escapeHtml(url)}" style="color:${color};">${escapeHtml(url)}</a>`;

  return {
    subject: words.subject(sender, group),
    text: `${hello}\n\n${words.says(sender)}\n${message}\n\n${left}\n\n${words.pay}\n${payLink}\n\nBaadFaad\n\n${words.why}\n${settingsLink}`,
    html: `<!DOCTYPE html>
<html lang="${words === WORDS.ne ? 'ne' : 'en'}">
<body style="margin:0;padding:24px;font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#18181b;">
  <div style="max-width:560px;">
    <p>${escapeHtml(hello)}</p>
    <p style="margin-bottom:4px;">${escapeHtml(words.says(sender))}</p>
    <p style="margin:0;padding:12px 16px;border-radius:12px;background:#fff4d6;font-size:18px;white-space:pre-line;">${escapeHtml(message)}</p>
    <p>${escapeHtml(left)}</p>
    <p>${escapeHtml(words.pay)}<br>${link(payLink, '#047857')}</p>
    <p>BaadFaad</p>
    <p style="font-size:13px;color:#52525b;">${escapeHtml(words.why)}<br>${link(settingsLink, '#52525b')}</p>
  </div>
</body>
</html>`,
  };
}
