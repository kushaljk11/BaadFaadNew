import QRCode from 'qrcode';
import { assertNoHorizontalOverflow, assertNoSeriousAccessibilityViolations, expect, groupBalance, json, signIn, test } from './helpers.js';

const claim = (change) => ({ id: 'claim-1', amount: 300, method: 'ESEWA', note: 'Sent today', status: 'PENDING', createdAt: '2025-04-14T06:00:00.000Z', ...change });
const debtToAsha = (change) => ({ from: 'host-1', to: 'p-2', fromName: 'Host', toName: 'Asha Rai', amount: 300, canRecord: false, checkoutSplitId: null, claim: null, payTo: null, ...change });

/** Serves a group and collects what the page sends. */
async function openGroup(page, balance, path = 'settlement', user = undefined) {
  await signIn(page, user);
  const state = { balance, sent: [] };
  await page.route('**/api/groups/g-1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url()).pathname.split('/api')[1];
    if (request.method() === 'GET') return url.endsWith('/balance') ? route.fulfill(json({ data: state.balance })) : route.fallback();
    state.sent.push({ method: request.method(), url, body: request.postDataJSON() });
    return route.fulfill(json(url.endsWith('/invite') ? { token: 'invite-token' } : { success: true, split: { _id: 'split-new' } }, 201));
  });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(`/group/g-1/${path}`);
  return state;
}

const readable = async (page) => {
  await assertNoHorizontalOverflow(page);
  await assertNoSeriousAccessibilityViolations(page);
};

test('a group shows one balance, its bills and money received', async ({ page }) => {
  const state = await openGroup(page, groupBalance());
  await expect(page.getByRole('heading', { name: 'Who pays who' })).toBeVisible();
  await expect(page.getByText('Asha pays you')).toBeVisible();
  await expect(page.getByText('Your share is रु\u00a0300')).toBeVisible();
  await page.getByText('Everyone, and where they stand').click();
  await expect(page.getByText('Spent together: रु\u00a0600')).toBeVisible();
  await readable(page);

  await page.getByRole('button', { name: 'I got the money' }).click();
  const dialog = page.getByRole('dialog', { name: 'How much was paid?' });
  await dialog.getByLabel('Money received').fill('400');
  await dialog.getByRole('button', { name: /^Yes, / }).click();
  await expect(page.getByText('Only रु\u00a0300 is left to pay')).toBeVisible();
  await dialog.getByLabel('Money received').fill('120.50');
  await dialog.getByRole('button', { name: 'Bank' }).click();
  await readable(page);
  await dialog.getByRole('button', { name: /^Yes, / }).click();
  await expect(page.getByText('Payment saved')).toBeVisible();
  expect(state.sent).toEqual([{ method: 'POST', url: '/groups/g-1/payments', body: { from: 'p-2', to: 'host-1', amount: 120.5, method: 'BANK', note: '' } }]);
});

/** The wallets' sites are not ours to load in a test. */
const walletSites = (page) => page.context().route(/esewa\.com\.np|khalti\.com/, (route) => route.fulfill({ contentType: 'text/html', body: '<title>Wallet</title>' }));

