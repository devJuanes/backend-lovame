import { profile, messageById } from './db.js';
import { sendTo } from './fcm.js';

// ------------------------------------------------------------------ Textos

const short = (s, n = 80) => (s.length > n ? s.slice(0, n).trimEnd() + '…' : s);

export function preview(m) {
  if (m.deleted_at) return '🚫 Se eliminó este mensaje';
  switch (m.kind) {
    case 'photo': return m.body ? `📷 ${m.body}` : '📷 Foto';
    case 'audio': {
      const s = Math.round((m.meta?.duration_ms ?? 0) / 1000);
      return `🎤 Nota de voz ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }
    case 'location': return '📍 Ubicación';
    case 'moment': return '💖 Compartió un momento';
    case 'buzz': return '😘 Te mandó un besito';
    case 'ping': return m.body || '💌';
    default: return m.body ?? '';
  }
}

const PINGS = {
  love: { type: 'love', body: () => 'Te está pensando 💖' },
  where: { type: 'where', body: () => '¿Dónde estás? 👀 Toca para contarle' },
  left_home: { type: 'left_home', body: (r) => `Salió de casa 🚶${r.place ? ` · ${r.place}` : ''}` },
  arrived_home: { type: 'arrived_home', body: () => 'Llegó a casa 🏠' },
};

/**
 * Quién recibe y con qué nombre ve a quien lo mandó
 * (el apodo que el que recibe le puso, o su nombre).
 */
async function route(fromId, toId) {
  const from = await profile(fromId);
  if (!from) return null;
  const to = await profile(toId ?? from.partner_id);
  if (!to || to.id === fromId) return null;
  const nick = (to.partner_nickname ?? '').trim();
  return { to: to.id, name: nick || (from.name ?? '').trim() || 'Tu pareja' };
}

// ------------------------------------------------------------------ Eventos

/** Lo que manda la base (disparadores): { table, op, record, old }. */
export async function handle({ table, op, record: r, old }) {
  if (!r) return 'sin datos';

  if (table === 'messages' && op === 'INSERT') {
    if (r.kind === 'system' || r.kind === 'ping') return 'omitido';
    const to = await route(r.sender_id);
    if (!to) return 'sin pareja';
    let body = preview(r);
    if (r.reply_to && r.kind === 'text') body = `↩️ ${body}`;
    const res = await sendTo(to.to, {
      type: r.kind === 'buzz' ? 'buzz' : 'message',
      kind: r.kind,
      title: to.name,
      body: short(body, 300),
      msg_id: r.id,
      couple_id: r.couple_id,
      media_path: r.kind === 'photo' ? r.media_path ?? '' : '',
    });
    return res;
  }

  if (table === 'messages' && op === 'UPDATE') {
    // ¿Quién reaccionó y con qué? (la clave que cambió)
    const now = r.reactions ?? {};
    const before = old?.reactions ?? {};
    const reactor = Object.keys(now).find((k) => now[k] !== before[k]);
    if (!reactor || reactor === r.sender_id) return 'omitido';
    const to = await route(reactor, r.sender_id);
    if (!to) return 'sin pareja';
    return sendTo(to.to, {
      type: 'reaction',
      kind: r.kind,
      title: to.name,
      body: `Reaccionó ${now[reactor]} a: “${short(preview(r), 60)}”`,
      msg_id: r.id,
      couple_id: r.couple_id,
    });
  }

  if (table === 'pings') {
    const p = PINGS[r.kind];
    if (!p) return 'tipo desconocido';
    const to = await route(r.from_id);
    if (!to) return 'sin pareja';
    return sendTo(to.to, {
      type: p.type,
      title: to.name,
      body: p.body(r),
      couple_id: r.couple_id,
      lat: r.lat ?? '',
      lng: r.lng ?? '',
    }, { ttlSeconds: r.kind === 'where' ? 60 * 60 * 6 : 60 * 60 * 24 * 3 });
  }

  if (table === 'moments') {
    const to = await route(r.author_id);
    if (!to) return 'sin pareja';
    const together = r.kind === 'together';
    const cap = (r.caption ?? '').trim();
    return sendTo(to.to, {
      type: 'moment',
      title: to.name,
      body: together
        ? `¡Están juntos! 💑 Se guardó el momento${r.place ? ` en ${r.place}` : ''}`
        : cap ? `Compartió un momento 💞: ${short(cap)}` : 'Compartió un momento 💞',
      couple_id: r.couple_id,
      media_path: r.photo_path ?? '',
    });
  }

  return 'ignorado';
}

/** Prueba manual: le manda un aviso a una persona. */
export async function test(userId) {
  return sendTo(userId, { type: 'love', title: 'LoveMe', body: 'Prueba de notificación 💖' });
}

export { messageById };
