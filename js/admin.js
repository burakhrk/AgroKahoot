import { $, esc, uid, fmt, icon, NAMES, toast } from './common.js';
import * as db from './store.js';
import { remote, sync, flush, setKey, keyVerified } from './store.js';
import { mountGame } from './host.js';

const app = $('#app');
let leave = null; // açık ekranı kapatan fonksiyon
let routeNo = 0;

const LIMITS = [10, 15, 20, 30, 45, 60, 90, 120];
const POINTS = [[1000, 'Normal (1000)'], [2000, 'Çift puan (2000)'], [0, 'Puansız']];

const newQuestion = (over = {}) =>
  ({ id: uid(4), text: '', image: '', limit: 20, points: 1000, opts: ['', '', '', ''], correct: [], ...over });

function sampleQuiz() {
  const q = (text, opts, correct, extra) => newQuestion({ text, opts, correct: [correct], ...extra });
  return {
    id: uid(), title: 'Hızlı test (3 soru)', updated: Date.now(), questions: [
      q('Bitkiler fotosentez için havadan hangi gazı alır?', ['Oksijen', 'Karbondioksit', 'Azot', 'Helyum'], 1),
      q('Türkiye’de çay üretiminin merkezi hangi ildir?', ['Rize', 'Konya', 'Adana', 'Edirne'], 0),
      q('Hangisi köklerindeki bakteriler sayesinde toprağa azot bağlar?', ['Buğday', 'Mısır', 'Nohut', 'Ayçiçeği'], 2),
    ],
  };
}

function problems(quiz) {
  const out = [];
  if (!quiz.questions.length) out.push('En az bir soru ekle.');
  quiz.questions.forEach((q, i) => {
    if (!q.text.trim()) out.push(`${i + 1}. sorunun metni boş.`);
    if (q.opts.some(o => !o.trim())) out.push(`${i + 1}. soruda boş şık var.`);
    if (!q.correct.length) out.push(`${i + 1}. soruda doğru şık seçilmemiş.`);
  });
  return out;
}

const shell = (active, body) => `
  <header class="bar">
    <a class="logo" href="#/"><span class="badge"><img class="brand" src="img/agromey.png" alt="Agromey" width="200" height="60"></span>AgroKahoot</a>
    <nav>
      <a href="#/" ${active === 'q' ? 'aria-current="page"' : ''}>Quizler</a>
      <a href="#/sonuclar" ${active === 'r' ? 'aria-current="page"' : ''}>Sonuçlar</a>
    </nav>
    <span class="sync" id="sync" role="status"></span>
  </header>
  <main class="page">${body}</main>`;

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const fileName = s => s.trim().replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60) || 'quiz';
const when = t => new Date(t).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });

// Tıklamalar data-act üzerinden dağıtılır.
function actions(map) {
  app.onclick = e => {
    const el = e.target.closest('[data-act]');
    if (el && map[el.dataset.act]) map[el.dataset.act](el, e);
  };
}

