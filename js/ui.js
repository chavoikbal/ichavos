// İchavos — Arayüz yardımcıları: ikonlar, toast, modal/çekmece, onay & seçim diyalogları
import { escapeHtml, relativeDay, todayStr } from './utils.js';

// ---------- İkonlar (satır içi SVG, harici dosya yok) ----------
const ICONS = {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  food: '<path d="M7 3v8a3 3 0 0 0 3 3v7"/><path d="M4 3v6a3 3 0 0 0 3 3"/><path d="M10 3v6"/><path d="M17 21V3c-2.2 1.3-3 4-3 7 0 2 1 3 3 3"/>',
  dumbbell: '<path d="M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>',
  story: '<rect x="6" y="2.5" width="12" height="19" rx="3"/><circle cx="12" cy="11" r="3"/><path d="M9.5 17.5h5"/>',
  flame: '<path d="M12 22c4 0 7-2.8 7-6.8 0-3.7-2.6-6-4.4-8.6-.6 2-1.6 3.1-2.8 3.6.2-3.2-1.2-6.2-4.3-8.2.4 3.5-1.6 5.6-3 7.6C3.4 11.6 5 22 12 22Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  chevL: '<path d="m15 18-6-6 6-6"/>',
  chevR: '<path d="m9 18 6-6-6-6"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4Z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  swap: '<path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  drop: '<path d="M12 3s6 6.4 6 11a6 6 0 0 1-12 0c0-4.6 6-11 6-11Z"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7Z"/>',
  play: '<path d="M7 4.5v15l12-7.5Z"/>',
  pause: '<path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/>',
  sound: '<path d="M4 9.5h4l5-4v13l-5-4H4Z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  mute: '<path d="M4 9.5h4l5-4v13l-5-4H4Z"/><path d="m17 9.5 5 5M22 9.5l-5 5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16Z"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0Z"/><path d="M8 6H4.5a3.5 3.5 0 0 0 3.6 4M16 6h3.5a3.5 3.5 0 0 1-3.6 4M12 13v4M8 21h8M9.5 17h5"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>',
  upload: '<path d="M12 20V9M7 14l5-5 5 5M4 4h16"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
  warn: '<path d="M12 3 2 21h20Z"/><path d="M12 10v5M12 18h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'
};

