// Ortak kayıt: quizler ve sonuçlar Upstash Redis'te durur. Yalnızca yönetim şifresini bilen okur ve yazar.
// Silinen kayıt yok olmaz, "silinenler" kutusuna taşınır; gerekirse geri alınabilir.
// Ortam değişkenleri: KV_REST_API_URL + KV_REST_API_TOKEN (ya da UPSTASH_REDIS_REST_*). Veritabanı bağlanınca Vercel kendisi ekler.
const crypto = require('node:crypto');

const KINDS = ['quizzes', 'results'];
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_BYTES = 4 * 1024 * 1024;
const ORIGINS = ['https://agrokahoot.vercel.app', 'https://burakhrk.github.io', 'http://localhost:8123', 'http://127.0.0.1:8123'];
const MAX_FAILS = 20; // 15 dakikada bir adresten en fazla bu kadar yanlış şifre

const DB_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const DB_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function redis(...commands) {
  const r = await fetch(`${DB_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${DB_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  if (!r.ok) throw new Error(`redis ${r.status}`);
  const out = await r.json();
  const bad = out.find(x => x.error);
  if (bad) throw new Error(bad.error);
  return out.map(x => x.result);
}

// Yönetim şifresi. Değiştirmek için buradaki değeri değiştirip push'la.
const ADMIN_PASSWORD = '2345';

const hash = s => crypto.createHash('sha256').update(String(s)).digest();
const passwordOk = key => crypto.timingSafeEqual(hash(key), hash(ADMIN_PASSWORD));
const pairs = flat => { const o = {}; for (let i = 0; i < (flat || []).length; i += 2) o[flat[i]] = flat[i + 1]; return o; };

module.exports = async (req, res) => {
  const origin = req.headers.origin;
  if (ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Key');
    res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, DELETE, OPTIONS');
  }
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  const send = (code, body) => res.status(code).json(body);

  if (!DB_URL || !DB_TOKEN) { // veritabanı yokken de önce şifre: yanlış şifreye "veritabanı yok" denmesin
    if (!passwordOk(String(req.headers['x-admin-key'] || ''))) return send(401, { error: 'password' });
    return send(503, { error: 'no-db' });
  }

  try {
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'x';
    const failKey = `ak:fail:${ip}`;
    const [fails] = await redis(['GET', failKey]);
    if (Number(fails) >= MAX_FAILS) return send(429, { error: 'too-many' });
    if (!passwordOk(String(req.headers['x-admin-key'] || ''))) {
      await redis(['INCR', failKey], ['EXPIRE', failKey, 900]);
      return send(401, { error: 'password' });
    }

    const q = req.query || {};
    const kind = q.kind || req.body?.kind;
    if (!KINDS.includes(kind)) return send(400, { error: 'kind' });
    const key = `ak:${kind}`, trash = `ak:trash:${kind}`;

    if (req.method === 'GET') {
      const [items, deleted] = await redis(['HGETALL', key], ['HGETALL', trash]);
      const out = {}, gone = {};
      for (const [id, v] of Object.entries(pairs(items))) out[id] = JSON.parse(v);
      for (const [id, v] of Object.entries(pairs(deleted))) gone[id] = JSON.parse(v).at;
      return send(200, { items: out, deleted: gone });
    }

    const id = q.id || req.body?.id;
    if (!ID.test(String(id))) return send(400, { error: 'id' });

    if (req.method === 'PUT') {
      const value = req.body?.value;
      if (!value || typeof value !== 'object' || Array.isArray(value)) return send(400, { error: 'value' });
      const json = JSON.stringify(value);
      if (Buffer.byteLength(json) > MAX_BYTES) return send(413, { error: 'too-big' });
      await redis(['HSET', key, id, json], ['HDEL', trash, id]);
      return send(200, { ok: true });
    }

    if (req.method === 'DELETE') {
      const [old] = await redis(['HGET', key, id]);
      if (old) await redis(['HSET', trash, id, JSON.stringify({ at: Date.now(), value: JSON.parse(old) })], ['HDEL', key, id]);
      return send(200, { ok: true });
    }
    return send(405, { error: 'method' });
  } catch (e) {
    console.error(e);
    return send(500, { error: 'server' });
  }
};
