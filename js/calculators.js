// İchavos — Matematiksel hesaplama motoru (BMR/TDEE, MET, denge, PR/1RM, hacim, seri, öneri)
import { round1, addDays, todayStr, parseNum } from './utils.js';

const safeNum = (v, fallback = 0) => {
  const n = typeof v === 'string' ? parseNum(v) : Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export const ACTIVITY_LEVELS = [
  { value: 1.2, label: 'Hareketsiz (masa başı)' },
  { value: 1.375, label: 'Hafif aktif (haftada 1–3 gün)' },
  { value: 1.55, label: 'Orta aktif (haftada 3–5 gün)' },
  { value: 1.725, label: 'Çok aktif (haftada 6–7 gün)' },
  { value: 1.9, label: 'Ekstra aktif (günde 2 idman / ağır iş)' }
];
export const GOAL_TYPES = [
  { value: 'cut', label: 'Yağ Yakımı' },
  { value: 'maintain', label: 'Koruma' },
  { value: 'bulk', label: 'Kas Kazanımı' }
];

// ---------- 1. Mifflin-St Jeor ----------
export function calcBMR({ weightKg, heightCm, age, gender }) {
  const w = safeNum(weightKg, 75) || 75;
  const h = safeNum(heightCm, 175) || 175;
  const a = safeNum(age, 25) || 25;
  const base = 10 * w + 6.25 * h - 5 * a;
  return Math.round(gender === 'female' ? base - 161 : base + 5);
}
export const calcTDEE = (profile) => Math.round(calcBMR(profile) * (safeNum(profile.activityLevel, 1.2) || 1.2));

export function calcTargetKcal(tdee, goalType) {
  const t = safeNum(tdee, 2200);
  if (goalType === 'cut') return Math.max(1200, Math.round(t - 450));
  if (goalType === 'bulk') return Math.round(t + 300);
  return Math.round(t);
}

export function calcDefaultMacros(kcal, weightKg) {
  const k = safeNum(kcal, 2200);
  const w = safeNum(weightKg, 75) || 75;
  const protein = Math.round(2.0 * w);
  const fat = Math.round((k * 0.25) / 9);
  const carbs = Math.round(Math.max(50, (k - protein * 4 - fat * 9) / 4));
  return { protein, carbs, fat };
}

export function computeTargets(profile) {
  const bmr = calcBMR(profile);
  const tdee = Math.round(bmr * (safeNum(profile.activityLevel, 1.2) || 1.2));
  const kcal = calcTargetKcal(tdee, profile.goalType);
  return { bmr, tdee, kcal, ...calcDefaultMacros(kcal, profile.weightKg) };
}

// ---------- 2. MET kalori yakımı ----------
export function effectiveWeight(profile) {
  return safeNum(profile?.weightKg, 75) || 75;
}

/** Antrenman süresi (dk) — kategoriye göre */
export function workoutDurationMin(entry) {
  if (!entry) return 0;
  if (entry.category === 'boks') {
    const cnt = safeNum(entry.rounds?.count, 0);
    const rMin = safeNum(entry.rounds?.roundMin, 0);
    if (cnt > 0 && rMin > 0) return round1(cnt * rMin);
    return Math.max(0, safeNum(entry.durationMin, 0));
  }
  if (entry.category === 'fitness') {
    const d = safeNum(entry.durationMin, 0);
    if (d > 0) return d;
    const setCount = (entry.sets || []).filter((s) => safeNum(s.reps, 0) > 0).length;
    return round1(setCount * 2.5);
  }
  return Math.max(0, safeNum(entry.durationMin, 0));
}

export function calcBurned(met, intensityMult, weightKg, minutes) {
  const v = safeNum(met, 0) * safeNum(intensityMult, 1) * (safeNum(weightKg, 75) || 75) * (Math.max(0, safeNum(minutes, 0)) / 60);
  return Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0;
}

export function calcWorkoutCalories(entry, exercise, profile) {
  const minutes = workoutDurationMin(entry);
  const mult = exercise?.intensityMultipliers?.[entry.intensity || 'orta'] ?? 1;
  return calcBurned(exercise?.met ?? 5, mult, effectiveWeight(profile), minutes);
}

/** Kardiyo: ortalama hız (km/sa) ve tempo (dk/km) */
export function speedPace(distanceKm, minutes) {
  const d = safeNum(distanceKm, 0);
  const m = safeNum(minutes, 0);
  if (!(d > 0) || !(m > 0)) return null;
  const speed = d / (m / 60);
  const pace = m / d;
  const pm = Math.floor(pace);
  const ps = Math.round((pace - pm) * 60);
  return { speed: round1(speed), paceLabel: `${ps === 60 ? pm + 1 : pm}:${String(ps === 60 ? 0 : ps).padStart(2, '0')}` };
}

// ---------- 3. Günlük denge ----------
export function sumFoods(logs) {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const l of logs || []) {
    t.kcal += safeNum(l.kcal, 0);
    t.protein += safeNum(l.protein, 0);
    t.carbs += safeNum(l.carbs, 0);
    t.fat += safeNum(l.fat, 0);
  }
  return { kcal: Math.round(t.kcal), protein: round1(t.protein), carbs: round1(t.carbs), fat: round1(t.fat) };
}
export const sumBurned = (workouts) => Math.round((workouts || []).reduce((a, w) => a + Math.max(0, safeNum(w.caloriesBurned, 0)), 0));