export function icon(name, size = 20, extraClass = '') {
  const body = ICONS[name] || ICONS.info;
  return `<svg class="ico ${extraClass}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function htmlToElement(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

// ---------- Toast ----------
let toastRoot = null;
function ensureToastRoot() {
  if (toastRoot && document.body.contains(toastRoot)) return toastRoot;
  toastRoot = document.createElement('div');
  toastRoot.className = 'toast-root';
  toastRoot.setAttribute('role', 'status');
  toastRoot.setAttribute('aria-live', 'polite');
  document.getElementById('app-frame')?.appendChild(toastRoot) || document.body.appendChild(toastRoot);
  return toastRoot;
}

/**
 * @param {string} message
 * @param {{type?:'success'|'error'|'info'|'warn'|'pr', duration?:number, iconHtml?:string, title?:string, action?:{label:string,onClick:Function}}} opts
 */
export function toast(message, opts = {}) {
  const root = ensureToastRoot();
  const type = opts.type || 'success';
  const defaultIcon = { success: icon('check', 18), error: icon('warn', 18), warn: icon('warn', 18), info: icon('info', 18), pr: icon('trophy', 18) }[type];
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.innerHTML = `
    <div class="toast-ico">${opts.iconHtml || defaultIcon}</div>
    <div class="toast-body">
      ${opts.title ? `<div class="toast-title">${escapeHtml(opts.title)}</div>` : ''}
      <div class="toast-msg">${escapeHtml(message)}</div>
      ${opts.action ? `<button type="button" class="btn btn-sm btn-primary toast-action">${escapeHtml(opts.action.label)}</button>` : ''}
    </div>
    <button type="button" class="toast-close" aria-label="Kapat">${icon('close', 16)}</button>`;
  const remove = () => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 260);
  };
  el.querySelector('.toast-close').addEventListener('click', remove);
  if (opts.action) {
    el.querySelector('.toast-action').addEventListener('click', () => { remove(); opts.action.onClick(); });
  }
  root.appendChild(el);
  while (root.children.length > 3) root.firstElementChild.remove();
  setTimeout(remove, opts.duration || (opts.action ? 6500 : 2600));
  return remove;
}

// ---------- Modal / Alt Çekmece ----------
const openStack = [];

/**
 * @param {{title?:string, body:string|Node, size?:'sheet'|'full'|'center', onClose?:Function, className?:string, headerExtra?:string}} opts
 * @returns {{el:HTMLElement, body:HTMLElement, close:Function}}
 */
export function openModal(opts) {
  const frame = document.getElementById('app-frame') || document.body;
  const overlay = document.createElement('div');
  overlay.className = `modal-overlay modal-${opts.size || 'sheet'} ${opts.className || ''}`;
  overlay.innerHTML = `
    <div class="modal-panel" role="dialog" aria-modal="true" ${opts.title ? `aria-label="${escapeHtml(opts.title)}"` : ''}>
      <div class="modal-grip" aria-hidden="true"></div>
      ${opts.title !== undefined ? `
      <div class="modal-head">
        <h2 class="modal-title">${escapeHtml(opts.title)}</h2>
        ${opts.headerExtra || ''}
        <button type="button" class="icon-btn modal-x" aria-label="Kapat">${icon('close', 20)}</button>
      </div>` : ''}
      <div class="modal-body"></div>
    </div>`;
  const body = overlay.querySelector('.modal-body');
  if (typeof opts.body === 'string') body.innerHTML = opts.body;
  else if (opts.body instanceof Node) body.appendChild(opts.body);

  let closed = false;
  const close = (result) => {
    if (closed) return;
    closed = true;
    overlay.classList.remove('in');
    overlay.classList.add('out');
    const idx = openStack.indexOf(api);
    if (idx >= 0) openStack.splice(idx, 1);
    setTimeout(() => overlay.remove(), 220);
    if (!openStack.length) document.body.classList.remove('modal-open');
    opts.onClose?.(result);
  };
  const api = { el: overlay, body, close };
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  overlay.querySelector('.modal-x')?.addEventListener('click', () => close());
  frame.appendChild(overlay);
  openStack.push(api);
  document.body.classList.add('modal-open');
  requestAnimationFrame(() => overlay.classList.add('in'));
  return api;
}

export function closeTopModal() {
  const top = openStack[openStack.length - 1];
  if (top) { top.close(); return true; }
  return false;
}

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTopModal(); });

export function confirmDialog(message, { title = 'Emin misin?', okText = 'Evet', cancelText = 'Vazgeç', danger = false } = {}) {
  return new Promise((resolve) => {
    let result = false;
    const m = openModal({
      title,
      size: 'center',
      body: `<p class="dialog-msg">${escapeHtml(message)}</p>
        <div class="btn-row">
          <button type="button" class="btn btn-ghost" data-r="0">${escapeHtml(cancelText)}</button>
          <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-r="1">${escapeHtml(okText)}</button>
        </div>`,
      onClose: () => resolve(result)
    });
    m.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      result = b.dataset.r === '1';
      m.close();
    });
  });
}

/** Seçenekli diyalog → seçilen value veya null */
export function choiceDialog(title, message, choices) {
  return new Promise((resolve) => {
    let result = null;
    const m = openModal({
      title,
      size: 'center',
      body: `${message ? `<p class="dialog-msg">${escapeHtml(message)}</p>` : ''}
        <div class="choice-list">
          ${choices.map((c, i) => `<button type="button" class="btn ${c.danger ? 'btn-danger' : i === 0 ? 'btn-primary' : 'btn-soft'} btn-block" data-i="${i}">
            ${escapeHtml(c.label)}${c.hint ? `<small>${escapeHtml(c.hint)}</small>` : ''}</button>`).join('')}
          <button type="button" class="btn btn-ghost btn-block" data-i="-1">Vazgeç</button>
        </div>`,
      onClose: () => resolve(result)
    });
    m.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      const i = Number(b.dataset.i);
      result = i >= 0 ? choices[i].value : null;
      m.close();
    });
  });
}

/** Tarih seçme diyaloğu → 'YYYY-MM-DD' veya null */
export function pickDateDialog(title, initial = todayStr()) {
  return new Promise((resolve) => {
    let result = null;
    const m = openModal({
      title,
      size: 'center',
      body: `<label class="field"><span>Tarih</span><input type="date" class="input" value="${initial}" max="2100-12-31"></label>
        <div class="btn-row"><button type="button" class="btn btn-ghost" data-r="0">Vazgeç</button><button type="button" class="btn btn-primary" data-r="1">Tamam</button></div>`,
      onClose: () => resolve(result)
    });
    m.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      if (b.dataset.r === '1') result = m.body.querySelector('input').value || null;
      m.close();
    });
  });
}

/** Metin girişi diyaloğu */
export function promptDialog(title, { label = '', value = '', placeholder = '', okText = 'Kaydet' } = {}) {
  return new Promise((resolve) => {
    let result = null;
    const m = openModal({
      title,
      size: 'center',
      body: `<label class="field"><span>${escapeHtml(label)}</span><input type="text" class="input" maxlength="60" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}"></label>
        <div class="btn-row"><button type="button" class="btn btn-ghost" data-r="0">Vazgeç</button><button type="button" class="btn btn-primary" data-r="1">${escapeHtml(okText)}</button></div>`,
      onClose: () => resolve(result)
    });
    const input = m.body.querySelector('input');
    setTimeout(() => input.focus(), 60);
    const submit = () => { const v = input.value.trim(); if (!v) { input.classList.add('invalid'); return; } result = v; m.close(); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    m.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      if (b.dataset.r === '1') submit(); else m.close();
    });
  });
}

// ---------- Tarih Çubuğu ----------
export function dateBarHTML(date) {
  const isToday = date === todayStr();
  return `
    <div class="date-bar card-glass">
      <button type="button" class="icon-btn" data-date-nav="-1" aria-label="Önceki gün">${icon('chevL', 22)}</button>
      <button type="button" class="date-label" data-date-pick aria-label="Tarih seç">
        ${icon('calendar', 16)}<span>${escapeHtml(relativeDay(date))}</span>
        ${!isToday ? '<em class="date-today-link" data-date-today>Bugüne dön</em>' : ''}
      </button>
      <input type="date" class="date-native" value="${date}" tabindex="-1" aria-hidden="true">
      <button type="button" class="icon-btn" data-date-nav="1" aria-label="Sonraki gün">${icon('chevR', 22)}</button>
    </div>`;
}

/** İnput değerini Türkçe ondalık destekli sayıya çevir */
export function numInput(el) {
  if (!el) return NaN;
  const s = String(el.value).trim().replace(',', '.');
  if (s === '') return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

export function setBusy(btn, busy, label) {
  if (!btn) return;
  btn.disabled = !!busy;
  if (label) btn.dataset.label = btn.dataset.label || btn.innerHTML;
  btn.innerHTML = busy && label ? label : (btn.dataset.label || btn.innerHTML);
}
