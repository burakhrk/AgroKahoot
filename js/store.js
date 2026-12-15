// Kayıt: önce bu tarayıcıya (IndexedDB) yazılır, sonra ortak kayda (Vercel + Redis) gönderilir.
// Gönderilemeyen değişiklik "pending" kuyruğunda bekler ve bir sonraki fırsatta tekrar denenir:
// internet kopsa da, sekme kapansa da hiçbir değişiklik kaybolmaz.
const SHARED = ['quizzes', 'results'];
// Vercel'de ve yerel 'vercel dev' sunucusunda (3000) aynı adresteki API; başka yerden (GitHub Pages, yerel önizleme) Vercel'deki API.
const API = location.hostname.endsWith('.vercel.app') || location.port === '3000' ? '/api/data' : 'https://agrokahoot.vercel.app/api/data';

const ready = new Promise((ok, no) => {
  const r = indexedDB.open('agrokahoot', 2);
  r.onupgradeneeded = () => ['quizzes', 'results', 'meta', 'pending'].forEach(s => {
    if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s);
  });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});

async function run(store, mode, fn) {
  const tx = (await ready).transaction(store, mode);
  const req = fn(tx.objectStore(store));
  return new Promise((ok, no) => {
    tx.oncomplete = () => ok(req.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}

const local = {
  get: (s, k) => run(s, 'readonly', o => o.get(k)),
  all: s => run(s, 'readonly', o => o.getAll()),
  keys: s => run(s, 'readonly', o => o.getAllKeys()),
  put: (s, k, v) => run(s, 'readwrite', o => o.put(v, k)),
  del: (s, k) => run(s, 'readwrite', o => o.delete(k)),
};

/* ---------- ortak kayıt durumu ---------- */
// state: 'off' (şifre yok) | 'login' (şifre yanlış) | 'ok' | 'offline' | 'no-db' | 'busy'
export const remote = { state: 'off', pending: 0, onchange: () => {} };
const keyOf = () => { try { return localStorage.getItem('ak.key') || ''; } catch { return ''; } };
export function setKey(k) {
  try { k ? localStorage.setItem('ak.key', k) : localStorage.removeItem('ak.key'); } catch {}
}
/** Bu tarayıcıdaki şifre sunucuda bir kez doğrulandı mı? Yerelde çalışma seçeneği yalnızca o zaman açılır. */
export const keyVerified = () => { try { return !!keyOf() && localStorage.getItem('ak.ok') === keyOf(); } catch { return false; } };
const markKey = ok => { try { ok ? localStorage.setItem('ak.ok', keyOf()) : localStorage.removeItem('ak.ok'); } catch {} };
function status(state) {
  if (state) remote.state = state;
  remote.onchange();
}

async function api(method, query, body) {
  const key = keyOf();
  if (!key) throw Object.assign(new Error('off'), { state: 'off' });
  let r;
  try {
    r = await fetch(`${API}?${new URLSearchParams(query)}`, {
      method, headers: { 'X-Admin-Key': key, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
  } catch { throw Object.assign(new Error('offline'), { state: 'offline' }); }
  if (r.status === 401) { markKey(false); throw Object.assign(new Error('login'), { state: 'login' }); }
  if (r.status === 429) throw Object.assign(new Error('too-many'), { state: 'too-many' });
  const data = await r.json().catch(() => ({}));
  if (r.ok || r.status === 503) markKey(true); // sunucu şifreyi kabul etti
  if (r.status === 503) throw Object.assign(new Error(data.error), { state: data.error === 'no-db' ? 'no-db' : 'no-password' });
  if (!r.ok) throw Object.assign(new Error(data.error || r.status), { state: 'offline' });
  return data;
}

/* ---------- gönderim kuyruğu ---------- */
let flushing = null, timer = null;

async function queue(s, k, v) {
  await local.put('pending', `${s}/${k}`, { s, k, v, at: Date.now() });
  remote.pending = (await local.keys('pending')).length;
  clearTimeout(timer);
  timer = setTimeout(flush, 1200); // yazarken her tuşta değil, durunca gönder
  status();
}

export function flush() {
  clearTimeout(timer);
  flushing ??= (async () => {
    try {
      for (const name of await local.keys('pending')) {
        const job = await local.get('pending', name);
        if (!job) continue;
        if (job.v === null) await api('DELETE', { kind: job.s, id: job.k });
        else await api('PUT', {}, { kind: job.s, id: job.k, value: job.v });
        const now = await local.get('pending', name);
        if (now?.at === job.at) await local.del('pending', name); // bu arada yeni bir değişiklik gelmediyse
      }
      status('ok');
    } catch (e) {
      status(e.state || 'offline');
    } finally {
      remote.pending = (await local.keys('pending')).length;
      flushing = null;
      status();
    }
  })();
  return flushing;
}

const stamp = v => v?.updated || v?.at || 0;

/** Açılışta: bekleyenleri gönder, sonra ortak kayıttan güncel hali çek. Yerelde olup ortakta olmayanı yükle. */
export async function sync() {
  if (!keyOf()) return status('off');
  status('busy');
  await flush();
  if (remote.state !== 'ok') return;
  try {
    for (const s of SHARED) {
      const { items, deleted } = await api('GET', { kind: s });
      const waiting = new Set((await local.keys('pending')).map(n => n.split('/')[1]));
      for (const [id, v] of Object.entries(items)) {
        const mine = await local.get(s, id);
        if (!waiting.has(id) && (!mine || stamp(v) >= stamp(mine))) await local.put(s, id, v);
      }
      for (const id of await local.keys(s)) {
        if (id in items || waiting.has(id)) continue;
        const mine = await local.get(s, id);
        if (deleted[id] && stamp(mine) <= deleted[id]) await local.del(s, id); // başka bilgisayarda silinmiş
        else await queue(s, id, mine); // ilk girişte bu tarayıcıdaki eski quizler ortak kayda taşınır
      }
    }
    await flush();
  } catch (e) {
    status(e.state || 'offline');
  }
}

/* ---------- uygulamanın kullandığı arayüz (eskisiyle aynı) ---------- */
export const get = local.get;
export const all = local.all;
export const keys = local.keys;
export async function put(s, k, v) {
  await local.put(s, k, v);
  if (SHARED.includes(s)) await queue(s, k, v);
}
export async function del(s, k) {
  await local.del(s, k);
  if (SHARED.includes(s)) await queue(s, k, null);
}