export function dayBalance(foodLogs, workoutLogs, profile) {
  const intake = sumFoods(foodLogs);
  const burned = sumBurned(workoutLogs);
  const targets = profile?.targets || { kcal: 2200, protein: 165 };
  const targetKcal = safeNum(targets.kcal, 2200);
  const targetProt = safeNum(targets.protein, 165);
  const effectiveTarget = profile?.addBurnedToBudget ? targetKcal + burned : targetKcal;
  return {
    intake,
    burned,
    net: intake.kcal - burned,
    effectiveTarget,
    remaining: effectiveTarget - intake.kcal,
    remainingProtein: round1(targetProt - intake.protein)
  };
}

// ---------- 4. PR, 1RM, hacim ----------
export function epley1RM(weightKg, reps) {
  const w = Math.max(0, safeNum(weightKg, 0));
  const r = Math.max(0, safeNum(reps, 0));
  if (r > 1 && w > 0) return Math.round(w * (1 + r / 30));
  return Math.round(w);
}

export function totalVolume(sets) {
  return Math.round((sets || []).reduce((a, s) => {
    const w = safeNum(s.weightKg, 0);
    const r = safeNum(s.reps, 0);
    return w > 0 && r > 0 ? a + w * r : a;
  }, 0));
}

/** Bir log listesindeki en iyi set (max ağırlık, eşitlikte max tekrar) */
export function bestSet(sets) {
  let best = null;
  for (const s of sets || []) {
    const w = Number(s.weightKg) || 0;
    const r = Number(s.reps) || 0;
    if (w <= 0 || r <= 0) continue;
    if (!best || w > best.weightKg || (w === best.weightKg && r > best.reps)) best = { weightKg: w, reps: r };
  }
  return best;
}

/** Tüm fitness geçmişinden hareket bazlı PR tablosu */
export function computePRs(workoutLogs) {
  const map = new Map();
  for (const log of workoutLogs || []) {
    if (log.category !== 'fitness' || !Array.isArray(log.sets)) continue;
    const b = bestSet(log.sets);
    if (!b) continue;
    const cur = map.get(log.exerciseId);
    if (!cur || b.weightKg > cur.weightKg || (b.weightKg === cur.weightKg && b.reps > cur.reps) ||
      (b.weightKg === cur.weightKg && b.reps === cur.reps && log.date < cur.date)) {
      map.set(log.exerciseId, {
        exerciseId: log.exerciseId,
        exerciseName: log.exerciseName,
        muscleGroup: log.muscleGroup,
        weightKg: b.weightKg,
        reps: b.reps,
        est1RM: epley1RM(b.weightKg, b.reps),
        date: log.date
      });
    }
  }
  return [...map.values()].sort((a, b) => b.est1RM - a.est1RM);
}

/** Yeni seans önceki max ağırlığı aşıyor mu? (önceki kayıt yoksa PR sayılmaz) */
export function detectPR(previousLogs, newEntry) {
  if (newEntry.category !== 'fitness') return null;
  const nb = bestSet(newEntry.sets);
  if (!nb) return null;
  let prevMax = 0;
  for (const l of previousLogs || []) {
    if (l.exerciseId !== newEntry.exerciseId || l.id === newEntry.id) continue;
    const b = bestSet(l.sets);
    if (b && b.weightKg > prevMax) prevMax = b.weightKg;
  }
  if (prevMax > 0 && nb.weightKg > prevMax) {
    return {
      exerciseId: newEntry.exerciseId,
      exerciseName: newEntry.exerciseName,
      weightKg: nb.weightKg,
      reps: nb.reps,
      est1RM: epley1RM(nb.weightKg, nb.reps),
      previousMax: prevMax,
      date: newEntry.date
    };
  }
  return null;
}

