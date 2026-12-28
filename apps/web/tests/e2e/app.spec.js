import { assertNoHorizontalOverflow, assertNoSeriousAccessibilityViolations, expect, json, signIn, test, widths } from './helpers.js';

for (const path of ['/', '/features', '/how-it-works', '/help', '/install', '/about', '/contact', '/login', '/privacy', '/terms']) {
  test(`${path} has no serious accessibility violations`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('body')).toBeVisible();
    await assertNoSeriousAccessibilityViolations(page);
  });
}

for (const path of ['/', '/features', '/how-it-works', '/help', '/install', '/login', '/privacy', '/terms']) {
  // The landing page draws in 3D, so its widths are shared between tests.
  for (const some of path === '/' ? [widths.slice(0, 5), widths.slice(5)] : [widths]) {
    test(`${path} stays within the screen at ${some.join(', ')}px`, async ({ page }) => {
      for (const width of some) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        await assertNoHorizontalOverflow(page);
      }
    });
  }
}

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

test('demo splits the bill between the friends who are there', async ({ page }) => {
  await page.goto('/how-it-works');
  const friends = page.getByRole('group', { name: 'Who was at dinner' });
  await expect(page.getByText('5 people pay रु\u00a0850 each')).toBeAttached();
  await friends.getByRole('button', { name: 'Regan' }).click();
  await expect(page.getByText('4 people pay रु\u00a01,062.50 each')).toBeAttached();
});

test('public pages open at the top, Back returns to the same place, and old links still work', async ({ page }) => {
  await page.goto('/features');
  await expect(page).toHaveTitle('Features - BaadFaad');
  await page.getByRole('contentinfo').getByRole('link', { name: 'How it works' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('3 simple steps to harmony');
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: 'How it works' })).toHaveAttribute('aria-current', 'page');
  await page.goBack();
  await expect(page).toHaveTitle('Features - BaadFaad');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
  await page.goto('/#features');
  await expect(page).toHaveURL(/\/features$/);
});

test('the browser install offer survives moving to the install page', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    const offer = new Event('beforeinstallprompt', { cancelable: true });
    offer.prompt = () => { window.asked = true; };
    offer.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(offer);
  });
  await page.getByRole('contentinfo').getByRole('link', { name: 'Install' }).click();
  await page.getByRole('button', { name: 'Install app' }).click();
  await expect(page.getByText('Installed on this device')).toBeVisible();
  expect(await page.evaluate(() => window.asked)).toBe(true);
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
  await page.locator('summary', { hasText: 'Add friends' }).click();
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

test('the phone menu fills the screen, passes accessibility checks and leads to a page', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu).toBeVisible();
  await assertNoSeriousAccessibilityViolations(page);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await menu.getByRole('link', { name: 'Help' }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('How can we help?');
  await page.getByText('Does BaadFaad hold my money?').click();
  await expect(page.getByText('the money goes straight to them')).toBeVisible();
  await assertNoHorizontalOverflow(page);
});
