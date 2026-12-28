import { assertNoHorizontalOverflow, assertNoSeriousAccessibilityViolations, expect, groupBalance, json, signIn, test } from './helpers.js';

const templates = [
  ['c-1', 'COMEDIAN', 'FUNNY', 'Your wallet misses NPR {amount}! 😂'], ['c-2', 'COMEDIAN', 'FUNNY', 'Even my calculator is tired of {expense}!'],
  ['m-1', 'MOTIVATOR', 'FUNNY', 'Final round, {name}! 🥊'], ['f-1', 'COOL_FRIEND', 'FUNNY', 'Tiny NPR {amount} left 😄'], ['p-1', 'COMEDIAN', 'POLITE', 'Hello {name}, NPR {amount} please.'],
].map(([id, personality, type, en]) => ({ id, personality, type, en, ne: `ने ${en}` }));
const preferences = { personality: 'COMEDIAN', defaultTemplateId: null, notificationsEnabled: true, acceptAutomatic: true, emailEnabled: true, minGapHours: 24, quietStart: null, quietEnd: null, timeZone: 'Asia/Kathmandu' };
const asha = (change = {}) => ({ id: 'p-2', name: 'Asha Rai', amount: 1300.5, to: ['Host'], expenses: [{ id: 'split-g', name: 'Dinner', amount: 300 }], blocked: null, nextAt: null, last: null, planned: null, ...change });
const reminder = (change = {}) => ({
  id: 'r-1', groupId: 'g-1', groupName: 'Our flat', expenseId: 'split-g', expenseName: 'Dinner', senderId: 'p-2', senderName: 'Asha Rai', receiverName: 'Host', amount: 300, left: 300,
  message: 'Your wallet misses <b>NPR 300</b>! 😂', reminderType: 'FUNNY', personality: 'COMEDIAN', origin: 'MANUAL', status: 'SENT', closedReason: null, scheduledAt: null,
  sentAt: '2026-12-28T06:00:00.000Z', readAt: null, reaction: null, unseen: true, snoozedUntil: null, createdAt: '2026-12-28T06:00:00.000Z', ...change,
});

async function open(page, path, { person = asha(), received = [], sent = [], answer = [201, { status: 'SENT', emailed: true }] } = {}) {
  await signIn(page);
  const calls = [];
  const state = { received, sent, preferences: { ...preferences }, person };
  const withAccount = groupBalance();
  Object.assign(withAccount.people[1], { hasAccount: true, isMember: true });
  await page.route('**/api/groups/g-1/balance', (route) => route.fulfill(json({ data: { ...withAccount, ...(path.includes('pay=') ? { debts: [{ from: 'host-1', to: 'p-2', fromName: 'Host', toName: 'Asha Rai', amount: 300, canRecord: false, checkoutSplitId: null, claim: null, payTo: null }] } : {}) } })));
  await page.route('**/api/reminders**', handle);
  await page.route('**/api/reminders/**', handle);
  async function handle(route) {
    const request = route.request();
    const url = new URL(request.url());
    const at = url.pathname.split('/api/reminders')[1];
    if (request.method() === 'GET') {
      if (at === '/options') return route.fulfill(json({ data: { templates, preferences: state.preferences } }));
      if (at === '/unseen') { const fresh = state.received.filter((row) => row.unseen); return route.fulfill(json({ data: { count: fresh.length, latest: fresh[0] || null } })); }
      if (at === '/groups/g-1') return route.fulfill(json({ data: { group: { id: 'g-1', name: 'Our flat' }, people: state.person ? [state.person] : [], autoDays: null, isOwed: true } }));
      const rows = state[url.searchParams.get('box')];
      return route.fulfill(json({ data: rows, pagination: { total: rows.length } }));
    }
    calls.push([request.method(), at, request.postDataJSON()]);
    if (at === '/read') state.received = state.received.map((row) => ({ ...row, unseen: false }));
    if (at === '') return route.fulfill(json(answer[0] === 201 ? { data: answer[1] } : answer[1], answer[0]));
    return route.fulfill(json({ success: true }));
  }
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(path);
  return { calls, state };
}
const readable = async (page) => { await assertNoHorizontalOverflow(page); await assertNoSeriousAccessibilityViolations(page); };

