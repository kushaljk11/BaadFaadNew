import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const widths = [320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440];

async function assertNoHorizontalOverflow(page) {
  const dimensions = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(dimensions.scrollWidth, `page overflows at ${dimensions.clientWidth}px`).toBeLessThanOrEqual(dimensions.clientWidth + 1);
}

async function assertNoSeriousAccessibilityViolations(page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations.filter((violation) => ['critical', 'serious'].includes(violation.impact))).toEqual([]);
}

test('public pages have no serious accessibility violations', async ({ page }) => {
  for (const path of ['/', '/about', '/contact', '/login']) {
    await page.goto(path);
    await expect(page.locator('body')).toBeVisible();
    await assertNoSeriousAccessibilityViolations(page);
  }
});

test('landing and login remain within every supported viewport', async ({ page }) => {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/', '/login']) {
      await page.goto(path);
      await assertNoHorizontalOverflow(page);
    }
  }
});

test('protected deep link redirects to login and preserves its destination', async ({ page }) => {
  await page.goto('/group/example/settlement?source=invite');
  await expect(page).toHaveURL(/\/login$/);
  const redirect = await page.evaluate(() => window.history.state?.usr?.from);
  expect(redirect).toMatchObject({ pathname: '/group/example/settlement', search: '?source=invite' });
});

test('authenticated dashboard renders API data and is mobile-safe', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('token', 'browser-test-token');
    localStorage.setItem('user', JSON.stringify({ id: '00000000-0000-4000-8000-000000000001', name: 'Browser Test', email: 'browser@example.test' }));
  });
  await page.route('**/api/splits**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ splits: [] }),
  }));
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'What do you want to do?' })).toBeVisible();
  await assertNoHorizontalOverflow(page);
  await assertNoSeriousAccessibilityViolations(page);
});

test('manual split creation reaches the real waiting-room route', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('token', 'browser-test-token');
    localStorage.setItem('user', JSON.stringify({ id: '00000000-0000-4000-8000-000000000001', name: 'Host', email: 'host@example.test' }));
  });
  await page.route('**/api/splits', async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ name: 'Dinner at Thamel', splitType: 'equal', totalAmount: 0 });
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ split: { _id: 'split-1' } }) });
  });
  await page.route('**/api/session', async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ name: 'Dinner at Thamel', splitId: 'split-1' });
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({
      session: { _id: 'session-1' },
      inviteUrl: 'http://localhost/session/join?splitId=split-1&sessionId=session-1&invite=abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNO12',
    }) });
  });
  await page.route('**/api/session/session-1', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ _id: 'session-1', name: 'Dinner at Thamel', participants: [] }),
  }));
  await page.goto('/split/create');
  await page.getByLabel('What is it for?').fill('Dinner at Thamel');
  await page.getByRole('button', { name: 'Next: invite friends' }).click();
  await expect(page).toHaveURL(/\/split\/ready\?splitId=split-1&sessionId=session-1&type=session/);
  await expect(page.getByRole('heading', { name: 'Invite your friends' })).toBeVisible();
});

test('payment success displays only the server-verified amount', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('token', 'browser-test-token');
    localStorage.setItem('user', JSON.stringify({ id: '00000000-0000-4000-8000-000000000001', name: 'Payer', email: 'payer@example.test' }));
  });
  await page.route('**/api/payment/payment-status', async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ product_id: 'payment-1' });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 'COMPLETED', amount: 12.34, currency: 'NPR', gateway: 'khalti', transactionId: 'payment-1' }),
    });
  });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/payment-success?purchase_order_id=payment-1&pidx=test-pidx&amount=999999');
  await expect(page.getByRole('heading', { name: 'Payment done' })).toBeVisible();
  await expect(page.locator('.transaction-details')).toContainText('NPR 12.34');
  await expect(page.locator('.transaction-details')).not.toContainText('999999');
  await expect(page.locator('.transaction-details')).toContainText('Khalti');
  await assertNoHorizontalOverflow(page);
});

