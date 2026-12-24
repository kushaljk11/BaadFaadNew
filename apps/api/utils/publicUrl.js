// Base URL of the web app, used to build invite links and QR codes.
// QR_BASE_URL wins, then the first FRONTEND_URL. In production a localhost
// value (copied from .env.example) would put an unreachable link in every QR,
// so it is skipped there in favour of the next option.
const DEFAULT_WEB_URL = 'https://baadfaad.vercel.app';
const isLocal = (url) => /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|\/|$)/i.test(url);

const firstUsable = (values) => {
  const candidates = values.map((value) => value?.split(',')[0].trim()).filter(Boolean);
  const usable = process.env.NODE_ENV === 'production'
    ? candidates.filter((url) => !isLocal(url))
    : candidates;
  return (usable[0] || DEFAULT_WEB_URL).replace(/\/+$/, '');
};

export const webBaseUrl = () => firstUsable([process.env.QR_BASE_URL, process.env.FRONTEND_URL]);

/** Where to send people after login. FRONTEND_URL may list several origins; the first is the main site. */
export const frontendBaseUrl = () => firstUsable([process.env.FRONTEND_URL, process.env.QR_BASE_URL]);
