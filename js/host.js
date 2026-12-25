// Sunucu (projeksiyon) ekranı. Oyunun tek doğru kaynağı burasıdır: telefonlar yalnızca
// yayınlanan durumu çizer, puanı ve sıralamayı bu dosya hesaplar.
import { $, esc, uid, fmt, clamp, icon, toast } from './common.js';
import { openRoom, sha } from './net.js';
import * as db from './store.js';
import { avatar, randomAvatar } from './avatars.js';
import { comment, streak } from './race.js';
import { confetti, fireworks, later, stopFx, still } from './fx.js';
import qrcode from '../vendor/qrcode.js';

// Yerelde açıkken QR buraya gider: telefonlar localhost'a ulaşamaz, oda ise iki adreste de aynıdır.
const SITE_URL = 'https://burakhrk.github.io/AgroKahoot';
const READY_MS = 5000;    // soruyu okuma süresi
const GRACE_MS = 800;     // son anda basılan cevabın yolda geçen süresi
const BEAT_MS = 2500;     // durum tekrar yayını (kaçan mesajları telafi eder)
const AWAY_MS = 25000;    // bu kadar ses çıkmayan oyuncu "herkes cevapladı" hesabına katılmaz
const PUBLISH_GAP_MS = 500; // ardışık yayınlar arası en kısa süre
const MAX_PLAYERS = 200;