test('group settlement renders normalized balances on mobile', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('token', 'browser-test-token');
    localStorage.setItem('user', JSON.stringify({ id: 'user-1', name: 'Host', email: 'host@example.test' }));
  });
  await page.route('**/api/groups/group-1', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ data: { id: 'group-1', name: 'Weekend Trip', splitId: 'split-1' } }),
  }));
  await page.route('**/api/splits/split-1', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ split: {
      _id: 'split-1', totalAmount: 1000,
      breakdown: [
        { user: { _id: 'user-1', name: 'Host', email: 'host@example.test' }, amount: 500, amountPaid: 500, paymentStatus: 'paid' },
        { user: { _id: 'user-2', name: 'Guest', email: 'guest@example.test' }, amount: 500, amountPaid: 0, paymentStatus: 'unpaid' },
      ],
    } }),
  }));
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/group/group-1/settlement');
  await expect(page.getByRole('heading', { name: 'Who pays who' })).toBeVisible();
  await expect(page.locator('body')).toContainText('Weekend Trip');
  await expect(page.locator('body')).toContainText('Guest');
  await assertNoHorizontalOverflow(page);
  await assertNoSeriousAccessibilityViolations(page);
});

test('payment failure state preserves the transaction reference', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('token', 'browser-test-token');
    localStorage.setItem('user', JSON.stringify({ id: 'user-1', name: 'Payer', email: 'payer@example.test' }));
  });
  await page.route('**/api/payment/payment-status', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ status: 'FAILED' }),
  }));
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/payment-failure?purchase_order_id=failed-payment-1');
  await expect(page.getByRole('heading', { name: 'The payment did not work' })).toBeVisible();
  await expect(page.locator('.failure-details')).toContainText('failed-payment-1');
  await assertNoHorizontalOverflow(page);
});

test('guest can join a shared session and reach its lobby', async ({ page }) => {
  await page.route('**/api/auth/continue', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ fullName: 'Alex Guest' });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ token: 'guest-server-token', user: { id: 'guest-1', name: 'Alex Guest', email: 'guest-random@local' } }),
    });
  });
  await page.route('**/api/session/join/session-guest', async (route) => {
    expect(route.request().headers().authorization).toBe('Bearer guest-server-token');
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) });
  });
  await page.route('**/api/session/session-guest', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ name: 'Shared Dinner', participants: [{ _id: 'guest-1', name: 'Alex Guest', email: 'alex@example.test' }] }),
  }));
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/session/join?splitId=split-guest&sessionId=session-guest&type=session&invite=abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNO12');
  await page.getByLabel('Your name').fill('Alex Guest');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page).toHaveURL(/\/split\/joined\?splitId=split-guest&sessionId=session-guest&type=session/);
  await expect(page.getByRole('heading', { name: 'Is everyone here?' })).toBeVisible();
  await expect(page.getByRole('main').getByText('You', { exact: true })).toBeVisible();
  await assertNoSeriousAccessibilityViolations(page);
  await assertNoHorizontalOverflow(page);
});

test('host can enter a manual receipt and continue to breakdown', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('token', 'browser-test-token');
    localStorage.setItem('user', JSON.stringify({ id: 'host-1', name: 'Host', email: 'host@example.test' }));
  });
  await page.route('**/api/session/session-scan', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ name: 'Dinner', participants: [{ _id: 'host-1', name: 'Host' }, { _id: 'guest-1', name: 'Guest' }] }),
  }));
  await page.route('**/api/receipts', async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      totalAmount: 500,
      // `price` is the unit price; the API derives the line total from quantity.
      items: [{ name: '2x Momo', price: 250, quantity: 2 }],
    });
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ receipt: { _id: 'receipt-1' } }) });
  });
  await page.route('**/api/splits/split-scan', async (route) => {
    if (route.request().method() === 'PUT') {
      expect(route.request().postDataJSON()).toMatchObject({ receiptId: 'receipt-1', totalAmount: 500, splitType: 'equal', sessionId: 'session-scan' });
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ split: { _id: 'split-scan', totalAmount: 500, breakdown: [] } }) });
      return;
    }
    // Host is identified as the split's creator.
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ split: { _id: 'split-scan', createdBy: 'host-1', totalAmount: 500, breakdown: [] } }) });
  });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/split/scan?splitId=split-scan&sessionId=session-scan&type=session');
  await page.getByLabel('What was it?').fill('Momo');
  await page.getByRole('group', { name: 'Who had it?' }).getByRole('button', { name: 'Guest' }).click();
  await page.getByLabel('How many?').fill('2');
  await page.getByLabel(/Price of one/).fill('250');
  await page.getByRole('button', { name: 'Add to the bill' }).click();
  await expect(page.getByText('2x Momo').first()).toBeVisible();
  await assertNoSeriousAccessibilityViolations(page);
  await assertNoHorizontalOverflow(page);
  await page.getByRole('button', { name: 'Next: share it' }).click();
  await expect(page).toHaveURL(/\/split\/breakdown\?splitId=split-scan&sessionId=session-scan&type=session/);
});

