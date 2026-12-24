import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { getPrisma } from '../config/prisma.js';
import { createSplitRecord, finalizeOwnedSplit, findSplitForUser, setSplitPersonEmail, syncSplitMembers, updateOwnedSplit, updateSplitContributions } from '../repositories/split.repository.js';
import { addGuestToSession, createSessionForSplit, joinSessionAsUser } from '../repositories/session.repository.js';
import { createGroupRecord, findGroupIdForSplit, listGroupsForUser } from '../repositories/group.repository.js';
import { recordSettlementPayment } from '../repositories/settlementPayment.repository.js';
import { completeGatewayTransaction, reserveGatewayTransaction } from '../repositories/payment.repository.js';
import { getOwnedSplitSummary, listOwnedNudges, reserveNudge } from '../repositories/nudge.repository.js';

const enabled = process.env.RUN_DB_TESTS === '1';
const options = { skip: enabled ? false : 'set RUN_DB_TESTS=1 to run PostgreSQL integration tests' };
const created = [];

async function makeUsers(...names) {
  const rows = names.map((name) => { const id = randomUUID(); return { id, name, email: `${id}@example.test` }; });
  await getPrisma().user.createMany({ data: rows });
  created.push(...rows.map((row) => row.id));
  return rows;
}
const startSession = (split, owner) => {
  const id = randomUUID();
  return createSessionForSplit({ id, name: 'S', splitId: split.id, ownerId: owner.id, qrCode: '', endDate: new Date(Date.now() + 3600000) }).then(() => id);
};
const shares = (split) => Object.fromEntries(split.breakdown.map((row) => [row.name, row.amount]));

after(async () => {
  if (!enabled) return;
  const prisma = getPrisma();
  const mine = { createdBy: { in: created } };
  await prisma.nudge.deleteMany({ where: { senderId: { in: created } } });
  await prisma.transaction.deleteMany({ where: { userId: { in: created } } });
  await prisma.settlementPayment.deleteMany({ where: { split: mine } });
  await prisma.payment.deleteMany({ where: { split: mine } });
  await prisma.group.deleteMany({ where: mine });
  await prisma.session.deleteMany({ where: { split: mine } });
  await prisma.split.deleteMany({ where: mine });
  await prisma.user.deleteMany({ where: { id: { in: created } } });
  await prisma.$disconnect();
});

test('friends typed at creation keep their share after the bill is saved', options, async () => {
  const [host] = await makeUsers('Host');
  const { split } = await createSplitRecord({ createdBy: host.id, splitType: 'equal', totalAmount: 0, participants: [{ name: 'Asha' }, { name: 'Bibek' }] });
  await startSession(split, host);
  const updated = await updateOwnedSplit({ id: split.id, ownerId: host.id, data: { totalAmount: 300, splitType: 'equal' } });
  assert.deepEqual(shares(updated), { Host: 100, Asha: 100, Bibek: 100 });
});

test('a finalized split is never changed by joins, edits or new payers', options, async () => {
  const [host, late] = await makeUsers('Host', 'Late');
  const { split } = await createSplitRecord({ createdBy: host.id, splitType: 'equal', totalAmount: 400, participants: [{ name: 'Asha' }] });
  const sessionId = await startSession(split, host);
  const [me, asha] = split.breakdown;
  await updateOwnedSplit({ id: split.id, ownerId: host.id, data: { splitType: 'custom', breakdown: [
    { user: host.id, amount: 100 }, { participant: asha.participant?._id || asha.participant, amount: 300 },
  ] } });
  assert.equal((await finalizeOwnedSplit(split.id, host.id)).status, 'finalized');
  await joinSessionAsUser({ sessionId, userId: late.id });
  assert.equal(await syncSplitMembers(split.id), false);
  await assert.rejects(updateOwnedSplit({ id: split.id, ownerId: host.id, data: { totalAmount: 900 } }), { status: 409 });
  await assert.rejects(updateSplitContributions({ id: split.id, ownerId: host.id, contributions: [{ participantId: me.id, amount: 400 }] }), { status: 409 });
  const now = await findSplitForUser(split.id, host.id);
  assert.equal(now.status, 'finalized');
  assert.deepEqual(shares(now), { Host: 100, Asha: 300 });
});

