import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { getPrisma } from '../config/prisma.js';
import { listGroupActivity } from '../repositories/activity.repository.js';
import { addGroupMember, createGroupRecord, deleteOwnedGroup, findGroupForUser, listGroupsForUser, recalculateGroupSplit, removeGroupMember } from '../repositories/group.repository.js';
import {
  addGroupBill, createDueBills, createPaymentClaim, decidePaymentClaim, getGroupBalance, listClaimsToAnswer, recordGroupPayment, stopRecurringBill,
} from '../repositories/groupMoney.repository.js';
import { reserveNudge } from '../repositories/nudge.repository.js';
import { savePaymentProfile } from '../repositories/paymentProfile.repository.js';
import { deleteOwnedSplit, findSplitForUser, listSplitsForUser, recordShopPayment, updateOwnedSplit } from '../repositories/split.repository.js';
import { nepalToday } from '../utils/nepalDate.js';

const opts = { skip: process.env.RUN_DB_TESTS === '1' ? false : 'set RUN_DB_TESTS=1 to run PostgreSQL integration tests' };
const [asha, bikash, chandra, outsider] = Array.from({ length: 4 }, randomUUID);
const everyone = [asha, bikash, chandra, outsider];
const groups = [];
const status = (code) => (error) => error.status === code;

before(async () => {
  if (opts.skip) return;
  await getPrisma().user.createMany({ data: [['Asha', asha], ['Bikash', bikash], ['Chandra', chandra], ['Outsider', outsider]].map(([name, id]) => ({ id, name, email: `${name}-${id}@example.test`.toLowerCase() })) });
});
after(async () => {
  if (opts.skip) return;
  const prisma = getPrisma();
  await prisma.nudge.deleteMany({ where: { senderId: { in: everyone } } });
  const splits = (await prisma.split.findMany({ where: { createdBy: { in: everyone } }, select: { id: true } })).map((row) => row.id);
  await prisma.settlementPayment.deleteMany({ where: { splitId: { in: splits } } });
  await prisma.split.deleteMany({ where: { id: { in: splits } } });
  await prisma.groupMember.deleteMany({ where: { groupId: { in: groups } } });
  await prisma.group.deleteMany({ where: { id: { in: groups } } });
  await prisma.participant.deleteMany({ where: { name: 'Dai (test)' } });
  await prisma.user.deleteMany({ where: { id: { in: everyone } } });
  await prisma.$disconnect();
});

async function trip(memberIds = [bikash, chandra]) {
  const group = await createGroupRecord({ name: 'Pokhara trip', createdBy: asha, memberIds, defaultCurrency: 'NPR' });
  groups.push(group.id);
  return group.id;
}
const same = (ids) => ids.map((id) => ({ id }));
const debtsOf = async (groupId, userId = asha) => (await getGroupBalance(groupId, userId)).debts.map((d) => [d.fromName, d.toName, d.amount]);

test('several bills make one balance, and one repayment settles them all', opts, async () => {
  const groupId = await trip();
  await addGroupBill({ groupId, actorId: asha, name: 'Hotel', amount: 3000, people: same([asha, bikash, chandra]), payerId: asha });
  await addGroupBill({ groupId, actorId: bikash, name: 'Taxi', amount: 600, people: same([asha, bikash]), payerId: bikash });
  assert.deepEqual(await debtsOf(groupId), [['Chandra', 'Asha', 1000], ['Bikash', 'Asha', 700]]);

  // Members see every bill, even one they do not share; others see nothing.
  const taxi = (await getGroupBalance(groupId, chandra)).bills.find((bill) => bill.name === 'Taxi');
  assert.equal(taxi.myShare, null);
  assert.ok(await findSplitForUser(taxi.id, chandra));
  assert.equal(await findSplitForUser(taxi.id, outsider), null);
  await assert.rejects(getGroupBalance(groupId, outsider), status(404));

  const pay = { groupId, from: bikash, to: asha, method: 'CASH' };
  await assert.rejects(recordGroupPayment({ ...pay, actorId: chandra, amount: 700 }), status(403));
  await assert.rejects(recordGroupPayment({ ...pay, actorId: outsider, amount: 700 }), status(404));
  await assert.rejects(recordGroupPayment({ ...pay, actorId: asha, amount: 700.01 }), status(409));
  await recordGroupPayment({ ...pay, actorId: asha, amount: 200 });
  assert.deepEqual(await debtsOf(groupId), [['Chandra', 'Asha', 1000], ['Bikash', 'Asha', 500]]);
  await recordGroupPayment({ ...pay, actorId: asha, amount: 500 });
  const done = await getGroupBalance(groupId, asha);
  assert.deepEqual(done.debts.map((d) => d.fromName), ['Chandra']);
  // Only money that moved is history; what cancelled out is not a payment.
  assert.deepEqual(done.payments.map((p) => p.amount), [500, 200]);
  assert.deepEqual(done.totals, { spent: 3600, paid: 700, left: 1000 });
  const split = await findSplitForUser(taxi.id, asha);
  assert.equal(split.isFullySettled, true);
});

