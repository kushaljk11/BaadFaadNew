/**
 * @file controllers/reminder.controller.js
 * @description Payment reminders. Repositories throw AppError for anything the
 * caller did wrong, and the error handler answers.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import {
  cancelReminder, countUnseen, createReminder, getReminderOverview, getReminderPreference, listReminders, markRead,
  reactToReminder, reminderDto, saveReminderPreference, setAutoReminder, snoozeReminder,
} from '../repositories/reminder.repository.js';
import { announceReminder, runDueReminders, tellSender } from '../services/reminder.service.js';
import { paginationFrom, paginationMeta } from '../utils/pagination.js';
import { REMINDER_TEMPLATES } from '../utils/reminderTemplates.js';

/** Bring this person's reminders up to date first. Reading still works when that fails. */
const catchUp = (userId) => runDueReminders({ userId }).catch((error) => console.error('Reminders could not be caught up:', error?.message || error));

export const options = async (req, res) => {
  res.json({ success: true, data: { templates: REMINDER_TEMPLATES, preferences: await getReminderPreference(req.user.id) } });
};

export const savePreferences = async (req, res) => {
  res.json({ success: true, data: await saveReminderPreference(req.user.id, req.body) });
};

export const unseen = async (req, res) => {
  await catchUp(req.user.id);
  res.json({ success: true, data: await countUnseen(req.user.id) });
};

export const list = async (req, res) => {
  await catchUp(req.user.id);
  const result = await listReminders({ userId: req.user.id, box: req.query.box, groupId: req.query.groupId, ...paginationFrom(req.query) });
  res.json({ success: true, data: result.items, pagination: paginationMeta(result) });
};

export const overview = async (req, res) => {
  await catchUp(req.user.id);
  res.json({ success: true, data: await getReminderOverview({ groupId: req.params.groupId, userId: req.user.id }) });
};

export const setAuto = async (req, res) => {
  await setAutoReminder({ groupId: req.params.groupId, userId: req.user.id, ...req.body });
  res.json({ success: true });
};

export const send = async (req, res) => {
  const row = await createReminder({ senderId: req.user.id, ...req.body });
  if (row.status === 'SENT') announceReminder(row);
  res.status(201).json({ success: true, data: reminderDto(row, req.user.id) });
};

export const read = async (req, res) => {
  (await markRead({ userId: req.user.id, ids: req.body.ids })).forEach((row) => tellSender(row.senderId, row.id));
  res.json({ success: true });
};

export const react = async (req, res) => {
  const row = await reactToReminder({ id: req.params.id, userId: req.user.id, reaction: req.body.reaction });
  tellSender(row.senderId, row.id);
  res.json({ success: true, data: reminderDto(row, req.user.id) });
};

export const snooze = async (req, res) => {
  const row = await snoozeReminder({ id: req.params.id, userId: req.user.id, minutes: req.body.minutes });
  res.json({ success: true, data: reminderDto(row, req.user.id) });
};

export const cancel = async (req, res) => {
  await cancelReminder({ id: req.params.id, userId: req.user.id });
  res.json({ success: true });
};

const digest = (value) => createHash('sha256').update(String(value)).digest();

/** For a cron service, which sends "Authorization: Bearer <CRON_SECRET>". Hidden until that is set. */
export const runJob = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) return res.status(404).json({ success: false, message: 'Not found' });
  if (!timingSafeEqual(digest(req.get('authorization')), digest(`Bearer ${secret}`))) return res.status(401).json({ success: false, message: 'Access denied' });
  return res.json({ success: true, shown: await runDueReminders() });
};
