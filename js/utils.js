// İchavos — Ortak saf yardımcılar (DOM bağımsız)

const TR_FOLD = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u' };

/** Türkçe küçük harf + ASCII katlama: "Zeytinyağı İÇ" → "zeytinyagi ic" */
export function foldTR(str) {
  if (str == null) return '';
  return String(str)
    .toLocaleLowerCase('tr-TR')
    .replace(/\u0307/g, '')
    .replace(/[çğıöşüâîû]/g, (ch) => TR_FOLD[ch] || ch);
}

/** Arama için: katla + noktalama → boşluk + tekil boşluk */
export function normalizeText(str) {
  return foldTR(str).replace(/[()\[\]{}"'`´’.,;:!?/\\|*_\-–—•]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** "78,5" / "78.5" / " 1,5 " → 78.5 ; geçersizse NaN */
export function parseNum(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  if (value == null) return NaN;
  const s = String(value).trim().replace(/\s+/g, '').replace(',', '.');
  if (s === '' || !/^-?\d*\.?\d+$/.test(s)) return NaN;
  return parseFloat(s);
}

export const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/** Türkçe sayı biçimi: 6450 → "6.450", 1.5 → "1,5" */
export function fmt(n, maxDigits = 1) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  return v.toLocaleString('tr-TR', { maximumFractionDigits: maxDigits });
}

export function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function uid(prefix = 'id') {
  const rnd = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${rnd}`;
}

// ---------- Tarih ----------
const pad = (n) => String(n).padStart(2, '0');

export function dateStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export const todayStr = () => dateStr(new Date());

export function parseDate(str) {
  const [y, m, d] = String(str).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}
export function addDays(str, n) {
  const d = parseDate(str);
  d.setDate(d.getDate() + n);
  return dateStr(d);
}
export function daysBetween(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / 86400000);
}
/** Son n günün tarih listesi (eskiden yeniye), endStr dahil */
export function lastNDays(n, endStr = todayStr()) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(addDays(endStr, -i));
  return out;
}

export const MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
export const MONTHS_LONG = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
export const DAYS_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
export const DAYS_LONG = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

/** "19 Ara" */
export function shortDate(str) {
  const d = parseDate(str);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}
/** "21 Aralık 2026, Pazartesi" */
export function longDate(str) {
  const d = parseDate(str);
  return `${d.getDate()} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}, ${DAYS_LONG[d.getDay()]}`;
}
/** "Bugün" / "Dün" / "Yarın" / "19 Ara Cum" */
export function relativeDay(str) {
  const diff = daysBetween(todayStr(), str);
  if (diff === 0) return 'Bugün';
  if (diff === -1) return 'Dün';
  if (diff === 1) return 'Yarın';
  const d = parseDate(str);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${DAYS_SHORT[d.getDay()]}`;
}

export function randomFrom(arr) {
  if (!Array.isArray(arr) || !arr.length) return '';
  return arr[Math.floor(Math.random() * arr.length)];
}

export function debounce(fn, ms = 200) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

/** Saat dilimine göre varsayılan öğün */
export function defaultMealType(date = new Date()) {
  const h = date.getHours();
  if (h >= 5 && h < 11) return 'kahvalti';
  if (h >= 11 && h < 16) return 'ogle';
  if (h >= 16 && h < 22) return 'aksam';
  return 'ara';
}

export const MEAL_TYPES = [
  { id: 'kahvalti', label: 'Kahvaltı' },
  { id: 'ogle', label: 'Öğle' },
  { id: 'aksam', label: 'Akşam' },
  { id: 'ara', label: 'Ara Öğün' },
  { id: 'hizli', label: 'Hızlı Kayıt' }
];
export const mealLabel = (id) => (MEAL_TYPES.find((m) => m.id === id) || MEAL_TYPES[4]).label;

/** "3:05" */
export function mmss(totalSec) {
  const s = Math.max(0, Math.ceil(totalSec));
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}
