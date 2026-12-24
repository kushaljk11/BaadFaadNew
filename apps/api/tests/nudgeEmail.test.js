import test from 'node:test';
import assert from 'node:assert/strict';
import createNudgeTemplate from '../templates/nudge.templates.js';

const nudge = { recipientName: 'Asha', senderName: 'Bikash', groupName: 'Pokhara trip', amount: 450, currency: 'NPR', dueDate: 'soon', payLink: 'https://web.example/split/calculated?splitId=1' };

test('a nudge says who sent it, how much, and shows the real link', () => {
  const { subject, text, html } = createNudgeTemplate(nudge);
  assert.equal(subject, 'Bikash sent you a reminder about Pokhara trip');
  for (const body of [text, html]) for (const part of ['Hi Asha', 'Bikash asked us', 'NPR 450', nudge.payLink]) assert.ok(body.includes(part), part);
  assert.match(html, /<a href="([^"]+)"[^>]*>\1<\/a>/);
  assert.doesNotMatch(text, /due soon/);
  assert.match(createNudgeTemplate({ ...nudge, dueDate: 'Friday' }).text, /It is due Friday\./);
});

test('a name with line breaks cannot add lines to the subject', () => {
  assert.doesNotMatch(createNudgeTemplate({ ...nudge, senderName: 'A\r\nBcc: x@example.com' }).subject, /[\r\n]/);
});
