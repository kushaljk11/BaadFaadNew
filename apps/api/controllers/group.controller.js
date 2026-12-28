import { randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import { getIO, broadcastSplitEvent } from '../config/socket.js';
import {
  addGroupMember,
  createGroupRecord,
  findGroupIdForSplit,
  findGroupForUser,
  listGroupsForUser,
  recalculateGroupSplit,
  deleteOwnedGroup,
  removeGroupMember,
  updateOwnedGroup,
} from '../repositories/group.repository.js';
import { settleReminders } from '../services/reminder.service.js';
import { paginationFrom, paginationMeta } from '../utils/pagination.js';
import { createInvitationToken } from '../utils/invitation.js';
import { getPrisma } from '../config/prisma.js';
import { createGroupInvitation } from '../repositories/group.repository.js';

import { webBaseUrl } from '../utils/publicUrl.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COVERS = [
  'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=400&h=200&fit=crop',
  'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=400&h=200&fit=crop',
  'https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=400&h=200&fit=crop',
];

const error = (res, status, message) => res.status(status).json({ success: false, message });
const validUuid = (value) => UUID.test(String(value ?? ''));
const emit = (room, event, payload) => {
  try { getIO().to(String(room)).emit(event, payload); } catch { /* socket is non-critical */ }
};

const groupInviteExpiry = () => new Date(Date.now() + Math.min(365, Math.max(1, Number(process.env.GROUP_INVITE_DURATION_DAYS) || 30)) * 86400000);

/** A fresh link for the owner: earlier ones expire, but a flat or a trip goes on. */
export const createInvite = async (req, res, next) => {
  try {
    const { token, tokenHash } = createInvitationToken();
    const created = await createGroupInvitation({ groupId: req.params.groupId, ownerId: req.user.id, tokenHash, expiresAt: groupInviteExpiry() });
    return created ? res.status(201).json({ success: true, token }) : error(res, 404, 'Group not found');
  } catch (cause) { return next(cause); }
};

export const createGroup = async (req, res) => {
  try {
    const createdBy = req.user.id;
    const name = String(req.body?.name ?? '').trim().slice(0, 100);
    if (!name) return error(res, 400, 'Group name is required');
    const memberIds = Array.isArray(req.body?.members) ? req.body.members : [];
    if (memberIds.some((id) => !validUuid(id))) return error(res, 400, 'Invalid member userId');
    const splitId = req.body?.splitId || null;
    const sessionId = req.body?.sessionId || null;
    if ((splitId && !validUuid(splitId)) || (sessionId && !validUuid(sessionId))) return error(res, 400, 'Invalid splitId or sessionId');
    // A group may only be attached to a split/session the caller owns; otherwise
    // joining the group would grant access to (and recalculate) someone else's split.
    if (splitId || sessionId) {
      const prisma = getPrisma();
      if (splitId) {
        const owned = await prisma.split.findFirst({ where: { id: splitId, createdBy }, select: { id: true } });
        if (!owned) return error(res, 403, 'You can only create a group for a split you own');
      }
      if (sessionId) {
        const session = await prisma.session.findUnique({ where: { id: sessionId }, select: { splitId: true, split: { select: { createdBy: true } } } });
        if (!session || session.split?.createdBy !== createdBy || (splitId && session.splitId !== splitId)) {
          return error(res, 403, 'You can only link a session you own');
        }
      }
    }
    // Creating a live session already made a group for this split: complete that one.
    const id = (splitId && await findGroupIdForSplit(splitId, createdBy)) || randomUUID();
    const invitation = createInvitationToken();
    const joinUrl = `${webBaseUrl()}/group/join?groupId=${id}&splitId=${splitId || ''}&invite=${invitation.token}`;
    const qrCode = await QRCode.toDataURL(joinUrl, { errorCorrectionLevel: 'M', type: 'image/png', margin: 1, width: 300 });
    const group = await createGroupRecord({
      id,
      name,
      description: String(req.body?.description ?? '').trim().slice(0, 500),
      createdBy,
      memberIds,
      defaultCurrency: String(req.body?.defaultCurrency || 'NPR').toUpperCase().slice(0, 3),
      image: COVERS[Math.floor(Math.random() * COVERS.length)],
      splitId,
      sessionId,
      qrCode,
      invitation: {
        tokenHash: invitation.tokenHash,
        expiresAt: groupInviteExpiry(),
      },
    });
    return res.status(201).json({ success: true, message: 'Group created successfully with QR code', data: group, inviteUrl: joinUrl });
  } catch (cause) {
    console.error('Create group failed:', cause);
    return error(res, cause?.code === 'P2003' ? 400 : 500, cause?.code === 'P2003' ? 'A referenced user or split does not exist' : 'Internal server error');
  }
};

export const getGroups = async (req, res) => {
  try {
    const paging = paginationFrom(req.query);
    const result = await listGroupsForUser(req.user.id, { ...paging, withMeta: true });
    return res.json({ success: true, count: result.items.length, data: result.items, pagination: paginationMeta(result) });
  } catch (cause) {
    console.error('List groups failed:', cause);
    return error(res, 500, 'Internal server error');
  }
};