test('someone joining a custom split keeps the agreed shares', options, async () => {
  const [host, friend, late] = await makeUsers('Host', 'Friend', 'Late');
  const { split } = await createSplitRecord({ createdBy: host.id, splitType: 'custom', totalAmount: 400, breakdown: [{ user: host.id, amount: 100 }, { user: friend.id, amount: 300 }] });
  const sessionId = await startSession(split, host);
  await joinSessionAsUser({ sessionId, userId: friend.id });
  await joinSessionAsUser({ sessionId, userId: late.id });
  await syncSplitMembers(split.id);
  assert.deepEqual(shares(await findSplitForUser(split.id, host.id)), { Host: 100, Friend: 300, Late: 0 });
});

test('changing who paid the bill keeps earlier repayments', options, async () => {
  const [a, b, c] = await makeUsers('A', 'B', 'C');
  const { split } = await createSplitRecord({ createdBy: a.id, splitType: 'equal', totalAmount: 300, participants: [a, b, c].map((u) => ({ _id: u.id })) });
  const row = (name) => split.breakdown.find((entry) => entry.name === name).id;
  assert.equal((await recordSettlementPayment({ splitId: split.id, actorId: a.id, fromParticipantId: row('B'), toParticipantId: row('A'), amount: 100 })).status, 'success');
  await updateSplitContributions({ id: split.id, ownerId: a.id, contributions: [{ participantId: row('C'), amount: 300 }] });
  const now = await findSplitForUser(split.id, a.id);
  const owes = (name) => now.settlement.filter((t) => t.fromParticipantId === row(name)).reduce((sum, t) => sum + t.remainingAmount, 0);
  // B already paid their 100; A holds it and now owes C both shares.
  assert.equal(owes('B'), 0);
  assert.equal(owes('A'), 200);
  assert.equal(now.isFullySettled, false);
});

test('one debt cannot be charged by two checkouts, and late money is fully credited', options, async () => {
  const [host, payer] = await makeUsers('Host', 'Payer');
  const { split } = await createSplitRecord({ createdBy: host.id, splitType: 'equal', totalAmount: 200, participants: [host, payer].map((u) => ({ _id: u.id })) });
  const reserve = (key) => reserveGatewayTransaction({ userId: payer.id, splitId: split.id, productId: key, productName: 'T', gateway: 'khalti', amount: 100, idempotencyKey: key });
  const complete = (key) => completeGatewayTransaction({ productId: key, userId: payer.id, paidAmountPaisa: 10000n, providerTransactionId: key, providerResponse: {} });
  const keys = [randomUUID(), randomUUID()];
  const results = await Promise.all(keys.map(reserve));
  assert.deepEqual(results.map((r) => r.status).sort(), ['checkout-open', 'reserved']);
  const first = keys[results.findIndex((r) => r.status === 'reserved')];
  // The first checkout is abandoned past the window, a second one opens, then both are paid.
  await getPrisma().transaction.updateMany({ where: { product_id: first }, data: { createdAt: new Date(Date.now() - 3600000) } });
  const second = randomUUID();
  assert.equal((await reserve(second)).status, 'reserved');
  assert.equal((await complete(first)).status, 'completed');
  assert.equal((await complete(second)).status, 'completed');
  const ledger = await getPrisma().settlementPayment.findMany({ where: { splitId: split.id } });
  assert.equal(ledger.reduce((sum, p) => sum + p.amountPaisa, 0n), 20000n);
  // The extra 100 shows up as owed back to the payer.
  const now = await findSplitForUser(split.id, host.id);
  const back = now.settlement.find((t) => t.remainingAmount > 0);
  assert.equal(back.toName, 'Payer');
  assert.equal(back.remainingAmount, 100);
});

test('a split listing friends first has a single payer', options, async () => {
  const [host, friend] = await makeUsers('Host', 'Friend');
  const { split } = await createSplitRecord({ createdBy: host.id, splitType: 'equal', totalAmount: 100, breakdown: [{ user: friend.id }, { user: host.id }] });
  assert.deepEqual(split.breakdown.map((row) => row.paidAmount), [0, 100]);
});

