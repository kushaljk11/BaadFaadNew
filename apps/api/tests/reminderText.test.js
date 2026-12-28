import test from 'node:test';
import assert from 'node:assert/strict';
import { amountText, cleanMessage, fillMessage, isTimeZone, PLACEHOLDERS, quietUntil } from '../utils/reminderText.js';
import { defaultTemplate, PERSONALITIES, REMINDER_TEMPLATES } from '../utils/reminderTemplates.js';
import { reminderBody, reminderPreferenceBody } from '../validation/schemas.js';

const values = { name: 'Asha Rai', amountPaisa: 125050n, group: 'Pokhara trip', expense: 'Momo', sender: 'Bikash' };
const code = (expected) => (error) => error.status === 400 && error.code === expected;

test('every personality has ready-made messages for every mood, in both languages', () => {
  assert.equal(new Set(REMINDER_TEMPLATES.map((row) => row.id)).size, REMINDER_TEMPLATES.length);
  for (const personality of PERSONALITIES) for (const type of ['FUNNY', 'FRIENDLY', 'POLITE']) {
    assert.ok(REMINDER_TEMPLATES.filter((row) => row.personality === personality && row.type === type).length >= 2, `${personality} ${type}`);
  }
  for (const row of REMINDER_TEMPLATES) for (const language of ['en', 'ne']) {
    assert.equal(cleanMessage(row[language]), row[language], `${row.id} ${language}`);
    assert.doesNotMatch(fillMessage(row[language], { ...values, language }), /[{}]|undefined/);
  }
});

test('placeholders are replaced with real values, once', () => {
  assert.equal(fillMessage('{name} {amount} {group} {expense} {sender}', values), 'Asha 1,250.50 Pokhara trip Momo Bikash');
  assert.equal(fillMessage('{amount} {amount}', { ...values, amountPaisa: 10000000n }), '100,000 100,000');
  assert.equal(fillMessage('{name} owes {amount}', { ...values, name: '{amount}' }), '{amount} owes 1,250.50');
  assert.equal(fillMessage('{expense}', { ...values, expense: '' }), 'our shared bills');
  assert.equal(fillMessage('{expense}', { ...values, expense: '', language: 'ne' }), 'हाम्रो साझा बिल');
  assert.equal(amountText(5n), '0.05');
  assert.equal(PLACEHOLDERS.length, 5);
});

test('custom messages are tidied, and unsafe or broken ones refused', () => {
  assert.equal(cleanMessage('  Hi\u202e {name}\u0000 \t there \r\n\r\n\r\n\r\n ok '), 'Hi {name} there\n\nok');
  assert.equal(cleanMessage('👩‍👧 क्‍ष'), '👩‍👧 क्‍ष');
  assert.equal(cleanMessage('<b>pay</b>'), '<b>pay</b>', 'text stays text; the app never renders it as HTML');
  assert.throws(() => cleanMessage(' \u200b '), code('EMPTY_MESSAGE'));
  assert.throws(() => cleanMessage('a'.repeat(281)), code('MESSAGE_TOO_LONG'));
  for (const link of ['https://evil.test', 'go to www.evil.test', 'pay at evil.com now']) assert.throws(() => cleanMessage(link), code('LINK_IN_MESSAGE'));
  for (const bad of ['{email}', '{}', '{constructor}']) assert.throws(() => cleanMessage(`Hi ${bad}`), code('UNKNOWN_PLACEHOLDER'));
});

test('quiet hours cross midnight and follow the reader\'s own clock', () => {
  const night = { quietStart: 22 * 60, quietEnd: 7 * 60, timeZone: 'Asia/Kathmandu' };
  // 18:00 UTC is 23:45 in Nepal; 7:00 there is 01:15 UTC.
  assert.equal(quietUntil(night, new Date('2026-12-28T18:00:30Z')).toISOString(), '2026-12-29T01:15:00.000Z');
  assert.equal(quietUntil(night, new Date('2026-12-28T20:00:00Z')).toISOString(), '2026-12-29T01:15:00.000Z');
  assert.equal(quietUntil(night, new Date('2026-12-29T01:15:00Z')), null, 'over on the minute');
  assert.equal(quietUntil({ ...night, timeZone: 'UTC' }, new Date('2026-12-28T18:00:00Z')), null);
  const noon = { quietStart: 720, quietEnd: 780, timeZone: 'UTC' };
  assert.equal(quietUntil(noon, new Date('2026-12-28T12:30:00Z')).toISOString(), '2026-12-28T13:00:00.000Z');
  for (const none of [null, {}, { quietStart: null, quietEnd: null, timeZone: 'UTC' }, { quietStart: 60, quietEnd: 60, timeZone: 'UTC' }]) assert.equal(quietUntil(none), null);
  assert.ok(isTimeZone('Asia/Kathmandu') && !isTimeZone('Mars/Base'));
});

test('the usual message follows the favourite, then the personality', () => {
  assert.equal(defaultTemplate({ personality: 'MOTIVATOR', defaultTemplateId: 'comedian-wallet' }).id, 'comedian-wallet');
  assert.equal(defaultTemplate({ personality: 'MOTIVATOR', defaultTemplateId: 'gone' }).personality, 'MOTIVATOR');
  assert.equal(defaultTemplate({}).id, 'cool-friendly');
});

test('requests can not choose an amount, and need a message', () => {
  const ids = { groupId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479', personId: 'f47ac10b-58cc-4372-a567-0e02b2c3d480' };
  assert.equal(reminderBody.parse({ ...ids, quick: true, amount: 999 }).amount, undefined);
  assert.equal(reminderBody.safeParse(ids).success, false);
  assert.equal(reminderPreferenceBody.safeParse({ quietStart: 60 }).success, false);
  assert.equal(reminderPreferenceBody.safeParse({ quietStart: null, quietEnd: null }).success, true);
  assert.equal(reminderPreferenceBody.safeParse({ minGapHours: 1 }).success, false);
  assert.equal(reminderPreferenceBody.safeParse({ timeZone: 'Mars/Base' }).success, false);
});