export const getGroupById = async (req, res) => {
  if (!validUuid(req.params.groupId)) return error(res, 400, 'Invalid groupId');
  const group = await findGroupForUser({ id: req.params.groupId, userId: req.user.id });
  return group ? res.json({ success: true, data: group }) : error(res, 404, 'Group not found');
};

export const getGroupBySplitId = async (req, res) => {
  if (!validUuid(req.params.splitId)) return error(res, 400, 'Invalid splitId');
  const group = await findGroupForUser({ splitId: req.params.splitId, userId: req.user.id });
  return group ? res.json({ success: true, data: group }) : error(res, 404, 'Group not found for this split');
};

export const updateGroup = async (req, res) => {
  if (!validUuid(req.params.groupId)) return error(res, 400, 'Invalid groupId');
  const data = {};
  if (req.body?.name !== undefined) data.name = String(req.body.name).trim().slice(0, 100);
  if (req.body?.description !== undefined) data.description = String(req.body.description).trim().slice(0, 500);
  if (req.body?.defaultCurrency !== undefined) data.defaultCurrency = String(req.body.defaultCurrency).toUpperCase().slice(0, 3);
  if (!Object.keys(data).length || ('name' in data && !data.name)) return error(res, 400, 'No valid fields provided for update');
  const group = await updateOwnedGroup({ id: req.params.groupId, ownerId: req.user.id, data });
  return group ? res.json({ success: true, message: 'Group updated successfully', data: group }) : error(res, 404, 'Group not found');
};

export const joinGroup = async (req, res) => {
  const { groupId } = req.params;
  if (!validUuid(groupId)) return error(res, 400, 'Invalid groupId');
  try {
    const result = await addGroupMember({ groupId, actorId: req.user.id, userId: req.user.id, inviteToken: req.body.inviteToken, requireInvitation: true });
    if (result.status === 'not-found') return error(res, 404, 'Group not found');
    if (result.status === 'invalid-invitation') return error(res, 403, 'Invitation is invalid, expired, or revoked');
    // A repeat join must not reallocate (and so reset) the split.
    if (result.status !== 'exists') {
      const splitId = await recalculateGroupSplit(groupId);
      emit(groupId, 'participant-joined', { participants: result.group.members, newParticipant: result.group.members.find((m) => m.id === req.user.id) });
      if (splitId) broadcastSplitEvent(splitId, 'split:updated', { splitId });
    }
    return res.json({ success: true, message: result.status === 'exists' ? 'Already a member of this group' : 'Joined group successfully', data: result.group });
  } catch (cause) {
    console.error('Join group failed:', cause);
    return error(res, cause?.code === 'P2003' ? 400 : 500, cause?.code === 'P2003' ? 'User does not exist' : 'Internal server error');
  }
};

export const addMember = async (req, res) => {
  const { groupId } = req.params;
  const userId = req.body?.userId;
  if (!validUuid(groupId) || !validUuid(userId)) return error(res, 400, 'Valid groupId and userId are required');
  const result = await addGroupMember({ groupId, actorId: req.user.id, userId, ownerOnly: true });
  if (result.status === 'not-found') return error(res, 404, 'Group not found');
  if (result.status === 'exists') return error(res, 409, 'User is already a member of this group');
  const addedSplitId = await recalculateGroupSplit(groupId);
  if (addedSplitId) broadcastSplitEvent(addedSplitId, 'split:updated', { splitId: addedSplitId });
  return res.json({ success: true, message: 'Member added successfully', data: result.group });
};

export const removeMember = async (req, res) => {
  const { groupId, userId } = req.params;
  if (!validUuid(groupId) || !validUuid(userId)) return error(res, 400, 'Invalid groupId or userId');
  const result = await removeGroupMember({ groupId, ownerId: req.user.id, userId });
  if (result.status === 'not-found') return error(res, 404, 'Group not found');
  if (result.status === 'owner') return error(res, 403, 'Cannot remove group creator');
  if (result.status === 'not-member') return error(res, 404, 'User is not a member of this group');
  const removedSplitId = await recalculateGroupSplit(groupId);
  if (removedSplitId) broadcastSplitEvent(removedSplitId, 'split:updated', { splitId: removedSplitId });
  return res.json({ success: true, message: 'Member removed successfully', data: result.group });
};

export const deleteGroup = async (req, res, next) => {
  try {
    const { groupId } = req.params;
    const splitIds = await deleteOwnedGroup({ id: groupId, ownerId: req.user.id });
    if (!splitIds) return error(res, 404, 'Group not found');
    // Friends who have it open find out now.
    emit(groupId, 'settlement:updated', { groupId });
    settleReminders(groupId);
    splitIds.forEach((splitId) => broadcastSplitEvent(splitId, 'split:updated', { splitId }));
    return res.json({ success: true, message: 'Group deleted' });
  } catch (cause) { return next(cause); }
};
