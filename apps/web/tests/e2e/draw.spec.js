import { assertNoHorizontalOverflow, assertNoSeriousAccessibilityViolations, expect, groupBalance, json, signIn, test, widths } from './helpers.js';

const people = [['host-1', 'Host'], ['p-2', 'Asha Rai'], ['p-3', 'Bikash KC']].map(([id, name], i) => ({ id, name, hasAccount: i < 2, isMember: i < 2, net: 0, canEmail: false, email: '', emailRow: null }));
const shuffled = (id, amounts) => ({
  id, kind: 'SHUFFLE', status: 'DRAWN', name: 'Dinner', amount: 1000.5, payerId: 'host-1', payerName: 'Host', mode: null, fair: false,
  people: amounts.map((amount, i) => ({ id: people[i].id, name: people[i].name, amount })), drawnByName: 'Host', createdAt: '2025-04-14T06:00:00.000Z', splitId: null,
});
const picked = (change = {}) => ({
  ...shuffled('d-1', [300, 300, 300]), kind: 'LUCKY', name: 'Momo', amount: 900, payerId: 'p-2', payerName: 'Asha Rai', mode: 'SHARE',
  people: people.map(({ id, name }) => ({ id, name, amount: 300, canBePicked: id !== 'host-1' })), ...change,
});

/** `answers` are given to the draws the page asks for, in order; numbers are error codes. */
async function open(page, path, answers, { history = [], fair = false, confirm = [201] } = {}) {
  await signIn(page);
  const sent = [];
  await page.route('**/api/groups/g-1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url()).pathname.split('/g-1')[1];
    if (request.method() === 'GET') {
      if (url === '/balance') return route.fulfill(json({ data: groupBalance({ people }) }));
      return url === '/draws' ? route.fulfill(json({ data: history, fair, pagination: { total: history.length } })) : route.fallback();
    }
    sent.push([url, request.postDataJSON()]);
    if (url.endsWith('/confirm')) {
      const code = confirm.shift();
      if (code === 0) return route.abort();
      return route.fulfill(json(code === 201 ? { success: true, split: { _id: 's-1' } } : { message: 'This person has just had a turn. Please draw again.' }, code));
    }
    if (url.endsWith('/cancel')) return route.fulfill(json({ success: true }));
    const answer = answers.shift();
    return typeof answer === 'number' ? route.fulfill(json({ message: 'Internal server error' }, answer)) : route.fulfill(json({ success: true, data: answer }, 201));
  });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(`/group/g-1/${path}`);
  return sent;
}
const readable = async (page) => {
  await assertNoHorizontalOverflow(page);
  await assertNoSeriousAccessibilityViolations(page);
};
const fill = async (page, name, amount) => {
  await page.getByLabel('What was it for?').fill(name);
  await page.getByLabel('How much was it?').fill(amount);
};

