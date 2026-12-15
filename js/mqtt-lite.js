// En küçük MQTT 3.1.1 istemcisi (WebSocket üzerinden): bağlan, abone ol, QoS 0 yayınla, canlı tut,
// koparsa yeniden bağlan. Hazır mqtt.js kütüphanesinin (107 KB) yerine geçer; telefon daha hızlı açılır.
const enc = new TextEncoder();
const PING_MS = 20000, DEAD_MS = 50000, RETRY_MS = 2000, TIMEOUT_MS = 10000;

const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };

function packet(type, body) {
  const len = [];
  let n = body.length;
  do { let d = n % 128; n = Math.floor(n / 128); if (n) d |= 128; len.push(d); } while (n);
  const out = new Uint8Array(1 + len.length + body.length);
  out[0] = type;
  out.set(len, 1);
  out.set(body, 1 + len.length);
  return out;
}

export class Client {
  /** url: wss adresi. on: { connect(), close(), message(topic, Uint8Array) } */
  constructor(url, clientId, on) {
    Object.assign(this, { url, clientId, on, connected: false, ended: false, buf: new Uint8Array(0), subs: [] });
    this.open();
  }

  open() {
    if (this.ended) return;
    let ws;
    try { ws = new WebSocket(this.url, 'mqtt'); } catch { return this.retry(); }
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    this.timeout = setTimeout(() => ws.close(), TIMEOUT_MS);
    ws.onopen = () => ws.send(packet(0x10, [...str('MQTT'), 4, 2, 0, 60, ...str(this.clientId)]));
    ws.onmessage = e => { this.seen = Date.now(); this.read(new Uint8Array(e.data)); };
    ws.onclose = ws.onerror = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      clearTimeout(this.timeout);
      clearInterval(this.pinger);
      if (this.connected) { this.connected = false; this.on.close?.(); }
      this.retry();
    };
  }

  retry() {
    if (!this.ended) this.again = setTimeout(() => this.open(), RETRY_MS + Math.random() * 1000);
  }

  read(chunk) {
    const b = this.buf = this.buf.length ? new Uint8Array([...this.buf, ...chunk]) : chunk;
    let i = 0;
    while (i < b.length) { // bir WebSocket mesajında birden fazla ya da yarım paket olabilir
      let len = 0, mul = 1, j = i + 1;
      for (;;) {
        if (j >= b.length) { this.buf = b.slice(i); return; }
        const d = b[j++];
        len += (d & 127) * mul;
        mul *= 128;
        if (!(d & 128)) break;
      }
      if (j + len > b.length) { this.buf = b.slice(i); return; }
      this.handle(b[i] >> 4, b.subarray(j, j + len));
      i = j + len;
    }
    this.buf = new Uint8Array(0);
  }

  handle(type, body) {
    if (type === 2) { // CONNACK
      clearTimeout(this.timeout);
      if (body[1] !== 0) return this.ws?.close();
      this.connected = true;
      this.seen = Date.now();
      this.pinger = setInterval(() => {
        if (Date.now() - this.seen > DEAD_MS) return this.ws?.close();
        this.send(packet(0xc0, []));
      }, PING_MS);
      if (this.subs.length) this.subscribe(this.subs, true);
      this.on.connect?.();
    } else if (type === 3) { // PUBLISH (QoS 0)
      const n = (body[0] << 8) | body[1];
      this.on.message?.(new TextDecoder().decode(body.subarray(2, 2 + n)), body.slice(2 + n));
    }
  }

  send(bytes) {
    if (this.ws?.readyState === 1) this.ws.send(bytes);
  }

  subscribe(topics, again) {
    if (!again) this.subs = topics;
    if (!this.connected) return;
    this.send(packet(0x82, [0, 1, ...topics.flatMap(t => [...str(t), 0])]));
  }

  publish(topic, payload) {
    if (this.connected) this.send(packet(0x30, [...str(topic), ...payload]));
  }

  end() {
    this.ended = true;
    clearTimeout(this.again);
    clearTimeout(this.timeout);
    clearInterval(this.pinger);
    if (this.connected) this.send(packet(0xe0, []));
    this.ws?.close();
  }
}
