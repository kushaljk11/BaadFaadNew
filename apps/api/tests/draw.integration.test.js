import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import { getPrisma } from '../config/prisma.js';
import { protectStrict } from '../middleware/auth.middleware.js';
import { listGroupActivity } from '../repositories/activity.repository.js';
import { cancelDraw, confirmDraw, createDraw, listLuckyDraws } from '../repositories/draw.repository.js';
import { addGroupMember, createGroupRecord, removeGroupMember } from '../repositories/group.repository.js';
import { addGroupBill, getGroupBalance, recordGroupPayment } from '../repositories/groupMoney.repository.js';
import { deleteOwnedSplit, findSplitForUser, updateOwnedSplit, updateSplitContributions } from '../repositories/split.repository.js';
import groupRoutes from '../routes/group.routes.js';
import { errorHandler } from '../utils/errors.js';

const opts = { skip: process.env.RUN_DB_TESTS === '1' ? false : 'set RUN_DB_TESTS=1 to run PostgreSQL integration tests' };
const [asha, bikash, chandra, outsider] = Array.from({ length: 4 }, randomUUID);
const everyone = [asha, bikash, chandra, outsider];
const trio = [asha, bikash, chandra];
const groups = [];
const fails = (status, code) => (error) => error.status === status && (!code || error.code === code);

before(async () => {
  if (opts.skip) return;
  await getPrisma().user.createMany({ data: [['Asha', asha], ['Bikash', bikash], ['Chandra', chandra], ['Outsider', outsider]].map(([name, id]) => ({ id, name, email: `${name}-${id}@example.test`.toLowerCase() })) });
});
after(async () => {
  if (opts.skip) return;
  const prisma = getPrisma();
  const splits = (await prisma.split.findMany({ where: { createdBy: { in: everyone } }, select: { id: true } })).map((row) => row.id);
  await prisma.settlementPayment.deleteMany({ where: { splitId: { in: splits } } });
  await prisma.split.deleteMany({ where: { id: { in: splits } } });
  await prisma.groupMember.deleteMany({ where: { groupId: { in: groups } } });
  await prisma.group.deleteMany({ where: { id: { in: groups } } });
  await prisma.participant.deleteMany({ where: { name: 'Dai (draw test)' } });
  await prisma.user.deleteMany({ where: { id: { in: everyone } } });
  await prisma.$disconnect();
});

async function trip(memberIds = [bikash, chandra]) {
  const group = await createGroupRecord({ name: 'Draw trip', createdBy: asha, memberIds, defaultCurrency: 'NPR' });
  groups.push(group.id);
  return group.id;
}
const shuffle = (groupId, change = {}) => createDraw({ groupId, actorId: asha, kind: 'SHUFFLE', name: 'Dinner', amount: 1000, people: trio, payerId: asha, ...change });
const lucky = (groupId, change = {}) => createDraw({ groupId, actorId: asha, kind: 'LUCKY', name: 'Momo', amount: 900, people: trio, mode: 'SHARE', ...change });
const save = (groupId, draw, actorId = asha) => confirmDraw({ groupId, id: draw.id, actorId });
const paisa = (rows) => rows.reduce((total, row) => total + Math.round(row.amount * 100), 0);

test('a shuffle is only a preview until it is saved, and is saved exactly as shown', opts, async () => {
  const groupId = await trip();
  const old = await addGroupBill({ groupId, actorId: asha, name: 'Old', amount: 300, people: trio.map((id) => ({ id })), payerId: asha });
  const before = await getGroupBalance(groupId, asha);
  const first = await shuffle(groupId, { amount: 1000.55, min: 100, max: 600 });
  const second = await shuffle(groupId, { amount: 1000.55, min: 100, max: 600 });
  assert.deepEqual(await getGroupBalance(groupId, asha), before, 'shuffling changes no bill and no balance');
  for (const draw of [first, second]) {
    assert.equal(paisa(draw.people), 100055);
    assert.ok(draw.people.every((row) => row.amount >= 100 && row.amount <= 600));
  }
  await assert.rejects(save(groupId, first), fails(409, 'DRAW_CLOSED'), 'only the newest shuffle can be saved');

  const { split, created } = await save(groupId, second);
  assert.equal(created, true);
  assert.equal(split.settlementError, null);
  assert.deepEqual(split.breakdown.map((row) => [row.user.id, row.shareAmount, row.paidAmount]), second.people.map((row) => [row.id, row.amount, row.id === asha ? 1000.55 : 0]));
  assert.equal(split.draw.kind, 'SHUFFLE');
  const owed = second.people.filter((row) => row.id !== asha);
  const debts = (await getGroupBalance(groupId, asha)).debts;
  for (const row of owed) assert.equal(debts.find((debt) => debt.from === row.id).amount, Math.round((row.amount + 100) * 100) / 100);
  assert.deepEqual((await findSplitForUser(old.id, asha)).breakdown.map((row) => row.shareAmount), [100, 100, 100]);
  assert.ok((await listGroupActivity(groupId)).items.some((row) => row.type === 'bill_shuffled'));
});

