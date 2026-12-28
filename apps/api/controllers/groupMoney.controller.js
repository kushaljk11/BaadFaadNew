/**
 * @file controllers/groupMoney.controller.js
 * @description Group balance, bills, repayments, claims and history. Repositories
 * throw AppError for anything the caller did wrong.
 */
import { broadcastSplitEvent, getIO } from '../config/socket.js';
import { AppError } from '../utils/errors.js';
import { listGroupActivity } from '../repositories/activity.repository.js';
import { findGroupForUser } from '../repositories/group.repository.js';
import {
  addGroupBill, createPaymentClaim, decidePaymentClaim, getGroupBalance, listClaimsToAnswer, recordGroupPayment, stopRecurringBill,
} from '../repositories/groupMoney.repository.js';
import { cancelDraw, confirmDraw, createDraw, listLuckyDraws } from '../repositories/draw.repository.js';
import { deletePaymentProfile, getPaymentProfile, savePaymentProfile } from '../repositories/paymentProfile.repository.js';
import { settleReminders } from '../services/reminder.service.js';
import { paginationFrom, paginationMeta } from '../utils/pagination.js';

/** Bad amounts are the caller's mistake; everything else goes to the error handler. */
const handle = (work) => async (req, res, next) => {
  try { await work(req, res); } catch (error) {
    next(error instanceof TypeError || error instanceof RangeError ? new AppError(400, error.message, 'INVALID_INPUT') : error);
  }
};
const tellGroup = (groupId, splitIds = []) => {
  try { getIO().to(String(groupId)).emit('settlement:updated', { groupId }); } catch { /* live updates are optional */ }
  settleReminders(groupId);
  splitIds.forEach((splitId) => broadcastSplitEvent(splitId, 'settlement:updated', { splitId }));
};

export const groupBalance = handle(async (req, res) => {
  res.json({ success: true, data: await getGroupBalance(req.params.groupId, req.user.id) });
});

export const groupActivity = handle(async (req, res) => {
  if (!await findGroupForUser({ id: req.params.groupId, userId: req.user.id })) throw new AppError(404, 'Group not found', 'GROUP_NOT_FOUND');
  const result = await listGroupActivity(req.params.groupId, paginationFrom(req.query));
  res.json({ success: true, data: result.items, pagination: paginationMeta(result) });
});

export const createBill = handle(async (req, res) => {
  const { groupId } = req.params;
  const split = await addGroupBill({ groupId, actorId: req.user.id, ...req.body });
  tellGroup(groupId);
  res.status(201).json({ success: true, split });
});

/** Make a random result. No bill yet: the caller looks at it first. */
export const makeDraw = handle(async (req, res) => {
  res.status(201).json({ success: true, data: await createDraw({ groupId: req.params.groupId, actorId: req.user.id, ...req.body }) });
});

export const saveDraw = handle(async (req, res) => {
  const { groupId, id } = req.params;
  const { split, created } = await confirmDraw({ groupId, id, actorId: req.user.id });
  if (created) tellGroup(groupId);
  res.status(created ? 201 : 200).json({ success: true, split });
});

export const dropDraw = handle(async (req, res) => {
  await cancelDraw({ groupId: req.params.groupId, id: req.params.id, actorId: req.user.id });
  res.json({ success: true });
});

export const luckyDraws = handle(async (req, res) => {
  const result = await listLuckyDraws({ groupId: req.params.groupId, userId: req.user.id, ...paginationFrom(req.query) });
  res.json({ success: true, data: result.items, fair: result.fair, pagination: paginationMeta(result) });
});

export const stopRecurring = handle(async (req, res) => {
  await stopRecurringBill({ groupId: req.params.groupId, id: req.params.id, actorId: req.user.id });
  tellGroup(req.params.groupId);
  res.json({ success: true });
});

export const recordPayment = handle(async (req, res) => {
  const { groupId } = req.params;
  tellGroup(groupId, await recordGroupPayment({ groupId, actorId: req.user.id, ...req.body }));
  res.status(201).json({ success: true });
});

export const claimPayment = handle(async (req, res) => {
  const { groupId } = req.params;
  const id = await createPaymentClaim({ groupId, actorId: req.user.id, ...req.body });
  tellGroup(groupId);
  res.status(201).json({ success: true, id });
});

export const answerClaim = handle(async (req, res) => {
  const { groupId, id, decision } = req.params;
  tellGroup(groupId, await decidePaymentClaim({ groupId, claimId: id, actorId: req.user.id, decision }));
  res.json({ success: true });
});

export const claimsToAnswer = handle(async (req, res) => {
  res.json({ success: true, data: await listClaimsToAnswer(req.user.id) });
});

export const readPaymentProfile = handle(async (req, res) => {
  res.json({ success: true, data: await getPaymentProfile(req.user.id) });
});
export const writePaymentProfile = handle(async (req, res) => {
  res.json({ success: true, data: await savePaymentProfile(req.user.id, req.body) });
});
export const removePaymentProfile = handle(async (req, res) => {
  await deletePaymentProfile(req.user.id);
  res.json({ success: true });
});