test('host can upload a receipt and review mocked scan results', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('token', 'browser-test-token');
    localStorage.setItem('user', JSON.stringify({ id: 'host-1', name: 'Host', email: 'host@example.test' }));
  });
  await page.route('**/api/session/session-ocr', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ participants: [{ _id: 'host-1', name: 'Host' }] }),
  }));
  await page.route('**/api/splits/split-ocr', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ split: { _id: 'split-ocr', createdBy: 'host-1', totalAmount: 0, breakdown: [] } }),
  }));
  await page.route('**/api/bills/parse', async (route) => {
    expect(route.request().postDataJSON().image).toMatch(/^data:image\/png;base64,/);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [{ name: 'Dal Bhat', quantity: 2, unit_price: 300, total_price: 600 }], grand_total: 600 }),
    });
  });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/split/scan?splitId=split-ocr&sessionId=session-ocr&type=session');
  await page.locator('#fileUpload').setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: Buffer.from('test-image') });
  await expect(page.getByText('2x Dal Bhat')).toBeVisible();
  await expect(page.locator('body')).toContainText('रु\u00a0600');
  await expect(page.getByRole('button', { name: 'Next: share it' })).toBeVisible();
  await assertNoSeriousAccessibilityViolations(page);
  await assertNoHorizontalOverflow(page);
});

test('nudge page renders member balances at 320px without overflow and is accessible', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('token', 'browser-test-token');
    localStorage.setItem('user', JSON.stringify({ id: 'user-1', name: 'Host', email: 'host@example.test' }));
  });
  await page.route('**/api/groups/group-nudge', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ data: { id: 'group-nudge', name: 'Hiking Trip', splitId: 'split-nudge', createdBy: 'user-1' } }),
  }));
  await page.route('**/api/splits/split-nudge', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ split: {
      _id: 'split-nudge', totalAmount: 3000,
      breakdown: [
        { user: { _id: 'user-1', name: 'Host', email: 'host@example.test' }, amount: 1000, amountPaid: 3000, paymentStatus: 'paid' },
        { user: { _id: 'user-2', name: 'Alice', email: 'alice@example.test' }, amount: 1000, amountPaid: 0, paymentStatus: 'unpaid' },
        { user: { _id: 'user-3', name: 'Bob', email: 'bob@example.test' }, amount: 1000, amountPaid: 0, paymentStatus: 'unpaid' },
      ],
    } }),
  }));
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/group/group-nudge/nudge');
  // Check page renders correctly
  await expect(page.getByRole('heading', { name: 'Remind people to pay' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Still to pay' })).toBeVisible();
  // Verify NPR currency format is used
  await expect(page.locator('body')).not.toContainText('Rs.', { timeout: 3000 });
  // Verify accessible nudge button exists for pending members
  const nudgeBtn = page.getByRole('button', { name: /Send reminder to Alice/i });
  await expect(nudgeBtn).toBeVisible();
  // Verify the "Remind everyone" button has an accessible label
  await expect(page.getByRole('button', { name: /Send reminder to everyone who has not paid/i })).toBeVisible();
  // No horizontal overflow at 320px
  await assertNoHorizontalOverflow(page);
  // No serious accessibility violations
  await assertNoSeriousAccessibilityViolations(page);
});

test('PWA manifest, service worker, and offline deep links are available', async ({ page, request, context }) => {
  const manifestLink = await page.goto('/').then(() => page.locator('link[rel="manifest"]').getAttribute('href'));
  expect(manifestLink).toBeTruthy();
  const manifestResponse = await request.get(manifestLink);
  expect(manifestResponse.ok()).toBeTruthy();
  const manifest = await manifestResponse.json();
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
  // Saving the offline copy is quick alone, but slow while the whole suite runs.
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker?.ready.then(() => true)), { timeout: 15_000 }).toBe(true);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker?.controller))).toBe(true);
  await context.setOffline(true);
  await page.goto('/about');
  await expect(page.locator('body')).toContainText('Students');
});

