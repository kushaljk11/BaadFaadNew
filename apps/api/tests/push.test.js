import test from 'node:test';
import assert from 'node:assert/strict';
import * as webpush from 'web-push';
import { isPushEndpoint, pushKeys } from '../services/push.service.js';
import createReminderTemplate from '../templates/reminder.templates.js';

test('only addresses of real push services are accepted', () => {
  for (const good of ['https://fcm.googleapis.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://web.push.apple.com/a', 'https://wns2-by3p.notify.windows.com/w/?token=a']) assert.equal(isPushEndpoint(good), true, good);
  for (const bad of ['http://fcm.googleapis.com/a', 'https://localhost/a', 'https://evilfcm.googleapis.com.evil.test/a', 'https://notfcm-googleapis.com/a', 'https://fcm.googleapis.com:8443/a', 'https://a@web.push.apple.com/', 'nonsense', undefined]) assert.equal(isPushEndpoint(bad), false, String(bad));
});

test('the push key stays the same for one secret, and signs a request', () => {
  const before = process.env.JWT_SECRET;
  try {
    process.env.JWT_SECRET = 'one';
    const { publicKey, privateKey } = pushKeys();
    process.env.JWT_SECRET = 'two';
    assert.notEqual(pushKeys().publicKey, publicKey);
    process.env.JWT_SECRET = 'one';
    assert.equal(pushKeys().publicKey, publicKey);
    const request = webpush.generateRequestDetails({ endpoint: 'https://fcm.googleapis.com/fcm/send/a', keys: { p256dh: publicKey, auth: Buffer.alloc(16).toString('base64url') } }, 'hello', { vapidDetails: { subject: 'https://web.example', publicKey, privateKey } });
    assert.match(request.headers.Authorization, /^vapid t=/);
  } finally { if (before === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = before; }
});

test('the reminder email keeps the message as text, in the language it was written in', () => {
  const reminder = { receiverName: 'Bikash', senderName: 'Asha\r\nBcc: x@example.com', message: 'Pay <b>now</b>\nplease', amount: '300', groupName: 'Trip & fun', expenseName: '', language: 'en', payLink: 'https://web.example/group/1', settingsLink: 'https://web.example/reminders/settings' };
  const { subject, text, html } = createReminderTemplate(reminder);
  assert.doesNotMatch(subject, /[\r\n]/);
  assert.ok(text.includes('Pay <b>now</b>\nplease'));
  assert.ok(html.includes('Pay &lt;b&gt;now&lt;/b&gt;') && html.includes('Trip &amp; fun') && !html.includes('<b>now'));
  assert.match(createReminderTemplate({ ...reminder, language: 'ne' }).text, /^नमस्ते Bikash,/);
});
