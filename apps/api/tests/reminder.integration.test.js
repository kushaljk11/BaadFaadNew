import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import express from 'express';
import jwt from 'jsonwebtoken';
import { io as connect } from 'socket.io-client';
import { initSocket } from '../config/socket.js';
import { getPrisma } from '../config/prisma.js';
import { protectStrict } from '../middleware/auth.middleware.js';
import { runJob } from '../controllers/reminder.controller.js';
import { createGroupRecord, deleteOwnedGroup, removeGroupMember } from '../repositories/group.repository.js';
import { addGroupBill, getGroupBalance, recordGroupPayment } from '../repositories/groupMoney.repository.js';
import {
  cancelReminder, countUnseen, createReminder, deliverReminder, findDueReminders, getReminderOverview, listReminders, markRead,
  postponeReminder, reactToReminder, runAutoReminder, saveReminderPreference, setAutoReminder, snoozeReminder,
} from '../repositories/reminder.repository.js';
import { deleteOwnedSplit } from '../repositories/split.repository.js';
import groupRoutes from '../routes/group.routes.js';
import reminderRoutes from '../routes/reminder.routes.js';
import { isPushEndpoint, pushKeys, pushToUser, removePushDevice, savePushDevice } from '../services/push.service.js';
import { announceReminder, emailReminder, runDueReminders, settleReminders } from '../services/reminder.service.js';
import { errorHandler } from '../utils/errors.js';

// These tests must never send real email, whatever is in a local .env.
process.env.EMAIL_PASS = '';
const opts = { skip: process.env.RUN_DB_TESTS === '1' ? false : 'set RUN_DB_TESTS=1 to run PostgreSQL integration tests' };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const users = [];
const groups = [];
const fails = (status, code) => (error) => error.status === status && error.code === code;
const later = (ms) => new Date(Date.now() + ms);
const row = (id) => getPrisma().paymentReminder.findUnique({ where: { id } });

/** Fresh people and a bill of 900 that Asha paid: Bikash and Chandra owe her 300 each. */
async function trip() {
  const [asha, bikash, chandra, outsider] = Array.from({ length: 4 }, randomUUID);
  users.push(asha, bikash, chandra, outsider);
  await getPrisma().user.createMany({ data: [['Asha Rai', asha], ['Bikash KC', bikash], ['Chandra', chandra], ['Outsider', outsider]].map(([name, id]) => ({ id, name, email: `reminder-${id}@example.test` })) });
  const group = await createGroupRecord({ name: 'Pokhara', createdBy: asha, memberIds: [bikash, chandra], defaultCurrency: 'NPR' });
  groups.push(group.id);
  const bill = (name, amount, payerId = asha, people = [asha, bikash, chandra]) => addGroupBill({ groupId: group.id, actorId: asha, name, amount, people: people.map((id) => ({ id })), payerId });
  const momo = await bill('Momo', 900);
  const send = (change = {}) => createReminder({ groupId: group.id, senderId: asha, personId: bikash, templateId: 'comedian-wallet', ...change });
  const pay = (from, amount) => recordGroupPayment({ groupId: group.id, actorId: asha, from, to: asha, amount, method: 'CASH' });
  return { asha, bikash, chandra, outsider, groupId: group.id, momo, bill, send, pay };
}