test('reminders and summaries go to the address the host typed, without a link', options, async () => {
  const [host, other] = await makeUsers('Host', 'Other');
  const typed = `friend-${randomUUID()}@example.com`;
  const { split } = await createSplitRecord({ createdBy: host.id, splitType: 'equal', totalAmount: 90, participants: [{ name: 'Asha', email: typed }, { name: 'NoMail' }] });
  const asha = split.breakdown.find((row) => row.name === 'Asha');
  const noMail = split.breakdown.find((row) => row.name === 'NoMail');
  assert.equal(asha.email, typed);
  assert.equal(noMail.email, '');

  const result = await reserveNudge({ senderId: host.id, splitParticipantId: asha.id, payLink: 'https://evil.example' });
  assert.equal(result.nudge.recipientEmail, typed);
  assert.equal(result.nudge.payLink, '');
  assert.equal((await reserveNudge({ senderId: host.id, splitParticipantId: noMail.id })).nudge.recipientEmail, '');

  // The address can be changed later, survives a recalculation, and can be removed.
  const change = (ownerId, splitParticipantId, email) => setSplitPersonEmail({ id: split.id, ownerId, splitParticipantId, email });
  const later = `later-${randomUUID()}@example.com`;
  assert.equal((await change(other.id, noMail.id, later)).status, 'not-found');
  assert.equal((await change(host.id, noMail.id, typed)).status, 'duplicate-email');
  assert.equal((await change(host.id, split.breakdown.find((row) => row.user).id, later)).status, 'has-account');
  assert.equal((await change(host.id, noMail.id, later)).status, 'saved');
  await updateOwnedSplit({ id: split.id, ownerId: host.id, data: { totalAmount: 120 } });
  const emails = async () => (await getOwnedSplitSummary(split.id, host.id)).breakdown.map((row) => row.email);
  assert.deepEqual((await emails()).sort(), [host.email, typed, later].sort());
  await change(host.id, asha.id, '');
  assert.deepEqual((await emails()).sort(), ['', host.email, later].sort());
  // Summaries are counted, but are not listed as reminders.
  assert.ok((await listOwnedNudges(host.id)).every((row) => row.status !== 'summary'));
});

test('mail to typed addresses is limited', options, async () => {
  const [host] = await makeUsers('Host');
  const nameOnly = randomUUID();
  await getPrisma().user.create({ data: { id: nameOnly, name: 'Unverified', email: `guest-${nameOnly}@local` } });
  created.push(nameOnly);
  const typed = `friend-${randomUUID()}@example.com`;
  const make = async (createdBy) => (await createSplitRecord({ createdBy, splitType: 'equal', totalAmount: 100, participants: [{ name: 'Asha', email: typed }] })).split;

  const unverified = await make(nameOnly);
  const target = unverified.breakdown.find((row) => row.name === 'Asha').id;
  assert.equal((await reserveNudge({ senderId: nameOnly, splitParticipantId: target })).status, 'sender-unverified');
  assert.equal((await getOwnedSplitSummary(unverified.id, nameOnly)).blocked, 'sender-unverified');

  const split = await make(host.id);
  for (let n = 0; n < 5; n += 1) assert.equal((await getOwnedSplitSummary(split.id, host.id)).blocked, null);
  const sixth = await getOwnedSplitSummary(split.id, host.id);
  assert.equal(sixth.blocked, 'daily-limit');
  assert.deepEqual(sixth.breakdown.map((row) => row.email).filter(Boolean), [host.email]);
  assert.equal((await reserveNudge({ senderId: host.id, splitParticipantId: split.breakdown.find((row) => row.name === 'Asha').id })).status, 'daily-limit');
});

test('a friend added to a live session keeps the typed email in the split', options, async () => {
  const [host] = await makeUsers('Host');
  const { split } = await createSplitRecord({ createdBy: host.id, splitType: 'equal', totalAmount: 100 });
  const sessionId = await startSession(split, host);
  const typed = `friend-${randomUUID()}@example.com`;
  const add = (name, email) => addGuestToSession({ sessionId, hostId: host.id, name, email });
  assert.equal((await add('Asha', typed)).status, 'added');
  assert.equal((await add('Again', typed.toUpperCase())).status, 'duplicate-email');
  assert.equal((await add('Self', host.email)).status, 'duplicate-email');
  await syncSplitMembers(split.id);
  const saved = await findSplitForUser(split.id, host.id);
  assert.equal(saved.breakdown.find((row) => row.name === 'Asha').email, typed);
});

test('a live split has one group, and archived groups are not listed', options, async () => {
  const [host] = await makeUsers('Host');
  const { split } = await createSplitRecord({ createdBy: host.id, splitType: 'equal', totalAmount: 100 });
  await startSession(split, host);
  const id = await findGroupIdForSplit(split.id, host.id);
  assert.ok(id);
  await createGroupRecord({ id, name: 'Trip', description: '', createdBy: host.id, memberIds: [], defaultCurrency: 'NPR', image: '', splitId: split.id, sessionId: null, qrCode: '' });
  assert.deepEqual((await listGroupsForUser(host.id)).map((g) => g.name), ['Trip']);
  await getPrisma().group.update({ where: { id }, data: { isActive: false } });
  assert.equal((await listGroupsForUser(host.id)).length, 0);
});
