/**
 * @fileoverview Group Management Routes
 * @description Express router for persistent expense-sharing group CRUD operations.
 *              Groups allow users to organize recurring bill-splitting circles.
 *
 * Routes:
 *  POST   /                          - Create a new group
 *  GET    /                          - List all groups
 *  GET    /:groupId                  - Get group by ID
 *  PATCH  /:groupId                  - Update group details
 *  POST   /:groupId/join             - Join a group via QR code / invite link
 *  POST   /:groupId/members          - Add a member to a group
 *  DELETE /:groupId/members/:userId  - Remove a member from a group
 *  DELETE /:groupId                  - Delete a group (host only)
 *  GET    /:groupId/draws            - Lucky payer history
 *  POST   /:groupId/draws            - Shuffle a bill or pick a lucky payer (saves no bill)
 *  POST   /:groupId/draws/:id/confirm - Save a draw as a bill
 *  POST   /:groupId/draws/:id/cancel  - Put a draw aside
 *
 * @module routes/group.routes
 */
import express from 'express';
import {
  addMember,
  createInvite,
  createGroup,
  deleteGroup,
  getGroupById,
  getGroupBySplitId,
  getGroups,
  joinGroup,
  removeMember,
  updateGroup,
} from '../controllers/group.controller.js';
import {
  answerClaim, claimPayment, claimsToAnswer, createBill, dropDraw, groupActivity, groupBalance, luckyDraws, makeDraw, recordPayment, saveDraw, stopRecurring,
} from '../controllers/groupMoney.controller.js';
import { protectStrict, requireOAuthUser } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { addMemberBody, groupCreateBody, groupIdParams, groupMemberParams, groupUpdateBody, groupBillBody, groupClaimBody, groupClaimParams, groupDrawBody, groupItemParams, groupPaymentBody, invitationJoinBody, paginationQuery, splitIdParams } from '../validation/schemas.js';

const router = express.Router();

router.post('/', protectStrict, requireOAuthUser, validate({ body: groupCreateBody }), createGroup);
router.get('/', validate({ query: paginationQuery }), getGroups);
router.get('/by-split/:splitId', validate({ params: splitIdParams }), getGroupBySplitId);
router.get('/claims', claimsToAnswer);
router.get('/:groupId', validate({ params: groupIdParams }), getGroupById);
router.patch('/:groupId', validate({ params: groupIdParams, body: groupUpdateBody }), updateGroup);
router.post('/:groupId/join', protectStrict, validate({ params: groupIdParams, body: invitationJoinBody }), joinGroup);
router.post('/:groupId/members', validate({ params: groupIdParams, body: addMemberBody }), addMember);
router.delete('/:groupId/members/:userId', validate({ params: groupMemberParams }), removeMember);
router.delete('/:groupId', validate({ params: groupIdParams }), deleteGroup);

router.post('/:groupId/invite', validate({ params: groupIdParams }), createInvite);
router.get('/:groupId/balance', validate({ params: groupIdParams }), groupBalance);
router.get('/:groupId/activity', validate({ params: groupIdParams, query: paginationQuery }), groupActivity);
router.post('/:groupId/bills', validate({ params: groupIdParams, body: groupBillBody }), createBill);
router.get('/:groupId/draws', validate({ params: groupIdParams, query: paginationQuery }), luckyDraws);
router.post('/:groupId/draws', validate({ params: groupIdParams, body: groupDrawBody }), makeDraw);
router.post('/:groupId/draws/:id/confirm', validate({ params: groupItemParams }), saveDraw);
router.post('/:groupId/draws/:id/cancel', validate({ params: groupItemParams }), dropDraw);
router.delete('/:groupId/recurring/:id', validate({ params: groupItemParams }), stopRecurring);
router.post('/:groupId/payments', validate({ params: groupIdParams, body: groupPaymentBody }), recordPayment);
router.post('/:groupId/claims', validate({ params: groupIdParams, body: groupClaimBody }), claimPayment);
router.post('/:groupId/claims/:id/:decision', validate({ params: groupClaimParams }), answerClaim);

export default router;
