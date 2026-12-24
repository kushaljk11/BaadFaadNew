/**
 * @file templates/nudge.templates.js
 * @description Payment reminder email. Returns { subject, text, html }.
 *
 * Written like a note from one friend to another, on purpose: a payment button,
 * a large amount and no named sender look like phishing to spam filters.
 */
import { escapeHtml } from '../utils/escapeHtml.js';

const oneLine = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

/**
 * @param {Object} opts
 * @param {string} opts.recipientName
 * @param {string} opts.senderName - who pressed "nudge"
 * @param {string} opts.groupName
 * @param {string|number} opts.amount
 * @param {string} opts.currency
 * @param {string} opts.dueDate
 * @param {string} opts.payLink
 * @returns {{ subject: string, text: string, html: string }}
 */
const createNudgeTemplate = ({
  recipientName, senderName, groupName, amount = 0, currency = 'NPR', dueDate, payLink,
}) => {
  const name = oneLine(recipientName) || 'there';
  const sender = oneLine(senderName) || 'Your group host';
  const group = oneLine(groupName) || 'your group';
  const money = `${oneLine(currency)} ${oneLine(amount)}`;
  // "soon" is only the default for when nobody picked a date.
  const due = oneLine(dueDate);
  const dueText = due && due.toLowerCase() !== 'soon' ? ` It is due ${due}.` : '';

  const subject = `${sender} sent you a reminder about ${group}`;
  const intro = `${sender} asked us to remind you about ${group}. Your remaining share is ${money}.${dueText}`;
  const link = payLink ? `You can see how the bill was split here:\n${payLink}\n\n` : '';
  const why = `You got this email because ${sender} added you to a shared bill on BaadFaad. If you have already paid, please let ${sender} know.`;

  const text = `Hi ${name},\n\n${intro}\n\n${link}Thanks,\nBaadFaad\n\n${why}`;

  // The link shows its real address, so what people read is where they go.
  const html = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px;font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#18181b;">
  <div style="max-width:560px;">
    <p>Hi ${escapeHtml(name)},</p>
    <p>${escapeHtml(intro)}</p>
    ${payLink ? `<p>You can see how the bill was split here:<br><a href="${escapeHtml(payLink)}" style="color:#047857;">${escapeHtml(payLink)}</a></p>` : ''}
    <p>Thanks,<br>BaadFaad</p>
    <p style="font-size:13px;color:#52525b;">${escapeHtml(why)}</p>
  </div>
</body>
</html>`;

  return { subject, text, html };
};

export default createNudgeTemplate;
