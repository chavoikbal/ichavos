// İchavos — JSON veri yükleyici, kategori haritaları ve bellek içi önbellek
import { getAll } from './db.js';
import { normalizeText } from './utils.js';

export const FOOD_CATEGORIES = [
  { id: 'all', label: 'Tümü' },
  { id: 'protein', label: 'Proteinler' },
  { id: 'tahil', label: 'Pilav, Makarna & Tahıl' },
  { id: 'baklagil', label: 'Baklagiller' },
  { id: 'ana_yemek', label: 'Kebap, Köfte, Döner & Pide' },
  { id: 'ev_yemegi', label: 'Ev & Tencere Yemekleri' },
  { id: 'corba', label: 'Çorbalar' },
  { id: 'sut_kahvalti', label: 'Süt & Kahvaltılık' },
  { id: 'ekmek_hamur', label: 'Ekmek, Lavaş & Börek' },
  { id: 'sebze', label: 'Sebze, Patates & Salata' },
  { id: 'meyve', label: 'Meyveler' },
  { id: 'yag_kuruyemis_sos', label: 'Yağ, Kuruyemiş & Sos' },
  { id: 'takviye_icecek', label: 'Takviye & İçecek' },
  { id: 'fastfood_tatli', label: 'Fast-Food & Tatlı' }
];
export const foodCategoryLabel = (id) => (FOOD_CATEGORIES.find((c) => c.id === id) || { label: 'Diğer' }).label;

export const EXERCISE_CATEGORIES = [
  { id: 'boks', label: 'Boks', trackingType: 'rounds_or_time' },
  { id: 'fitness', label: 'Fitness', trackingType: 'sets_reps_weight' },
  { id: 'kardiyo', label: 'Kardiyo', trackingType: 'time_distance' }
];
export const exerciseCategoryLabel = (id) => (EXERCISE_CATEGORIES.find((c) => c.id === id) || { label: id }).label;

export const FITNESS_MUSCLE_GROUPS = [
  { id: 'gogus', label: 'Göğüs' },
  { id: 'sirt', label: 'Sırt' },
  { id: 'omuz', label: 'Omuz' },
  { id: 'biceps', label: 'Biceps' },
  { id: 'triceps', label: 'Triceps' },
  { id: 'onkol', label: 'Önkol' },
  { id: 'bacak', label: 'Bacak' },
  { id: 'kalca', label: 'Kalça' },
  { id: 'kalf', label: 'Kalf' },
  { id: 'core', label: 'Core / Karın' },
  { id: 'boyun', label: 'Boyun' },
  { id: 'atletik', label: 'Atletik & Güç' }
];
export const MUSCLE_LABELS = Object.fromEntries([
  ...FITNESS_MUSCLE_GROUPS.map((g) => [g.id, g.label]),
  ['tam_vucut', 'Tam Vücut'],
  ['kardiyo', 'Kardiyo']
]);
export const muscleLabel = (id) => MUSCLE_LABELS[id] || id || '';

const cache = {
  foods: [],
  exercises: [],
  themes: [],
  customFoods: [],
  customExercises: [],
  foodMap: new Map(),
  exerciseMap: new Map(),
  themeMap: new Map(),
  loadErrors: []
};

async function fetchJSON(relPath) {
  const url = new URL(relPath, import.meta.url);
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${relPath} yüklenemedi (${res.status})`);
  return res.json();
}

function prepFood(f) {
  if (!f || !f.id || !f.per100g) return null;
  f.units = f.units && typeof f.units === 'object' ? f.units : { gr: 1 };
  if (!f.units.gr) f.units.gr = 1;
  if (!f.defaultUnit || !f.units[f.defaultUnit]) f.defaultUnit = 'gr';
  f._search = [normalizeText(f.name), ...(f.aliases || []).map(normalizeText)].filter(Boolean);
  return f;
}
function prepExercise(e) {
  if (!e || !e.id) return null;
  e.intensityMultipliers = e.intensityMultipliers || { hafif: 0.8, orta: 1.0, yuksek: 1.28 };
  e.met = Number(e.met) || 5;
  e._search = [normalizeText(e.name), ...(e.aliases || []).map(normalizeText)].filter(Boolean);
  return e;
}

function rebuildMaps() {
  cache.foodMap = new Map();
  for (const f of cache.foods) cache.foodMap.set(f.id, f);
  for (const f of cache.customFoods) cache.foodMap.set(f.id, f);
  cache.exerciseMap = new Map();
  for (const e of cache.exercises) cache.exerciseMap.set(e.id, e);
  for (const e of cache.customExercises) cache.exerciseMap.set(e.id, e);
}

export async function loadData() {
  const results = await Promise.allSettled([
    fetchJSON('../data/foods.json'),
    fetchJSON('../data/exercises.json'),
    fetchJSON('../data/themes.json')
  ]);
  const [foods, exercises, themes] = results.map((r, i) => {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) return r.value;
    cache.loadErrors.push(['foods.json', 'exercises.json', 'themes.json'][i]);
    return [];
  });
  cache.foods = foods.map(prepFood).filter(Boolean);
  cache.exercises = exercises.map(prepExercise).filter(Boolean);
  cache.themes = themes.filter((t) => t && t.id && t.palette);
  cache.themeMap = new Map(cache.themes.map((t) => [t.id, t]));
  await refreshCustom();
  return cache;
}

export async function refreshCustom() {
  try {
    const [cf, ce] = await Promise.all([getAll('custom_foods'), getAll('custom_exercises')]);
    cache.customFoods = cf.map(prepFood).filter(Boolean);
    cache.customExercises = ce.map(prepExercise).filter(Boolean);
  } catch (_) {
    cache.customFoods = [];
    cache.customExercises = [];
  }
  rebuildMaps();
}

export const loadErrors = () => cache.loadErrors;
export const allFoods = () => [...cache.customFoods, ...cache.foods];
export const getFood = (id) => cache.foodMap.get(id) || null;
export const allExercises = () => [...cache.customExercises, ...cache.exercises];
export const getExercise = (id) => cache.exerciseMap.get(id) || null;
export const getThemes = () => cache.themes;
export const getTheme = (id) => cache.themeMap.get(id) || cache.themeMap.get('dark') || cache.themes[0] || FALLBACK_THEME;
export const prepCustomFood = prepFood;
export const prepCustomExercise = prepExercise;

/** themes.json yüklenemezse bile uygulamanın çalışması için güvenli varsayılan */
export const FALLBACK_THEME = {
  id: 'dark',
  name: 'İchavos Koyu',
  subtitle: 'Disiplin • Odak',
  tag: 'İCHAVOS',
  type: 'system',
  mode: 'dark',
  icon: './assets/icons/icon-192.png',
  bgImage: null,
  bgStyle: { opacity: 0.24, blurPx: 1 },
  quoteRotationSec: 14,
  quotes: ['Disiplin, motivasyonun bittiği yerde başlar.', 'Bugün yaptığın, yarın olduğun kişidir.'],
  prMessages: ['Yeni rekor! Sınırını yeniden çizdin.'],
  goalMessages: ['Günlük hedef tamam!'],
  palette: {
    bg: '#0A0A0C',
    surface: 'rgba(22, 20, 26, 0.84)',
    surfaceAlt: 'rgba(34, 30, 40, 0.88)',
    text: '#F7F5F8',
    textMuted: '#A9A2B0',
    primary: '#E11D48',
    secondary: '#FFB703',
    border: 'rgba(225, 29, 72, 0.22)',
    accentGlow: 'rgba(225, 29, 72, 0.28)'
  }
};
