import { randomUUID } from 'node:crypto';
import { getPrisma } from '../config/prisma.js';
import { consumeInvitation } from '../utils/invitation.js';
import { syncSplitMembers } from './split.repository.js';
import { logActivity } from './activity.repository.js';

const userDto = (user) => user && ({
  _id: user.id, id: user.id, name: user.name, fullName: user.name,
  email: user.email, image: user.image, avatarUrl: user.image,
});

export function toGroupDto(group) {
  if (!group) return null;
  const activeMemberships = (group.relationalMembers || []).filter((member) => !member.removedAt);
  return {
    _id: group.id,
    id: group.id,
    name: group.name,
    description: group.description,
    members: activeMemberships.map((member) => userDto(member.user)),
    createdBy: userDto(group.owner) || group.createdBy,
    image: group.image,
    splitId: group.splitId,
    sessionId: group.sessionId,
    qrCode: group.qrCode,
    defaultCurrency: group.defaultCurrency,
    isActive: group.isActive,
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
  };
}

const includeMembers = {
  relationalMembers: {
    where: { removedAt: null },
    include: { user: true },
    orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
  },
};

async function withOwner(prisma, group) {
  if (!group) return null;
  const owner = await prisma.user.findUnique({ where: { id: group.createdBy } });
  return { ...group, owner };
}

/** The group a live session already created for this split, if any. */
export async function findGroupIdForSplit(splitId, ownerId) {
  const group = await getPrisma().group.findFirst({ where: { splitId, createdBy: ownerId }, orderBy: { createdAt: 'asc' }, select: { id: true } });
  return group?.id || null;
}

/** Creates the group, or completes the existing one when `id` already exists. */
export async function createGroupRecord({ id = randomUUID(), name, description, createdBy, memberIds, defaultCurrency, image, splitId, sessionId, qrCode, invitation }) {
  const prisma = getPrisma();
  const uniqueMembers = [...new Set([createdBy, ...memberIds])];
  const group = await prisma.$transaction(async (tx) => {
    const existing = await tx.group.findUnique({ where: { id } });
    const fields = {
      name, description, defaultCurrency, image, qrCode, isActive: true,
      splitId: splitId || null, sessionId: sessionId || existing?.sessionId || null,
      members: [...new Set([...(existing?.members || []), ...uniqueMembers])],
    };
    if (existing) await tx.group.update({ where: { id }, data: fields });
    else await tx.group.create({ data: { id, createdBy, ...fields } });
    if (splitId) await tx.split.updateMany({ where: { id: splitId, createdBy }, data: { groupId: id } });
    for (const userId of uniqueMembers) {
      await tx.groupMember.upsert({
        where: { groupId_userId: { groupId: id, userId } },
        create: { groupId: id, userId, role: userId === createdBy ? 'OWNER' : 'MEMBER' },
        update: { removedAt: null },
      });
    }
    const created = await tx.group.findUnique({ where: { id }, include: includeMembers });
    if (invitation) await tx.invitation.create({ data: {
      type: 'GROUP', tokenHash: invitation.tokenHash, createdById: createdBy,
      groupId: id, expiresAt: invitation.expiresAt, maxUses: invitation.maxUses || 0,
    } });
    return created;
  });
  return toGroupDto(await withOwner(prisma, group));
}

export async function createGroupInvitation({ groupId, ownerId, tokenHash, expiresAt }) {
  const prisma = getPrisma();
  const group = await prisma.group.findFirst({ where: { id: groupId, createdBy: ownerId, isActive: true }, select: { id: true } });
  if (!group) return false;
  await prisma.invitation.create({ data: { type: 'GROUP', tokenHash, createdById: ownerId, groupId, expiresAt, maxUses: 0 } });
  return true;
}

export async function listGroupsForUser(userId, options = {}) {
  const prisma = getPrisma();
  const page = options.page || 1;
  const limit = options.limit || 20;
  const where = { isActive: true, OR: [{ createdBy: userId }, { relationalMembers: { some: { userId, removedAt: null } } }] };
  const [groups, total] = await prisma.$transaction([prisma.group.findMany({
    where,
    include: includeMembers,
    orderBy: { createdAt: 'desc' },
    skip: (page - 1) * limit,
    take: limit,
  }), prisma.group.count({ where })]);
  const owners = await prisma.user.findMany({ where: { id: { in: [...new Set(groups.map((g) => g.createdBy))] } } });
  const ownerMap = new Map(owners.map((owner) => [owner.id, owner]));
  const items = groups.map((group) => toGroupDto({ ...group, owner: ownerMap.get(group.createdBy) }));
  return options.withMeta ? { items, total, page, limit } : items;
}

