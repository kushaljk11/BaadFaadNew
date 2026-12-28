/**
 * @file services/push.service.js
 * @description Notifications that arrive when the app is closed (Web Push). Each
 * one is a single HTTPS request, so it also works where no process keeps running.
 */
import { createECDH, hkdfSync } from 'node:crypto';
import * as webpush from 'web-push';
import { getPrisma } from '../config/prisma.js';
import { AppError } from '../utils/errors.js';
import { webBaseUrl } from '../utils/publicUrl.js';

const DEVICES_PER_PERSON = 10;
/** The server posts to the address a browser gives it, so only real push services are accepted. */
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;

export function isPushEndpoint(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && !url.username && PUSH_HOSTS.test(url.hostname);
  } catch { return false; }
}

let keys = null;
/**
 * The key pair browsers know this server by. It is worked out from JWT_SECRET, so
 * there is nothing extra to set up and every instance has the same pair. When the
 * secret changes, browsers sign up again the next time the app is opened.
 */
export function pushKeys() {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new AppError(503, 'Notifications are not available right now', 'PUSH_OFF');
  if (keys?.secret === secret) return keys;
  const pair = createECDH('prime256v1');
  pair.setPrivateKey(Buffer.from(hkdfSync('sha256', secret, 'baadfaad', 'web-push-vapid-v1', 32)));
  // Leading zeros are part of a key, but are left out of a short number.
  const privateKey = pair.getPrivateKey('hex').padStart(64, '0');
  keys = { secret, publicKey: pair.getPublicKey('base64url'), privateKey: Buffer.from(privateKey, 'hex').toString('base64url') };
  return keys;
}

/** A browser belongs to whoever is signed in on it now. */
export async function savePushDevice(userId, { endpoint, p256dh, auth }) {
  const prisma = getPrisma();
  await prisma.pushDevice.upsert({ where: { endpoint }, create: { userId, endpoint, p256dh, auth }, update: { userId, p256dh, auth } });
  const old = await prisma.pushDevice.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, skip: DEVICES_PER_PERSON, select: { id: true } });
  if (old.length) await prisma.pushDevice.deleteMany({ where: { id: { in: old.map((row) => row.id) } } });
}

export const removePushDevice = (userId, endpoint) => getPrisma().pushDevice.deleteMany({ where: { userId, endpoint } });

/** @returns {Promise<number>} how many devices accepted it */
export async function pushToUser(userId, { title, body, url, tag }, send = webpush.sendNotification) {
  const devices = await getPrisma().pushDevice.findMany({ where: { userId } });
  if (!devices.length) return 0;
  const { publicKey, privateKey } = pushKeys();
  const site = webBaseUrl();
  const options = {
    vapidDetails: { subject: site.startsWith('https:') ? site : 'https://baadfaad.vercel.app', publicKey, privateKey },
    TTL: 24 * 60 * 60, urgency: 'high', timeout: 10_000,
  };
  const payload = JSON.stringify({ title, body, url, tag });
  const results = await Promise.allSettled(devices.map((device) => send({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, payload, options)));
  const gone = devices.filter((_, i) => [403, 404, 410].includes(results[i].reason?.statusCode));
  if (gone.length) await getPrisma().pushDevice.deleteMany({ where: { id: { in: gone.map((device) => device.id) } } });
  const other = results.find((row, i) => row.status === 'rejected' && !gone.includes(devices[i]));
  if (other) console.warn('A push notification was not accepted:', other.reason?.statusCode || other.reason?.message);
  return results.filter((row) => row.status === 'fulfilled').length;
}