test('the person who owes records their own payment and the balance changes at once', opts, async () => {
  const groupId = await trip();
  await addGroupBill({ groupId, actorId: asha, name: 'Momo', amount: 900, people: same([asha, bikash, chandra]), payerId: asha });
  await createPaymentClaim({ groupId, actorId: bikash, to: asha, amount: 300, method: 'ESEWA' });
  const pay = { groupId, actorId: bikash, from: bikash, to: asha, amount: 300, method: 'QR' };
  const results = await Promise.allSettled([1, 2, 3].map(() => recordGroupPayment(pay)));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const balance = await getGroupBalance(groupId, asha);
  assert.deepEqual(balance.debts.map((d) => [d.fromName, d.amount]), [['Chandra', 300]]);
  assert.deepEqual(balance.payments.map((p) => [p.amount, p.method]), [[300, 'QR']]);
  // The older "I paid" is not left waiting to be counted again.
  assert.ok(!(await listClaimsToAnswer(asha)).some((claim) => claim.groupId === groupId));
});

test('anyone on a bill can pay the restaurant, once, and the others then owe them', opts, async () => {
  const groupId = await trip();
  const split = await addGroupBill({ groupId, actorId: asha, name: 'Thakali', amount: 900, people: same([asha, bikash]), payerId: asha });
  const id = split._id;
  await assert.rejects(recordShopPayment({ id, actorId: chandra, method: 'ESEWA' }), status(404));
  await assert.rejects(recordShopPayment({ id, actorId: outsider, method: 'ESEWA' }), status(404));
  const paid = await recordShopPayment({ id, actorId: bikash, method: 'KHALTI' });
  assert.equal(paid.shopPayment.method, 'KHALTI');
  assert.equal(paid.shopPayment.paidByName, 'Bikash');
  assert.deepEqual(await debtsOf(groupId), [['Asha', 'Bikash', 450]]);
  await assert.rejects(recordShopPayment({ id, actorId: asha, method: 'ESEWA' }), status(409));

  const other = await addGroupBill({ groupId, actorId: asha, name: 'Tea', amount: 100, people: same([asha, chandra]), payerId: asha });
  await recordGroupPayment({ groupId, actorId: chandra, from: chandra, to: asha, amount: 50, method: 'CASH' });
  await assert.rejects(recordShopPayment({ id: other._id, actorId: chandra, method: 'ESEWA' }), status(409));
});

test('two confirmations at once record the money once', opts, async () => {
  const groupId = await trip();
  await addGroupBill({ groupId, actorId: asha, name: 'Dinner', amount: 900, people: same([asha, bikash, chandra]), payerId: asha });
  const claimId = await createPaymentClaim({ groupId, actorId: bikash, to: asha, amount: 300, method: 'ESEWA' });
  const results = await Promise.allSettled([1, 2, 3].map(() => decidePaymentClaim({ groupId, claimId, actorId: asha, decision: 'confirm' })));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const balance = await getGroupBalance(groupId, asha);
  assert.deepEqual(balance.debts.map((d) => d.fromName), ['Chandra']);
  assert.deepEqual(balance.payments.map((p) => [p.amount, p.method]), [[300, 'ESEWA']]);
});

