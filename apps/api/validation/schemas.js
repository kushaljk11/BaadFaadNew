import { z } from 'zod';
import { isPushEndpoint } from '../services/push.service.js';
import { isTimeZone } from '../utils/reminderText.js';
import { PERSONALITIES } from '../utils/reminderTemplates.js';

export const uuid = z.uuid();
export const positiveMoney = z.coerce.number().finite().positive().max(100_000_000);
export const nonNegativeMoney = z.coerce.number().finite().nonnegative().max(100_000_000);
export const email = z.email().max(320).transform((value) => value.trim().toLowerCase());
const shortText = (max) => z.string().trim().min(1).max(max);
export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const idParams = z.object({ id: uuid });
export const participantIndexParams = z.object({ id: uuid, participantIndex: z.coerce.number().int().nonnegative().max(999) });
export const authLoginBody = z.object({ email, password: z.string().min(1).max(200) });
export const authContinueBody = z.object({ fullName: shortText(100) });
export const participantCreateBody = z.object({ name: shortText(100), email, isHost: z.boolean().optional() });
export const participantUpdateBody = z.object({ name: shortText(100).optional(), email: email.optional(), isHost: z.boolean().optional() }).refine((body) => Object.keys(body).length > 0, 'At least one field is required');

const receiptItem = z.object({ name: shortText(200), price: nonNegativeMoney, quantity: z.coerce.number().positive().max(100000).default(1) });
export const receiptCreateBody = z.object({ restaurant: z.string().trim().max(200).optional(), address: z.string().trim().max(500).optional(), items: z.array(receiptItem).min(1).max(500), totalAmount: nonNegativeMoney });

export const groupIdParams = z.object({ groupId: uuid });
export const splitIdParams = z.object({ splitId: uuid });
export const groupMemberParams = z.object({ groupId: uuid, userId: uuid });
export const groupCreateBody = z.object({ name: shortText(100), description: z.string().trim().max(500).optional(), members: z.array(uuid).max(100).optional(), defaultCurrency: z.string().trim().length(3).optional(), splitId: uuid.nullish(), sessionId: uuid.nullish() });
export const groupUpdateBody = z.object({ name: shortText(100).optional(), description: z.string().trim().max(500).optional(), defaultCurrency: z.string().trim().length(3).optional() }).refine((body) => Object.keys(body).length > 0, 'At least one field is required');
export const addMemberBody = z.object({ userId: uuid });
export const invitationJoinBody = z.object({ inviteToken: z.string().min(40).max(128).regex(/^[A-Za-z0-9_-]+$/) });

export const sessionCreateBody = z.object({ name: shortText(100), splitId: uuid });
export const sessionIdParams = z.object({ sessionId: uuid });
const optionalEmail = z.union([email, z.literal('')]);
export const guestBody = z.object({ name: shortText(100), email: optionalEmail.optional() });
export const splitPersonParams = z.object({ id: uuid, splitParticipantId: uuid });
export const splitPersonEmailBody = z.object({ email: optionalEmail });
export const guestParams = z.object({ sessionId: uuid, participantId: uuid });

const splitEntry = z.object({
  _id: uuid.optional(), id: uuid.optional(), user: z.union([uuid, z.object({ _id: uuid }).passthrough()]).optional(), participant: z.union([uuid, z.object({ _id: uuid }).passthrough()]).optional(),
  name: z.string().trim().max(100).optional(), email: z.union([email, z.literal('')]).optional(), amount: nonNegativeMoney.optional(), percentage: z.coerce.number().min(0).max(100).optional(),
  items: z.array(z.object({ receiptItemId: uuid.optional(), _id: uuid.optional(), itemName: z.string().max(200).optional(), name: z.string().max(200).optional(), itemPrice: nonNegativeMoney.optional(), price: nonNegativeMoney.optional(), totalPrice: nonNegativeMoney.optional(), amount: nonNegativeMoney.optional(), quantity: z.coerce.number().positive().max(100000).optional() })).max(500).optional(),
}).passthrough();
const contribution = z.object({ participantId: uuid, amount: nonNegativeMoney });
export const contributionsBody = z.object({ contributions: z.array(contribution).max(100) });
export const splitCreateBody = z.object({ contributions: z.array(contribution).max(100).optional(), receiptId: uuid.optional(), splitType: z.enum(['equal', 'percentage', 'custom', 'item_based']).optional(), participants: z.array(splitEntry).max(100).optional(), breakdown: z.array(splitEntry).max(100).optional(), name: z.string().trim().max(100).optional(), totalAmount: nonNegativeMoney.optional() });
export const splitUpdateBody = z.object({ receiptId: uuid.optional(), totalAmount: nonNegativeMoney.optional(), splitType: z.enum(['equal', 'percentage', 'custom', 'item_based']).optional(), breakdown: z.array(splitEntry).max(100).optional(), status: z.enum(['pending', 'calculated', 'finalized', 'cancelled']).optional(), notes: z.string().max(2000).optional(), sessionId: uuid.optional() });
export const participantPaymentBody = z.object({ amountPaid: nonNegativeMoney.optional(), paymentStatus: z.enum(['unpaid', 'partial', 'paid']).optional(), enforceHighestPayer: z.boolean().optional() }).refine((body) => body.amountPaid !== undefined || body.paymentStatus !== undefined, 'Payment amount or status is required');

