// Anlık mesajlaşma. Her mesaj iki ücretsiz aktarıcıya birden gönderilir, biri düşerse oyun sürer.
// İçerik oda kodundan türetilen anahtarla şifrelenir; aktarıcılar isimleri ve cevapları düz metin görmez.
import { Client } from './mqtt-lite.js';
import { uid } from './common.js';

export const BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

const enc = new TextEncoder();
const dec = new TextDecoder();

export async function sha(text) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function deriveKey(code) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: enc.encode('agrokahoot/v1'), iterations: 100000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** me: sunucuda null, oyuncuda kısa kimlik. onMessage(obj), onStatus(bagliAktariciSayisi) */
export async function openRoom(code, me, onMessage, onStatus = () => {}) {
  const key = await deriveKey(code);
  const room = `agrokahoot/v1/${(await sha('oda:' + code)).slice(0, 24)}`;
  // Oyuncu hem ortak yayını hem yalnızca kendine gelen mesajları dinler.
  const inbox = me ? [`${room}/h`, `${room}/h/${me}`] : `${room}/p`;
  const outbox = `${room}/${me ? 'p' : 'h'}`;
  const seen = new Set();
  const up = new Set();

  const inboxes = [].concat(inbox);
  const receive = async data => {
    try {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, key, data.slice(12));
      const { id, m } = JSON.parse(dec.decode(plain));
      if (seen.has(id)) return; // diğer aktarıcıdan zaten geldi
      seen.add(id);
      if (seen.size > 4000) seen.delete(seen.values().next().value);
      onMessage(m);
    } catch (e) {
      if (e instanceof DOMException || e instanceof SyntaxError) return; // bize ait olmayan / bozuk paket
      console.error(e);
    }
  };
  const clients = BROKERS.map(url => {
    const c = new Client(url, 'ak_' + uid(8), {
      connect() { up.add(url); onStatus(up.size); },
      close() { if (up.delete(url)) onStatus(up.size); },
      message: (_topic, buf) => receive(buf),
    });
    c.subscribe(inboxes);
    return c;
  });

  return {
    async send(m, to) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify({ id: uid(8), m }))));
      const out = new Uint8Array(12 + ct.length);
      out.set(iv);
      out.set(ct, 12);
      for (const c of clients) c.publish(to ? `${outbox}/${to}` : outbox, out);
    },
    close() { clients.forEach(c => c.end()); },
  };
}
