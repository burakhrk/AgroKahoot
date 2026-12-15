import { $, esc, uid, fmt, clamp, icon, NAMES } from './common.js';
import { openRoom, sha } from './net.js';
import { avatar, randomAvatar } from './avatars.js';
import { confetti, fireworks, later, stopFx } from './fx.js';

const PODIUM_MS = 4500; // büyük ekranda birincinin açıklandığı an

const app = $('#app');
let code = (new URLSearchParams(location.search).get('oda') || '').replace(/\D/g, '').slice(0, 6);
let me = null;          // { no, name, kicked }: sunucunun yalnızca bize gönderdiği kimlik
let room = null, pid, pub, st = null, stAt = 0, openedAt = 0, online = 0;
let wanted = '';        // gönderilen isim (sunucu onaylayana kadar tekrarlanır)
let pick = null;        // { q, c, e }
let clock = null;       // { q, end, limit }
let finalAt = 0;        // final ekranının bu telefona ulaştığı an
let drawn = '', lastTry = 0, lastPing = 0;

function remember(key, make) {
  try {
    let v = localStorage.getItem(key);
    if (!v && make) localStorage.setItem(key, v = make());
    return v;
  } catch { return make?.(); } // gizli sekmede depolama kapalı olabilir
}

function screen(key, html, after) {
  if (drawn === key) return;
  drawn = key;
  stopFx();
  document.body.classList.toggle('fit', /^q\d/.test(key)); // soru ekranı kaydırmasız, tam ekran
  app.innerHTML = html;
  after?.();
}

const panel = (title, text = '', extra = '') =>
  `<main class="center-page"><h1>${title}</h1>${text ? `<p>${text}</p>` : ''}${extra}</main>`;

function codeScreen(error = '') {
  screen('code' + error, `<main class="center-page"><div class="trio">${avatar(randomAvatar())}${avatar(randomAvatar())}${avatar(randomAvatar())}</div><span class="badge"><img class="brand" src="img/agromey.png" alt="Agromey" width="200" height="60"></span><p class="logo">AgroKahoot</p>
    <form id="f" class="join"><label for="c">Oda kodu</label>
      <input id="c" inputmode="numeric" autocomplete="off" maxlength="7" placeholder="123 456" value="${esc(code)}">
      ${error ? `<p class="err" role="alert">${error}</p>` : ''}
      <button class="btn big">Devam</button></form>
    <a class="quiet" href="admin.html">Quiz hazırla</a></main>`, () => {
    $('#f').onsubmit = e => {
      e.preventDefault();
      const v = $('#c').value.replace(/\D/g, '');
      if (v.length !== 6) return codeScreen('Kod 6 rakamdan oluşur.');
      code = v;
      history.replaceState(null, '', `?oda=${code}`);
      enter();
    };
  });
}

function leaveRoom(error) {
  room?.close();
  room = null;
  st = me = null;
  codeScreen(error);
}

async function enter() {
  screen('wait', panel('Odaya bağlanılıyor…'));
  openedAt = Date.now();
  stAt = online = finalAt = 0;
  wanted = '';
  me = pick = clock = null;
  try {
    pid = remember('ak.pid.' + code, () => uid(16));
    pub = (await sha(pid)).slice(0, 10);
    room = await openRoom(code, pub, onMessage, n => {
      if (n > online) room?.send({ t: 'hi', pid, need: 1 });
      online = n;
    });
  } catch {
    leaveRoom('Bağlantı kurulamadı. Sayfayı https ile aç ve tekrar dene.');
  }
  navigator.wakeLock?.request('screen').catch(() => {});
}

function onMessage(s) {
  if (!room) return;
  if (s.me) {
    me = s.me;
    if (st) render();
    return;
  }
  if (st && s.n <= st.n) return; // iki aktarıcıdan gelen eski kopya
  st = s;
  stAt = Date.now();
  if (s.phase === 'question' && clock?.q !== s.q) clock = { q: s.q, end: Date.now() + s.left, limit: s.limit };
  if (s.phase === 'lobby') pick = clock = null;
  render();
}

