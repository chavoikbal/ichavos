// İchavos — Global durum, profil kalıcılığı ve olay veri yolu
import { get, put } from './db.js';
import { todayStr } from './utils.js';

export const DEFAULT_SUPPLEMENTS = Object.freeze([
  { id: 'supp_kreatin', name: 'Kreatin', dose: '' },
  { id: 'supp_omega3', name: 'Omega-3', dose: '' },
  { id: 'supp_magnezyum', name: 'Magnezyum', dose: '' },
  { id: 'supp_multivitamin', name: 'Multivitamin', dose: '' }
]);

export const DEFAULT_PROFILE = Object.freeze({
  id: 'main',
  weightKg: 75,
  heightCm: 175,
  age: 25,
  gender: 'male',
  activityLevel: 1.55,
  goalType: 'maintain',
  targets: { kcal: 2200, protein: 165, carbs: 240, fat: 65, isManual: false },
  addBurnedToBudget: false,
  waterTargetMl: 3000,
  dismissedProfileBanner: false,
  themeId: 'ronnie',
  bgSettings: { useCustomPhoto: false, overlayOpacity: 0.24, blurPx: 1 },
  supplements: DEFAULT_SUPPLEMENTS,
  supplementLogs: {}
});

export const state = {
  date: todayStr(),
  profile: structuredCloneSafe(DEFAULT_PROFILE),
  view: 'ozet',
  streak: 0
};

function structuredCloneSafe(obj) {
  return JSON.parse(JSON.stringify(obj));
}

const listeners = new Map();

export function on(evt, fn) {
  if (!listeners.has(evt)) listeners.set(evt, new Set());
  listeners.get(evt).add(fn);
  return () => listeners.get(evt)?.delete(fn);
}

export function emit(evt, payload) {
  const set = listeners.get(evt);
  if (!set) return;
  for (const fn of [...set]) {
    try { fn(payload); } catch (err) { console.warn('[İchavos] olay dinleyici hatası', evt, err); }
  }
}

function sanitizeSupplements(list, fallback) {
  if (list === undefined) return fallback.map((s) => ({ ...s }));
  if (!Array.isArray(list)) return fallback.map((s) => ({ ...s }));
  return list
    .filter((item) => item && typeof item === 'object' && typeof item.id === 'string' && item.id.trim() && typeof item.name === 'string' && item.name.trim())
    .map((item) => ({
      id: item.id.trim(),
      name: item.name.trim(),
      dose: typeof item.dose === 'string' ? item.dose.trim() : ''
    }));
}

function sanitizeSupplementLogs(logs) {
  if (!logs || typeof logs !== 'object' || Array.isArray(logs)) return {};
  const clean = {};
  for (const [dateKey, ids] of Object.entries(logs)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !Array.isArray(ids)) continue;
    clean[dateKey] = [...new Set(ids.filter((id) => typeof id === 'string' && id.trim()))];
  }
  return clean;
}

function mergeProfile(saved) {
  const base = structuredCloneSafe(DEFAULT_PROFILE);
  if (!saved || typeof saved !== 'object') return base;
  return {
    ...base,
    ...saved,
    id: 'main',
    targets: { ...base.targets, ...(saved.targets || {}) },
    bgSettings: { ...base.bgSettings, ...(saved.bgSettings || {}) },
    supplements: sanitizeSupplements(saved.supplements, base.supplements),
    supplementLogs: sanitizeSupplementLogs(saved.supplementLogs)
  };
}

export async function loadProfile() {
  let saved = null;
  try { saved = await get('profile', 'main'); } catch (_) { saved = null; }
  state.profile = mergeProfile(saved);
  if (!saved) {
    try { await put('profile', state.profile); } catch (_) { /* yok say */ }
  }
  return state.profile;
}

export async function saveProfile(patch = {}) {
  const next = mergeProfile({ ...state.profile, ...patch });
  if (patch.targets) next.targets = { ...state.profile.targets, ...patch.targets };
  if (patch.bgSettings) next.bgSettings = { ...state.profile.bgSettings, ...patch.bgSettings };
  state.profile = next;
  await put('profile', next);
  emit('profile', next);
  return next;
}

export function setDate(date) {
  if (!date || date === state.date) return;
  state.date = date;
  emit('date', date);
}

/** Herhangi bir kullanıcı verisi değiştiğinde çağrılır */
export function dataChanged(kind = 'any') {
  emit('data', kind);
}