for (const [wallet, site] of [['eSewa', 'https://esewa.com.np/'], ['Khalti', 'https://web.khalti.com/']]) {
  test(`${wallet} opens in a new tab, and “I've paid” settles it at once`, async ({ page }) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await walletSites(page);
    const debt = debtToAsha({ payTo: { method: 'ESEWA', accountName: 'Asha Rai', accountId: '9800000000', qrText: '{"eSewa_id":"9800000000","name":"Asha Rai"}' } });
    const state = await openGroup(page, groupBalance({ debts: [debt] }));
    await page.getByRole('button', { name: 'Pay now' }).click();
    const dialog = page.getByRole('dialog', { name: 'Pay Asha' });
    await expect(dialog.getByRole('button', { name: /I've paid/ })).toHaveCount(0);
    await readable(page);
    const [tab] = await Promise.all([page.waitForEvent('popup'), dialog.getByRole('link', { name: wallet }).click()]);
    await expect(tab).toHaveURL(site);
    expect(await tab.evaluate(() => window.opener)).toBeNull();
    await tab.close();

    // BaadFaad is still open where it was, with what the wallet needs.
    await expect(page).toHaveURL(/\/group\/g-1\/settlement/);
    await expect(dialog.getByRole('img', { name: 'eSewa QR code of Asha Rai' })).toBeVisible();
    await expect(dialog.getByText('9800000000')).toBeVisible();
    await dialog.getByRole('button', { name: 'Copy Amount' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('300');
    await readable(page);
    expect(state.sent).toEqual([]);

    state.balance = groupBalance({ debts: [], totals: { spent: 600, paid: 300, left: 0 } });
    await dialog.getByRole('button', { name: /^I've paid / }).click();
    await expect(page.getByRole('heading', { name: 'Everyone has paid' })).toBeVisible();
    expect(state.sent).toEqual([{ method: 'POST', url: '/groups/g-1/payments', body: { from: 'host-1', to: 'p-2', amount: 300, method: wallet.toUpperCase() } }]);
  });
}

test('part of a debt can be paid by QR, but never more than is owed', async ({ page }) => {
  const state = await openGroup(page, groupBalance({ debts: [debtToAsha()] }));
  await page.getByRole('button', { name: 'Pay now' }).click();
  await page.getByRole('button', { name: /Scan a QR code/ }).click();
  await expect(page.getByText('Asha has not added a QR yet. Ask to see theirs, or ask for their number.')).toBeVisible();
  await page.getByRole('button', { name: 'I paid only part of it' }).click();
  await page.getByLabel('Money you paid').fill('301');
  await page.getByRole('button', { name: /^I've paid / }).click();
  await expect(page.getByText('Only रु\u00a0300 is left to pay')).toBeVisible();
  expect(state.sent).toEqual([]);
  await page.getByLabel('Money you paid').fill('120.50');
  await readable(page);
  await page.getByRole('button', { name: /^I've paid / }).click();
  await expect(page.getByText('Payment saved')).toBeVisible();
  expect(state.sent[0].body).toEqual({ from: 'host-1', to: 'p-2', amount: 120.5, method: 'QR' });
});

test('an “I paid” from before this change can still be taken back', async ({ page }) => {
  const debt = debtToAsha({ claim: claim() });
  const state = await openGroup(page, groupBalance({ debts: [debt] }));
  await expect(page.getByText('You said you paid रु\u00a0300. Waiting for Asha to say it arrived.')).toBeVisible();
  state.balance = groupBalance({ debts: [debtToAsha()] });
  await page.getByRole('button', { name: 'I did not pay yet' }).click();
  await expect(page.getByRole('button', { name: 'Pay now' })).toBeVisible();
  expect(state.sent[0].url).toBe('/groups/g-1/claims/claim-1/cancel');
});

/** A bill of 600 without a group, shared by you and Asha. */
const looseBill = (change) => ({
  _id: 'split-l', id: 'split-l', name: 'Momo house', createdBy: 'p-2', status: 'calculated', splitType: 'equal', totalAmount: 600, groupId: null, draw: null, shopPayment: null, settlementPayments: [], settlement: [],
  breakdown: [
    { _id: 'row-1', id: 'row-1', user: { _id: 'host-1', name: 'Host' }, name: 'Host', amount: 300, shareAmount: 300, paidAmount: 0, netBalance: -300, reimbursementRemaining: 300, paymentStatus: 'unpaid' },
    { _id: 'row-2', id: 'row-2', user: { _id: 'p-2', name: 'Asha Rai' }, name: 'Asha Rai', amount: 300, shareAmount: 300, paidAmount: 600, netBalance: 300, paymentStatus: 'creditor' },
  ], ...change,
});

test('someone who did not make the bill can pay the restaurant from it', async ({ page }) => {
  await signIn(page); await walletSites(page);
  let split = looseBill(); let sent = null;
  await page.route('**/api/splits/split-l', (route) => route.fulfill(json({ split })));
  await page.route('**/api/splits/split-l/bill-paid', (route) => {
    sent = route.request().postDataJSON();
    split = looseBill({ shopPayment: { method: 'KHALTI', paidByName: 'Host', paidAt: '2025-04-14T06:00:00.000Z' } });
    return route.fulfill(json({ split }));
  });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/split/breakdown?splitId=split-l&type=session');
  await page.getByRole('button', { name: 'Pay the restaurant' }).click();
  const dialog = page.getByRole('dialog', { name: 'Pay the restaurant' });
  await readable(page);
  const [tab] = await Promise.all([page.waitForEvent('popup'), dialog.getByRole('link', { name: 'Khalti' }).click()]);
  await expect(tab).toHaveURL('https://web.khalti.com/');
  await tab.close();
  await expect(dialog.getByRole('button', { name: 'I paid only part of it' })).toHaveCount(0);
  await dialog.getByRole('button', { name: /^I've paid / }).click();
  await expect(page.getByText('Host paid the restaurant (Khalti).')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pay the restaurant' })).toHaveCount(0);
  expect(sent).toEqual({ method: 'KHALTI' });
  await readable(page);
});

test('a bill without a group is paid back the same way', async ({ page }) => {
  await signIn(page); await walletSites(page);
  let split = looseBill({ settlement: [{ fromParticipantId: 'row-1', toParticipantId: 'row-2', fromName: 'Host', toName: 'Asha Rai', remainingAmount: 300, paidAmount: 0, status: 'UNPAID' }] });
  let sent = null;
  await page.route('**/api/splits/split-l', (route) => route.fulfill(json({ split })));
  await page.route('**/api/splits/split-l/settlement-payments', (route) => {
    sent = route.request().postDataJSON();
    split = looseBill({ breakdown: looseBill().breakdown.map((row) => ({ ...row, reimbursementRemaining: 0 })) });
    return route.fulfill(json({ success: true }, 201));
  });
  await page.goto('/split/calculated?splitId=split-l&type=session');
  await page.getByRole('button', { name: 'Pay Asha' }).click();
  const [tab] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link', { name: 'eSewa' }).click()]);
  await tab.close();
  await page.getByRole('button', { name: /^I've paid / }).click();
  await expect(page.getByRole('heading', { name: 'You are all done' })).toBeVisible();
  expect(sent).toEqual({ fromParticipantId: 'row-1', toParticipantId: 'row-2', amount: 300, method: 'ESEWA' });
});

test('a guest without an account can pay, but has no list of groups', async ({ page }) => {
  const guest = { id: 'host-1', name: 'Host', email: 'guest-1@local' };
  await openGroup(page, groupBalance({ debts: [debtToAsha()] }), 'settlement', guest);
  await expect(page.getByRole('button', { name: 'Pay now' })).toBeVisible();
  await page.goto('/group');
  await expect(page).toHaveURL(/\/login$|\/dashboard$/);
});

test('the receiver says whether the money arrived', async ({ page }) => {
  const before = groupBalance();
  const state = await openGroup(page, groupBalance({ debts: [{ ...before.debts[0], claim: claim() }] }));
  await expect(page.getByText('Asha says they paid रु\u00a0300 (eSewa). Did it arrive?')).toBeVisible();
  await expect(page.getByText('Sent today')).toBeVisible();
  await readable(page);
  state.balance = groupBalance({ debts: [], totals: { spent: 600, paid: 300, left: 0 } });
  await page.getByRole('button', { name: 'Yes, it arrived' }).click();
  await expect(page.getByRole('heading', { name: 'Everyone has paid' })).toBeVisible();
  expect(state.sent[0].url).toBe('/groups/g-1/claims/claim-1/confirm');
  await readable(page);
});

test('money to confirm is also asked on the home page', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/splits**', (route) => route.fulfill(json({ splits: [] })));
  let open = true;
  await page.route('**/api/groups/claims', (route) => route.fulfill(json({ data: open ? [{ id: 'claim-1', groupId: 'g-1', groupName: 'Our flat', fromName: 'Asha Rai', amount: 300, method: 'KHALTI', note: '' }] : [] })));
  let answered = '';
  await page.route('**/api/groups/g-1/claims/**', (route) => { answered = route.request().url(); open = false; return route.fulfill(json({ success: true })); });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/dashboard');
  await expect(page.getByText('Asha Rai says they paid you रु\u00a0300 (Khalti) for Our flat.')).toBeVisible();
  await readable(page);
  await page.getByRole('button', { name: 'No, not yet' }).click();
  await expect(page.getByRole('heading', { name: 'Did this money arrive?' })).toHaveCount(0);
  expect(answered).toMatch(/claim-1\/reject$/);
});

test('a bill with typed shares that repeats is added to the group', async ({ page }) => {
  const state = await openGroup(page, groupBalance(), 'add');
  const add = page.getByRole('button', { name: 'Add this bill' });
  await add.click();
  await expect(page.getByRole('alert')).toHaveText('Type what it was for');
  await page.getByRole('button', { name: 'Internet' }).click();
  await page.getByLabel('How much was it?').fill('1500');
  await expect(page.getByText('About रु\u00a0750 each')).toBeVisible();
  await page.getByLabel('Name of someone else').fill('asha rai');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('asha rai is already here.');
  await page.getByLabel('Name of someone else').fill('Bikash');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Asha Rai' }).click();
  await page.getByRole('button', { name: 'Type the amounts' }).click();
  await page.getByLabel('Share of Host').fill('1000');
  await expect(page.getByText('रु\u00a0500 is not shared yet')).toBeVisible();
  await page.getByLabel('Share of Bikash').fill('500');
  await expect(page.getByText('It adds up')).toBeVisible();
  await page.getByRole('button', { name: 'Every month' }).click();
  await readable(page);
  await add.click();
  await expect(page).toHaveURL(/\/group\/g-1\/settlement$/);
  expect(state.sent[0]).toEqual({ method: 'POST', url: '/groups/g-1/bills', body: {
    name: 'Internet', amount: 1500, payerId: 'host-1', repeat: 'MONTHLY', people: [{ id: 'host-1', amount: 1000 }, { name: 'Bikash', amount: 500 }],
  } });
});

test('a bill can be deleted and a repeating bill stopped, after asking', async ({ page }) => {
  const { bills } = groupBalance();
  const state = await openGroup(page, groupBalance({
    bills: [{ ...bills[0], id: 'split-2', name: 'Rent', isRecurring: true }, bills[0]],
    recurring: [{ id: 'rec-1', name: 'Rent', amount: 600, frequency: 'MONTHLY', nextOn: '2025-05-14', payerName: 'Host', canStop: true }],
  }));
  let deleted = '';
  await page.route('**/api/splits/split-2', (route) => { deleted = route.request().method(); return route.fulfill(json({ success: true })); });
  await expect(page.getByText('Every month. Next on 14 May 2025.')).toBeVisible();
  await readable(page);
  await page.getByRole('button', { name: 'Delete Rent' }).click();
  await page.getByRole('button', { name: 'No, keep it' }).click();
  expect(deleted).toBe('');
  await page.getByRole('button', { name: 'Delete Rent' }).click();
  await page.getByRole('button', { name: 'Yes, delete it' }).click();
  await expect(page.getByText('Bill deleted')).toBeVisible();
  expect(deleted).toBe('DELETE');
  await page.getByRole('button', { name: 'Stop repeating Rent' }).click();
  await page.getByRole('button', { name: 'Yes, stop it' }).click();
  await expect(page.getByText('It will not repeat any more')).toBeVisible();
  expect(state.sent[0]).toMatchObject({ method: 'DELETE', url: '/groups/g-1/recurring/rec-1' });
});

test('friends are invited to a group in the chat app they use', async ({ page }) => {
  await openGroup(page, groupBalance());
  await page.getByRole('button', { name: 'Invite' }).click();
  const dialog = page.getByRole('dialog', { name: 'Invite a friend' });
  await expect(dialog.getByRole('img', { name: 'QR code to join Our flat' })).toBeVisible();
  const href = await dialog.getByRole('link', { name: 'WhatsApp' }).getAttribute('href');
  expect(decodeURIComponent(href)).toContain('/group/join?groupId=g-1&type=group&invite=invite-token');
  expect(await dialog.getByRole('link', { name: 'Viber' }).getAttribute('href')).toMatch(/^viber:\/\/forward\?text=/);
  await readable(page);
});

test('a reminder can be shared in a chat or sent by email', async ({ page }) => {
  await openGroup(page, groupBalance(), 'nudge');
  let reminded;
  await page.route('**/api/nudge/send', (route) => { reminded = route.request().postDataJSON(); return route.fulfill(json({ delivered: true }, 201)); });
  await expect(page.getByRole('heading', { name: 'Still to pay' })).toBeVisible();
  await readable(page);
  await page.getByRole('button', { name: 'Remind Asha Rai in a chat' }).click();
  const dialog = page.getByRole('dialog', { name: 'Remind Asha Rai' });
  await expect(dialog.getByText('Hi Asha! A small reminder: रु\u00a0300 is left to pay to Host for Our flat.')).toBeVisible();
  await readable(page);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Email a reminder to Asha Rai' }).click();
  await expect(page.getByText('Reminder sent', { exact: true })).toBeVisible();
  expect(reminded).toEqual({ groupId: 'g-1', personId: 'p-2' });
});

test('a missing email is typed in before the reminder', async ({ page }) => {
  const [host, asha] = groupBalance().people;
  const state = await openGroup(page, groupBalance({ people: [host, { ...asha, email: '', canEmail: false }] }), 'nudge');
  let saved;
  await page.route('**/api/splits/split-g/people/row-2/email', (route) => {
    saved = route.request().postDataJSON();
    state.balance = groupBalance();
    return route.fulfill(json({}));
  });
  await page.getByRole('button', { name: 'Add the email of Asha Rai' }).click();
  await page.getByLabel('Email of Asha Rai').fill('asha');
  await page.getByRole('button', { name: 'Save email' }).click();
  await expect(page.getByRole('alert')).toHaveText('This email does not look right. Please check it.');
  await page.getByLabel('Email of Asha Rai').fill('Asha@Example.com');
  await readable(page);
  await page.getByRole('button', { name: 'Save email' }).click();
  await expect(page.getByRole('button', { name: 'Email a reminder to Asha Rai' })).toBeVisible();
  expect(saved).toEqual({ email: 'asha@example.com' });
});

test('my own payment QR is read from a picture and saved', async ({ page }) => {
  await signIn(page);
  let saved;
  await page.route('**/api/payment-profile', (route) => {
    if (route.request().method() === 'PUT') saved = route.request().postDataJSON();
    return route.fulfill(json({ data: null }));
  });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/pay-me');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Add your number or your QR first');
  await page.getByRole('button', { name: 'Khalti' }).click();
  await page.getByLabel('Khalti number').fill('9811111111');
  await page.getByLabel('Picture of your QR code').setInputFiles({ name: 'qr.png', mimeType: 'image/png', buffer: await QRCode.toBuffer('khalti-qr-text', { width: 400 }) });
  await expect(page.getByRole('img', { name: /Khalti QR code of/ })).toBeVisible();
  await readable(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved. Friends who owe you will see it.')).toBeVisible();
  expect(saved).toMatchObject({ method: 'KHALTI', accountId: '9811111111', qrText: 'khalti-qr-text' });
});

test('Nepali text and Nepali dates can be chosen and are remembered', async ({ page }) => {
  await openGroup(page, groupBalance());
  await expect(page.getByText('14 April 2025, paid by Host')).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.getByRole('button', { name: 'Nepali dates (BS)' })).toHaveCount(1);
  await page.getByRole('main').getByRole('button', { name: 'Nepali dates (BS)' }).click();
  await page.goto('/group/g-1/settlement');
  await expect(page.getByText('1 Baisakh 2082, paid by Host')).toBeVisible();
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'नेपाली भाषा' }).click();
  await expect(page.getByRole('heading', { name: 'के गर्न चाहनुहुन्छ?' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ne');
  await readable(page);
  for (const [path, words] of [['/group/g-1/settlement', '१ वैशाख २०८२, Host ले तिर्नुभयो'], ['/group/g-1/add', 'कसकसले बाँड्ने?'], ['/group/g-1/nudge', 'तिर्न सम्झाउनुहोस्']]) {
    await page.goto(path);
    await expect(page.getByText(words).first()).toBeVisible();
    await readable(page);
  }
});

test('the host deletes a group after a warning, and members do not get the button', async ({ page }) => {
  await openGroup(page, groupBalance());
  let deletes = 0;
  await page.route('**/api/groups/g-1', (route) => { deletes += route.request().method() === 'DELETE' ? 1 : 0; return route.fulfill(json({ success: true })); });
  await page.getByRole('button', { name: 'Delete this group' }).click();
  await expect(page.getByRole('dialog')).toContainText('रु\u00a0300 is not paid back yet');
  await readable(page);
  await page.getByRole('button', { name: 'No, keep it' }).click();
  expect(deletes).toBe(0);
  await page.getByRole('button', { name: 'Delete this group' }).click();
  await page.getByRole('button', { name: 'Yes, delete it' }).click();
  await expect(page.getByText('Group deleted')).toBeVisible();
  await expect(page).toHaveURL(/\/group$/);
  expect(deletes).toBe(1);

  const balance = groupBalance();
  await openGroup(page, { ...balance, group: { ...balance.group, isOwner: false } });
  await expect(page.getByRole('button', { name: 'Print or save as PDF' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete this group' })).toHaveCount(0);
});
