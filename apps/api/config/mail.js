/**
 * @file config/mail.js
 * @description Email through nodemailer and Gmail: EMAIL_USER plus a Google app
 * password in EMAIL_PASS.
 */
import './env.js';
import nodemailer from 'nodemailer';

let transporter = null;

const mailError = (message, code) => Object.assign(new Error(message), { code });

function getTransporter() {
  if (transporter) return transporter;
  const user = process.env.EMAIL_USER?.trim();
  // Google displays app passwords in groups of four; the spaces are not part of it.
  const pass = process.env.EMAIL_PASS?.replace(/\s+/g, '');
  if (!user || !pass) throw mailError('Email is not configured. Set EMAIL_USER and EMAIL_PASS.', 'MAIL_NOT_CONFIGURED');
  const timeout = Math.max(1000, Number(process.env.MAIL_SEND_TIMEOUT_MS) || 15000);
  transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass },
    connectionTimeout: timeout,
    greetingTimeout: timeout,
    socketTimeout: timeout,
  });
  return transporter;
}

/**
 * Send an email.
 * @param {{ to: string, subject?: string, text?: string, html?: string }} message
 */
export async function sendEmail({ to, subject = '', text, html }) {
  if (!to) throw mailError('Recipient email (to) is required', 'MAIL_TO_REQUIRED');
  const info = await getTransporter().sendMail({
    from: { name: 'BaadFaad', address: process.env.MAIL_FROM_EMAIL || process.env.EMAIL_USER.trim() },
    to,
    subject,
    text,
    html,
  });
  return { messageId: info.messageId };
}

export const verifyMailConnection = () => getTransporter().verify();