export async function findGroupForUser({ id, userId, splitId }) {
  const prisma = getPrisma();
  const group = await prisma.group.findFirst({
    where: {
      ...(id ? { id } : { splitId }),
      isActive: true,
      OR: [{ createdBy: userId }, { relationalMembers: { some: { userId, removedAt: null } } }],
    },
    include: includeMembers,
  });
  return toGroupDto(await withOwner(prisma, group));
}

export async function updateOwnedGroup({ id, ownerId, data }) {
  const prisma = getPrisma();
  const updated = await prisma.group.updateMany({ where: { id, createdBy: ownerId, isActive: true }, data });
  return updated.count ? findGroupForUser({ id, userId: ownerId }) : null;
}

/**
 * The host deletes a group. It disappears for everyone, with its bills, but the
 * rows stay so that a mistake can be undone in the database. Everything that
 * shows or changes a group or its bills looks for `isActive`.
 * Returns the ids of its bills, or null when this person may not delete it.
 */
export async function deleteOwnedGroup({ id, ownerId }) {
  return getPrisma().$transaction(async (tx) => {
    const deleted = await tx.group.updateMany({ where: { id, createdBy: ownerId, isActive: true }, data: { isActive: false } });
    if (!deleted.count) return null;
    await logActivity(tx, { groupId: id, actorId: ownerId, type: 'group_deleted' });
    return (await tx.split.findMany({ where: { groupId: id }, select: { id: true } })).map((row) => row.id);
  });
}

export async function addGroupMember({ groupId, actorId, userId, ownerOnly = false, inviteToken, requireInvitation = false }) {
  const prisma = getPrisma();
  const result = await prisma.$transaction(async (tx) => {
    const group = await tx.group.findFirst({
      where: { id: groupId, isActive: true, ...(ownerOnly ? { createdBy: actorId } : {}) },
      include: includeMembers,
    });
    if (!group) return { status: 'not-found' };
    if (requireInvitation && !await consumeInvitation(tx, { token: inviteToken, type: 'GROUP', groupId })) return { status: 'invalid-invitation' };
    const existing = group.relationalMembers.find((member) => member.userId === userId && !member.removedAt);
    if (!existing) {
      await tx.groupMember.upsert({
        where: { groupId_userId: { groupId, userId } },
        create: { groupId, userId, role: 'MEMBER' },
        update: { removedAt: null },
      });
      await tx.group.update({ where: { id: groupId }, data: { members: [...new Set([...group.members, userId])] } });
      await logActivity(tx, { groupId, actorId: userId, type: 'joined' });
    }
    return { status: existing ? 'exists' : 'added' };
  });
  if (result.status === 'not-found') return result;
  return { ...result, group: await findGroupForUser({ id: groupId, userId: actorId }) };
}

export async function removeGroupMember({ groupId, ownerId, userId }) {
  const prisma = getPrisma();
  const status = await prisma.$transaction(async (tx) => {
    const group = await tx.group.findFirst({ where: { id: groupId, createdBy: ownerId, isActive: true } });
    if (!group) return 'not-found';
    if (userId === group.createdBy) return 'owner';
    const member = await tx.groupMember.findUnique({ where: { groupId_userId: { groupId, userId } } });
    if (!member || member.removedAt) return 'not-member';
    await tx.groupMember.update({ where: { groupId_userId: { groupId, userId } }, data: { removedAt: new Date() } });
    await tx.group.update({ where: { id: groupId }, data: { members: group.members.filter((id) => id !== userId) } });
    // They may also be in the split's live session; leaving means leaving both.
    if (group.splitId) await tx.sessionParticipant.updateMany({ where: { userId, leftAt: null, session: { splitId: group.splitId } }, data: { leftAt: new Date() } });
    const person = await tx.user.findUnique({ where: { id: userId }, select: { name: true } });
    await logActivity(tx, { groupId, actorId: ownerId, type: 'removed', data: { name: person?.name || '' } });
    return 'removed';
  });
  return { status, group: status === 'removed' ? await findGroupForUser({ id: groupId, userId: ownerId }) : null };
}

/** Re-share the group's split after its membership changed. Returns the split id if it changed. */
export async function recalculateGroupSplit(groupId) {
  const group = await getPrisma().group.findUnique({ where: { id: groupId }, select: { splitId: true } });
  if (!group?.splitId) return null;
  return (await syncSplitMembers(group.splitId)) ? group.splitId : null;
}