test('"I paid" changes nothing until the person who got the money agrees', opts, async () => {
  const groupId = await trip();
  await addGroupBill({ groupId, actorId: asha, name: 'Momo', amount: 900, people: same([asha, bikash, chandra]), payerId: bikash });
  // Asha owns the group but owes here, and Bikash can answer for himself.
  const debtOf = async (viewer) => (await getGroupBalance(groupId, viewer)).debts.find((d) => d.from === asha);
  assert.equal((await debtOf(asha)).canRecord, false);
  assert.equal((await debtOf(bikash)).canRecord, true);
  await assert.rejects(createPaymentClaim({ groupId, actorId: bikash, to: asha, amount: 10, method: 'CASH' }), status(409));
  await assert.rejects(createPaymentClaim({ groupId, actorId: asha, to: bikash, amount: 301, method: 'CASH' }), status(409));

  const first = await createPaymentClaim({ groupId, actorId: asha, to: bikash, amount: 100, method: 'CASH' });
  const second = await createPaymentClaim({ groupId, actorId: asha, to: bikash, amount: 300, method: 'CASH' });
  assert.equal((await debtOf(asha)).amount, 300);
  assert.equal((await debtOf(asha)).claim.id, second);
  const waiting = await listClaimsToAnswer(bikash);
  assert.deepEqual(waiting.filter((c) => c.groupId === groupId).map((c) => c.id), [second]);
  await assert.rejects(decidePaymentClaim({ groupId, claimId: first, actorId: bikash, decision: 'confirm' }), status(409));
  await assert.rejects(decidePaymentClaim({ groupId, claimId: second, actorId: asha, decision: 'confirm' }), status(403));
  await assert.rejects(decidePaymentClaim({ groupId, claimId: second, actorId: chandra, decision: 'reject' }), status(403));
  await decidePaymentClaim({ groupId, claimId: second, actorId: bikash, decision: 'reject' });
  assert.equal((await debtOf(asha)).claim.status, 'REJECTED');
  await recordGroupPayment({ groupId, actorId: bikash, from: asha, to: bikash, amount: 50, method: 'CASH' });
  assert.equal((await debtOf(asha)).claim, null);
  const third = await createPaymentClaim({ groupId, actorId: asha, to: bikash, amount: 250, method: 'CASH' });
  await recordGroupPayment({ groupId, actorId: bikash, from: asha, to: bikash, amount: 250, method: 'CASH' });
  await assert.rejects(decidePaymentClaim({ groupId, claimId: third, actorId: bikash, decision: 'confirm' }), status(409));
});

test('a friend without an account is one person on every bill, and the owner answers for them', opts, async () => {
  const groupId = await trip([bikash]);
  await addGroupBill({ groupId, actorId: asha, name: 'Lunch', amount: 300, people: [...same([asha, bikash]), { name: 'Dai (test)' }], payerId: asha });
  const dai = (await getGroupBalance(groupId, asha)).people.find((p) => p.name === 'Dai (test)');
  assert.equal(dai.hasAccount, false);
  await addGroupBill({ groupId, actorId: bikash, name: 'Bus', amount: 200, people: same([dai.id, bikash]), payerId: dai.id });
  const balance = await getGroupBalance(groupId, asha);
  assert.equal(balance.people.filter((p) => p.name === 'Dai (test)').length, 1);
  assert.deepEqual(balance.debts.map((d) => [d.fromName, d.toName, d.canRecord]).sort(), [['Bikash', 'Asha', true], ['Bikash', 'Dai (test)', true], ['Dai (test)', 'Asha', true]]);
  await recordGroupPayment({ groupId, actorId: asha, from: bikash, to: dai.id, amount: 100, method: 'CASH' });
  assert.equal((await getGroupBalance(groupId, asha)).debts.length, 2);
});

test('someone can pay for a bill they do not share, and wrong bills are refused', opts, async () => {
  const groupId = await trip();
  await addGroupBill({ groupId, actorId: asha, name: 'Tickets', amount: 500, people: same([bikash, chandra]), payerId: asha });
  assert.deepEqual((await debtsOf(groupId)).map((d) => d[2]), [250, 250]);
  const bill = { groupId, actorId: asha, name: 'Bad', amount: 100, payerId: asha };
  await assert.rejects(addGroupBill({ ...bill, people: same([outsider]) }), status(400));
  await assert.rejects(addGroupBill({ ...bill, people: same([asha]), payerId: outsider }), status(400));
  await assert.rejects(addGroupBill({ ...bill, people: same([asha, asha]) }), status(400));
  await assert.rejects(addGroupBill({ ...bill, people: [{ id: asha, amount: 10 }, { id: bikash, amount: 80 }] }), status(400));
  await assert.rejects(addGroupBill({ ...bill, people: [{ id: asha, amount: 100 }, { id: bikash }] }), status(400));
  await assert.rejects(addGroupBill({ ...bill, actorId: outsider, people: same([asha]) }), status(404));
  await addGroupBill({ ...bill, name: 'Good', people: [{ id: asha, amount: 10 }, { id: bikash, amount: 90 }] });
  assert.deepEqual((await debtsOf(groupId)).map((d) => d[2]), [340, 250]);
});

