import { getPrisma } from '../config/prisma.js';

/**
 * Write one line of a group's history. Call it inside the transaction that makes
 * the change, so the history can never say something that did not happen.
 */
export async function logActivity(tx, { groupId = null, splitId = null, actorId = null, type, data = {} }) {
  const actor = actorId ? await tx.user.findUnique({ where: { id: actorId }, select: { name: true } }) : null;
  await tx.activity.create({ data: { groupId, splitId, actorId: actor ? actorId : null, actorName: actor?.name || '', type, data } });
}

export async function listGroupActivity(groupId, { page = 1, limit = 20 } = {}) {
  const prisma = getPrisma();
  // Things done to a bill before its group existed are found through the bill.
  const where = { OR: [{ groupId }, { groupId: null, split: { groupId } }] };
  const [items, total] = await prisma.$transaction([
    prisma.activity.findMany({
      where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit,
      select: { id: true, splitId: true, actorId: true, actorName: true, type: true, data: true, createdAt: true },
    }),
    prisma.activity.count({ where }),
  ]);
  return { items, total, page, limit };
}
