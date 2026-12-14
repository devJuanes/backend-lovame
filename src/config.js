import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function need(name) {
  const v = (process.env[name] ?? '').trim();
  if (!v) {
    console.error(`[config] Falta ${name} en .env`);
    process.exit(1);
  }
  return v;
}

function serviceAccount() {
  const file = resolve(root, need('FIREBASE_SERVICE_ACCOUNT_FILE'));
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    console.error(`[config] No se pudo leer la cuenta de servicio de Firebase (${file}): ${e.message}`);
    process.exit(1);
  }
}

export const config = {
  port: Number(process.env.PORT || 47832),
  host: process.env.HOST || '127.0.0.1',
  secret: need('PUSH_SECRET'),
  supabaseUrl: need('SUPABASE_URL'),
  supabaseKey: need('SUPABASE_SERVICE_KEY'),
  firebase: serviceAccount(),
};