const signIn = (page, user = { id: 'host-1', name: 'Host', email: 'host@example.test' }) => page.addInitScript((u) => {
  localStorage.setItem('token', 'browser-test-token');
  localStorage.setItem('user', JSON.stringify(u));
}, user);
const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

test('receipt discounts, corrections and item assignments reach the breakdown', async ({ page }) => {
  await signIn(page);
  const breakdown = [
    { _id: 'row-1', user: { _id: 'host-1', name: 'Host' }, name: 'Host', amount: 0 },
    { _id: 'row-2', participant: { _id: 'guest-1', name: 'Guest' }, name: 'Guest', amount: 0 },
  ];
  let saved = null;
  await page.route('**/api/bills/parse', (route) => route.fulfill(json({
    restaurant: 'Bota', items: [{ name: 'Thali', quantity: 1, unit_price: 600, total_price: 600 }, { name: 'Misread', quantity: 1, unit_price: 50, total_price: 50 }], grand_total: 550,
  })));
  await page.route('**/api/receipts', async (route) => {
    saved = route.request().postDataJSON();
    await route.fulfill(json({ receipt: { _id: 'receipt-1' } }, 201));
  });
  await page.route('**/api/splits/split-d', (route) => route.fulfill(json({ split: {
    _id: 'split-d', createdBy: 'host-1', splitType: 'equal', status: 'calculated', totalAmount: saved?.totalAmount ?? 0, breakdown,
    receipt: saved && { items: saved.items },
  } })));
  await page.goto('/split/scan?splitId=split-d&type=session');
  await page.locator('#fileUpload').setInputFiles({ name: 'r.png', mimeType: 'image/png', buffer: Buffer.from('x') });
  await expect(page.getByText('Discount')).toBeVisible();
  await page.getByRole('button', { name: 'Remove 1x Misread' }).click();
  await page.getByLabel('What was it?').fill('Coke');
  await page.getByRole('group', { name: 'Who had it?' }).getByRole('button', { name: 'Guest' }).click();
  await page.getByLabel(/Price of one/).fill('100');
  await page.getByRole('button', { name: 'Add to the bill' }).click();
  await assertNoSeriousAccessibilityViolations(page);
  await page.getByRole('button', { name: 'Next: share it' }).click();
  await expect(page).toHaveURL(/\/split\/breakdown/);
  // 600 + 100 less the Rs 100 discount
  expect(saved.totalAmount).toBe(600);
  const coke = page.getByRole('group', { name: 'Who shared Coke' });
  await expect(coke.getByRole('button', { name: 'Guest' })).toHaveAttribute('aria-pressed', 'true');
  await expect(coke.getByRole('button', { name: 'Host' })).toHaveAttribute('aria-pressed', 'false');
});

