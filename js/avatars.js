// Yılbaşı avatarları: sebze/meyve gövdesi × göz × ağız × aksesuar = 960 farklı karakter.
// Her karakter tek bir sayıdır; görsel dosya indirilmez, telefonda anında çizilir.
const LEAF = '<path fill="#58b368" d="M32 20c-6-4-9-10-7-14 4 1 6 4 7 8 1-4 3-7 7-8 2 4-1 10-7 14z"/>';
const STAR = '<path fill="#58b368" d="M32 27 21 23l6-3-2-6 7 4 7-4-2 6 6 3z"/>';

const BODIES = [
  ['Domates', '<ellipse cx="32" cy="45" rx="24" ry="22" fill="#e8503c"/>' + STAR],
  ['Havuç', LEAF + '<path fill="#f58a2c" d="M13 27c0-8 9-10 19-10s19 2 19 10c0 16-10 34-19 41-9-7-19-25-19-41z"/>'],
  ['Mısır', '<ellipse cx="32" cy="41" rx="18" ry="25" fill="#fbd13f"/><path fill="#58b368" d="M10 42c2 17 10 25 22 26 12-1 20-9 22-26-8 4-12 8-14 16H24c-2-8-6-12-14-16z"/>'],
  ['Patlıcan', '<path fill="#9a6fd3" d="M32 16c10 0 13 8 15 16 3 8 7 12 7 20 0 10-9 16-22 16S10 62 10 52c0-8 4-12 7-20 2-8 5-16 15-16z"/><path fill="#58b368" d="M20 23c3-7 7-9 12-9s9 2 12 9l-6-1-6 4-6-4z"/>'],
  ['Armut', '<path fill="#b4d64a" d="M32 16c8 0 11 6 12 14 1 6 10 10 10 21 0 11-9 17-22 17s-22-6-22-17c0-11 9-15 10-21 1-8 4-14 12-14z"/><path fill="none" stroke-width="4" d="M32 17c0-5 2-8 5-10"/>'],
  ['Turp', LEAF + '<path fill="#f06a9d" d="M10 38c0-12 10-19 22-19s22 7 22 19c0 14-13 22-20 25l-2 6-2-6c-7-3-20-11-20-25z"/>'],
  ['Mantar', '<path fill="#fbeed9" d="M19 38h26l3 24c0 4-6 6-16 6s-16-2-16-6z"/><path fill="#d9483b" d="M6 39c0-14 11-22 26-22s26 8 26 22c0 4-52 4-52 0z"/><g fill="#fff" stroke="none"><circle cx="15" cy="33" r="4"/><circle cx="48" cy="32" r="4.5"/><circle cx="32" cy="32" r="4"/></g>', 11],
  ['Balkabağı', '<ellipse cx="32" cy="46" rx="26" ry="21" fill="#f39335"/><path fill="none" stroke="#c96a12" d="M24 26c-9 8-9 32 0 40M40 26c9 8 9 32 0 40"/><path fill="#58b368" d="M29 26l1-9h6l-1 9z"/>'],
  ['Yaban mersini', '<circle cx="32" cy="45" r="22" fill="#6c8fe8"/><path fill="#4668bd" d="M23 26l3-7 6 4 6-4 3 7-9 4z"/>'],
  ['Çilek', '<path fill="#ee4a5f" d="M32 68C20 64 10 48 10 35c0-10 9-15 22-15s22 5 22 15c0 13-10 29-22 33z"/><path stroke="#ffd98a" d="M17 45v2M47 45v2M24 56v2M40 56v2M32 61v2"/>' + STAR],
];

