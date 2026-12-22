// İchavos — Global durum, profil kalıcılığı ve olay veri yolu
import { get, put } from './db.js';
import { todayStr } from './utils.js';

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
  bgSettings: { useCustomPhoto: false, overlayOpacity: 0.24, blurPx: 1 }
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

function mergeProfile(saved) {
  const base = structuredCloneSafe(DEFAULT_PROFILE);
  if (!saved || typeof saved !== 'object') return base;
  return {
    ...base,
    ...saved,
    id: 'main',
    targets: { ...base.targets, ...(saved.targets || {}) },
    bgSettings: { ...base.bgSettings, ...(saved.bgSettings || {}) }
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
