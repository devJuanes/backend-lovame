import admin from 'firebase-admin';
import { config } from './config.js';
import { tokensOf, dropTokens } from './db.js';

admin.initializeApp({ credential: admin.credential.cert(config.firebase) });
const messaging = admin.messaging();

const DEAD = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

/**
 * Manda el aviso a todos los teléfonos de esa persona.
 * Solo datos y prioridad alta: así Android despierta la app aunque esté cerrada
 * y ella arma la notificación (agrupada, con "Responder", vibración propia…).
 */
export async function sendTo(userId, data, { ttlSeconds = 60 * 60 * 24 * 7 } = {}) {
  const tokens = await tokensOf(userId);
  if (!tokens.length) return { sent: 0, tokens: 0 };
  // FCM exige que todos los valores sean texto.
  const clean = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v == null ? '' : String(v)]));
  const res = await messaging.sendEachForMulticast({
    tokens,
    data: clean,
    android: { priority: 'high', ttl: ttlSeconds * 1000 },
    apns: { headers: { 'apns-priority': '10' }, payload: { aps: { 'content-available': 1 } } },
  });
  const dead = [];
  res.responses.forEach((r, i) => {
    if (r.success) return;
    const code = r.error?.code ?? '';
    console.warn(`[fcm] ${code} ${r.error?.message ?? ''}`);
    if (DEAD.has(code)) dead.push(tokens[i]);
  });
  if (dead.length) await dropTokens(dead);
  return { sent: res.successCount, tokens: tokens.length };
}