/* ---------- quiz listesi ---------- */
async function listPage() {
  const live = await liveGames();
  const quizzes = (await db.all('quizzes')).sort((a, b) => b.updated - a.updated);
  return () => {
    app.innerHTML = shell('q', `
      ${live.map(({ g, busy }) => `<div class="notice" data-game="${esc(g.id)}"><span><b>${esc(g.title)}</b> ${busy ? 'başka bir sekmede sürüyor' : 'oyunu yarım kaldı'} (oda ${esc(g.code)}, ${g.players.length} oyuncu).</span>
        ${busy ? '' : `<span class="row"><a class="btn small" href="#/oyun/${esc(g.id)}">Devam et</a><button class="btn small ghost" data-act="drop">Kapat</button></span>`}</div>`).join('')}
      <div class="head"><h1>Quizler</h1>
        <div class="row"><label class="btn ghost">İçe aktar<input type="file" accept=".json,application/json" hidden id="imp"></label>
        <button class="btn ghost" data-act="sample">3 soruluk test ekle</button>
        <button class="btn" data-act="new">Yeni quiz</button></div></div>
      ${quizzes.length ? `<ul class="list">${quizzes.map(q => `
        <li data-id="${q.id}">
          <a class="grow" href="#/duzenle/${q.id}"><b>${esc(q.title || 'Adsız quiz')}</b><small>${q.questions.length} soru, ${when(q.updated)}</small></a>
          <div class="row">
            <button class="btn ghost small" data-act="copy">Kopyala</button>
            <button class="btn ghost small" data-act="exp">Dışa aktar</button>
            <button class="btn ghost small danger" data-act="del">Sil</button>
            <button class="btn small" data-act="play">Başlat</button>
          </div></li>`).join('')}</ul>`
      : `<div class="empty"><p>Henüz quiz yok. Yeni bir quiz yaz ya da 3 soruluk testle dene.</p></div>`}
      <p class="hint">${remote.state === 'ok' ? 'Quizler ve sonuçlar ortak kayıtta: hangi bilgisayardan girersen gir aynı liste görünür. Silinenler de bir süre saklanır.' : 'Ortak kayda bağlı değilsin: değişiklikler şimdilik yalnızca bu tarayıcıda.'}</p>`);

    const quizOf = el => quizzes.find(q => q.id === el.closest('li').dataset.id);
    const add = async (q, open) => {
      await db.put('quizzes', q.id, q);
      open ? location.hash = `#/duzenle/${q.id}` : route();
    };
    actions({
      new: () => add({ id: uid(), title: '', updated: Date.now(), questions: [newQuestion()] }, true),
      sample: () => add(sampleQuiz()),
      copy: el => add({ ...structuredClone(quizOf(el)), id: uid(), title: quizOf(el).title + ' (kopya)', updated: Date.now() }),
      exp: el => { const q = quizOf(el); download(fileName(q.title) + '.json', JSON.stringify(q, null, 2), 'application/json'); },
      del: async el => {
        const q = quizOf(el);
        if (!confirm(`“${q.title || 'Adsız quiz'}” silinsin mi? Bu geri alınamaz.`)) return;
        await db.del('quizzes', q.id);
        route();
      },
      play: el => startGame(quizOf(el)),
      drop: async el => {
        const id = el.closest('[data-game]').dataset.game;
        await Promise.all([db.del('meta', `live/${id}`), db.del('meta', `quiz/${id}`)]);
        route();
      },
    });
    $('#imp').onchange = async e => {
      try { await add(cleanImport(JSON.parse(await e.target.files[0].text()))); toast('Quiz eklendi.'); }
      catch { toast('Bu dosya okunamadı. AgroKahoot’tan dışa aktarılmış bir .json seç.'); }
    };
  };
}

function cleanImport(d) {
  if (!Array.isArray(d.questions)) throw new Error('questions yok');
  return {
    id: uid(), title: String(d.title || 'İçe aktarılan quiz'), updated: Date.now(),
    questions: d.questions.map(q => {
      const opts = q.opts.slice(0, 4).map(String);
      if (opts.length < 2) throw new Error('şık eksik');
      return newQuestion({
        text: String(q.text || ''), opts,
        image: /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(q.image) ? q.image : '',
        limit: LIMITS.includes(q.limit) ? q.limit : 20,
        points: POINTS.some(p => p[0] === q.points) ? q.points : 1000,
        correct: [...new Set(q.correct || [])].filter(c => Number.isInteger(c) && c >= 0 && c < opts.length),
      });
    }),
  };
}

async function startGame(quiz) {
  const p = problems(quiz);
  if (p.length) { toast(p[0]); if (!location.hash.startsWith('#/duzenle')) location.hash = `#/duzenle/${quiz.id}`; return; }
  const id = uid(); // her oyun ayrı: başka sekmede süren oyuna dokunmaz
  await db.put('meta', `quiz/${id}`, structuredClone(quiz));
  location.hash = `#/oyun/${id}`;
}