test('joining later does not change bills already shared', opts, async () => {
  const prisma = getPrisma();
  const groupId = await trip([bikash]);
  const first = await addGroupBill({ groupId, actorId: asha, name: 'First', amount: 200, people: same([asha, bikash]), payerId: asha });
  await prisma.group.update({ where: { id: groupId }, data: { splitId: first.id } });
  // The only bill still follows the people in the group.
  await addGroupMember({ groupId, actorId: asha, userId: chandra, ownerOnly: true });
  await recalculateGroupSplit(groupId);
  assert.equal((await findSplitForUser(first.id, asha)).breakdown.length, 3);
  await addGroupBill({ groupId, actorId: asha, name: 'Second', amount: 200, people: same([asha, bikash]), payerId: asha });
  await addGroupMember({ groupId, actorId: asha, userId: outsider, ownerOnly: true });
  await recalculateGroupSplit(groupId);
  assert.equal((await findSplitForUser(first.id, asha)).breakdown.length, 3);
  await removeGroupMember({ groupId, ownerId: asha, userId: bikash });
  await recalculateGroupSplit(groupId);
  assert.ok((await debtsOf(groupId)).some(([from]) => from === 'Bikash'), 'someone who left still owes their share');
});

test('repeating bills appear once per day due, with their own dates', opts, async () => {
  const prisma = getPrisma();
  const groupId = await trip([bikash]);
  await addGroupBill({ groupId, actorId: asha, name: 'Internet', amount: 1000, people: same([asha, bikash]), payerId: bikash, repeat: 'WEEKLY' });
  const [rule] = (await getGroupBalance(groupId, asha)).recurring;
  assert.equal((await getGroupBalance(groupId, asha)).bills.length, 1);
  const due = new Date(nepalToday().getTime() - 14 * 86400000);
  await prisma.recurringBill.update({ where: { id: rule.id }, data: { startOn: due, nextOn: due } });
  await Promise.all([asha, bikash, asha].map((userId) => createDueBills({ userId })));
  const balance = await getGroupBalance(groupId, asha);
  assert.equal(balance.bills.length, 4);
  assert.equal(new Set(balance.bills.map((b) => nepalToday(new Date(b.createdAt)).getTime())).size, 3);
  assert.deepEqual(balance.debts.map((d) => [d.fromName, d.amount]), [['Asha', 2000]]);
  assert.ok(balance.recurring[0].nextOn > nepalToday().toISOString().slice(0, 10));

  await assert.rejects(stopRecurringBill({ groupId, id: rule.id, actorId: bikash }), status(403));
  // Someone who shares it leaves: it stops instead of charging them.
  await removeGroupMember({ groupId, ownerId: asha, userId: bikash });
  await prisma.recurringBill.update({ where: { id: rule.id }, data: { nextOn: due } });
  const after = await getGroupBalance(groupId, asha);
  assert.equal(after.bills.length, 4);
  assert.deepEqual(after.recurring, []);
  assert.ok((await listGroupActivity(groupId)).items.some((row) => row.type === 'repeat_stopped'));
});

test('history tells who did what, and a deleted bill stays in it', opts, async () => {
  const groupId = await trip([bikash]);
  const bill = await addGroupBill({ groupId, actorId: asha, name: 'Tea', amount: 100, people: same([asha, bikash]), payerId: asha });
  await updateOwnedSplit({ id: bill.id, ownerId: asha, data: { totalAmount: 140 } });
  assert.deepEqual((await getGroupBalance(groupId, asha)).debts.map((d) => d.amount), [70]);
  await deleteOwnedSplit(bill.id, asha);
  const { items } = await listGroupActivity(groupId);
  assert.deepEqual(items.map((row) => [row.type, row.actorName]), [['bill_deleted', 'Asha'], ['bill_changed', 'Asha'], ['bill_added', 'Asha']]);
  assert.deepEqual([items[1].data.from, items[1].data.amount], [100, 140]);
});

