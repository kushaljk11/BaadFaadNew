import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { validate } from '../middleware/validate.middleware.js';
import { paginationQuery } from '../validation/schemas.js';
import { resolveSettlement } from '../utils/settlementEngine.js';
import { oauthStateStore } from '../utils/oauthState.js';
import { frontendBaseUrl } from '../utils/publicUrl.js';
import createNudgeTemplate from '../templates/nudge.templates.js';

test('the requested page reaches the controller through Express', async () => {
  const app = express();
  app.get('/', validate({ query: paginationQuery }), (req, res) => res.json(req.query));
  const server = app.listen(0);
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/?page=3&limit=7`);
    assert.deepEqual(await response.json(), { page: 3, limit: 7 });
  } finally { server.close(); }
});

test('an unbalanced split is reported, not settled', () => {
  assert.throws(() => resolveSettlement([{ id: 'a', name: 'A', shareAmountPaisa: 100n, paidAmountPaisa: 0n }]));
});

test('Google login only completes in the browser that started it', () => {
  let cookie;
  const res = { cookie: (name, value) => { cookie = `${name}=${value}`; }, clearCookie() {} };
  let state;
  oauthStateStore.store({ res, headers: {} }, (_error, value) => { state = value; });
  const verify = (headers, value) => { let ok; oauthStateStore.verify({ res, headers }, value, (_error, result) => { ok = result; }); return ok; };
  assert.equal(verify({ cookie }, state), true);
  assert.equal(verify({ cookie }, 'forged'), false);
  assert.equal(verify({}, state), false);
  assert.equal(verify({}, ''), false);
});

test('login redirects use the first configured site', () => {
  const saved = process.env.FRONTEND_URL;
  process.env.FRONTEND_URL = 'https://one.example/, https://two.example';
  try { assert.equal(frontendBaseUrl(), 'https://one.example'); }
  finally { if (saved === undefined) delete process.env.FRONTEND_URL; else process.env.FRONTEND_URL = saved; }
});

test('names cannot inject HTML into emails', () => {
  const { html } = createNudgeTemplate({ recipientName: '<img src=x>', groupName: '<script>', amount: 10 });
  assert.ok(!html.includes('<img src=x>') && !html.includes('<script>'));
});
