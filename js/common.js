export const $ = (sel, root = document) => root.querySelector(sel);

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const uid = (bytes = 8) =>
  [...crypto.getRandomValues(new Uint8Array(bytes))].map(b => b.toString(16).padStart(2, '0')).join('');

export const fmt = n => Number(n || 0).toLocaleString('tr-TR');
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Her şıkkın rengi ve simgesi: renk körlüğünde de ayırt edilsin diye ikisi birlikte kullanılır.
const ICONS = [
  '<path d="M16 5c-2-2-5-2-5-2s0 3 3 4c-6-1-10 3-10 10 0 6 5 11 12 11s12-5 12-11c0-7-4-11-10-10 3-1 4-4 4-4s-4 0-6 2z"/>',
  '<path d="M16 2s10 11 10 18a10 10 0 0 1-20 0C6 13 16 2 16 2z"/>',
  '<circle cx="16" cy="16" r="7"/><path d="M16 1v5M16 26v5M1 16h5M26 16h5M5.4 5.4l3.5 3.5M23.1 23.1l3.5 3.5M5.4 26.6l3.5-3.5M23.1 8.9l3.5-3.5" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/>',
  '<path d="M28 4C12 3 3 10 4 22c0 2 1 3 1 3C9 18 14 14 21 11 15 16 10 21 7 28l3 1 2-4c11 2 17-7 16-21z"/>',
];
export const NAMES = ['Domates', 'Damla', 'Güneş', 'Yaprak'];
export const icon = i => `<svg class="ico" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">${ICONS[i]}</svg>`;

let toastTimer;
export function toast(msg) {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 3500);
}