/* ---------- soru düzenleyici ---------- */
async function editPage(id) {
  const quiz = await db.get('quizzes', id);
  if (!quiz) { location.hash = '#/'; return null; }
  let cur = 0, timer;

  const flush = () => { clearTimeout(timer); timer = null; quiz.updated = Date.now(); return db.put('quizzes', quiz.id, quiz); };
  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(() => flush().catch(() => toast('Kaydedilemedi: tarayıcı depolama alanı dolu olabilir.')), 250);
  };

  return () => {
    const rail = () => quiz.questions.map((q, i) => `
      <button class="thumb ${i === cur ? 'on' : ''}" data-act="go" data-i="${i}">
        <span class="num">${i + 1}</span><span class="t">${esc(q.text) || 'Boş soru'}</span>
        ${problems({ questions: [q] }).length ? '<span class="warn" title="Eksik var">!</span>' : ''}</button>`).join('');

    const editor = () => {
      const q = quiz.questions[cur];
      if (!q) return '<div class="empty"><p>Soldan soru ekle.</p></div>';
      const tf = q.opts.length === 2;
      return `
        <label class="field"><span>${cur + 1}. soru</span>
          <textarea data-f="text" rows="2" maxlength="200" placeholder="Soruyu yaz">${esc(q.text)}</textarea></label>
        <div class="imgbox">${q.image ? `<img src="${q.image}" alt=""><button class="btn small ghost" data-act="noimg">Görseli kaldır</button>`
          : '<label class="btn small ghost">Görsel ekle<input type="file" accept="image/*" hidden data-f="image"></label>'}</div>
        <p class="lbl">Şıklar <small>Doğru olanı işaretle. Birden fazla doğru olabilir.</small></p>
        <div class="opts edit">${q.opts.map((o, i) => `
          <div class="opt c${i}">${icon(i)}
            <input data-f="opt" data-i="${i}" value="${esc(o)}" maxlength="80" placeholder="${i + 1}. şık" aria-label="${NAMES[i]} şıkkı">
            <label class="tick" title="Doğru cevap"><input type="checkbox" data-f="ok" data-i="${i}" ${q.correct.includes(i) ? 'checked' : ''} aria-label="${i + 1}. şık doğru"><span></span></label>
          </div>`).join('')}</div>
        <div class="row">
          ${q.opts.length < 4 ? '<button class="btn small ghost" data-act="addopt">Şık ekle</button>' : ''}
          ${q.opts.length > 2 ? '<button class="btn small ghost" data-act="rmopt">Son şıkkı sil</button>' : ''}
          <button class="btn small ghost" data-act="tf">${tf ? 'Doğru / Yanlış yaz' : 'Doğru / Yanlış yap'}</button></div>
        <div class="row settings">
          <label class="field"><span>Süre</span><select data-f="limit">${LIMITS.map(s => `<option value="${s}" ${s === q.limit ? 'selected' : ''}>${s} saniye</option>`).join('')}</select></label>
          <label class="field"><span>Puan</span><select data-f="points">${POINTS.map(([v, t]) => `<option value="${v}" ${v === q.points ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        </div>
        <div class="row tools">
          <button class="btn small ghost" data-act="up" ${cur ? '' : 'disabled'}>Yukarı taşı</button>
          <button class="btn small ghost" data-act="down" ${cur < quiz.questions.length - 1 ? '' : 'disabled'}>Aşağı taşı</button>
          <button class="btn small ghost" data-act="dup">Çoğalt</button>
          <button class="btn small ghost danger" data-act="rm">Soruyu sil</button></div>`;
    };
    const drawRail = () => { $('#rail').innerHTML = rail(); };
    const draw = () => { drawRail(); $('#ed').innerHTML = editor(); };

    app.innerHTML = shell('q', `
      <div class="head"><input class="title" id="title" value="${esc(quiz.title)}" maxlength="80" placeholder="Quiz adı" aria-label="Quiz adı">
        <button class="btn" data-act="play">Başlat</button></div>
      <div class="editor"><aside><div id="rail"></div><button class="btn small" data-act="add">Soru ekle</button></aside><section id="ed"></section></div>`);
    draw();

    const edit = fn => () => { fn(quiz.questions[cur]); changed(); draw(); };
    const move = d => () => {
      const [q] = quiz.questions.splice(cur, 1);
      cur += d;
      quiz.questions.splice(cur, 0, q);
      changed(); draw();
    };
    actions({
      go: el => { cur = +el.dataset.i; draw(); },
      add: () => { cur = quiz.questions.push(newQuestion()) - 1; changed(); draw(); $('[data-f=text]').focus(); },
      dup: edit(q => quiz.questions.splice(++cur, 0, { ...structuredClone(q), id: uid(4) })),
      rm: () => {
        const q = quiz.questions[cur];
        if ((q.text || q.image) && !confirm('Bu soru silinsin mi?')) return;
        quiz.questions.splice(cur, 1);
        cur = Math.max(0, Math.min(cur, quiz.questions.length - 1));
        changed(); draw();
      },
      up: move(-1), down: move(1),
      addopt: edit(q => q.opts.push('')),
      rmopt: edit(q => { q.opts.pop(); q.correct = q.correct.filter(c => c < q.opts.length); }),
      tf: edit(q => { q.opts = ['Doğru', 'Yanlış']; q.correct = q.correct.filter(c => c < 2); }),
      noimg: edit(q => { q.image = ''; }),
      play: async () => { await flush(); startGame(quiz); },
    });
    app.oninput = e => {
      if (e.target.id === 'title') { quiz.title = e.target.value; return changed(); }
      const q = quiz.questions[cur], f = e.target.dataset.f, i = +e.target.dataset.i;
      if (!f || f === 'image') return;
      if (f === 'text') q.text = e.target.value;
      if (f === 'opt') q.opts[i] = e.target.value;
      if (f === 'ok') q.correct = e.target.checked ? [...q.correct, i].sort() : q.correct.filter(c => c !== i);
      if (f === 'limit' || f === 'points') q[f] = +e.target.value;
      changed(); drawRail();
    };
    app.onchange = async e => {
      if (e.target.dataset.f !== 'image' || !e.target.files[0]) return;
      const q = quiz.questions[cur];
      try { q.image = await shrink(e.target.files[0]); changed(); draw(); }
      catch { toast('Bu görsel açılamadı. JPG veya PNG dene.'); }
    };
    return () => { if (timer) flush(); };
  };
}

async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}

/* ---------- sonuçlar ---------- */
async function resultsPage() {
  const rs = (await db.all('results')).sort((a, b) => b.at - a.at);
  return () => {
    app.innerHTML = shell('r', `<div class="head"><h1>Sonuçlar</h1></div>
      ${rs.length ? `<ul class="list">${rs.map(r => `<li><a class="grow" href="#/sonuc/${r.id}"><b>${esc(r.title)}</b>
        <small>${when(r.at)}, ${r.players.length} oyuncu, ${r.questions.length} soru oynandı</small></a></li>`).join('')}</ul>`
      : '<div class="empty"><p>Oynanan her oyunun cevapları burada birikir.</p></div>'}`);
    actions({});
  };
}

async function resultPage(id) {
  const r = await db.get('results', id);
  if (!r) { location.hash = '#/sonuclar'; return null; }
  return () => {
    const right = p => p.answers.filter(a => a?.ok).length;
    app.innerHTML = shell('r', `
      <div class="head"><div><h1>${esc(r.title)}</h1><p class="hint">${when(r.at)}</p></div>
        <div class="row"><button class="btn ghost danger" data-act="del">Sil</button><button class="btn" data-act="csv">Excel için indir (CSV)</button></div></div>
      <div class="scroll"><table><thead><tr><th>#</th><th>Oyuncu</th><th>Puan</th><th>Doğru</th>${r.questions.map((q, i) => `<th title="${esc(q.text)}">S${i + 1}</th>`).join('')}</tr></thead>
      <tbody>${r.players.map((p, i) => `<tr><td>${i + 1}</td><th scope="row">${esc(p.name)}</th><td>${fmt(p.total)}</td><td>${right(p)}/${r.questions.length}</td>
        ${r.questions.map((q, j) => { const a = p.answers[j]; return `<td class="${a ? (a.ok ? 'good' : 'bad') : 'none'}" title="${a ? esc(q.opts[a.c]) : 'Cevap yok'}">${a ? (a.ok ? '✓' : '✗') : '–'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>
      <h2>Sorular</h2>
      <ol class="qsum">${r.questions.map((q, j) => {
        const n = q.opts.map((_, c) => r.players.filter(p => p.answers[j]?.c === c).length);
        return `<li><b>${esc(q.text)}</b><ul>${q.opts.map((o, c) => `<li class="${q.correct.includes(c) ? 'good' : ''}"><span>${esc(o)}${q.correct.includes(c) ? ' ✓' : ''}</span>
          <span class="meter"><i style="width:${r.players.length ? n[c] / r.players.length * 100 : 0}%"></i></span><span>${n[c]}</span></li>`).join('')}</ul></li>`;
      }).join('')}</ol>`);
    actions({
      csv: () => download(`${fileName(r.title)} sonuçlar.csv`, toCsv(r), 'text/csv;charset=utf-8'),
      del: async () => {
        if (!confirm('Bu oyunun sonuçları silinsin mi? Bu geri alınamaz.')) return;
        await db.del('results', r.id);
        location.hash = '#/sonuclar';
      },
    });
  };
}

function toCsv(r) {
  const cell = v => {
    let s = String(v ?? '');
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; // Excel formül enjeksiyonuna karşı
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = [['Sıra', 'Oyuncu', 'Puan', 'Doğru', ...r.questions.flatMap((q, i) => [`${i + 1}. ${q.text}`, `S${i + 1} sonuç`, `S${i + 1} süre (sn)`])]];
  r.players.forEach((p, i) => rows.push([i + 1, p.name, p.total, p.answers.filter(a => a?.ok).length,
    ...r.questions.flatMap((q, j) => {
      const a = p.answers[j];
      return a ? [q.opts[a.c], a.ok ? 'Doğru' : 'Yanlış', (a.e / 1000).toFixed(1).replace('.', ',')] : ['', 'Cevap yok', ''];
    })]));
  return '﻿' + rows.map(x => x.map(cell).join(';')).join('\r\n');
}

/* ---------- yönlendirme ---------- */
/* ---------- ortak kayıt: giriş ve durum ---------- */
const localOnly = () => { try { return keyVerified() && sessionStorage.getItem('ak.local') === '1'; } catch { return false; } };
const PROBLEM = {
  login: 'Şifre yanlış.',
  'too-many': 'Çok fazla yanlış deneme. 15 dakika sonra tekrar dene.',
  'no-db': 'Sunucuda veritabanı henüz bağlanmamış.',
  'no-password': 'Sunucuda yönetim şifresi henüz tanımlanmamış.',
  offline: 'Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.',
};

function syncText() {
  const n = remote.pending;
  if (remote.state === 'ok') return n ? ['busy', 'Kaydediliyor…'] : ['ok', 'Ortak kayıt: güncel'];
  if (remote.state === 'busy') return ['busy', 'Eşitleniyor…'];
  if (localOnly() || remote.state === 'off') return ['warn', 'Yalnızca bu tarayıcı'];
  return ['warn', `Bağlantı yok${n ? `, ${n} değişiklik bekliyor` : ''}`];
}
remote.onchange = () => {
  const el = $('#sync');
  if (!el) return;
  const [cls, text] = syncText();
  el.className = `sync ${cls}`;
  el.innerHTML = `${esc(text)} <button class="linkbtn" data-act="logout">${remote.state === 'off' ? 'Giriş yap' : 'Çıkış'}</button>`;
};

function loginPage(problem = '') {
  document.body.classList.remove('stage');
  app.onclick = app.oninput = app.onchange = null;
  app.innerHTML = `<main class="page login"><span class="badge"><img class="brand" src="img/agromey.png" alt="Agromey" width="200" height="60"></span>
    <h1>AgroKahoot yönetim</h1>
    <form id="lf" class="join"><label for="pw">Yönetim şifresi</label>
      <input id="pw" type="password" autocomplete="current-password" required>
      ${problem ? `<p class="err" role="alert">${esc(problem)}</p>` : ''}
      <button class="btn big">Giriş</button></form>
    ${problem && keyVerified() && !['login', 'too-many'].includes(remote.state) ? '<button class="btn ghost" data-act="local">Şimdilik bu tarayıcıda devam et</button>' : ''}
    <p class="hint">Şifre bu bilgisayarda hatırlanır. Ortak bilgisayarda işin bitince Çıkış'a bas.</p></main>`;
  $('#pw').focus();
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    $('#lf button').disabled = true;
    setKey($('#pw').value);
    await sync();
    if (remote.state === 'ok') return route();
    loginPage(PROBLEM[remote.state] || PROBLEM.offline);
  };
  app.onclick = e => {
    if (e.target.closest('[data-act=local]')) {
      try { sessionStorage.setItem('ak.local', '1'); } catch {}
      route();
    }
  };
}

async function route() {
  // şifresi sunucuda doğrulanmamış kimse panele giremez (sunucuya ulaşılamasa bile)
  if (!keyVerified() || (['off', 'login', 'too-many'].includes(remote.state) && !localOnly())) return loginPage(PROBLEM[remote.state] || '');
  const no = ++routeNo;
  const [, page = '', id] = location.hash.split('/');
  const view = await ({ duzenle: editPage, sonuclar: resultsPage, sonuc: resultPage, oyun: gamePage }[page] || listPage)(id);
  if (no !== routeNo || !view) return; // bu arada başka sayfaya geçildi
  leave?.();
  app.onclick = app.oninput = app.onchange = null;
  document.body.classList.toggle('stage', page === 'oyun');
  scrollTo(0, 0);
  leave = view() || null;
  remote.onchange();
  const logout = app.onclick;
  app.onclick = e => {
    if (e.target.closest('[data-act=logout]')) {
      setKey('');
      try { sessionStorage.removeItem('ak.local'); } catch {}
      remote.state = 'off';
      return route();
    }
    logout?.(e);
  };
}

/* ---------- aynı tarayıcıda birden çok oda ----------
   Her oyun 'live/{id}' + 'quiz/{id}' olarak ayrı saklanır ve adreste kimliği durur (#/oyun/{id}),
   yenilenen sekme kendi oyununa döner. Açık oyun bir kilitle tutulur: aynı oyun iki sekmede yönetilemez. */
const lockName = id => `agrokahoot-oyun-${id}`;
async function heldLocks() {
  try { return new Set((await navigator.locks.query()).held.map(l => l.name)); } catch { return new Set(); }
}
function hold(id) {
  let free = null, done = false;
  navigator.locks?.request(lockName(id), () => done ? null : new Promise(r => { free = r; }));
  return () => { done = true; free?.(); };
}
async function liveGames() {
  const held = await heldLocks();
  const ids = (await db.keys('meta')).filter(k => String(k).startsWith('live/')).map(k => k.slice(5));
  const games = await Promise.all(ids.map(id => db.get('meta', `live/${id}`)));
  return games.filter(Boolean).sort((a, b) => b.at - a.at).map(g => ({ g, busy: held.has(lockName(g.id)) }));
}
async function migrateLive() { // eski sürüm tek bir 'live' kaydı tutuyordu
  const [old, quiz] = [await db.get('meta', 'live'), await db.get('meta', 'liveQuiz')];
  if (old && quiz) await Promise.all([db.put('meta', `live/${old.id}`, old), db.put('meta', `quiz/${old.id}`, quiz)]);
  if (old || quiz) await Promise.all([db.del('meta', 'live'), db.del('meta', 'liveQuiz')]);
}

async function gamePage(id) {
  const quiz = id && await db.get('meta', `quiz/${id}`);
  if (!quiz) { location.hash = '#/'; return null; }
  if ((await heldLocks()).has(lockName(id))) {
    toast('Bu oyun başka bir sekmede açık.');
    location.hash = '#/';
    return null;
  }
  const live = await db.get('meta', `live/${id}`);
  return () => {
    const free = hold(id);
    const stop = mountGame(app, quiz, live, id);
    return () => { stop(); free(); };
  };
}

addEventListener('hashchange', route);
addEventListener('online', flush);
setInterval(() => { if (remote.pending && remote.state !== 'busy') flush(); }, 15000); // bekleyen değişiklikleri yeniden dene
document.addEventListener('visibilitychange', () => { if (!document.hidden && remote.pending) flush(); });
migrateLive().catch(() => {}).then(() => sync()).finally(route);