test('a reminder is chosen by mood and personality, previewed with real values, and sent', async ({ page }) => {
  const { calls } = await open(page, '/group/g-1/settlement');
  await page.getByRole('button', { name: 'Remind Asha Rai' }).click();
  await expect(page).toHaveURL(/\/group\/g-1\/remind\/p-2$/);
  const preview = page.getByRole('region', { name: 'This is what they see' });
  await expect(preview.getByText('Your wallet misses NPR 1,300.50! 😂')).toBeVisible();
  await page.getByLabel('What is it about?').selectOption('split-g');
  await page.getByRole('button', { name: 'Even my calculator is tired of Dinner!' }).click();
  await expect(preview.getByText('Even my calculator is tired of Dinner!')).toBeVisible();
  await page.getByRole('button', { name: 'The Motivator' }).click();
  await expect(preview.getByText('Final round, Asha! 🥊')).toBeVisible();
  await readable(page);
  await page.getByRole('button', { name: 'Send reminder' }).click();
  await expect(page.getByText('Reminder sent to Asha Rai, by email too')).toBeVisible();
  await expect(page).toHaveURL(/\/nudge$/);
  expect(calls).toEqual([['POST', '', { groupId: 'g-1', personId: 'p-2', language: 'en', expenseId: 'split-g', templateId: 'm-1' }]]);
});

test('own words can use placeholders, be planned for later, or shared in WhatsApp', async ({ page }) => {
  const { calls } = await open(page, '/group/g-1/remind/p-2', { answer: [201, { status: 'SCHEDULED', scheduledAt: '2027-01-05T09:30:00.000Z' }] });
  await page.getByRole('button', { name: 'My own words' }).click();
  await page.getByRole('button', { name: 'Send reminder' }).click();
  await expect(page.getByRole('alert')).toHaveText('Write a message first');
  const words = page.getByLabel('Your message');
  await words.fill('Pay up & smile, ');
  await page.getByRole('button', { name: '+ Their name' }).click();
  await expect(words).toHaveValue('Pay up & smile, {name}');
  await expect(page.getByRole('region', { name: 'This is what they see' }).getByText('Pay up & smile, Asha')).toBeVisible();
  await readable(page);
  await page.getByRole('button', { name: 'Send it in WhatsApp, Viber…' }).click();
  const href = await page.getByRole('link', { name: 'WhatsApp' }).getAttribute('href');
  expect(new URL(href).searchParams.get('text')).toMatch(/^Pay up & smile, Asha\nhttp.*\/group\/g-1\/settlement$/);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Later' }).click();
  await page.getByLabel('Day and time').fill('2020-01-01T10:00');
  await page.getByRole('button', { name: 'Plan the reminder' }).click();
  await expect(page.getByRole('alert')).toHaveText('Choose a time that has not passed yet');
  expect(calls).toEqual([]);
  await page.getByLabel('Day and time').fill('2099-01-05T10:00');
  await page.getByRole('button', { name: 'Plan the reminder' }).click();
  await expect(page.getByText(/^Planned for 5 January/)).toBeVisible();
  expect(calls[0][2]).toMatchObject({ message: 'Pay up & smile, {name}', scheduledAt: new Date('2099-01-05T10:00').toISOString() });
});

test('someone who can not be reminded now is explained, not hidden', async ({ page }) => {
  await open(page, '/group/g-1/remind/p-2', { person: asha({ blocked: 'WAIT', nextAt: '2027-01-05T09:30:00.000Z', last: reminder() }) });
  await expect(page.getByText(/You reminded them not long ago/)).toBeVisible();
  await expect(page.getByText(/^Last reminder/)).toContainText('Your wallet misses');
  await expect(page.getByRole('button', { name: 'Send reminder' })).toBeDisabled();
  await page.getByRole('button', { name: 'Later' }).click();
  await expect(page.getByRole('button', { name: 'Plan the reminder' })).toBeEnabled();
});

