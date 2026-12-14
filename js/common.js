export const $ = (sel, root = document) => root.querySelector(sel);

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const uid = (bytes = 8) =>
  [...crypto.getRandomValues(new Uint8Array(bytes))].map(b => b.toString(16).padStart(2, '0')).join('');

export const fmt = n => Number(n || 0).toLocaleString('tr-TR');
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Her şıkkın rengi ve simgesi: renk körlüğünde de ayırt edilsin diye ikisi birlikte kullanılır.
const ICONS = [
  '<path d="M13 3h6v5.3a11 11 0 1 1-6 0z"/>',
  '<path fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" d="M16 2v28M4 9l24 14M28 9 4 23M12 4l4 4 4-4M12 28l4-4 4 4M3.5 14l5.5-2-1-5.5M28.5 18 23 20l1 5.5M28.5 14 23 12l1-5.5M3.5 18 9 20l-1 5.5"/>',
  '<path d="m16 2 4.2 9.3 10.1 1.1-7.5 6.8 2.1 10L16 24.1 7.1 29.2l2.1-10-7.5-6.8 10.1-1.1z"/>',
  '<path d="M16 1 7 12h4l-6 7h5l-7 8h10v4h6v-4h10l-7-8h5l-6-7h4z"/>',
];
export const NAMES = ['Top süs', 'Kar tanesi', 'Yıldız', 'Çam'];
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