test('payment details are shown only to someone who owes that person', opts, async () => {
  const groupId = await trip();
  await savePaymentProfile(asha, { method: 'ESEWA', accountName: 'Asha', accountId: '9800000000', qrText: 'qr' });
  await addGroupBill({ groupId, actorId: asha, name: 'Fuel', amount: 200, people: same([asha, bikash]), payerId: asha });
  const seenBy = async (id) => (await getGroupBalance(groupId, id)).debts[0].payTo;
  assert.equal((await seenBy(bikash)).accountId, '9800000000');
  assert.equal(await seenBy(chandra), null);
  assert.ok((await listSplitsForUser(chandra)).some((split) => split.name === 'Fuel'));
});

test('a group reminder asks for the whole balance once', opts, async () => {
  const groupId = await trip();
  await addGroupBill({ groupId, actorId: asha, name: 'One', amount: 200, people: same([asha, bikash]), payerId: asha });
  await addGroupBill({ groupId, actorId: bikash, name: 'Two', amount: 100, people: same([asha, bikash]), payerId: bikash });
  const sent = await reserveNudge({ senderId: asha, groupId, personId: bikash });
  assert.equal(sent.status, 'reserved');
  assert.equal(sent.nudge.amount, 50);
  assert.match(sent.nudge.payLink, new RegExp(`/group/${groupId}/settlement$`));
  assert.equal((await reserveNudge({ senderId: asha, groupId, personId: bikash })).status, 'throttled');
  assert.equal((await reserveNudge({ senderId: chandra, groupId, personId: bikash })).status, 'forbidden');
  assert.equal((await reserveNudge({ senderId: asha, groupId, personId: chandra })).status, 'settled');
});

test('only the host deletes a group, and it goes for everyone with its bills', opts, async () => {
  const groupId = await trip();
  const kept = await trip();
  await addGroupBill({ groupId, actorId: asha, name: 'Hotel', amount: 3000, people: same([asha, bikash, chandra]), payerId: asha, repeat: 'MONTHLY' });
  await addGroupBill({ groupId, actorId: bikash, name: 'Taxi', amount: 600, people: same([asha, bikash]), payerId: bikash });
  await addGroupBill({ groupId: kept, actorId: asha, name: 'Lunch', amount: 300, people: same([asha, bikash]), payerId: asha });
  await createPaymentClaim({ groupId, actorId: chandra, to: asha, amount: 100, method: 'CASH' });
  const bill = (await getGroupBalance(groupId, asha)).bills[0].id;

  assert.equal(await deleteOwnedGroup({ id: groupId, ownerId: bikash }), null, 'a member can not');
  assert.equal(await deleteOwnedGroup({ id: groupId, ownerId: outsider }), null, 'a stranger can not');
  assert.ok(await findGroupForUser({ id: groupId, userId: bikash }));

  assert.equal((await deleteOwnedGroup({ id: groupId, ownerId: asha })).length, 2);
  assert.equal(await deleteOwnedGroup({ id: groupId, ownerId: asha }), null, 'only once');
  for (const person of [asha, bikash]) {
    assert.equal(await findGroupForUser({ id: groupId, userId: person }), null);
    assert.equal(await findSplitForUser(bill, person), null);
    assert.ok(!(await listGroupsForUser(person)).some((group) => group.id === groupId));
    const bills = await listSplitsForUser(person, { limit: 100 });
    assert.ok(!bills.some((split) => split.groupId === groupId));
    assert.ok(bills.some((split) => split.groupId === kept), 'other groups stay');
    await assert.rejects(getGroupBalance(groupId, person), status(404));
  }
  assert.ok(!(await listClaimsToAnswer(asha)).some((claim) => claim.groupId === groupId));
  await assert.rejects(addGroupBill({ groupId, actorId: bikash, name: 'Late', amount: 10, people: same([bikash]), payerId: bikash }), status(404));
  assert.equal((await addGroupMember({ groupId, actorId: outsider, userId: outsider })).status, 'not-found');
  assert.equal(await getPrisma().split.count({ where: { groupId } }), 2, 'the records are kept');
});