test('saving twice, even at the same moment, makes one bill', opts, async () => {
  const groupId = await trip();
  const draw = await shuffle(groupId);
  const results = await Promise.all([1, 2, 3, 4].map(() => save(groupId, draw)));
  assert.equal(results.filter((row) => row.created).length, 1);
  assert.equal(new Set(results.map((row) => row.split.id)).size, 1);
  assert.equal((await getGroupBalance(groupId, asha)).bills.length, 1);
  await assert.rejects(cancelDraw({ groupId, id: draw.id, actorId: asha }), fails(409, 'DRAW_CONFIRMED'));
  await deleteOwnedSplit(results[0].split.id, asha);
  await assert.rejects(save(groupId, draw), fails(409, 'DRAW_CLOSED'), 'a deleted bill does not come back');
});

test('one pays, everyone shares: the others owe the lucky payer until they settle', opts, async () => {
  const groupId = await trip();
  const draw = await lucky(groupId, { excluded: [asha, chandra], amount: 1000 });
  assert.equal(draw.payerId, bikash);
  assert.deepEqual(draw.people.map((row) => row.canBePicked), [false, true, false]);
  const { split } = await save(groupId, draw);
  assert.equal(split.splitType, 'equal');
  const balance = await getGroupBalance(groupId, asha);
  assert.equal(balance.bills[0].draw.payerName, 'Bikash');
  assert.deepEqual(balance.bills[0].paidBy, ['Bikash']);
  assert.deepEqual(balance.debts.map((debt) => [debt.fromName, debt.toName, debt.amount]).sort(), [['Asha', 'Bikash', 333.34], ['Chandra', 'Bikash', 333.33]]);
  await recordGroupPayment({ groupId, actorId: bikash, from: asha, to: bikash, amount: 133.34, method: 'CASH' });
  await recordGroupPayment({ groupId, actorId: bikash, from: chandra, to: bikash, amount: 333.33, method: 'CASH' });
  const after = await getGroupBalance(groupId, asha);
  assert.deepEqual(after.debts.map((debt) => [debt.fromName, debt.amount]), [['Asha', 200]]);
  await recordGroupPayment({ groupId, actorId: bikash, from: asha, to: bikash, amount: 200, method: 'CASH' });
  assert.equal((await findSplitForUser(split.id, asha)).isFullySettled, true);
});

test('a treat leaves nobody owing, and loses its label when someone edits it', opts, async () => {
  const groupId = await trip();
  const draw = await lucky(groupId, { mode: 'TREAT', excluded: [asha, bikash], amount: 750.5 });
  const { split } = await save(groupId, draw);
  assert.deepEqual(split.breakdown.map((row) => row.shareAmount), [0, 0, 750.5]);
  const balance = await getGroupBalance(groupId, asha);
  assert.deepEqual(balance.debts, []);
  assert.deepEqual([balance.totals.spent, balance.totals.left], [750.5, 0]);
  assert.deepEqual(balance.bills[0].draw, { kind: 'LUCKY', mode: 'TREAT', payerName: 'Chandra', drawnByName: 'Asha' });
  assert.equal((await listGroupActivity(groupId)).items.find((row) => row.type === 'bill_lucky').data.mode, 'TREAT');

  await updateSplitContributions({ id: split.id, ownerId: asha, contributions: [{ participantId: bikash, amount: 750.5 }] });
  assert.equal((await findSplitForUser(split.id, asha)).draw, null);
  const other = (await save(groupId, await lucky(groupId, { mode: 'TREAT' }))).split;
  await updateOwnedSplit({ id: other.id, ownerId: asha, data: { totalAmount: 600 } });
  assert.equal((await findSplitForUser(other.id, asha)).draw, null);
});

test('taking turns picks everyone once before anyone twice', opts, async () => {
  const groupId = await trip();
  const spin = async () => { const draw = await lucky(groupId, { fair: true }); await save(groupId, draw); return draw.payerId; };
  for (let round = 0; round < 3; round += 1) {
    assert.deepEqual([await spin(), await spin(), await spin()].sort(), [...trio].sort());
  }
  // Not used, or deleted afterwards: that was nobody's turn.
  const unused = await lucky(groupId, { fair: true, excluded: [bikash, chandra] });
  await cancelDraw({ groupId, id: unused.id, actorId: asha });
  const removed = (await save(groupId, await lucky(groupId, { fair: true, excluded: [bikash, chandra] }))).split;
  await deleteOwnedSplit(removed.id, asha);
  assert.ok((await lucky(groupId, { fair: true })).people.every((row) => row.canBePicked));

  // Two wheels at once can not give the same person two turns.
  const mine = await lucky(groupId, { fair: true, excluded: [chandra, bikash] });
  const theirs = await lucky(groupId, { actorId: bikash, fair: true, people: trio, excluded: [] });
  await save(groupId, mine);
  if (theirs.payerId === asha) await assert.rejects(save(groupId, theirs, bikash), fails(409, 'TURN_TAKEN'));
  else await save(groupId, theirs, bikash);
  const { items, fair, total } = await listLuckyDraws({ groupId, userId: chandra });
  assert.equal(fair, true);
  assert.equal(total, items.length);
  assert.ok(items.some((row) => row.status === 'CANCELLED'), 'unused spins stay visible');
});

