// Base URL of the web app, used to build invite links and QR codes.
// QR_BASE_URL wins, then the first FRONTEND_URL. In production a localhost
// value (copied from .env.example) would put an unreachable link in every QR,
// so it is skipped there in favour of the next option.
const DEFAULT_WEB_URL = 'https://baadfaad.vercel.app';
const isLocal = (url) => /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|\/|$)/i.test(url);

export function webBaseUrl() {
  const candidates = [
    process.env.QR_BASE_URL,
    process.env.FRONTEND_URL?.split(',')[0],
  ].map((value) => value?.trim()).filter(Boolean);
  const usable = process.env.NODE_ENV === 'production'
    ? candidates.filter((url) => !isLocal(url))
    : candidates;
  return (usable[0] || DEFAULT_WEB_URL).replace(/\/+$/, '');
}