test('a waiting guest follows the host without live updates', async ({ page }) => {
  await signIn(page, { id: 'guest-1', name: 'Host', email: 'g@example.test' });
  let total = 0;
  await page.route('**/api/session/s-1', (route) => route.fulfill(json({ name: 'Dinner', participants: [
    { user: { _id: 'host-1' }, name: 'Host', isHost: true }, { user: { _id: 'guest-1' }, name: 'Host', isHost: false },
  ] })));
  await page.route('**/api/splits/split-w', (route) => route.fulfill(json({ split: { _id: 'split-w', createdBy: 'host-1', splitType: 'equal', totalAmount: total, breakdown: [] } })));
  await page.goto('/split/joined?splitId=split-w&sessionId=s-1&type=session');
  // Same name as the host, but only one row is "You" and it is not the host.
  await expect(page.getByRole('main').getByText('You', { exact: true })).toHaveCount(1);
  await expect(page.getByText('Your friend is adding the bill. Please wait.')).toBeVisible();
  await expect(page.getByText('Updates by itself')).toBeVisible();
  total = 500;
  await expect(page).toHaveURL(/\/split\/breakdown\?splitId=split-w/, { timeout: 12000 });
});

test('eSewa checkout submits the signed form from the browser', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/payment/initiate-payment', (route) => route.fulfill(json({ url: 'https://wallet.example.test/form', method: 'POST', fields: { total_amount: '50', signature: 'abc=' } })));
  let posted = null;
  await page.route('https://wallet.example.test/**', async (route) => {
    posted = { method: route.request().method(), body: new URLSearchParams(route.request().postData()) };
    await route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Wallet</h1>' });
  });
  await page.goto('/payment?amount=50&gateway=esewa');
  await page.getByRole('button', { name: /^Pay / }).click();
  await expect(page.getByRole('heading', { name: 'Wallet' })).toBeVisible();
  expect(posted.method).toBe('POST');
  expect(posted.body.get('signature')).toBe('abc=');
});

test('a failed guest login tells the visitor', async ({ page }) => {
  await page.route('**/api/auth/continue', (route) => route.fulfill(json({ message: 'Server is busy' }, 503)));
  await page.goto('/login');
  await page.getByLabel('Your name').fill('Asha');
  await page.getByRole('button', { name: /continue/i }).last().click();
  await expect(page.getByRole('alert')).toHaveText('Server is busy');
});

test('landing demo splits the bill between the friends who are there', async ({ page }) => {
  await page.goto('/');
  const friends = page.getByRole('group', { name: 'Who was at dinner' });
  await expect(page.getByText('5 people pay रु\u00a0850 each')).toBeAttached();
  await friends.getByRole('button', { name: 'Regan' }).click();
  await expect(page.getByText('4 people pay रु\u00a01,062.50 each')).toBeAttached();
});

test('home says who to pay and who will pay, and bigger text is remembered', async ({ page }) => {
  await signIn(page);
  const split = (id, settlement) => ({ _id: id, name: id, totalAmount: 900, settlement, breakdown: [
    { _id: 'row-1', user: { _id: 'host-1', name: 'Host' }, name: 'Host' }, { _id: 'row-2', name: 'Asha Rai' },
  ] });
  await page.route('**/api/splits**', (route) => route.fulfill(json({ splits: [
    split('Dinner', [{ fromParticipantId: 'row-1', fromName: 'Host', toParticipantId: 'row-2', toName: 'Asha Rai', remainingAmount: 300, paidAmount: 0 }]),
    split('Taxi', [{ fromParticipantId: 'row-2', fromName: 'Asha Rai', toParticipantId: 'row-1', toName: 'Host', remainingAmount: 120, paidAmount: 0 }]),
  ] })));
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/dashboard');
  const money = page.getByRole('region', { name: 'Your money' });
  await expect(money).toContainText('You need to payरु\u00a0300to Asha');
  await expect(money).toContainText('You will getरु\u00a0120from Asha');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Bigger text' }).click();
  await assertNoSeriousAccessibilityViolations(page);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-text', 'big');
  await expect(money).toBeVisible();
  await assertNoHorizontalOverflow(page);
});

test('home offers a retry when bills cannot be loaded', async ({ page }) => {
  await signIn(page);
  let fail = true;
  await page.route('**/api/splits**', (route) => route.fulfill(fail ? json({ message: 'down' }, 500) : json({ splits: [] })));
  await page.goto('/dashboard');
  await expect(page.getByText('We could not load your bills.')).toBeVisible();
  await expect(page.getByText('You owe nobody')).toHaveCount(0);
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('No bills yet')).toBeVisible();
});

