// Konfeti ve havai fişek. Tek tuval kullanır, parçalar bitince kendini kaldırır.
const COLORS = ['#ff6a5c', '#ffcf4a', '#5bb0ff', '#62d58c', '#ffffff'];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let canvas = null, g = null, bits = [], frame = 0, last = 0, timers = [];

export const still = () => calm.matches;

function loop(t) {
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
  last = t;
  if (canvas.width !== innerWidth || canvas.height !== innerHeight) { // telefon yan çevrildi
    canvas.width = innerWidth;
    canvas.height = innerHeight;
  }
  g.clearRect(0, 0, canvas.width, canvas.height);
  bits = bits.filter(b => (b.life -= dt) > 0 && b.y < canvas.height + 20);
  for (const b of bits) {
    b.vy += b.gravity * dt;
    b.vx *= 1 - b.drag * dt;
    b.vy *= 1 - b.drag * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.turn += b.spin * dt;
    g.globalAlpha = Math.min(1, b.life * 2);
    g.fillStyle = b.color;
    if (b.round) {
      g.beginPath();
      g.arc(b.x, b.y, b.size / 2, 0, 7);
      g.fill();
    } else { // dönen kâğıt parçası
      const h = b.size * Math.abs(Math.cos(b.turn)) + 1;
      g.fillRect(b.x - b.size / 2, b.y - h / 2, b.size, h);
    }
  }
  if (bits.length) frame = requestAnimationFrame(loop);
  else if (timers.length) { frame = 0; }
  else stopFx();
}

function add(list) {
  if (still() || document.hidden) return;
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'fx';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.append(canvas);
    g = canvas.getContext('2d');
  }
  if (canvas.width !== innerWidth || canvas.height !== innerHeight) {
    canvas.width = innerWidth;
    canvas.height = innerHeight;
  }
  bits = bits.concat(list).slice(-500);
  if (!frame) { last = performance.now(); frame = requestAnimationFrame(loop); }
}

const pick = () => COLORS[Math.floor(Math.random() * COLORS.length)];

/** x, y: ekranın 0-1 oranı. Parçalar yukarı saçılıp süzülerek düşer. */
export function confetti(count = 60, x = 0.5, y = 0.45) {
  const k = Math.min(innerHeight, 1000);
  add(Array.from({ length: count }, () => {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, v = k * (0.5 + Math.random() * 0.9);
    return {
      x: innerWidth * x, y: innerHeight * y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      gravity: k * 1.1, drag: 1.1, size: 7 + Math.random() * 7, spin: 4 + Math.random() * 9, turn: Math.random() * 6,
      life: 2.2 + Math.random() * 1.2, color: pick(), round: false,
    };
  }));
}

function firework() {
  const x = innerWidth * (0.12 + Math.random() * 0.76), y = innerHeight * (0.12 + Math.random() * 0.3), color = pick();
  add(Array.from({ length: 46 }, (_, i) => {
    const a = i / 46 * Math.PI * 2, v = (i % 2 ? 1 : 0.6) * innerHeight * 0.42;
    return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, gravity: innerHeight * 0.18, drag: 2.2, size: 5, spin: 0, turn: 0,
      life: 1.1 + Math.random() * 0.5, color: i % 5 ? color : '#fff', round: true };
  }));
}

/** delay ms sonra fn çalışır; stopFx() bekleyenleri iptal eder. */
export function later(delay, fn) {
  const id = setTimeout(() => { timers = timers.filter(t => t !== id); fn(); }, delay);
  timers.push(id);
}

export function fireworks(shots = 9) {
  for (let i = 0; i < shots; i++) later(i * 480, firework);
}

export function stopFx() {
  timers.forEach(clearTimeout);
  timers = [];
  cancelAnimationFrame(frame);
  frame = 0;
  bits = [];
  canvas?.remove();
  canvas = g = null;
}