test('quick and automatic reminders start from the list of people', async ({ page }) => {
  const { calls } = await open(page, '/group/g-1/nudge', { answer: [429, { message: 'You reminded them not long ago. Give them a little time.' }] });
  await page.getByRole('button', { name: 'Quick reminder to Asha Rai' }).click();
  await expect(page.getByText('You reminded them not long ago. Give them a little time.')).toBeVisible();
  await page.getByText('Other ways').click();
  await expect(page.getByRole('button', { name: 'Remind Asha Rai in a chat' })).toBeVisible();
  await page.getByRole('button', { name: 'After 3 days' }).click();
  await expect(page.getByText('Automatic reminders are on')).toBeVisible();
  await readable(page);
  expect(calls).toEqual([['POST', '', { groupId: 'g-1', personId: 'p-2', quick: true, language: 'en' }], ['PUT', '/groups/g-1/auto', { everyDays: 3, language: 'en' }]]);
});

test('a received reminder rings the bell, and can be answered, snoozed and settled', async ({ page }) => {
  const { calls } = await open(page, '/group/g-1/settlement', { received: [reminder(), reminder({ id: 'r-2', unseen: false, left: 0, expenseId: null, message: 'Old one' })] });
  await expect(page.getByText('Asha Rai: Your wallet misses <b>NPR 300</b>! 😂')).toBeVisible();
  await page.getByRole('link', { name: 'Reminders, 1 new' }).click();
  const card = page.getByRole('listitem').filter({ hasText: 'Your wallet misses' });
  await expect(card.getByText('Your wallet misses <b>NPR 300</b>! 😂')).toBeVisible();
  await expect(card.getByText('New')).toBeVisible();
  await expect(card.getByRole('link', { name: 'See the bill' })).toHaveAttribute('href', '/split/breakdown?splitId=split-g&groupId=g-1');
  await expect(page.getByRole('link', { name: 'Reminders', exact: true })).toBeVisible();
  await expect(page.getByText('Nothing left to pay here')).toHaveCount(1);
  await card.getByRole('button', { name: '🙏' }).click();
  await expect(card.getByRole('button', { name: '🙏' })).toHaveAttribute('aria-pressed', 'true');
  await readable(page);
  await card.getByRole('button', { name: 'Remind me later' }).click();
  await page.getByRole('button', { name: 'Tomorrow' }).click();
  await expect(card).toHaveCount(0);
  expect(calls).toEqual([['POST', '/read', { ids: ['r-1'] }], ['PUT', '/r-1/reaction', { reaction: '🙏' }], ['POST', '/r-1/snooze', { minutes: 1440 }]]);
});

test('"Settle now" opens the payment', async ({ page }) => {
  await open(page, '/group/g-1/settlement?pay=p-2');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/settlement$/);
});