function nameScreen() {
  if (st.full) return screen('full', panel('Oda dolu', 'Sunucudan yer açmasını iste.'));
  if (st.phase === 'final') return screen('over', panel('Bu oyun bitti', 'Yeni oyunun QR kodunu okut.'));
  screen('name', `<main class="center-page"><h1>${esc(st.title)}</h1>
    <form id="f" class="join"><label for="nm">Kullanıcı adın</label>
      <input id="nm" maxlength="20" autocomplete="nickname" enterkeyhint="go" value="${esc(remember('ak.name') || '')}">
      <button class="btn big">Katıl</button></form></main>`, () => {
    $('#nm').focus();
    $('#f').onsubmit = e => {
      e.preventDefault();
      const v = $('#nm').value.replace(/\s+/g, ' ').trim();
      if (!v) return $('#nm').focus();
      try { localStorage.setItem('ak.name', v); } catch {}
      wanted = v;
      $('#f button').disabled = true;
      $('#f button').textContent = 'Katılıyorsun…';
      lastTry = 0;
      tick();
    };
  });
}

// Telefonda yazı çok büyütülmüşse şık metni kırpılmasın: tek ekran yerine kaydırmaya geç.
function fitCheck() {
  document.body.classList.add('fit');
  const clipped = [...app.querySelectorAll('.pads button')].some(b => b.scrollHeight > b.clientHeight + 2);
  document.body.classList.toggle('fit', !clipped);
}
addEventListener('resize', () => { if (/^q\d/.test(drawn)) fitCheck(); });

const acked = () => st.ans.split(' ').includes(me.no.toString(36));