const personName = shortText(100);
const payMethod = z.enum(['CASH', 'ESEWA', 'KHALTI', 'QR', 'BANK', 'MANUAL']).default('CASH');
const payNote = z.string().trim().max(200).default('');
export const groupBillBody = z.object({
  name: shortText(100), amount: nonNegativeMoney, payerId: uuid, repeat: z.enum(['NEVER', 'WEEKLY', 'MONTHLY']).default('NEVER'),
  people: z.array(z.object({ id: uuid.optional(), name: personName.optional(), amount: nonNegativeMoney.optional() }).refine((row) => row.id || row.name, 'A name is required')).min(1).max(100),
});
// Amounts for a draw must be whole paisa: rounding someone's limit would break it.
const exactMoney = positiveMoney.refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-4, 'Use at most two decimals');
const drawLimits = { min: exactMoney.optional(), max: exactMoney.optional() };
const luckyChoices = { mode: z.enum(['SHARE', 'TREAT']), excluded: z.array(uuid).max(100).default([]), fair: z.boolean().default(false) };
const drawFields = { name: shortText(100), amount: exactMoney, people: z.array(uuid).min(1).max(100) };
export const groupDrawBody = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('SHUFFLE'), ...drawFields, payerId: uuid, ...drawLimits }),
  z.object({ kind: z.literal('LUCKY'), ...drawFields, ...luckyChoices }),
]);
export const splitDrawBody = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('SHUFFLE'), ...drawLimits }),
  z.object({ kind: z.literal('LUCKY'), ...luckyChoices }),
]);
export const splitDrawParams = z.object({ id: uuid, drawId: uuid });
export const groupPaymentBody = z.object({ from: uuid, to: uuid, amount: positiveMoney, method: payMethod, note: payNote });
export const splitBillPaidBody = z.object({ method: payMethod });
export const groupClaimBody = z.object({ to: uuid, amount: positiveMoney, method: payMethod, note: payNote });
export const groupClaimParams = z.object({ groupId: uuid, id: uuid, decision: z.enum(['confirm', 'reject', 'cancel']) });
export const groupItemParams = z.object({ groupId: uuid, id: uuid });
export const paymentProfileBody = z.object({
  method: z.enum(['ESEWA', 'KHALTI', 'BANK']), accountName: z.string().trim().max(100).default(''),
  accountId: z.string().trim().max(60).default(''), qrText: z.string().trim().max(1500).default(''),
}).refine((body) => body.accountId || body.qrText, 'Add a number or a QR');

export const paymentInitiateBody = z.object({ amount: positiveMoney, productId: shortText(200), paymentGateway: z.enum(['esewa', 'khalti']), customerPhone: z.string().trim().max(30).optional(), productName: z.string().trim().max(200).optional(), splitId: uuid.optional() });
export const paymentStatusBody = z.object({ product_id: shortText(200), pidx: z.string().trim().max(300).nullish() });
export const nudgeSendBody = z.object({ splitParticipantId: uuid.optional(), groupId: uuid.optional(), personId: uuid.optional(), currency: z.string().trim().max(3).optional(), dueDate: z.string().trim().max(100).optional() })
  .refine((body) => body.splitParticipantId || (body.groupId && body.personId), 'Choose who to remind');
export const summaryBody = z.object({ splitId: uuid });
export const nudgeStatusBody = z.object({ status: z.enum(['pending', 'sent', 'failed', 'acknowledged']) });
export const mailBody = z.object({ subject: z.string().max(200).optional(), text: z.string().trim().min(1).max(10000) });
export const billBody = z.object({ image: z.string().max(8_000_000).regex(/^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=\s]+$/i, 'Invalid image data') });

const language = z.enum(['en', 'ne']).default('en');
// No amount here on purpose: what is owed always comes from the group's balance.
export const reminderBody = z.object({
  groupId: uuid, personId: uuid, expenseId: uuid.nullish(), language, quick: z.boolean().default(false),
  templateId: z.string().max(60).optional(), message: z.string().max(2000).optional(), scheduledAt: z.iso.datetime({ offset: true }).nullish(),
}).refine((body) => body.quick || body.templateId || body.message !== undefined, 'Choose or write a message');
export const reminderListQuery = paginationQuery.extend({ box: z.enum(['received', 'sent']).default('received'), groupId: uuid.optional() });
const minuteOfDay = z.number().int().min(0).max(1439).nullable();
export const reminderPreferenceBody = z.object({
  personality: z.enum(PERSONALITIES).optional(), defaultTemplateId: z.string().max(60).nullable().optional(),
  notificationsEnabled: z.boolean().optional(), acceptAutomatic: z.boolean().optional(), emailEnabled: z.boolean().optional(),
  minGapHours: z.union([z.literal(6), z.literal(24), z.literal(72), z.literal(168)]).optional(),
  quietStart: minuteOfDay.optional(), quietEnd: minuteOfDay.optional(), timeZone: z.string().max(64).refine(isTimeZone, 'Unknown time zone').optional(),
}).refine((body) => (body.quietStart == null) === (body.quietEnd == null), 'Quiet hours need a start and an end');
const pushEndpoint = z.string().max(1000).refine(isPushEndpoint, 'Unknown push service');
const pushSecret = (bytes) => z.string().max(200).refine((value) => /^[\w-]+$/.test(value) && Buffer.from(value, 'base64url').length === bytes, 'Not a valid key');
export const pushDeviceBody = z.object({ endpoint: pushEndpoint, p256dh: pushSecret(65), auth: pushSecret(16) });
export const pushRemoveBody = z.object({ endpoint: z.string().max(1000) });
export const reminderAutoBody = z.object({ everyDays: z.union([z.literal(1), z.literal(3), z.literal(7)]).nullable(), language });
export const reminderReadBody = z.object({ ids: z.array(uuid).min(1).max(100) });
export const reminderReactionBody = z.object({ reaction: z.enum(['😂', '👍', '🙏', '❤️']).nullable() });
export const reminderSnoozeBody = z.object({ minutes: z.number().int().min(15).max(7 * 24 * 60) });
