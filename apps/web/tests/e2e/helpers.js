import { test as base, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

export const widths = [320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440];

export async function assertNoHorizontalOverflow(page) {
  const dimensions = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(dimensions.scrollWidth, `page overflows at ${dimensions.clientWidth}px`).toBeLessThanOrEqual(dimensions.clientWidth + 1);
}

export async function assertNoSeriousAccessibilityViolations(page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations.filter((violation) => ['critical', 'serious'].includes(violation.impact))).toEqual([]);
}

export const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

export const signIn = (page, user = { id: 'host-1', name: 'Host', email: 'host@example.test' }) => page.addInitScript((u) => {
  localStorage.setItem('token', 'browser-test-token');
  localStorage.setItem('user', JSON.stringify(u));
}, user);

/** A group as the API describes it: you (host-1) and Asha, who owes you 300. */
export const groupBalance = (change = {}) => ({
  group: { id: 'g-1', name: 'Our flat', image: null, qrCode: null, createdBy: 'host-1', splitId: 'split-g', isOwner: true },
  people: [
    { id: 'host-1', name: 'Host', hasAccount: true, isMember: true, net: 300, canEmail: true, email: '', emailRow: null },
    { id: 'p-2', name: 'Asha Rai', hasAccount: false, isMember: false, net: -300, canEmail: true, email: 'asha@example.com', emailRow: { splitId: 'split-g', splitParticipantId: 'row-2' } },
  ],
  bills: [{ id: 'split-g', name: 'Dinner', totalAmount: 600, status: 'CALCULATED', createdAt: '2025-04-14T06:00:00.000Z', createdBy: 'host-1', sessionId: null, isRecurring: false, settlementError: null, paidBy: ['Host'], myShare: 300, canDelete: true }],
  debts: [{ from: 'p-2', to: 'host-1', fromName: 'Asha Rai', toName: 'Host', amount: 300, canRecord: true, checkoutSplitId: null, claim: null, payTo: null }],
  recurring: [], payments: [], totals: { spent: 600, paid: 0, left: 300 },
  ...change,
});

/** Nothing may reach a real server: what a test does not answer itself is empty. */
export const test = base.extend({
  page: async ({ page }, provide) => {
    await page.route('**/api/**', (route) => route.fulfill(json({ message: 'Not part of this test' }, 404)));
    await page.route('**/api/groups/claims', (route) => route.fulfill(json({ data: [] })));
    await page.route('**/api/groups/*/activity**', (route) => route.fulfill(json({ data: [], nextCursor: null })));
    await provide(page);
  },
});
export { expect };
