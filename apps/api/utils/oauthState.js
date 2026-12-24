import { randomBytes, timingSafeEqual } from 'node:crypto';

// Ties a Google login to the browser that started it (protects against login
// CSRF). The app keeps no server sessions, so the value lives in a short cookie.
const COOKIE = 'baadfaad_oauth_state';
const cookieOptions = () => ({
  httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/api/auth', maxAge: 10 * 60_000,
});

const readCookie = (req) => (req.headers.cookie || '')
  .split(';').map((part) => part.trim())
  .find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || '';

export const oauthStateStore = {
  store(req, callback) {
    const state = randomBytes(24).toString('hex');
    req.res.cookie(COOKIE, state, cookieOptions());
    callback(null, state);
  },
  verify(req, state, callback) {
    const expected = Buffer.from(readCookie(req));
    const actual = Buffer.from(String(state || ''));
    const { maxAge: _maxAge, ...options } = cookieOptions();
    req.res.clearCookie(COOKIE, options);
    const ok = expected.length > 0 && expected.length === actual.length && timingSafeEqual(expected, actual);
    return ok ? callback(null, true) : callback(null, false, { message: 'Login could not be verified. Please try again.' });
  },
};
