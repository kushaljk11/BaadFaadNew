import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

const settings = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'wrong', FRONTEND_URL: 'https://web.example', QR_BASE_URL: 'https://web.example' };
Object.assign(process.env, settings);
const { default: authRoute } = await import('../routes/authRoute.js');
const { getPassport } = await import('../config/passport.js');

test('a failed Google login returns to the login page with a safe reason', async () => {
  const strategy = getPassport()._strategy('google');
  const app = express();
  app.use('/api/auth', authRoute);
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/auth/google`;
  const attempt = async (failure) => {
    strategy._oauth2.getOAuthAccessToken = (_code, _params, callback) => callback(failure);
    const start = await fetch(base, { redirect: 'manual' });
    const state = new URL(start.headers.get('location')).searchParams.get('state');
    const cookie = start.headers.get('set-cookie').split(';')[0];
    const response = await fetch(`${base}/callback?code=x&state=${state}`, { redirect: 'manual', headers: { cookie } });
    return response.headers.get('location');
  };
  try {
    assert.equal(await attempt({ statusCode: 401, data: '{"error":"invalid_client","error_description":"Unauthorized"}' }), 'https://web.example/login?error=google&reason=invalid_client');
    assert.equal(await attempt(new Error('secret detail')), 'https://web.example/login?error=google&reason=server');
  } finally { server.close(); }
});
