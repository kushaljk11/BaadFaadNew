import { getPrisma } from '../config/prisma.js';

const dto = (row) => row && { method: row.method, accountName: row.accountName, accountId: row.accountId, qrText: row.qrText };

export const getPaymentProfile = async (userId) => dto(await getPrisma().paymentProfile.findUnique({ where: { userId } }));

export const savePaymentProfile = async (userId, data) =>
  dto(await getPrisma().paymentProfile.upsert({ where: { userId }, create: { userId, ...data }, update: data }));

export const deletePaymentProfile = (userId) => getPrisma().paymentProfile.deleteMany({ where: { userId } });