test('one tap saves who paid, and a failed save goes back to the saved payer', async ({ page }) => {
  await signIn(page);
  let payer = 'row-1';
  let fail = false;
  let sent = null;
  await page.route('**/api/splits/split-p', (route) => route.fulfill(json({ split: {
    _id: 'split-p', createdBy: 'host-1', splitType: 'equal', status: 'calculated', totalAmount: 600, settlement: [],
    breakdown: [
      { _id: 'row-1', user: { _id: 'host-1', name: 'Host' }, name: 'Host', shareAmount: 300, paidAmount: payer === 'row-1' ? 600 : 0 },
      { _id: 'row-2', name: 'Asha', shareAmount: 300, paidAmount: payer === 'row-2' ? 600 : 0 },
    ],
  } })));
  await page.route('**/api/splits/split-p/contributions', async (route) => {
    if (fail) return route.fulfill(json({ message: 'Server is busy' }, 503));
    sent = route.request().postDataJSON().contributions;
    payer = 'row-2';
    await route.fulfill(json({ split: { _id: 'split-p' } }));
  });
  await page.goto('/split/breakdown?splitId=split-p&type=session');
  const who = page.getByRole('group', { name: 'Who paid the whole bill' });
  await expect(who.getByRole('button', { name: 'Host' })).toHaveAttribute('aria-pressed', 'true');
  await who.getByRole('button', { name: 'Asha' }).click();
  await expect(page.getByText('Saved who paid')).toBeVisible();
  expect(sent).toEqual([{ participantId: 'row-1', amount: 0 }, { participantId: 'row-2', amount: 600 }]);
  await expect(who.getByRole('button', { name: 'Asha' })).toHaveAttribute('aria-pressed', 'true');
  fail = true;
  await who.getByRole('button', { name: 'Host' }).click();
  await expect(page.getByText('Server is busy')).toBeVisible();
  await expect(who.getByRole('button', { name: 'Asha' })).toHaveAttribute('aria-pressed', 'true');
  await expect(who.getByRole('button', { name: 'Host' })).toHaveAttribute('aria-pressed', 'false');
});

test('money received is recorded from the group page', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/groups/g-1', (route) => route.fulfill(json({ data: { id: 'g-1', name: 'Flat', splitId: 'split-g', createdBy: 'host-1' } })));
  await page.route('**/api/splits/split-g**', (route) => route.fulfill(json({ split: {
    _id: 'split-g', createdBy: 'host-1', totalAmount: 600,
    breakdown: [
      { _id: 'row-1', user: { _id: 'host-1', name: 'Host' }, name: 'Host', shareAmount: 300, paidAmount: 600 },
      { _id: 'row-2', name: 'Asha', shareAmount: 300, paidAmount: 0 },
    ],
    settlement: [{ fromParticipantId: 'row-2', fromName: 'Asha', toParticipantId: 'row-1', toName: 'Host', amount: 300, dueAmount: 300, paidAmount: 0, remainingAmount: 300, status: 'UNPAID' }],
  } })));
  let sent = null;
  await page.route(/\/api\/.*(payment|settle)/i, async (route) => {
    if (route.request().method() !== 'POST') return route.fulfill(json({ payments: [] }));
    sent = route.request().postDataJSON();
    await route.fulfill(json({ success: true }, 201));
  });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/group/g-1/settlement');
  await page.getByRole('button', { name: 'I got the money' }).click();
  const dialog = page.getByRole('dialog', { name: 'How much was paid?' });
  await dialog.getByRole('button', { name: 'Bank' }).click();
  await assertNoSeriousAccessibilityViolations(page);
  await dialog.getByRole('button', { name: /^Yes, / }).click();
  await expect(page.getByText('Payment saved')).toBeVisible();
  expect(sent).toMatchObject({ amount: 300, method: 'MANUAL' });
});