const eye = (x, r = 5) => `<circle cx="${x}" cy="36" r="${r}" fill="#fff"/><circle cx="${x + 1}" cy="36.5" r="${r - 2.6}" fill="#1b2433" stroke="none"/>`;
const EYES = [
  eye(24) + eye(40),
  eye(24, 6) + eye(40, 4.4),
  '<path fill="none" stroke-width="3" d="M19 37q5-6 10 0M35 37q5-6 10 0"/>',
  eye(24) + '<path fill="none" stroke-width="3" d="M35 36h10"/>',
];
const MOUTHS = [
  '<path fill="none" stroke-width="2.6" d="M26 45q6 6 12 0"/>',
  '<path fill="#7c1d2b" d="M25 44h14q-1 9-7 9t-7-9z"/>',
  '<ellipse cx="32" cy="47" rx="3.4" ry="4" fill="#7c1d2b"/>',
  '<path fill="none" stroke-width="2.6" d="M27 47q6 2 10-3"/>',
];
const MOODS = {
  good: '<path fill="#7c1d2b" d="M23 43h18q-1 12-9 12t-9-12z"/><path fill="#fff" stroke="none" d="M25 44h14v3H25z"/>',
  bad: '<path fill="none" stroke-width="2.6" d="M26 50q6-7 12 0"/>',
};
const EXTRAS = [
  // Noel şapkası, ponponlu bere, kulaklık, geyik boynuzu, atkı, parti şapkası
  '<path fill="#d62f3a" d="M16 20C17 6 33-1 47 6c5 3 8 9 7 15-3-4-6-6-9-6l2 6z"/><rect x="13" y="17" width="37" height="8" rx="4" fill="#fff"/><circle cx="54" cy="23" r="4.5" fill="#fff"/>',
  '<circle cx="32" cy="2" r="4.5" fill="#fff"/><path fill="#2f74d0" d="M14 20C14 9 22 5 32 5s18 4 18 15z"/><rect x="12" y="17" width="40" height="8" rx="4" fill="#ffcf4a"/>',
  '<path fill="none" stroke-width="5" d="M9 37C9 8 55 8 55 37"/><path fill="none" stroke="#ffcf4a" stroke-width="2" d="M9 37C9 8 55 8 55 37"/><rect x="3" y="30" width="11" height="16" rx="5.5" fill="#d62f3a"/><rect x="50" y="30" width="11" height="16" rx="5.5" fill="#d62f3a"/>',
  '<g fill="none" stroke="#1b2433" stroke-width="6"><path d="M21 20C14 15 11 8 12 0M14 10 5 6M43 20c7-5 10-12 9-20M50 10l9-4"/></g><g fill="none" stroke="#b98350" stroke-width="3"><path d="M21 20C14 15 11 8 12 0M14 10 5 6M43 20c7-5 10-12 9-20M50 10l9-4"/></g>',
  '<path fill="#d62f3a" d="M40 60l9-1 2 11-9 1z"/><path fill="#d62f3a" d="M11 56c11 6 31 6 42 0l1 7c-12 7-32 7-44 0z"/><path stroke="#fff" d="M19 60.5l-1 5M28 62v5M37 62v5M46 60l1 5"/>',
  '<path fill="#8f5fd6" d="M19 22 32-1l13 23q-13 5-26 0z"/><g fill="#ffcf4a" stroke="none"><circle cx="31" cy="10" r="2"/><circle cx="27" cy="18" r="2"/><circle cx="37" cy="18" r="2"/></g><circle cx="32" cy="0" r="4" fill="#ffcf4a"/>',
];

export const AVATARS = BODIES.length * EYES.length * MOUTHS.length * EXTRAS.length;

/** n: karakter numarası. mood: 'good' | 'bad' yüz ifadesini değiştirir. */
export function avatar(n, mood = '') {
  let k = Math.abs(Math.trunc(Number(n) || 0)) % AVATARS;
  const take = list => { const v = list[k % list.length]; k = Math.floor(k / list.length); return v; };
  const [name, body, dy = 0] = take(BODIES);
  const extra = take(EXTRAS), eyes = take(EYES), mouth = take(MOUTHS);
  return `<svg class="av" viewBox="-1 -6 66 78" role="img" aria-label="${name}"><g stroke="#1b2433" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${body}<g transform="translate(0 ${dy})">${eyes}${MOODS[mood] || mouth}</g>${extra}</g></svg>`;
}

/** Kullanılmayan rastgele bir karakter seçer. */
export function randomAvatar(used = []) {
  const taken = new Set(used);
  const free = Array.from({ length: AVATARS }, (_, i) => i).filter(i => !taken.has(i));
  return free[crypto.getRandomValues(new Uint32Array(1))[0] % free.length] ?? 0;
}
