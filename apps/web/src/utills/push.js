/**
 * @fileoverview Notifications on this device that arrive when the app is closed.
 *               Asking for permission only ever follows a tap.
 * @module utills/push
 */
import api from "../config/config";

/** "yes" once someone turned it on here; permission alone does not say who for. */
const CHOICE = "baadfaad:push";
const chosen = () => { try { return localStorage.getItem(CHOICE) === "yes"; } catch { return false; } };
const remember = (yes) => { try { if (yes) localStorage.setItem(CHOICE, "yes"); else localStorage.removeItem(CHOICE); } catch { /* storage unavailable */ } };

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const worker = async () => (supported() ? (await navigator.serviceWorker.getRegistration()) || null : null);

const toBytes = (key) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (letter) => letter.charCodeAt(0));
const sameKey = (buffer, bytes) => Boolean(buffer) && buffer.byteLength === bytes.length && new Uint8Array(buffer).every((byte, i) => byte === bytes[i]);

/** @returns {Promise<"unsupported"|"blocked"|"on"|"off">} */
export async function pushState() {
  const registration = await worker();
  if (!registration) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return chosen() && Notification.permission === "granted" && await registration.pushManager.getSubscription() ? "on" : "off";
}

async function signUp() {
  const registration = await worker();
  const { data } = await api.get("/reminders/push");
  const key = toBytes(data.data.key);
  let subscription = await registration.pushManager.getSubscription();
  // Made for an older key of the server: it would be refused.
  if (subscription && !sameKey(subscription.options.applicationServerKey, key)) { await subscription.unsubscribe(); subscription = null; }
  subscription ||= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { endpoint, keys } = subscription.toJSON();
  await api.post("/reminders/push", { endpoint, p256dh: keys.p256dh, auth: keys.auth });
}

/** Ask for permission and turn it on. Resolves to the new state. */
export async function turnOnPush() {
  if (await Notification.requestPermission() !== "granted") return pushState();
  await signUp();
  remember(true);
  return "on";
}

export async function turnOffPush() {
  remember(false);
  const subscription = await (await worker())?.pushManager.getSubscription();
  if (!subscription) return;
  await api.post("/reminders/push/remove", { endpoint: subscription.endpoint }).catch(() => {});
  await subscription.unsubscribe();
}

/** Once per visit: browsers and the server may have forgotten each other since. */
let kept = null;
export async function keepPush(userId) {
  if (!userId || kept === userId || !chosen() || !supported() || Notification.permission !== "granted") return;
  kept = userId;
  try { if (await worker()) await signUp(); } catch { kept = null; }
}

/** On signing out: this device must not show the last person's reminders. */
export async function leavePush() {
  remember(false);
  try { await (await (await worker())?.pushManager.getSubscription())?.unsubscribe(); } catch { /* the server forgets it once it is refused */ }
}