test('finishing a bill asks first', async ({ page }) => {
  await signIn(page);
  let writes = 0;
  await page.route('**/api/splits/split-f**', (route) => {
    if (route.request().method() !== 'GET') writes += 1;
    return route.fulfill(json({ split: {
      _id: 'split-f', createdBy: 'host-1', status: 'calculated', totalAmount: 600, settlement: [],
      breakdown: [{ _id: 'row-1', user: { _id: 'host-1', name: 'Host' }, name: 'Host', shareAmount: 600, paidAmount: 600 }],
    } }));
  });
  await page.goto('/split/calculated?splitId=split-f&type=session');
  await page.getByRole('button', { name: 'Finish this bill' }).click();
  await page.getByRole('button', { name: 'Not yet' }).click();
  expect(writes).toBe(0);
  await page.getByRole('button', { name: 'Finish this bill' }).click();
  await page.getByRole('button', { name: 'Yes, finish it' }).click();
  await expect.poll(() => writes).toBe(1);
});

test('friends are added with an email, and a wrong one is caught', async ({ page }) => {
  await signIn(page);
  let sent;
  await page.route('**/api/splits', async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill(json({ message: 'stop here' }, 500));
  });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/split/create');
  await page.getByLabel('What is it for?').fill('Dinner');
  await page.getByText('More choices').click();
  await page.getByLabel("Friend's name").fill('Asha');
  await page.getByLabel(/^Email/).fill('asha@');
  await page.getByRole('button', { name: 'Add friend' }).click();
  await expect(page.getByRole('alert')).toContainText('does not look right');
  await page.getByLabel(/^Email/).fill('Asha@Example.com');
  await page.getByRole('button', { name: 'Add friend' }).click();
  await expect(page.getByText('asha@example.com')).toBeVisible();
  // Enter moves from the name to the email, then adds; the email can stay empty.
  await page.getByLabel("Friend's name").fill('Buwa');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page.getByText('No email', { exact: true })).toBeVisible();
  await assertNoHorizontalOverflow(page);
  await assertNoSeriousAccessibilityViolations(page);
  await page.getByRole('button', { name: 'Next: invite friends' }).click();
  await expect.poll(() => sent?.participants).toEqual([{ name: 'Asha', email: 'asha@example.com' }, { name: 'Buwa', email: '' }]);
});

test('the host can type a missing email and then send the reminder', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/groups/g-m', (route) => route.fulfill(json({ data: { id: 'g-m', name: 'Trip', splitId: 'split-m', createdBy: 'host-1' } })));
  await page.route('**/api/splits/split-m', (route) => route.fulfill(json({ split: { _id: 'split-m', createdBy: 'host-1', totalAmount: 1000, breakdown: [
    { _id: 'row-1', user: { _id: 'host-1', name: 'Host' }, name: 'Host', email: 'host@example.test', netBalance: 500, amount: 500 },
    { _id: 'row-2', participant: { _id: 'p-2', name: 'Buwa', email: 'guest-1@local' }, name: 'Buwa', email: '', netBalance: -500, reimbursementRemaining: 500, amount: 500 },
  ] } })));
  let saved;
  let reminded;
  await page.route('**/api/splits/split-m/people/row-2/email', async (route) => { saved = route.request().postDataJSON(); await route.fulfill(json({})); });
  await page.route('**/api/nudge/send', async (route) => { reminded = route.request().postDataJSON(); await route.fulfill(json({ delivered: true }, 201)); });
  await page.goto('/group/g-m/nudge');
  await page.getByLabel('Email of Buwa').fill('buwa@example.com');
  await assertNoSeriousAccessibilityViolations(page);
  await page.getByRole('button', { name: 'Save email' }).click();
  await expect(page.getByText('buwa@example.com')).toBeVisible();
  expect(saved).toEqual({ email: 'buwa@example.com' });
  await expect(page.getByRole('button', { name: 'Change the email of Buwa' })).toBeVisible();
  await page.getByRole('button', { name: 'Send reminder to Buwa' }).click();
  await expect(page.getByText('Reminder sent', { exact: true })).toBeVisible();
  expect(reminded.splitParticipantId).toBe('row-2');
});