// Her oyunun kaydı ayrı (meta 'live/{id}'), böylece aynı tarayıcıda birden çok oda açık olabilir.
export function mountGame(root, quiz, saved, id = uid()) {
  const g = saved || {
    id, code: String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000),
    title: quiz.title || 'Adsız quiz', at: Date.now(),
    phase: 'lobby', qi: 0, since: Date.now(), nextNo: 0, players: [], kicked: [],
  };
  const seen = new Map(g.players.map(p => [p.pid, Date.now()]));
  const pubs = new Map(); // pid -> herkese açık kısa kimlik
  let room = null, dead = false, online = 0, lastN = 0, lastSent = 0, pending = null;

  const isLocal = /^(localhost|127\.|\[::1\])/.test(location.host);
  const site = isLocal ? SITE_URL : new URL('./', location.href).href;
  const joinUrl = `${site}?oda=${g.code}`;
  const shortUrl = site.replace(/^https?:\/\//, '').replace(/\/$/, '');

  const Q = () => quiz.questions[g.qi];
  // Sıralama: puan, eşitse doğru sayısı, o da eşitse doğru cevaplarda harcanan süre.
  const stats = (p, upto = g.qi) => {
    const good = p.answers.slice(0, upto + 1).filter(a => a?.ok);
    return { p, total: good.reduce((s, a) => s + a.p, 0), good: good.length, ms: good.reduce((s, a) => s + a.e, 0) };
  };
  const compare = (a, b) => b.total - a.total || b.good - a.good || a.ms - b.ms;
  function standings(upto = g.qi) {
    const list = g.players.map(p => stats(p, upto)).sort(compare);
    list.forEach((s, i) => { s.rank = i && !compare(list[i - 1], s) ? list[i - 1].rank : i + 1; });
    return list;
  }
  const detail = s => `${s.good}/${g.qi + 1} doğru`;
  const answered = () => g.players.filter(p => p.answers[g.qi]);
  const scored = () => ['reveal', 'board', 'final'].includes(g.phase);
  const left = () => {
    const len = g.phase === 'ready' ? READY_MS : g.phase === 'question' ? Q().limit * 1000 : 0;
    return Math.max(0, g.since + len - Date.now());
  };
  const save = () => db.put('meta', `live/${g.id}`, g).catch(() => toast('Oyun kaydedilemedi: tarayıcı depolaması dolu olabilir.'));

  // Oyun bitti ya da kapatıldı: yarım kalan oyun kaydı ve quiz kopyası silinir (sonuçlar 'results'ta kalır).
  const forget = () => Promise.all([db.del('meta', `live/${g.id}`), db.del('meta', `quiz/${g.id}`)]).catch(() => {});

  function snapshot() {
    const q = Q();
    lastN = Math.max(lastN + 1, Date.now());
    const s = {
      n: lastN, phase: g.phase, title: g.title, q: g.qi, total: quiz.questions.length,
      full: g.players.length >= MAX_PLAYERS,
    };
    if (g.phase !== 'lobby') Object.assign(s, { text: q.text, count: q.opts.length, limit: q.limit * 1000, left: left() });
    if (g.phase === 'question' || scored()) {
      s.opts = q.opts;
      s.ans = answered().map(p => p.no.toString(36)).join(' '); // kimlik yerine kısa numara: 150 kişide yayın küçük kalsın
    }
    if (scored()) { // doğru cevap ancak süre bittikten sonra yayınlanır
      s.correct = q.correct;
      s.res = {};
      const list = standings();
      for (const [i, { p, total, good, rank }] of list.entries()) {
        // Bir üstteki farklı puana olan uzaklık; lider için 0.
        const above = list.slice(0, i).findLast(x => x.total > total);
        const a = p.answers[g.qi];
        s.res[p.no] = [a ? (a.ok ? 1 : 0) : -1, a?.p || 0, total, rank, good, a?.ok ? q.points / 2 : 0, streak(p.answers, g.qi), above ? above.total - total : 0];
      }
    }
    return s;
  }

  function publish(now) {
    if (dead || !room) return;
    if (!now && Date.now() - lastSent < PUBLISH_GAP_MS) {
      pending ??= setTimeout(() => { pending = null; publish(true); }, PUBLISH_GAP_MS);
      return;
    }
    clearTimeout(pending);
    pending = null;
    lastSent = Date.now();
    room.send(snapshot());
  }

  // Oyuncunun numarası ve adı yalnızca kendisine gider.
  const tell = pid => {
    const p = g.players.find(x => x.pid === pid);
    room?.send({ me: p ? { no: p.no, name: p.name, av: p.av } : { no: null, kicked: g.kicked.includes(pid) } }, pubs.get(pid));
  };

  async function receive(m) {
    if (dead || !m || typeof m.pid !== 'string' || m.pid.length > 64) return;
    if (!pubs.has(m.pid)) pubs.set(m.pid, (await sha(m.pid)).slice(0, 10));
    const p = g.players.find(x => x.pid === m.pid);
    if (p) seen.set(m.pid, Date.now());

    if (m.t === 'hi') { if (m.need) { tell(m.pid); publish(); } return; }
    if (m.t === 'join') {
      if (p || g.kicked.includes(m.pid) || g.phase === 'final' || g.players.length >= MAX_PLAYERS) return tell(m.pid);
      const base = String(m.name || '').replace(/\s+/g, ' ').trim().slice(0, 20);
      if (!base) return;
      let name = base, k = 2;
      const taken = new Set(g.players.map(x => x.name.toLocaleLowerCase('tr')));
      while (taken.has(name.toLocaleLowerCase('tr'))) name = `${base} ${k++}`;
      const np = { pid: m.pid, no: g.nextNo++, av: randomAvatar(g.players.map(x => x.av)), name, answers: [] };
      g.players.push(np);
      seen.set(m.pid, Date.now());
      if (g.phase === 'lobby') addChip(np);
      updateCounts();
      save();
      tell(np.pid);
      return;
    }
    if (m.t === 'a' && p && g.phase === 'question' && m.q === g.qi && !p.answers[g.qi]) {
      const q = Q();
      if (!Number.isInteger(m.c) || m.c < 0 || m.c >= q.opts.length) return;
      // Ağ gecikmesi cezaya dönüşmesin diye telefonun ölçtüğü süre esas alınır, ama en fazla 2 sn fark kabul edilir.
      const mine = Date.now() - g.since;
      const e = Math.round(clamp(Number(m.e) || 0, Math.max(0, mine - 2000), Math.min(mine, q.limit * 1000)));
      const ok = q.correct.includes(m.c);
      p.answers[g.qi] = { c: m.c, e, ok, p: ok ? Math.round(q.points * (1 - e / (q.limit * 1000) / 2)) : 0 };
      save();
      updateCounts();
      const active = g.players.filter(x => Date.now() - seen.get(x.pid) < AWAY_MS);
      if (active.every(x => x.answers[g.qi])) return setPhase('reveal');
      publish();
    }
  }

  function setPhase(phase) {
    g.phase = phase;
    g.since = Date.now();
    if (phase === 'reveal') saveResults();
    if (phase === 'final') forget(); else save();
    draw();
    publish(true);
  }

  function saveResults() {
    const n = g.qi + 1;
    db.put('results', g.id, {
      id: g.id, at: g.at, title: g.title,
      questions: quiz.questions.slice(0, n).map(({ text, opts, correct, points, limit }) => ({ text, opts, correct, points, limit })),
      players: standings().map(({ p, total }) => ({ name: p.name, total, answers: Array.from({ length: n }, (_, i) => p.answers[i] || null) })),
    }).catch(() => toast('Sonuçlar kaydedilemedi: tarayıcı depolaması dolu olabilir.'));
  }

  function next() {
    const last = g.qi === quiz.questions.length - 1;
    if (g.phase === 'lobby') { if (g.players.length) setPhase('ready'); }
    else if (g.phase === 'ready') setPhase('question');
    else if (g.phase === 'question') setPhase('reveal');
    else if (g.phase === 'reveal') setPhase(last ? 'final' : 'board');
    else if (g.phase === 'board') { g.qi++; setPhase('ready'); }
  }

  /* ---------- çizim ---------- */
  const top = (btn = '') => `<header class="top">
      <span>${g.qi + 1} / ${quiz.questions.length}</span>
      <span class="joincode">${esc(shortUrl)} <b>${g.code}</b></span>
      <span class="row"><span class="net" id="net"></span><button class="btn small ghost" data-act="full">Tam ekran</button>${btn}</span></header>`;

  const chip = p => `<button class="chip" data-act="kick" data-pid="${esc(p.pid)}" title="Oyundan çıkar">${avatar(p.av)}<span>${esc(p.name)}</span></button>`;
  function addChip(p) { $('#chips', root)?.insertAdjacentHTML('afterbegin', chip(p)); }

  function updateCounts() {
    const c = $('#count', root);
    const chips = $('#chips', root);
    chips?.classList.toggle('many', g.players.length > 10);
    chips?.classList.toggle('crowd', g.players.length > 40);
    if (c) c.textContent = g.phase === 'lobby' ? `${g.players.length} oyuncu` : `${answered().length} / ${g.players.length}`;
    const s = $('#start', root);
    if (s) s.disabled = !g.players.length;
    const w = $('#wait', root);
    if (w) w.hidden = g.players.length > 0;
  }
  function updateNet() {
    const n = $('#net', root);
    if (!n) return;
    n.textContent = online ? 'Bağlı' : 'Bağlanıyor…';
    n.classList.toggle('off', !online);
  }

  const views = {
    lobby() {
      const qr = qrcode(0, 'M');
      qr.addData(joinUrl);
      qr.make();
      return `<div class="lobby">
        <section class="joinbox">
          <img class="brand" src="img/agromey.png" alt="Agromey" width="200" height="60">
          <div class="qr">${qr.createSvgTag({ scalable: true, margin: 2 })}</div>
          <p>Telefonunla okut ya da <b>${esc(shortUrl)}</b> adresine gir</p>
          <p class="code" aria-label="Oda kodu">${g.code.slice(0, 3)} ${g.code.slice(3)}</p>
        </section>
        <section class="who">
          <div class="row spread"><span class="net" id="net"></span><span class="row"><button class="btn small ghost" data-act="full">Tam ekran</button><button class="btn small ghost" data-act="quit">Çık</button></span></div>
          <h1>${esc(g.title)}</h1>
          ${isLocal ? '<p class="localwarn">Yerel sürüm açık. QR canlı siteye gider, son değişiklikleri push’lamış olman gerekir.</p>' : ''}
          <div id="chips">${[...g.players].reverse().map(chip).join('')}</div>
          <p id="wait">Oyuncular bekleniyor…</p>
          <div class="row spread foot"><b id="count"></b><button class="btn big" id="start" data-act="next">Oyunu başlat</button></div>
        </section></div>`;
    },
    ready: () => `${top()}<div class="ready"><h1>${esc(Q().text)}</h1>
      <p>${Q().points === 2000 ? 'Çift puan!' : Q().points === 0 ? 'Bu soru puansız' : 'Hazır ol'}</p>
      <div class="timebar"><i style="animation-duration:${READY_MS}ms;animation-delay:${left() - READY_MS}ms"></i></div></div>`,
    question: () => `${top('<button class="btn small" data-act="next">Süreyi bitir</button>')}
      <h1 class="qtext">${esc(Q().text)}</h1>
      <div class="mid"><div class="clock" id="clock"></div>
        ${Q().image ? `<img class="qimg" src="${Q().image}" alt="">` : '<span></span>'}
        <div class="answers"><b id="count"></b><span>cevap</span></div></div>
      <div class="opts">${Q().opts.map((o, i) => `<div class="opt c${i}">${icon(i)}<span>${esc(o)}</span></div>`).join('')}</div>`,
    reveal() {
      const q = Q(), n = q.opts.map((_, i) => g.players.filter(p => p.answers[g.qi]?.c === i).length), max = Math.max(1, ...n);
      return `${top(`<button class="btn small" data-act="next">${g.qi === quiz.questions.length - 1 ? 'Sonuçları göster' : 'Sıralama'}</button>`)}
        <h1 class="qtext">${esc(q.text)}</h1>
        <div class="bars">${n.map((v, i) => `<div class="col ${q.correct.includes(i) ? '' : 'dim'}"><b>${v}</b><i class="c${i}" style="height:${v / max * 100}%"></i></div>`).join('')}</div>
        <div class="opts">${q.opts.map((o, i) => `<div class="opt c${i} ${q.correct.includes(i) ? 'right' : 'dim'}">${icon(i)}<span>${esc(o)}</span>${q.correct.includes(i) ? '<b class="mark">✓ Doğru</b>' : ''}</div>`).join('')}</div>`;
    },
    board: () => `${top('<button class="btn small" data-act="next">Sonraki soru</button>')}
      <div class="board">${(() => {
        const now = standings(), old = g.qi ? standings(g.qi - 1) : null, c = comment(now, old, g.qi);
        const before = old && new Map(old.map(s => [s.p, s.rank])), place = old && new Map(old.map((s, i) => [s.p, i]));
        return `<div class="say"><h1>${esc(c?.[0] || 'Sıralama')}</h1><p>${esc(c?.[1] || '')}</p>
          ${g.qi === quiz.questions.length - 2 ? '<p class="lastq">Sıradaki son soru, her şey değişebilir!</p>' : ''}</div><ol>${now.slice(0, 5).map((s, i) => {
          const a = s.p.answers[g.qi], d = before ? before.get(s.p) - s.rank : 0;
          const from = place ? clamp(place.get(s.p) - i, -5, 5) : 0; // satır eski sırasından yenisine kayar
          return `<li style="--from:${from}"><span class="pos">${s.rank}</span><span class="disc">${avatar(s.p.av)}</span><span class="grow">${esc(s.p.name)}<small>${detail(s)}</small></span>
            ${d ? `<span class="move">${d > 0 ? '▲' : '▼'} ${Math.abs(d)}</span>` : ''}<span class="gain">${a?.p ? '+' + fmt(a.p) : ''}</span><b data-to="${s.total}" data-gain="${a?.p || 0}">${fmt(s.total)}</b></li>`;
        }).join('')}</ol>`;
      })()}</div>`,
    final() {
      const r = standings(), pod = [1, 0, 2].filter(i => r[i]);
      return `<div class="final"><span class="badge"><img class="brand" src="img/agromey.png" alt="Agromey" width="200" height="60"></span><h1>${esc(g.title)}</h1>
        <div class="podium${still() ? '' : ' staged'}">${pod.map(i => `<div class="p${i + 1}"><span class="name">${esc(r[i].p.name)}</span><span>${fmt(r[i].total)} puan</span><small>${detail(r[i])}</small>${avatar(r[i].p.av, 'good')}<i>${r[i].rank}</i></div>`).join('')}</div>
        ${r.length > 3 ? `<ol class="rest" start="4">${r.slice(3).map(s => `<li>${s.rank}. ${avatar(s.p.av)} ${esc(s.p.name)} <b>${fmt(s.total)}</b> <small>${detail(s)}</small></li>`).join('')}</ol>` : ''}
        <div class="row center"><a class="btn ghost" href="#/">Quizlere dön</a><a class="btn" href="#/sonuc/${g.id}">Tüm cevapları gör</a></div></div>`;
    },
  };

  // Kar yalnızca bekleme ekranlarında yağar, soru ekranı sade kalır.
  const snow = () => ['lobby', 'final'].includes(g.phase)
    ? `<div class="snow" aria-hidden="true">${Array.from({ length: 28 }, (_, i) => `<i style="left:${(i * 37) % 100}%;--s:${4 + (i * 7) % 7}px;animation-duration:${9 + (i * 5) % 8}s;animation-delay:-${(i * 3.1) % 16}s"></i>`).join('')}</div>` : '';

  function draw() {
    root.innerHTML = `<div class="show s-${g.phase}">${snow()}${views[g.phase]()}</div>`;
    updateCounts();
    updateNet();
    tick();
    celebrate();
    if (g.phase !== 'question') $('[data-act=next]', root)?.focus({ preventScroll: true });
  }

  // Süreler css/style.css içindeki .staged gecikmeleriyle eşleşir: 3., 2., 1. sırayla açılır.
  function celebrate() {
    stopFx();
    if (g.phase === 'board') countUp();
    if (g.phase !== 'final' || !standings()[0]?.total) return;
    const n = g.players.length;
    if (n > 2) later(900, () => confetti(30, 0.72, 0.6));
    if (n > 1) later(2500, () => confetti(45, 0.28, 0.5));
    later(4500, () => { confetti(90, 0.35, 0.45); confetti(90, 0.65, 0.45); fireworks(10); });
  }

  function countUp() {
    if (still()) return;
    const cells = [...root.querySelectorAll('[data-gain]')].filter(c => +c.dataset.gain);
    const start = performance.now();
    const step = t => {
      const k = clamp((t - start - 300) / 800, 0, 1);
      for (const c of cells) c.textContent = fmt(Math.round(c.dataset.to - c.dataset.gain * (1 - k)));
      if (k < 1 && cells[0]?.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function tick() {
    if (g.phase === 'ready' && !left()) return setPhase('question');
    if (g.phase === 'question') {
      const c = $('#clock', root), ms = left();
      if (c) {
        c.textContent = Math.ceil(ms / 1000);
        c.style.setProperty('--k', ms / (Q().limit * 1000));
        c.classList.toggle('low', ms < 5000);
      }
      if (!ms && Date.now() - g.since > Q().limit * 1000 + GRACE_MS) return setPhase('reveal');
    }
    if (Date.now() - lastSent > BEAT_MS) publish(true);
  }

  root.onclick = e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (act === 'next') next();
    if (act === 'full') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
    if (act === 'quit') {
      if (g.players.length && !confirm('Oyun kapatılsın mı? Katılanlar odadan düşer.')) return;
      dead = true;
      forget().then(() => { location.hash = '#/'; });
    }
    if (act === 'kick') {
      const p = g.players.find(x => x.pid === el.dataset.pid);
      if (!p || !confirm(`${p.name} oyundan çıkarılsın mı?`)) return;
      g.players = g.players.filter(x => x !== p);
      g.kicked.push(p.pid);
      tell(p.pid);
      el.remove();
      updateCounts();
      save();
      publish(true);
    }
  };

  const timer = setInterval(tick, 100);
  draw();
  if (!saved) save();
  (async () => {
    for (const pid of [...g.players.map(p => p.pid), ...g.kicked]) pubs.set(pid, (await sha(pid)).slice(0, 10));
    const r = await openRoom(g.code, null, receive, n => {
      const was = online;
      online = n;
      updateNet();
      if (n > was) setTimeout(() => publish(true), 50);
    });
    if (dead) return r.close();
    room = r;
    publish(true);
  })().catch(() => toast('Bağlantı kurulamadı. Site https üzerinden açılmalı.'));

  return () => {
    dead = true;
    stopFx();
    clearInterval(timer);
    clearTimeout(pending);
    room?.close();
    root.onclick = null;
    if (document.fullscreenElement) document.exitFullscreen();
  };
}