after(async () => {
  if (opts.skip) return;
  const prisma = getPrisma();
  const splits = (await prisma.split.findMany({ where: { groupId: { in: groups } }, select: { id: true } })).map((split) => split.id);
  await prisma.settlementPayment.deleteMany({ where: { splitId: { in: splits } } });
  await prisma.split.deleteMany({ where: { id: { in: splits } } });
  await prisma.groupMember.deleteMany({ where: { groupId: { in: groups } } });
  await prisma.group.deleteMany({ where: { id: { in: groups } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.$disconnect();
});

test('ready-made and custom messages are filled from the server\'s own balance, and pay nothing', opts, async () => {
  const { asha, bikash, chandra, groupId, momo, send } = await trip();
  const before = await getGroupBalance(groupId, asha);
  const funny = await send();
  assert.equal(funny.status, 'SENT');
  assert.equal(funny.message, 'Your wallet misses NPR 300! 😂');
  assert.deepEqual([funny.reminderType, funny.personality, funny.amountPaisa], ['FUNNY', 'COMEDIAN', 30000n]);
  const custom = await send({ personId: chandra, templateId: undefined, expenseId: momo.id, message: '{sender} says: {name}, NPR {amount} for {expense} in {group}' });
  assert.equal(custom.message, 'Asha Rai says: Chandra, NPR 300 for Momo in Pokhara');
  assert.equal(custom.reminderType, 'CUSTOM');
  assert.deepEqual(await getGroupBalance(groupId, asha), before, 'a reminder never changes what is owed');
  const inbox = await listReminders({ userId: bikash, box: 'received' });
  assert.deepEqual(inbox.items.map((item) => [item.senderName, item.message, item.amount, item.groupName, item.left]), [['Asha Rai', funny.message, 300, 'Pokhara', 300]]);
});

test('only people in the group may remind, and only about money that is really owed', opts, async () => {
  const { asha, bikash, chandra, outsider, groupId, bill, send, pay } = await trip();
  await assert.rejects(send({ senderId: outsider }), fails(404, 'GROUP_NOT_FOUND'));
  await assert.rejects(send({ personId: outsider }), fails(404, 'PERSON_NOT_FOUND'));
  await assert.rejects(send({ personId: asha }), fails(400, 'SELF_REMINDER'));
  await assert.rejects(send({ senderId: bikash, personId: asha }), fails(409, 'ALREADY_SETTLED'));
  await assert.rejects(send({ senderId: chandra, personId: bikash }), fails(403, 'FORBIDDEN'), 'his debt is to Asha, not to Chandra');
  await assert.rejects(send({ expenseId: randomUUID() }), fails(409, 'EXPENSE_SETTLED'));
  await assert.rejects(send({ templateId: 'nope' }), fails(400, 'UNKNOWN_TEMPLATE'));
  await assert.rejects(send({ templateId: undefined, message: 'see www.evil.test' }), fails(400, 'LINK_IN_MESSAGE'));

  // Bikash paid 150 for Asha, so he owes 150 now even though his part of Momo is 300.
  const taxi = await bill('Taxi', 300, bikash, [asha, bikash]);
  const overview = await getReminderOverview({ groupId, userId: asha });
  const person = overview.people.find((entry) => entry.id === bikash);
  assert.equal(person.amount, 150);
  assert.deepEqual(person.expenses.map((entry) => [entry.name, entry.amount]), [['Momo', 150]], 'never more than what is owed in all');
  assert.ok(taxi);
  await pay(bikash, 150);
  await assert.rejects(send(), fails(409, 'ALREADY_SETTLED'));
  const guests = await addGroupBill({ groupId, actorId: asha, name: 'Tea', amount: 100, people: [{ id: asha }, { name: 'Dai' }], payerId: asha });
  const dai = guests.breakdown.find((entry) => entry.name === 'Dai').participant.id;
  await assert.rejects(send({ personId: dai }), fails(409, 'NO_ACCOUNT'));
  assert.equal((await getReminderOverview({ groupId, userId: asha })).people.find((entry) => entry.id === dai).blocked, 'NO_ACCOUNT');
  assert.deepEqual((await getReminderOverview({ groupId, userId: chandra })).people, []);
  await assert.rejects(getReminderOverview({ groupId, userId: outsider }), fails(404, 'GROUP_NOT_FOUND'));
  await getPrisma().participant.deleteMany({ where: { id: dai } });
});

test('a double tap sends one reminder, and the receiver decides how often', opts, async () => {
  const { asha, bikash, groupId, send } = await trip();
  const results = await Promise.allSettled([send(), send(), send(), send({ quick: true })]);
  assert.equal(results.filter((entry) => entry.status === 'fulfilled').length, 1);
  assert.ok(results.filter((entry) => entry.status === 'rejected').every((entry) => fails(429, 'TOO_SOON')(entry.reason)));
  const waiting = (await getReminderOverview({ groupId, userId: asha })).people.find((entry) => entry.id === bikash);
  assert.equal(waiting.blocked, 'WAIT');
  await assert.rejects(send({ now: later(7 * HOUR) }), fails(429, 'TOO_SOON'));
  await saveReminderPreference(bikash, { minGapHours: 6 });
  assert.equal((await send({ now: later(7 * HOUR) })).status, 'SENT');
  await saveReminderPreference(bikash, { notificationsEnabled: false });
  await assert.rejects(send({ now: later(5 * DAY) }), fails(409, 'REMINDERS_OFF'));
});

test('quick remind uses the sender\'s favourite message and language', opts, async () => {
  const { asha, chandra, send } = await trip();
  await saveReminderPreference(asha, { personality: 'MOTIVATOR' });
  assert.equal((await send({ templateId: undefined, quick: true })).personality, 'MOTIVATOR');
  await saveReminderPreference(asha, { defaultTemplateId: 'polite-gentle' });
  const quick = await send({ personId: chandra, templateId: undefined, quick: true, language: 'ne' });
  assert.equal(quick.origin, 'QUICK');
  assert.equal(quick.message, 'तपाईंको बाँकी रु 300 भुक्तानीबारे यो नम्र सम्झना हो।');
  await assert.rejects(saveReminderPreference(asha, { defaultTemplateId: 'nope' }), fails(400, 'UNKNOWN_TEMPLATE'));
});

test('a planned reminder goes out once, on time, with the amount of that day', opts, async () => {
  const { asha, bikash, bill, send, pay } = await trip();
  await assert.rejects(send({ scheduledAt: new Date(Date.now() - 1000) }), fails(400, 'TIME_PASSED'));
  await assert.rejects(send({ scheduledAt: later(61 * DAY) }), fails(400, 'TIME_TOO_FAR'));
  const planned = await send({ scheduledAt: later(DAY) });
  assert.equal(planned.status, 'SCHEDULED');
  await assert.rejects(send(), fails(409, 'ALREADY_PLANNED'));
  assert.equal((await listReminders({ userId: bikash, box: 'received' })).total, 0, 'not shown before its time');
  assert.equal(await deliverReminder(planned.id), null);

  await bill('Lunch', 300);
  await pay(bikash, 50);
  const results = await Promise.all([1, 2, 3].map(() => deliverReminder(planned.id, later(DAY + 1000))));
  assert.equal(results.filter(Boolean).length, 1, 'several servers, one reminder');
  assert.equal((await row(planned.id)).message, 'Your wallet misses NPR 350! 😂');

  const second = await send({ scheduledAt: later(3 * DAY) });
  await assert.rejects(cancelReminder({ id: second.id, userId: bikash }), fails(404, 'REMINDER_NOT_FOUND'));
  await cancelReminder({ id: second.id, userId: asha });
  await assert.rejects(cancelReminder({ id: second.id, userId: asha }), fails(409, 'NOT_PLANNED'));
  assert.equal(await deliverReminder(second.id, later(4 * DAY)), null);
});

test('reminders wait for quiet hours to end', opts, async () => {
  const { bikash, send } = await trip();
  await saveReminderPreference(bikash, { quietStart: 22 * 60, quietEnd: 7 * 60, timeZone: 'UTC' });
  const night = new Date('2027-03-01T23:30:00Z');
  const held = await send({ now: night });
  assert.equal(held.status, 'SCHEDULED');
  assert.equal(held.scheduledAt.toISOString(), '2027-03-02T07:00:00.000Z');
  assert.equal(await deliverReminder(held.id, new Date('2027-03-02T06:59:00Z')), null);
  await getPrisma().paymentReminder.update({ where: { id: held.id }, data: { scheduledAt: night } });
  assert.equal(await deliverReminder(held.id, new Date('2027-03-02T02:00:00Z')), null, 'a plan that lands in the night waits too');
  assert.equal((await row(held.id)).scheduledAt.toISOString(), '2027-03-02T07:00:00.000Z');
  assert.equal((await deliverReminder(held.id, new Date('2027-03-02T07:00:00Z'))).status, 'SENT');
});

test('paying, deleting a bill, leaving or deleting the group cancels what was planned', opts, async () => {
  const paid = await trip();
  const planned = await paid.send({ scheduledAt: later(DAY) });
  const shown = await paid.send({ personId: paid.chandra });
  await paid.pay(paid.bikash, 100);
  await settleReminders(paid.groupId);
  assert.equal((await row(planned.id)).status, 'SCHEDULED', 'part of it is still owed');
  await paid.pay(paid.bikash, 200);
  await paid.pay(paid.chandra, 300);
  await settleReminders(paid.groupId);
  assert.deepEqual([(await row(planned.id)).status, (await row(planned.id)).closedReason], ['CANCELLED', 'SETTLED']);
  assert.equal((await countUnseen(paid.chandra)).count, 0);
  assert.deepEqual((await listReminders({ userId: paid.chandra, box: 'received' })).items.map((item) => [item.id, item.left]), [[shown.id, 0]], 'the record stays');

  const missed = await trip();
  const late = await missed.send({ scheduledAt: later(DAY) });
  await missed.pay(missed.bikash, 300);
  assert.equal(await deliverReminder(late.id, later(2 * DAY)), null, 'checked again even if nothing cancelled it');
  assert.equal((await row(late.id)).closedReason, 'SETTLED');

  const gone = await trip();
  await gone.bill('Lunch', 300);
  const about = await gone.send({ expenseId: gone.momo.id, scheduledAt: later(DAY) });
  assert.equal(await deleteOwnedSplit(gone.momo.id, gone.asha), 'deleted');
  assert.equal(await deliverReminder(about.id, later(2 * DAY)), null, 'a deleted bill does not become a reminder about everything');
  assert.deepEqual([(await row(about.id)).expenseName, (await row(about.id)).status], ['Momo', 'CANCELLED']);

  const left = await trip();
  const plan = await left.send({ scheduledAt: later(DAY) });
  await removeGroupMember({ groupId: left.groupId, ownerId: left.asha, userId: left.bikash });
  assert.equal(await deliverReminder(plan.id, later(2 * DAY)), null);
  assert.equal((await row(plan.id)).closedReason, 'LEFT');
  const seen = await left.send({ personId: left.chandra });
  await deleteOwnedGroup({ id: left.groupId, ownerId: left.asha });
  assert.equal((await countUnseen(left.chandra)).count, 0);
  assert.equal((await listReminders({ userId: left.asha, box: 'sent' })).total, 0);
  await assert.rejects(reactToReminder({ id: seen.id, userId: left.chandra, reaction: '👍' }), fails(404, 'REMINDER_NOT_FOUND'));
  assert.ok(await row(seen.id));
});

test('automatic reminders are patient: they wait for the interval, for an answer, and for permission', opts, async () => {
  const { asha, bikash, chandra, groupId } = await trip();
  await setAutoReminder({ groupId, userId: asha, everyDays: 3 });
  const auto = await getPrisma().autoReminder.findFirst({ where: { groupId } });
  await saveReminderPreference(chandra, { acceptAutomatic: false });
  assert.equal((await runAutoReminder(auto.id)).length, 0);
  assert.equal((await runAutoReminder(auto.id, later(2 * DAY))).length, 0, 'too early');
  const both = await Promise.all([1, 2].map(() => runAutoReminder(auto.id, later(3 * DAY + HOUR))));
  const first = both.flat();
  assert.deepEqual(first.map((entry) => [entry.receiverId, entry.origin]), [[bikash, 'AUTO']], 'Chandra said no to automatic ones');
  assert.equal((await runAutoReminder(auto.id, later(8 * DAY))).length, 0, 'the last one is not read yet');
  await markRead({ userId: bikash, ids: [first[0].id] });
  assert.equal((await runAutoReminder(auto.id, later(9 * DAY))).length, 1);
  assert.equal((await getReminderOverview({ groupId, userId: asha })).autoDays, 3);
  await setAutoReminder({ groupId, userId: asha, everyDays: null });
  assert.equal(await getPrisma().autoReminder.count({ where: { groupId } }), 0);
  await assert.rejects(setAutoReminder({ groupId, userId: randomUUID(), everyDays: 1 }), fails(404, 'GROUP_NOT_FOUND'));
});

test('reading, reacting and snoozing belong to the receiver', opts, async () => {
  const { asha, bikash, chandra, pay, send } = await trip();
  const { id } = await send();
  assert.deepEqual([(await countUnseen(bikash)).count, (await countUnseen(asha)).count], [1, 0]);
  assert.deepEqual(await markRead({ userId: asha, ids: [id] }), [], 'the sender can not mark it');
  assert.equal((await markRead({ userId: bikash, ids: [id] })).length, 1);
  assert.equal((await markRead({ userId: bikash, ids: [id] })).length, 0);
  const readAt = (await row(id)).readAt;
  for (const userId of [asha, chandra]) {
    await assert.rejects(reactToReminder({ id, userId, reaction: '😂' }), fails(404, 'REMINDER_NOT_FOUND'));
    await assert.rejects(snoozeReminder({ id, userId, minutes: 60 }), fails(404, 'REMINDER_NOT_FOUND'));
  }
  await reactToReminder({ id, userId: bikash, reaction: '🙏' });
  await snoozeReminder({ id, userId: bikash, minutes: 60 });
  const [sent] = (await listReminders({ userId: asha, box: 'sent' })).items;
  assert.equal(sent.reaction, '🙏');
  assert.deepEqual(sent.readAt, readAt);
  assert.equal('snoozedUntil' in sent, false, 'the sender does not see a snooze');
  assert.equal((await listReminders({ userId: bikash, box: 'received' })).total, 0);
  assert.equal(await runDueReminders({ userId: bikash }), 0);
  assert.equal(await runDueReminders({ userId: bikash, now: later(HOUR + 1000) }), 1);
  assert.equal((await countUnseen(bikash)).count, 1, 'it is back');
  assert.deepEqual((await row(id)).readAt, readAt, 'and still counts as read');
  await snoozeReminder({ id, userId: bikash, minutes: 60 });
  await pay(bikash, 300);
  assert.equal(await runDueReminders({ userId: bikash, now: later(2 * HOUR) }), 0, 'paid meanwhile, so it stays quiet');
});

test('an unexpected error is retried a few times, then given up', opts, async () => {
  const { send } = await trip();
  const { id } = await send({ scheduledAt: later(HOUR) });
  for (let attempt = 0; attempt < 4; attempt += 1) await postponeReminder(id);
  assert.equal((await row(id)).status, 'SCHEDULED');
  await postponeReminder(id);
  assert.deepEqual([(await row(id)).status, (await row(id)).closedReason], ['FAILED', 'ERROR']);
  assert.equal((await findDueReminders({ now: later(DAY) })).scheduled.includes(id), false);
});

test('a reminder is emailed to its receiver, unless they are a guest or said no', opts, async () => {
  const { bikash, chandra, groupId, momo, send } = await trip();
  const mails = [];
  const mail = async (message) => { mails.push(message); };
  const first = await send({ expenseId: momo.id });
  assert.equal(await emailReminder(first, mail), true);
  assert.equal(mails[0].to, `reminder-${bikash}@example.test`);
  assert.equal(mails[0].subject, 'Asha Rai sent you a reminder about Pokhara');
  for (const part of ['Hi Bikash KC', 'Your wallet misses NPR 300! 😂', 'NPR 300 (Momo, Pokhara)', `/group/${groupId}/settlement?pay=${first.senderId}`, '/reminders/settings']) assert.ok(mails[0].text.includes(part), part);
  assert.ok((await row(first.id)).emailedAt);
  assert.equal((await listReminders({ userId: first.senderId, box: 'sent' })).items[0].emailed, true);

  const second = await send({ personId: chandra });
  await saveReminderPreference(chandra, { emailEnabled: false });
  assert.equal(await emailReminder(second, mail), false);
  await saveReminderPreference(chandra, { emailEnabled: true });
  await getPrisma().user.update({ where: { id: chandra }, data: { email: `guest-${chandra}@local` } });
  assert.equal(await emailReminder(second, mail), false);
  assert.equal(mails.length, 1);

  // Mail is not set up here: the reminder itself is sent all the same.
  assert.deepEqual(await announceReminder(first), { emailed: false });
  await assert.rejects(emailReminder(first, async () => { throw new Error('mail is down'); }));
});

test('devices get notifications, belong to who is signed in, and are forgotten when gone', opts, async () => {
  process.env.JWT_SECRET ||= 'reminder-test-secret';
  const { bikash, chandra } = await trip();
  const at = (name) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${name}-${bikash}`, p256dh: 'p', auth: 'a' });
  await savePushDevice(bikash, at('phone'));
  await savePushDevice(bikash, at('phone'));
  await savePushDevice(bikash, at('laptop'));
  const sent = [];
  const service = async (device, payload) => { sent.push([device.endpoint, JSON.parse(payload)]); if (device.endpoint.includes('laptop')) throw Object.assign(new Error('gone'), { statusCode: 410 }); };
  assert.equal(await pushToUser(bikash, { title: 'Asha', body: 'Hello', url: '/reminders', tag: '1' }, service), 1);
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0][1], { title: 'Asha', body: 'Hello', url: '/reminders', tag: '1' });
  sent.length = 0;
  await pushToUser(bikash, { title: 'Asha' }, service);
  assert.deepEqual(sent.map(([endpoint]) => endpoint), [at('phone').endpoint]);

  await savePushDevice(chandra, at('phone'));
  assert.equal(await pushToUser(bikash, { title: 'Asha' }, service), 0, 'the phone is Chandra\'s now');
  await removePushDevice(bikash, at('phone').endpoint);
  assert.equal(await pushToUser(chandra, { title: 'Asha' }, service), 1, 'nobody else can remove it');
});

test('over HTTP and Socket.IO: a planned reminder arrives live, and payment closes it', opts, async (t) => {
  const { asha, bikash, chandra, outsider, groupId, send } = await trip();
  process.env.JWT_SECRET ||= 'reminder-test-secret';
  const app = express();
  app.use(express.json());
  app.get('/api/reminders/run', runJob);
  app.use('/api/reminders', protectStrict, reminderRoutes);
  app.use('/api/groups', protectStrict, groupRoutes);
  app.use(errorHandler);
  const server = createServer(app);
  const io = initSocket(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const token = (id) => jwt.sign({ id }, process.env.JWT_SECRET);
  const sockets = [];
  t.after(() => { sockets.forEach((socket) => socket.close()); delete process.env.CRON_SECRET; return io.close(); });
  const call = async (user, method, path, body) => {
    const response = await fetch(`${url}/api${path}`, { method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${token(user)}` } : {}) }, body: body && JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  const listen = async (user) => {
    const socket = connect(url, { auth: { token: token(user) }, transports: ['websocket'] });
    sockets.push(socket);
    await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
    return socket;
  };
  const [his, hers] = [await listen(bikash), await listen(chandra)];
  let leaked = false;
  hers.on('reminder:new', () => { leaked = true; });

  assert.equal((await call(null, 'GET', '/reminders')).status, 401);
  assert.equal((await call(asha, 'POST', '/reminders', { groupId, personId: bikash })).status, 400);
  assert.equal((await call(outsider, 'GET', `/reminders/groups/${groupId}`)).status, 404);
  assert.equal((await call(outsider, 'POST', '/reminders', { groupId, personId: bikash, quick: true })).status, 404);

  const arrived = new Promise((resolve) => { his.once('reminder:new', resolve); });
  const sent = await call(asha, 'POST', '/reminders', { groupId, personId: bikash, message: 'Hi {name}! <b>NPR {amount}</b>' });
  assert.equal(sent.status, 201);
  assert.equal((await arrived).message, 'Hi Bikash! <b>NPR 300</b>');
  assert.equal(leaked, false);
  const { id } = sent.body.data;
  assert.equal((await call(asha, 'POST', '/reminders', { groupId, personId: bikash, quick: true })).status, 429);
  assert.equal((await call(chandra, 'POST', `/reminders/${id}/snooze`, { minutes: 60 })).status, 404);
  assert.equal((await call(bikash, 'PUT', `/reminders/${id}/reaction`, { reaction: '💩' })).status, 400);
  assert.equal((await call(bikash, 'PUT', `/reminders/${id}/reaction`, { reaction: '😂' })).body.data.reaction, '😂');
  assert.equal((await call(bikash, 'GET', '/reminders/unseen')).body.data.count, 1);
  assert.equal((await call(bikash, 'POST', '/reminders/read', { ids: [id] })).status, 200);
  assert.deepEqual((await call(chandra, 'GET', `/reminders?box=received&groupId=${groupId}`)).body.data, []);

  const device = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: pushKeys().publicKey, auth: Buffer.alloc(16).toString('base64url') };
  assert.equal((await call(bikash, 'GET', '/reminders/push')).body.data.key, device.p256dh);
  assert.equal((await call(bikash, 'POST', '/reminders/push', { ...device, endpoint: 'https://169.254.169.254/latest' })).status, 400);
  assert.equal((await call(bikash, 'POST', '/reminders/push', { ...device, auth: 'short' })).status, 400);
  assert.equal((await call(bikash, 'POST', '/reminders/push', device)).status, 201);
  assert.equal((await call(bikash, 'POST', '/reminders/push/remove', { endpoint: device.endpoint })).status, 200);

  // The queue is worked through when the receiver looks, with no timer at all.
  const planned = await send({ personId: chandra, scheduledAt: later(HOUR) });
  await getPrisma().paymentReminder.update({ where: { id: planned.id }, data: { scheduledAt: new Date(Date.now() - 1000) } });
  assert.equal((await call(chandra, 'GET', '/reminders/unseen')).body.data.count, 1);

  assert.equal((await fetch(`${url}/api/reminders/run`)).status, 404);
  process.env.CRON_SECRET = 'cron-test';
  assert.equal((await fetch(`${url}/api/reminders/run`)).status, 401);
  assert.equal((await fetch(`${url}/api/reminders/run`, { headers: { Authorization: 'Bearer cron-test' } })).status, 200);

  const closed = new Promise((resolve) => { hers.once('reminder:updated', resolve); });
  assert.equal((await call(asha, 'POST', `/groups/${groupId}/payments`, { from: chandra, to: asha, amount: 300 })).status, 201);
  assert.equal((await closed).id, planned.id);
  assert.equal((await call(chandra, 'GET', '/reminders/unseen')).body.data.count, 0);
});