function render() {
  const s = st;
  if (!me) return; // kimliğimiz henüz gelmedi
  if (me.kicked) return screen('kicked', panel('Oyundan çıkarıldın', 'Sunucu seni odadan çıkardı.'));
  if (me.no === null) return nameScreen();
  const res = s.res?.[me.no];
  const foot = `<footer class="me">${avatar(me.av)}<span class="grow">${esc(me.name)}</span>${res ? `<b>${fmt(res[2])}</b>` : ''}</footer>`;
  const head = `<p class="step">Soru ${s.q + 1} / ${s.total}</p>`;

  if (s.phase === 'lobby') return screen('lobby' + me.name, `<main class="center-page"><div class="hero">${avatar(me.av)}</div><h1>İçeridesin!</h1><p>Karakterini büyük ekranda bul. Oyun birazdan başlıyor.</p></main>` + foot);
  if (s.phase === 'ready') return screen('ready' + s.q, `<main class="center-page">${head}<h1>${esc(s.text)}</h1><p>Hazır ol, şıklar geliyor</p></main>${foot}`);
  if (s.phase === 'question') {
    const sent = acked();
    if (sent || pick?.q === s.q) {
      return screen(`sent${s.q}${sent}`, panel(sent ? 'Cevabın alındı' : 'Gönderiliyor…',
        'Süre bitince sonucu göreceksin.', pick?.q === s.q ? `<div class="picked c${pick.c}">${icon(pick.c)}<span>${esc(s.opts[pick.c])}</span></div>` : '') + foot);
    }
    // Uzun soru ve şıklarda yazı küçülür ki dört şık her telefonda tek ekrana sığsın.
    const ql = s.text.length, ol = Math.max(...s.opts.map(o => o.length));
    const fitCls = `q${ql > 120 ? 'l' : ql > 60 ? 'm' : 's'} o${ol > 45 ? 'l' : ol > 18 ? 'm' : 's'}`;
    return screen('q' + s.q, `<main class="answer ${fitCls}"><div class="ptime"><i id="pt"></i></div><h1>${esc(s.text)}</h1>
      <div class="pads n${s.opts.length}" style="--n:${s.opts.length}">${s.opts.map((o, i) =>
        `<button class="c${i}" data-c="${i}" aria-label="${NAMES[i]}: ${esc(o)}">${icon(i)}<span>${esc(o)}</span></button>`).join('')}</div></main>${foot}`, () => {
      fitCheck();
      app.querySelectorAll('[data-c]').forEach(b => b.onclick = () => {
        if (pick?.q === st.q || st.phase !== 'question') return;
        pick = { q: st.q, c: +b.dataset.c, e: clamp(clock.limit - (clock.end - Date.now()), 0, clock.limit) };
        navigator.vibrate?.(30);
        lastTry = 0;
        tick();
        render();
      });
    });
  }
  const [ok, pts, total, rank, good = 0, base = 0, run = 0, gap = 0] = res || [-1, 0, 0, 0];
  if (s.phase === 'final') {
    finalAt ||= Date.now();
    if (Date.now() - finalAt < PODIUM_MS) { // sürpriz bozulmasın, kürsü önce büyük ekranda açılsın
      return screen('drum', `<main class="center-page"><div class="hero">${avatar(me.av)}</div><h1>Kürsü açıklanıyor</h1><p>Gözün büyük ekranda olsun!</p></main>${foot}`);
    }
    return screen('final', `<main class="center-page ${rank <= 3 ? 'win' : ''}"><p class="step">Oyun bitti</p><div class="hero">${avatar(me.av, 'good')}</div><p class="rank">${rank}.</p><h1>${rank === 1 ? 'Birinci oldun!' : rank <= 3 ? 'Kürsüdesin!' : 'Eline sağlık'}</h1><p>${fmt(total)} puan, ${good}/${s.total} doğru</p></main>${foot}`, () => {
      if (!total || rank > 3) return;
      confetti(70, 0.5, 0.5);
      if (rank === 1) { later(700, () => confetti(50, 0.2, 0.5)); later(1300, () => confetti(50, 0.8, 0.5)); fireworks(5); }
    });
  }
  const right = s.correct.map(c => esc(s.opts[c])).join(', ');
  screen(`res${s.q}`, `<main class="center-page ${ok === 1 ? 'good' : ok === 0 ? 'bad' : ''}">${head}<div class="hero">${avatar(me.av, ok === 1 ? 'good' : 'bad')}</div>
    <h1>${ok === 1 ? 'Doğru!' : ok === 0 ? 'Yanlış' : 'Cevap vermedin'}</h1>
    ${ok === 1 ? `<p class="pts">+${fmt(pts)}</p>${pts ? `<p>Doğruluk ${fmt(base)} + hız ${fmt(pts - base)}</p>` : ''}` : `<p>Doğru cevap: <b>${right}</b></p>`}
    ${run >= 2 ? `<p class="run">Üst üste ${run} doğru!</p>` : ''}
    <p>${s.q === s.total - 1 ? 'Sıralama birazdan açıklanacak' : `${rank}. sıradasın${gap ? `, bir üst sıraya ${fmt(gap)} puan` : ''}`}</p></main>${foot}`,
  () => { if (ok === 1) confetti(run >= 3 ? 70 : 40, 0.5, 0.4); });
}

function tick() {
  if (!room) return;
  const now = Date.now();
  if (!st || !me) {
    if (now - openedAt > 12000) {
      return leaveRoom(online ? 'Bu kodla açık bir oda bulunamadı. Kodu kontrol et.' : 'İnternete bağlanılamadı. Wi-Fi yerine mobil veriyi dene.');
    }
  }
  const need = !st || !me;
  if (now - lastPing > (need ? 2000 : 8000)) { lastPing = now; room.send({ t: 'hi', pid, ...(need && { need: 1 }) }); }
  if (now - lastTry > 1500 && st && me && !me.kicked) {
    if (wanted && me.no === null) { lastTry = now; room.send({ t: 'join', pid, name: wanted }); }
    else if (me.no !== null && pick && st.phase === 'question' && pick.q === st.q && !acked()) { lastTry = now; room.send({ t: 'a', pid, ...pick }); }
  }
  if (drawn === 'drum' && now - finalAt >= PODIUM_MS) render();
  const bar = $('#pt');
  if (bar && clock) bar.style.transform = `scaleX(${clamp((clock.end - now) / clock.limit, 0, 1)})`;
  document.body.classList.toggle('lost', !!st && st.phase !== 'final' && now - stAt > 9000);
}

setInterval(tick, 200);
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !room) return;
  lastPing = 0;
  navigator.wakeLock?.request('screen').catch(() => {});
});
code.length === 6 ? enter() : codeScreen();
