/**
 * @file controllers/mail.controller.js
 * @description Mail controller - utility endpoint for sending a basic test email.
 */
import { sendEmail } from "../config/mail.js";

/**
 * Send a simple test email.
 * @route POST /api/mail/send
 * @param {import('express').Request} req - body: { to, subject?, text? }
 * @param {import('express').Response} res
 */
export const sendTestMail = async (req, res) => {
  try {
    const contactRecipient = process.env.CONTACT_EMAIL || process.env.MAIL_FROM_EMAIL || process.env.EMAIL_USER;
    if (!contactRecipient) return res.status(503).json({ message: 'Contact email is not configured' });
    const subject = String(req.body?.subject || 'Contact from BaadFaad').replace(/[\r\n]+/g, ' ').slice(0, 200);
    const text = String(req.body?.text || '').slice(0, 10_000);
    if (!text.trim()) return res.status(400).json({ message: 'Message text is required' });
    await sendEmail({ to: contactRecipient, subject, text });
    return res.status(200).json({ message: "Email sent" });
  } catch (error) {
    console.error('Contact email failed', { code: error?.code });
    return res.status(502).json({ message: "Email sending failed" });
  }
};