test('the same turn can not be saved twice by two people', opts, async () => {
  const groupId = await trip();
  const only = { fair: true, people: [asha, bikash], excluded: [] };
  let a = await lucky(groupId, only);
  const b = await lucky(groupId, { ...only, actorId: bikash });
  while (a.payerId !== b.payerId) a = await lucky(groupId, only);
  await save(groupId, a);
  await assert.rejects(save(groupId, b, bikash), fails(409, 'TURN_TAKEN'));
  assert.equal((await getGroupBalance(groupId, asha)).bills.length, 1);
});

test('wrong people, wrong limits and strangers are refused', opts, async () => {
  const groupId = await trip();
  const other = await trip();
  await assert.rejects(shuffle(groupId, { actorId: outsider }), fails(404));
  await assert.rejects(shuffle(groupId, { people: [asha, outsider] }), fails(400, 'UNKNOWN_PERSON'));
  await assert.rejects(shuffle(groupId, { people: [asha, asha] }), fails(400, 'DUPLICATE_PERSON'));
  await assert.rejects(shuffle(groupId, { people: [asha, bikash], payerId: chandra }), fails(400, 'PAYER_NOT_SHARING'));
  await assert.rejects(shuffle(groupId, { min: 400 }), fails(400, 'MIN_TOO_HIGH'));
  await assert.rejects(shuffle(groupId, { max: 300 }), fails(400, 'MAX_TOO_LOW'));
  await assert.rejects(lucky(groupId, { excluded: trio }), fails(400, 'NOBODY_TO_PICK'));

  const draw = await shuffle(groupId);
  await assert.rejects(save(groupId, draw, bikash), fails(403));
  await assert.rejects(cancelDraw({ groupId, id: draw.id, actorId: bikash }), fails(403));
  await assert.rejects(save(groupId, draw, outsider), fails(404));
  await assert.rejects(save(other, draw), fails(404, 'DRAW_NOT_FOUND'));
  await assert.rejects(listLuckyDraws({ groupId, userId: outsider }), fails(404));

  await removeGroupMember({ groupId, ownerId: asha, userId: chandra });
  await assert.rejects(save(groupId, draw), fails(409, 'PERSON_LEFT'));
  await assert.rejects(shuffle(groupId), fails(400, 'UNKNOWN_PERSON'));
  assert.equal((await getGroupBalance(groupId, asha)).bills.length, 0);
});

test('someone who joins or a friend without an account can be drawn too', opts, async () => {
  const groupId = await trip([bikash]);
  await addGroupBill({ groupId, actorId: asha, name: 'Bus', amount: 20, people: [{ id: asha }, { name: 'Dai (draw test)' }], payerId: asha });
  await addGroupMember({ groupId, actorId: asha, userId: chandra, ownerOnly: true });
  const dai = (await getGroupBalance(groupId, asha)).people.find((row) => !row.hasAccount).id;
  const { split } = await save(groupId, await lucky(groupId, { people: [...trio, dai], excluded: trio }));
  assert.equal(split.breakdown.find((row) => row.paidAmount > 0).participant.id, dai);
});

test('over HTTP: signing in is needed, input is checked, and the answers fit', opts, async () => {
  const secret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'draw-test-secret';
  const app = express();
  app.use(express.json());
  app.use('/api/groups', protectStrict, groupRoutes);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => { server.once('listening', resolve); });
  try {
    const groupId = await trip();
    const call = async (path, { user = asha, method = 'POST', body } = {}) => {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/api/groups/${groupId}/draws${path}`, {
        method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${jwt.sign({ id: user }, 'draw-test-secret')}` } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: res.status, body: await res.json() };
    };
    const body = { kind: 'LUCKY', name: 'Tea', amount: 300, people: trio, mode: 'SHARE' };
    assert.equal((await call('', { user: null, body })).status, 401);
    assert.equal((await call('', { user: outsider, body })).status, 404);
    assert.equal((await call('', { body: { ...body, amount: -1 } })).status, 400);
    const drawn = await call('', { body: { ...body, payerId: outsider } });
    assert.equal(drawn.status, 201);
    assert.ok(trio.includes(drawn.body.data.payerId));
    assert.equal((await call(`/${drawn.body.data.id}/confirm`, { user: bikash })).status, 403);
    // Money sent along with the confirmation is ignored.
    const saved = await call(`/${drawn.body.data.id}/confirm`, { body: { amount: 1, payerId: asha } });
    assert.deepEqual([saved.status, saved.body.split.totalAmount], [201, 300]);
    const again = await call(`/${drawn.body.data.id}/confirm`);
    assert.deepEqual([again.status, again.body.split.id], [200, saved.body.split.id]);
    const history = await call('', { method: 'GET', user: bikash });
    assert.deepEqual(history.body.data.map((row) => [row.status, row.payerId]), [['CONFIRMED', drawn.body.data.payerId]]);
    assert.equal(history.body.pagination.total, 1);
  } finally {
    server.close();
    if (secret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = secret;
  }
});