test('a bill is shuffled, shuffled again, and saved only when asked', async ({ page }) => {
  const sent = await open(page, 'add', [shuffled('d-1', [200.25, 500.15, 300.1]), shuffled('d-2', [610, 90.5, 300])], { confirm: [0, 201] });
  await page.getByRole('button', { name: /BaadFaad Shuffle/ }).click();
  await expect(page.getByRole('heading', { name: 'Does it come again?' })).toHaveCount(0);
  const go = page.getByRole('button', { name: 'Shuffle the bill' });
  await go.click();
  await expect(page.getByRole('alert')).toHaveText('Type what it was for');
  await fill(page, 'Dinner', '1000.50');
  await page.getByText('Set limits').click();
  await page.getByLabel('Least per person').fill('400');
  await go.click();
  await expect(page.getByRole('alert')).toHaveText('The least per person is too much for this bill');
  await page.getByLabel('Least per person').fill('50');
  await readable(page);
  await go.click();
  await expect(page.getByRole('heading', { name: 'Who pays what' })).toBeFocused();
  const save = page.getByRole('button', { name: 'Save this bill' });
  await expect(save).toBeDisabled();
  await expect(page.getByText('रु\u00a01,000.50 of रु\u00a01,000.50 is shared. It adds up')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Asha Rai' })).toContainText('रु\u00a0500.15');
  await readable(page);
  await page.getByRole('button', { name: 'Shuffle again' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Asha Rai' })).toContainText('रु\u00a090.50');
  await save.click();
  await expect(page.getByRole('alert')).toHaveText(/Could not reach BaadFaad/);
  await save.click();
  await expect(page.getByText('Bill added')).toBeVisible();
  await expect(page).toHaveURL(/\/group\/g-1\/settlement$/);
  const body = { kind: 'SHUFFLE', name: 'Dinner', amount: 1000.5, payerId: 'host-1', people: ['host-1', 'p-2', 'p-3'], min: 50 };
  expect(sent).toEqual([['/draws', body], ['/draws', body], ['/draws/d-2/confirm', null], ['/draws/d-2/confirm', null]]);
});

test('a shuffle that fails says so and keeps what was typed', async ({ page }) => {
  await open(page, 'shuffle', [500, shuffled('d-1', [200.25, 500.15, 300.1])]);
  await fill(page, 'Dinner', '1000.5');
  await page.getByRole('button', { name: 'Shuffle the bill' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByLabel('What was it for?')).toHaveValue('Dinner');
  await page.getByRole('button', { name: 'Shuffle the bill' }).click();
  await expect(page.getByText('It adds up')).toBeVisible();
  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(page.getByLabel('How much was it?')).toHaveValue('1000.5');
});

test('the wheel picks a payer, and the bill is saved after a yes', async ({ page }) => {
  const history = [picked({ id: 'd-0', status: 'CANCELLED', payerName: 'Bikash KC' }), picked({ id: 'd-9', status: 'CONFIRMED', splitId: 's-9', mode: 'TREAT' })];
  const sent = await open(page, 'settlement', [picked({ fair: true })], { history, fair: true });
  await page.getByRole('button', { name: 'Lucky Payer' }).click();
  await expect(page.getByText('Not used')).toBeVisible();
  await expect(page.getByText('Momo, रु\u00a0900, a treat')).toBeVisible();
  await fill(page, 'Momo', '900');
  await expect(page.getByLabel('Who paid at the shop?')).toHaveCount(0);
  await page.locator('summary', { hasText: 'Who can be picked?' }).click();
  const safe = page.getByRole('group', { name: 'Who can be picked?' });
  for (const name of ['Host', 'Asha', 'Bikash']) await safe.getByRole('button', { name }).click();
  await page.getByRole('button', { name: 'Spin the wheel' }).click();
  await expect(page.getByRole('alert')).toHaveText('At least one person must be in the draw');
  for (const name of ['Asha', 'Bikash']) await safe.getByRole('button', { name }).click();
  await expect(page.getByRole('button', { name: 'Take turns' })).toHaveAttribute('aria-pressed', 'true');
  await readable(page);
  await page.getByRole('button', { name: 'Spin the wheel' }).click();
  const wheel = page.getByRole('img', { name: 'A wheel with everyone who can be picked' });
  await expect(wheel).toBeVisible();
  await expect(wheel.locator('text')).toHaveText(['Asha', 'Bikash']);
  await expect(page.getByRole('button', { name: 'Save this bill' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Asha Rai pays today!' })).toBeFocused({ timeout: 8000 });
  await expect(page.getByText('It adds up')).toBeVisible();
  await readable(page);
  await page.getByRole('button', { name: 'Save this bill' }).click();
  await expect(page).toHaveURL(/\/settlement$/);
  expect(sent).toEqual([
    ['/draws', { kind: 'LUCKY', name: 'Momo', amount: 900, mode: 'SHARE', fair: true, people: ['host-1', 'p-2', 'p-3'], excluded: ['host-1'] }],
    ['/draws/d-1/confirm', null],
  ]);
});

test('the wheel really stops at the picked person', async ({ page }) => {
  await open(page, 'lucky', [picked()]);
  await fill(page, 'Momo', '900');
  await page.getByRole('button', { name: 'Spin the wheel' }).click();
  await page.locator('.wheel-spin').evaluate((el) => el.getAnimations()[0].finish());
  // What is under the pointer, at the top of the wheel?
  const under = await page.locator('.wheel-spin').evaluate((el) => {
    const box = el.parentElement.getBoundingClientRect();
    return document.elementsFromPoint(box.x + box.width / 2, box.y + box.height * 0.2).find((node) => node.tagName === 'path' && node.closest('.wheel-spin'))?.closest('g').textContent;
  });
  expect(under).toBe('Asha');
});

test('a treat says that nobody owes anything, and can be put aside', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const treat = picked({ mode: 'TREAT', people: picked().people.map((row) => ({ ...row, amount: row.id === 'p-2' ? 900 : 0 })) });
  const sent = await open(page, 'lucky', [treat, treat], { confirm: [409] });
  await page.getByRole('button', { name: /It is a treat/ }).click();
  await fill(page, 'Momo', '900');
  await page.getByRole('button', { name: 'Spin the wheel' }).click();
  await expect(page.getByText('This is a treat from Asha. Nobody owes anything.')).toBeVisible();
  await readable(page);
  await page.getByRole('button', { name: 'Do not use this pick' }).click();
  await expect(page.getByLabel('What was it for?')).toHaveValue('Momo');
  await expect.poll(() => sent.map(([url]) => url)).toEqual(['/draws', '/draws/d-1/cancel']);
  expect(sent[0][1].mode).toBe('TREAT');
  await page.getByRole('button', { name: 'Spin the wheel' }).click();
  await page.getByRole('button', { name: 'Save this bill' }).click();
  await expect(page.getByRole('alert')).toHaveText('This person has just had a turn. Please draw again.');
  await expect(page.getByLabel('How much was it?')).toHaveValue('900');
});

test('both screens fit every width, in Nepali too', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('baadfaad:lang', 'ne'));
  await open(page, 'shuffle', []);
  for (const path of ['shuffle', 'lucky']) {
    await page.goto(`/group/g-1/${path}`);
    await expect(page.locator('#billName')).toBeVisible();
    for (const width of widths) { await page.setViewportSize({ width, height: 900 }); await assertNoHorizontalOverflow(page); }
    await assertNoSeriousAccessibilityViolations(page);
  }
});

/** A bill of its own, outside any group, as the page after scanning shows it. */
async function openBill(page, { answers, groupId = null, remember = null }) {
  await signIn(page);
  if (remember) await page.addInitScript((id) => localStorage.setItem('splitMethod:s-1', id), remember);
  const sent = [];
  const rows = (shares, payer) => people.map((person, i) => ({
    _id: `row-${i}`, name: person.name, ...(person.hasAccount ? { user: { _id: person.id, name: person.name } } : { participant: { _id: person.id, name: person.name } }),
    shareAmount: shares[i], amount: shares[i], paidAmount: i === payer ? 900 : 0, netBalance: (i === payer ? 900 : 0) - shares[i],
  }));
  let split = { _id: 's-1', createdBy: 'host-1', name: 'Momo', splitType: 'equal', status: 'calculated', totalAmount: 900, settlement: [], groupId, draw: null, breakdown: rows([300, 300, 300], 0) };
  await page.route('**/api/splits/s-1**', (route) => route.fulfill(json({ split })));
  await page.route('**/api/splits/s-1/draws**', handle);
  await page.route('**/api/splits/s-1/draws/**', handle);
  async function handle(route) {
    const url = route.request().url().split('/s-1')[1];
    sent.push([url, route.request().postDataJSON()]);
    if (!url.endsWith('/confirm')) {
      const answer = answers.shift();
      return route.fulfill(typeof answer === 'string' ? json({ message: answer }, 409) : json({ data: answer }, 201));
    }
    const lucky = sent.at(-2)[1].kind === 'LUCKY';
    split = { ...split, splitType: lucky ? 'equal' : 'custom', breakdown: lucky ? rows([300, 300, 300], 1) : rows([100, 650, 150], 0), draw: { kind: lucky ? 'LUCKY' : 'SHUFFLE', mode: lucky ? 'SHARE' : null, payerName: 'Asha Rai' } };
    return route.fulfill(json({ split }));
  }
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/split/breakdown?splitId=s-1&type=session');
  return sent;
}

test('any bill can be shuffled from the cards that ask how to share it', async ({ page }) => {
  const result = { ...shuffled('d-1', [100, 650, 150]), amount: 900 };
  const sent = await openBill(page, { answers: ['Someone has already paid for this bill, so it can not be drawn again', result] });
  const cards = page.getByRole('group', { name: 'How do you want to share it?' });
  await expect(cards.getByRole('button')).toHaveCount(6);
  await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText('How do you want to share it?');
  await readable(page);
  await cards.getByRole('button', { name: /BaadFaad Shuffle/ }).click();
  await expect(page.getByRole('heading', { name: "Each person's share" })).toHaveCount(0);
  await page.getByRole('button', { name: 'Shuffle the bill' }).click();
  await expect(page.getByRole('alert')).toContainText('Someone has already paid');
  await page.getByRole('button', { name: 'Shuffle the bill' }).click();
  await page.getByRole('button', { name: 'Save these shares' }).click();
  await expect(page.getByText('BaadFaad Shuffle chose these shares by chance.')).toBeVisible();
  await expect(cards.getByRole('button', { name: /BaadFaad Shuffle/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('listitem').filter({ hasText: 'Asha Rai' })).toContainText('रु\u00a0650');
  await expect(page.getByRole('button', { name: 'Shuffle again' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next: who pays who' })).toBeVisible();
  await readable(page);
  expect(sent).toEqual([['/draws', { kind: 'SHUFFLE' }], ['/draws', { kind: 'SHUFFLE' }], ['/draws/d-1/confirm', null]]);
});

test('a way chosen when the bill was made is ready, and the wheel sets who paid', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const sent = await openBill(page, { answers: [picked()], remember: 'lucky' });
  await expect(page.getByRole('button', { name: /Lucky Payer/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Who paid at the shop?' })).toHaveCount(0);
  await page.locator('summary', { hasText: 'Who can be picked?' }).click();
  await expect(page.getByRole('button', { name: 'Take turns' })).toHaveCount(0);
  await page.getByRole('group', { name: 'Who can be picked?' }).getByRole('button', { name: 'Host' }).click();
  await readable(page);
  await page.getByRole('button', { name: 'Spin the wheel' }).click();
  await expect(page.getByRole('heading', { name: 'Asha Rai pays today!' })).toBeVisible();
  await page.getByRole('button', { name: 'Save these shares' }).click();
  await expect(page.getByText('The wheel picked Asha to pay this bill. Everyone shares it.')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Who paid the whole bill' }).getByRole('button', { name: 'Asha' })).toHaveAttribute('aria-pressed', 'true');
  expect(sent).toEqual([['/draws', { kind: 'LUCKY', mode: 'SHARE', fair: false, excluded: ['host-1'] }], ['/draws/d-1/confirm', null]]);
});

test('a new split shows all six ways without opening anything', async ({ page }) => {
  await signIn(page);
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/split/create');
    const cards = page.getByRole('group', { name: 'How do you want to share it?' });
    await expect(cards.getByRole('button')).toHaveCount(6);
    await cards.getByRole('button', { name: /Lucky Payer/ }).click();
    await expect(cards.getByRole('button', { name: /Lucky Payer/ })).toHaveAttribute('aria-pressed', 'true');
    await readable(page);
  }
});
