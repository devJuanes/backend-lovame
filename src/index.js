import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { config } from './config.js';
import { handle, test } from './notify.js';

const started = Date.now();
const stats = { received: 0, sent: 0, errors: 0 };

function authorized(req) {
  const got = Buffer.from(String(req.headers['x-push-secret'] ?? ''));
  const want = Buffer.from(config.secret);
  return got.length === want.length && timingSafeEqual(got, want);
}

function reply(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > 256 * 1024) throw new Error('payload demasiado grande');
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      return reply(res, 200, { ok: true, uptime_s: Math.round((Date.now() - started) / 1000), ...stats });
    }
    if (req.method !== 'POST') return reply(res, 404, { error: 'no encontrado' });
    if (!authorized(req)) return reply(res, 403, { error: 'forbidden' });

    // La base de datos avisa aquí cada mensaje, reacción, ping o momento.
    if (url.pathname === '/hook') {
      const event = await readJson(req);
      stats.received++;
      const result = await handle(event);
      if (result && typeof result === 'object') stats.sent += result.sent ?? 0;
      console.log(`[hook] ${event.table}/${event.op} →`, typeof result === 'string' ? result : JSON.stringify(result));
      return reply(res, 200, { ok: true, result });
    }

    // Prueba: POST /test {"user_id": "..."}
    if (url.pathname === '/test') {
      const { user_id } = await readJson(req);
      return reply(res, 200, { ok: true, result: await test(user_id) });
    }

    return reply(res, 404, { error: 'no encontrado' });
  } catch (e) {
    stats.errors++;
    console.error('[error]', e);
    return reply(res, 500, { error: String(e?.message ?? e) });
  }
});

server.listen(config.port, config.host, () => {
  console.log(`LoveMe push escuchando en http://${config.host}:${config.port}`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => server.close(() => process.exit(0)));
}