test('history shows how each reminder went, and a planned one can be taken back', async ({ page }) => {
  const mine = { senderId: 'host-1', senderName: 'Host', receiverName: 'Asha Rai' };
  const { calls } = await open(page, '/reminders?box=sent', { sent: [
    reminder({ ...mine, id: 's-1', status: 'SCHEDULED', sentAt: null, scheduledAt: '2027-01-05T09:30:00.000Z', message: 'Planned one' }),
    reminder({ ...mine, id: 's-2', emailed: true, readAt: '2026-12-28T07:00:00.000Z', reaction: '😂', message: 'Read one' }),
    reminder({ ...mine, id: 's-3', status: 'CANCELLED', closedReason: 'SETTLED', sentAt: null, origin: 'AUTO', message: 'Paid one' }),
  ] });
  await expect(page.getByRole('listitem').filter({ hasText: 'Read one' })).toContainText(/Funny.*Read 28 December.*Emailed too/);
  await expect(page.getByRole('img', { name: 'They reacted 😂' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Paid one' })).toContainText('Not sent: it was paid');
  await readable(page);
  await page.getByRole('button', { name: 'Do not send it' }).click();
  await expect.poll(() => calls).toEqual([['POST', '/s-1/cancel', null]]);
});

test('settings are saved as they change', async ({ page }) => {
  const { calls } = await open(page, '/reminders/settings');
  await page.getByRole('button', { name: 'The Motivator' }).click();
  await page.getByLabel('My usual message').selectOption('m-1');
  await page.getByRole('button', { name: 'Quiet hours' }).click();
  await expect(page.getByLabel('From')).toHaveValue('22:00');
  await page.getByLabel('Until').fill('08:30');
  await page.getByLabel('One friend may remind me at most').selectOption('72');
  await readable(page);
  await page.getByRole('button', { name: 'Also by email' }).click();
  await expect(page.getByRole('button', { name: 'Also by email' })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Get reminders in the app' }).click();
  await expect(page.getByLabel('From')).toHaveCount(0);
  await expect.poll(() => calls.map((call) => call[2])).toMatchObject([{ personality: 'MOTIVATOR', defaultTemplateId: null }, { defaultTemplateId: 'm-1' }, { quietStart: 1320, quietEnd: 420 }, { quietStart: 1320, quietEnd: 510 }, { minGapHours: 72 }, { emailEnabled: false }, { notificationsEnabled: false }]);
});

test('reminders in Nepali fit a small screen', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('baadfaad:lang', 'ne'));
  await open(page, '/group/g-1/remind/p-2', { received: [reminder()] });
  await expect(page.getByRole('button', { name: 'सम्झना पठाउनुहोस्' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'उहाँले यस्तो देख्नुहुन्छ' })).toContainText('ने Your wallet');
  await assertNoHorizontalOverflow(page);
  for (const path of ['/reminders', '/reminders/settings', '/group/g-1/nudge']) { await page.goto(path); await page.getByRole('heading', { level: 1 }).waitFor(); await assertNoHorizontalOverflow(page); }
});

test('notifications are turned on with one tap, and a push shows the reminder', async ({ page, context }) => {
  // A headless browser has no push service and blocks notifications, so those answers are played.
  await page.addInitScript(() => {
    let current = null;
    let permission = 'default';
    Object.defineProperty(Notification, 'permission', { get: () => permission });
    Notification.requestPermission = async () => { permission = 'granted'; return permission; };
    const made = (options) => ({
      endpoint: 'https://fcm.googleapis.com/fcm/send/test', options: { applicationServerKey: options.applicationServerKey.buffer },
      toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/test', keys: { p256dh: 'p', auth: 'a' } }), unsubscribe: async () => { current = null; return true; },
    });
    PushManager.prototype.getSubscription = async () => current;
    PushManager.prototype.subscribe = async (options) => { current = made(options); return current; };
  });
  const { calls } = await open(page, '/reminders');
  await page.route('**/api/reminders/push', (route) => (route.request().method() === 'GET' ? route.fulfill(json({ data: { key: 'BAEC' } })) : route.fallback()));
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByText('Notifications are on')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Turn on' })).toHaveCount(0);
  expect(calls).toEqual([['POST', '/push', { endpoint: 'https://fcm.googleapis.com/fcm/send/test', p256dh: 'p', auth: 'a' }]]);

  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  const shown = await worker.evaluate(async () => {
    const waiting = [];
    const shown = [];
    self.registration.showNotification = async (title, options) => { shown.push([title, options.body, options.data.url]); };
    const event = new PushEvent('push', { data: JSON.stringify({ title: 'Asha', body: 'Your wallet misses NPR 300!', url: '/reminders', tag: 'r-1' }) });
    event.waitUntil = (work) => waiting.push(work);
    self.dispatchEvent(event);
    await Promise.all(waiting);
    return shown;
  });
  expect(shown).toEqual([['Asha', 'Your wallet misses NPR 300!', '/reminders']]);
});
