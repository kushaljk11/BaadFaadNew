import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { parseBill } from '../utils/BillParsher.js';

const photo = 'data:image/webp;base64,AAAA';
const before = { fetch: globalThis.fetch, key: process.env.GOOGLE_API_KEY, model: process.env.GEMINI_MODEL };
let asked;

const json = (body, status) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
/** Google, where only `working` still exists. */
const google = (working, failWith = 404) => {
  globalThis.fetch = async (url) => {
    const model = String(url).match(/models\/([^:]+):/)[1];
    asked.push(model);
    return model === working
      ? json({ candidates: [{ content: { parts: [{ text: '```json\n{"items":[],"grand_total":500}\n```' }] } }] }, 200)
      : json({ error: { code: failWith, message: 'no', status: 'NO' } }, failWith);
  };
};

beforeEach(() => { asked = []; process.env.GOOGLE_API_KEY = 'test-key'; });
afterEach(() => {
  globalThis.fetch = before.fetch;
  for (const [name, value] of [['GOOGLE_API_KEY', before.key], ['GEMINI_MODEL', before.model]]) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
});

test('a retired model falls back to the default one', async () => {
  process.env.GEMINI_MODEL = 'gemini-2.5-flash';
  google('gemini-3.5-flash-lite');
  assert.equal((await parseBill(photo)).grand_total, 500);
  assert.deepEqual(asked, ['gemini-2.5-flash', 'gemini-3.5-flash-lite']);
});

test('the chosen model is used while it works, and other errors are not retried on another model', async () => {
  process.env.GEMINI_MODEL = 'gemini-3.6-flash';
  google('gemini-3.6-flash');
  assert.equal((await parseBill(photo)).grand_total, 500);
  google('none', 403);
  await assert.rejects(parseBill(photo), /Failed to parse bill/);
  assert.deepEqual(asked, ['gemini-3.6-flash', 'gemini-3.6-flash']);
});
