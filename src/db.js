import { createClient } from '@supabase/supabase-js';
import { config } from './config.js';

/** Cliente con la clave de servidor (salta RLS: solo vive aquí). */
export const db = createClient(config.supabaseUrl, config.supabaseKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const cache = new Map(); // id → { at, row }

/** Perfil (nombre, pareja, apodo). Se guarda 60 s para no consultar en cada mensaje. */
export async function profile(id) {
  if (!id) return null;
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < 60_000) return hit.row;
  const { data, error } = await db
    .from('profiles')
    .select('id, name, partner_id, partner_nickname')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  cache.set(id, { at: Date.now(), row: data });
  return data;
}

export async function tokensOf(userId) {
  const { data, error } = await db.from('push_tokens').select('token').eq('user_id', userId);
  if (error) throw error;
  return (data ?? []).map((r) => r.token);
}

export async function dropTokens(tokens) {
  if (!tokens.length) return;
  await db.from('push_tokens').delete().in('token', tokens);
}

export async function messageById(id) {
  if (!id) return null;
  const { data } = await db.from('messages').select('id, kind, body, meta, deleted_at').eq('id', id).maybeSingle();
  return data;
}