// ---------- 5. Seri (streak) ----------
/** @param {Set<string>|string[]} activeDates kayıt olan günler */
export function calcStreak(activeDates, today = todayStr()) {
  const set = activeDates instanceof Set ? activeDates : new Set(activeDates);
  let day = set.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (set.has(day)) {
    count++;
    day = addDays(day, -1);
    if (count > 3660) break;
  }
  return count;
}

/**
 * Takviye checklist serisi: aktif tüm takviyelerin eksiksiz işaretlendiği ardışık gün sayısı.
 * Bugün henüz tamamlanmamışsa dünden geriye sayar.
 */
export function calcSupplementStreak(supplements, supplementLogs, refDate = todayStr()) {
  if (!Array.isArray(supplements) || supplements.length === 0) return 0;
  if (!supplementLogs || typeof supplementLogs !== 'object') return 0;
  const activeIds = supplements.map((s) => s.id).filter(Boolean);
  if (activeIds.length === 0) return 0;

  const isDayComplete = (dateStr) => {
    const checked = supplementLogs[dateStr];
    if (!Array.isArray(checked) || checked.length === 0) return false;
    const set = new Set(checked);
    return activeIds.every((id) => set.has(id));
  };

  let day = isDayComplete(refDate) ? refDate : addDays(refDate, -1);
  let count = 0;
  while (isDayComplete(day)) {
    count++;
    day = addDays(day, -1);
    if (count > 3660) break;
  }
  return count;
}

// ---------- 11.1. Kalan makroya göre akıllı öneri ----------
const SUGGEST_CATEGORIES = ['protein', 'sut_kahvalti', 'takviye_icecek'];

/**
 * @returns {{food, amount, unit, grams, kcal, protein, carbs, fat}[]}
 */
export function suggestForRemaining(pool, remainingProtein, remainingKcal, { max = 5 } = {}) {
  if (!(remainingProtein >= 10) || !(remainingKcal >= 100)) return [];
  let cands = pool.filter((f) => f.per100g && f.per100g.protein >= 12 && SUGGEST_CATEGORIES.includes(f.category) && f.per100g.kcal > 0);
  const ready = cands.filter((f) => f.state !== 'raw');
  if (ready.length >= max) cands = ready;
  // protein yoğunluğu (protein kalorisi / toplam kalori) — temiz kaynaklar önde
  cands.sort((a, b) => (b.per100g.protein * 4) / b.per100g.kcal - (a.per100g.protein * 4) / a.per100g.kcal);

  const out = [];
  const usedGroups = new Set();
  const catCount = {};
  for (const food of cands) {
    if (out.length >= max) break;
    const group = (food._search?.[0] || food.name).split(' ')[0];
    if (usedGroups.has(group)) continue;
    if ((catCount[food.category] || 0) >= 2 && cands.length > max * 2) continue;

    const p100 = food.per100g;
    let grams = Math.round((remainingProtein / p100.protein) * 100);
    const kcalAt = (g) => (p100.kcal * g) / 100;
    if (kcalAt(grams) > remainingKcal) grams = Math.floor((remainingKcal / p100.kcal) * 100);
    const units = food.units || {};
    let unit = 'gr';
    let amount = grams;
    if (units.olcek) {
      grams = Math.min(grams, units.olcek * 2);
      amount = Math.max(0.5, Math.floor((grams / units.olcek) * 2) / 2);
      unit = 'olcek';
      grams = amount * units.olcek;
    } else if (food.defaultUnit === 'adet' && units.adet) {
      grams = Math.min(grams, 250);
      amount = Math.max(1, Math.floor(grams / units.adet));
      unit = 'adet';
      grams = amount * units.adet;
    } else {
      grams = Math.min(grams, 250);
      grams = Math.floor(grams / 5) * 5;
      amount = grams;
      if (food.defaultUnit === 'ml' && units.ml) { unit = 'ml'; amount = Math.round(grams / units.ml); }
    }
    if (grams < 30) continue;
    const f = grams / 100;
    const kcal = Math.round(p100.kcal * f);
    if (kcal > remainingKcal + 5) continue;
    out.push({
      food, amount, unit, grams,
      kcal,
      protein: round1(p100.protein * f),
      carbs: round1((p100.carbs || 0) * f),
      fat: round1((p100.fat || 0) * f)
    });
    usedGroups.add(group);
    catCount[food.category] = (catCount[food.category] || 0) + 1;
  }
  return out;
}
