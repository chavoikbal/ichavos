// İchavos — Yerel Türkçe doğal dil besin ayrıştırıcı (AI'sız)
import { foldTR, normalizeText, parseNum, round1 } from './utils.js';

export { foldTR };

/** Kanonik birim → eşanlamlılar (katlanmış biçimde eşleştirilir) */
export const UNIT_SYNONYMS = {
  gr: ['gr', 'g', 'gram', 'grm'],
  kg: ['kg', 'kilo', 'kilogram'],
  ml: ['ml', 'mililitre'],
  lt: ['lt', 'l', 'litre'],
  adet: ['adet', 'tane', 'ad'],
  yemek_kasigi: ['yemek kaşığı', 'yemek kasigi', 'yemek kasik', 'yk', 'y.k', 'kaşık', 'kasik'],
  tatli_kasigi: ['tatlı kaşığı', 'tatli kasigi', 'tk', 't.k', 'çay kaşığı', 'cay kasigi'],
  su_bardagi: ['su bardağı', 'su bardagi', 'bardak', 'sb'],
  kase: ['kase', 'çanak'],
  dilim: ['dilim'],
  olcek: ['ölçek', 'olcek', 'scoop', 'skup'],
  porsiyon: ['porsiyon', 'tabak', 'prs'],
  paket: ['paket', 'pkt'],
  kutu: ['kutu', 'teneke', 'şişe', 'sise'],
  avuc: ['avuç', 'avuc']
};

export const UNIT_LABELS = {
  gr: 'gr', kg: 'kg', ml: 'ml', lt: 'lt', adet: 'adet',
  yemek_kasigi: 'yemek kaşığı', tatli_kasigi: 'tatlı kaşığı', su_bardagi: 'su bardağı',
  kase: 'kase', dilim: 'dilim', olcek: 'ölçek', porsiyon: 'porsiyon', paket: 'paket',
  kutu: 'kutu', avuc: 'avuç'
};
export const unitLabel = (u) => UNIT_LABELS[u] || u;

/** Besinde birim tanımlı değilse kullanılacak genel yaklaşık gramajlar */
const GENERIC_UNIT_GRAMS = {
  yemek_kasigi: 15, tatli_kasigi: 5, su_bardagi: 200, kase: 200, dilim: 30, olcek: 30,
  porsiyon: 200, paket: 100, kutu: 330, avuc: 30, adet: 50
};

// Sıralı eşleşme tablosu (uzun ifadeler önce)
const UNIT_PHRASES = Object.entries(UNIT_SYNONYMS)
  .flatMap(([unit, list]) => list.map((syn) => ({ unit, tokens: foldTR(syn).split(/\s+/) })))
  .sort((a, b) => b.tokens.length - a.tokens.length || b.tokens.join(' ').length - a.tokens.join(' ').length);

const WORD_NUMBERS = {
  yarim: 0.5, ceyrek: 0.25, bir: 1, iki: 2, uc: 3, dort: 4, bes: 5,
  alti: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10
};

const RAW_HINTS = ['cig', 'kuru'];
const COOKED_HINTS = ['pismis', 'haslanmis', 'haslama', 'izgara', 'pilav', 'pilavi', 'firin', 'firinda', 'kizartma', 'buharda', 'tava', 'sote'];
const FILLER = new Set(['kadar', 'biraz', 'tam', 'gram', 'tane', 'ile', 'de', 'da', 'icin']);

/** Serbest metni kalemlere böler: , ; \n + "ve" (ondalık virgül korunur) */
export function splitItems(text) {
  return String(text || '')
    .split(/\s*(?:;|\n|\+|(?<!\d),|,(?!\d)|\s+ve\s+|\s+ile\s+)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseNumberToken(tok) {
  if (tok == null) return null;
  if (/^\d+([.,]\d+)?$/.test(tok)) return parseFloat(tok.replace(',', '.'));
  const frac = tok.match(/^(\d+)\/(\d+)$/);
  if (frac && +frac[2] !== 0) return +frac[1] / +frac[2];
  if (Object.prototype.hasOwnProperty.call(WORD_NUMBERS, tok)) return WORD_NUMBERS[tok];
  return null;
}

function matchUnitAt(tokens, i) {
  for (const ph of UNIT_PHRASES) {
    const n = ph.tokens.length;
    if (i + n > tokens.length) continue;
    let ok = true;
    for (let k = 0; k < n; k++) if (tokens[i + k] !== ph.tokens[k]) { ok = false; break; }
    if (ok) return { unit: ph.unit, len: n };
  }
  return null;
}

/**
 * Tek bir kalemi miktar / birim / sorgu olarak çözümler.
 * "1 buçuk su bardağı süt" → { qty: 1.5, unit: 'su_bardagi', query: 'sut' }
 */
export function parseItemText(itemText) {
  let s = foldTR(itemText)
    .replace(/(\d)\s*([a-z])/g, '$1 $2') // 200gr → 200 gr, 2yk → 2 yk
    .replace(/[()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const tokens = s.split(' ').filter(Boolean);
  const used = new Array(tokens.length).fill(false);
  let qty = null;
  let unit = null;

  // Miktarın başladığı ilk indeks ("yarım yağlı" bir besin tanımıdır, miktar değildir)
  let qi = -1;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === 'yarim' && tokens[i + 1] === 'yagli') continue;
    if (tokens[i] === 'tam' && tokens[i + 1] === 'yagli') continue;
    const n = parseNumberToken(tokens[i]);
    if (n != null && n > 0) {
      // "on" yalnızca başta veya birimden önce sayı kabul edilir
      if (tokens[i] === 'on' && i !== 0) continue;
      qi = i; qty = n; used[i] = true;
      break;
    }
  }
  if (qi >= 0) {
    let j = qi + 1;
    // "1 1/2" veya "1 buçuk"
    const next = tokens[j];
    if (next && /^\d+\/\d+$/.test(next)) { qty += parseNumberToken(next); used[j] = true; j++; }
    if (tokens[j] === 'bucuk') { qty += 0.5; used[j] = true; j++; }
    const um = matchUnitAt(tokens, j);
    if (um) {
      unit = um.unit;
      for (let k = 0; k < um.len; k++) used[j + k] = true;
      j += um.len;
      if (tokens[j] === 'bucuk') { qty += 0.5; used[j] = true; }
    }
  } else {
    // Miktarsız ama birimli: "kase yoğurt"
    const um = matchUnitAt(tokens, 0);
    if (um && tokens.length > um.len) {
      unit = um.unit;
      for (let k = 0; k < um.len; k++) used[k] = true;
    }
  }

  const rest = tokens.filter((t, i) => !used[i]);
  const hints = { raw: rest.some((t) => RAW_HINTS.includes(t)), cooked: rest.some((t) => COOKED_HINTS.includes(t)) };
  const query = rest.filter((t) => !FILLER.has(t)).join(' ').trim();
  return { raw: itemText, qty, unit, query, stateHint: hints.cooked ? 'cooked' : hints.raw ? 'raw' : null };
}

// ---------- Benzerlik ----------
export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}
export const similarity = (a, b) => (!a && !b ? 1 : 1 - levenshtein(a, b) / Math.max(a.length, b.length));

const STATE_WORDS = new Set([...RAW_HINTS, ...COOKED_HINTS]);
const stripState = (str) => str.split(' ').filter((t) => !STATE_WORDS.has(t)).join(' ');

function tokenMatch(q, c) {
  if (q === c) return 1;
  if (q.length >= 3 && c.startsWith(q)) return 0.9;
  if (c.length >= 3 && q.startsWith(c) && c.length >= q.length - 2) return 0.85;
  if (q.length >= 4 && c.length >= 4) {
    const sim = similarity(q, c);
    if (sim >= 0.75) return sim * 0.9;
  }
  return 0;
}

function scoreCandidate(q, qTokens, cand) {
  if (!cand) return 0;
  if (q === cand) return 1;
  const qs = stripState(q);
  if (qs && qs === stripState(cand)) return 0.97;
  if (qs && qs === cand) return 0.96;
  const cTokens = cand.split(' ');
  // kelime örtüşmesi
  let matchedQ = 0;
  const usedC = new Set();
  for (const qt of qTokens) {
    let best = 0; let bestIdx = -1;
    cTokens.forEach((ct, idx) => {
      if (usedC.has(idx)) return;
      const m = tokenMatch(qt, ct);
      if (m > best) { best = m; bestIdx = idx; }
    });
    if (bestIdx >= 0 && best > 0) { usedC.add(bestIdx); matchedQ += best; }
  }
  const overlap = qTokens.length ? matchedQ / qTokens.length : 0;
  const coverage = cTokens.length ? usedC.size / cTokens.length : 0;
  let score = overlap >= 0.5 ? Math.min(0.94, 0.62 * overlap + 0.3 * coverage) : 0;
  // Levenshtein (tüm ifade)
  const sim = similarity(qs || q, cand);
  if (sim >= 0.72) score = Math.max(score, sim * 0.93);
  // ön ek araması (ör. "tav" → "tavuk")
  if (q.length >= 3 && cand.startsWith(q)) score = Math.max(score, 0.7 + 0.2 * (q.length / cand.length));
  return score;
}

/**
 * Havuzda sıralı arama.
 * @returns {{food:Object, score:number}[]}
 */
export function searchFoods(query, pool, { limit = 20, minScore = 0.55, stateHint = null } = {}) {
  const q = normalizeText(query);
  if (!q) return [];
  const qTokens = q.split(' ').filter((t) => t.length >= 2 && !STATE_WORDS.has(t));
  const tokens = qTokens.length ? qTokens : q.split(' ');
  const out = [];
  for (const food of pool) {
    const cands = food._search || [normalizeText(food.name), ...(food.aliases || []).map(normalizeText)];
    let best = 0;
    for (const c of cands) {
      const sc = scoreCandidate(q, tokens, c);
      if (sc > best) best = sc;
      if (best >= 1) break;
    }
    if (best >= minScore) {
      if (stateHint && food.state === stateHint) best += 0.04;
      if (food.isCustom) best += 0.01;
      best -= Math.min(0.03, (food.name || '').length * 0.0006); // daha genel/kısa ad öne
      out.push({ food, score: best });
    }
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, limit);
}

export const isLiquid = (food) => !!(food && food.units && food.units.ml);

/**
 * Birim çözümleme + akıllı yedekleme.
 * @returns {{unit:string, amount:number, grams:number, approx:boolean}}
 */
function finitePos(v, fallback = 0) {
  const n = typeof v === 'string' ? parseNum(v) : Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function resolveUnit(food, qty, unit) {
  const units = (food && food.units) || { gr: 1 };
  let amount = qty == null ? 1 : finitePos(qty, 1);
  let u = unit;
  let approx = false;

  if (u === 'kg') { u = units.gr ? 'gr' : 'ml'; amount *= 1000; }
  if (u === 'lt') { u = units.ml ? 'ml' : 'gr'; amount *= 1000; }

  if (!u) {
    if (amount <= 15) {
      const preferred = [food?.defaultUnit, 'adet', 'porsiyon', 'dilim', 'olcek', 'kase', 'kutu', 'su_bardagi'];
      u = preferred.find((x) => x && x !== 'gr' && x !== 'ml' && units[x]) || null;
      if (!u) {
        // Sayılabilir birimi olmayan besin: varsayılan (gr/ml) birimine düş; miktar yoksa 100
        u = food?.defaultUnit && units[food.defaultUnit] ? food.defaultUnit : 'gr';
        if (qty == null) amount = 100;
      }
    } else {
      u = isLiquid(food) ? 'ml' : 'gr';
    }
  }

  if (!units[u] || !(Number(units[u]) > 0)) {
    const fallbacks = {
      kutu: ['paket', 'adet', 'porsiyon'],
      paket: ['kutu', 'adet', 'porsiyon'],
      ml: ['gr'],
      gr: ['ml'],
      porsiyon: ['kase', 'adet'],
      kase: ['porsiyon', 'su_bardagi'],
      su_bardagi: ['kase'],
      adet: ['porsiyon', 'dilim', 'paket', 'kutu'],
      dilim: ['adet', 'porsiyon'],
      avuc: ['porsiyon'],
      olcek: ['porsiyon']
    }[u] || [];
    const alt = fallbacks.find((x) => units[x] && Number(units[x]) > 0);
    if (alt) {
      u = alt;
    } else if (units.ml && GENERIC_UNIT_GRAMS[u] && ['su_bardagi', 'kase', 'kutu'].includes(u)) {
      amount = amount * GENERIC_UNIT_GRAMS[u];
      u = 'ml';
      approx = true;
    } else if (GENERIC_UNIT_GRAMS[u]) {
      amount = amount * GENERIC_UNIT_GRAMS[u];
      u = 'gr';
      approx = true;
    } else {
      u = units.gr ? 'gr' : (Object.keys(units)[0] || 'gr');
    }
  }
  const perUnit = Number(units[u]) > 0 ? Number(units[u]) : 1;
  const grams = amount * perUnit;
  return {
    unit: u,
    amount: round1(amount),
    grams: Number.isFinite(grams) ? Math.round(grams * 10) / 10 : 0,
    approx
  };
}

/** Gram → makrolar */
export function macrosFor(food, grams) {
  const p = (food && food.per100g) || { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  const f = finitePos(grams, 0) / 100;
  return {
    kcal: Math.round(finitePos(p.kcal, 0) * f),
    protein: round1(finitePos(p.protein, 0) * f),
    carbs: round1(finitePos(p.carbs, 0) * f),
    fat: round1(finitePos(p.fat, 0) * f)
  };
}

/** Bir besin için birim seçenekleri (gr her zaman) */
export function unitOptions(food) {
  const keys = Object.keys((food && food.units) || { gr: 1 });
  const order = ['gr', 'ml', 'adet', 'porsiyon', 'dilim', 'kase', 'su_bardagi', 'yemek_kasigi', 'tatli_kasigi', 'olcek', 'kutu', 'paket', 'avuc'];
  const rank = (k) => { const i = order.indexOf(k); return i === -1 ? 999 : i; };
  return keys.sort((a, b) => rank(a) - rank(b));
}

/**
 * Serbest metni tam çözümler.
 * @param {string} text
 * @param {Object[]} pool custom_foods + foods.json
 * @param {(id:string)=>Object|null} getFoodById
 */
export function parseFoodText(text, pool, getFoodById) {
  return splitItems(text).map((itemText) => {
    const p = parseItemText(itemText);
    const base = { ...p, food: null, amount: p.qty ?? 1, unit: p.unit, grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0, approx: false, matched: false };
    if (!p.query) return base;
    const hits = searchFoods(p.query, pool, { limit: 5, stateHint: p.stateHint });
    if (!hits.length || hits[0].score < 0.6) return base;
    let food = hits[0].food;
    // Durum ipucu: çiğ / pişmiş karşılığına geç
    if (p.stateHint && food.state !== p.stateHint && food.pairId && getFoodById) {
      const pair = getFoodById(food.pairId);
      if (pair && pair.state === p.stateHint) food = pair;
    }
    return buildRow(base, food, p.qty, p.unit);
  });
}

export function buildRow(base, food, qty, unit) {
  const r = resolveUnit(food, qty, unit);
  return { ...base, food, matched: true, amount: r.amount, unit: r.unit, grams: r.grams, approx: r.approx, ...macrosFor(food, r.grams) };
}

/** Önizleme satırında miktar/birim değiştiğinde yeniden hesapla */
export function recalcRow(row) {
  if (!row.food) return row;
  const amount = finitePos(row.amount, 0);
  const per = Number(row.food.units?.[row.unit]) > 0 ? Number(row.food.units[row.unit]) : 1;
  const grams = Math.max(0, amount * per);
  const safeGrams = Number.isFinite(grams) ? Math.round(grams * 10) / 10 : 0;
  return { ...row, amount: round1(amount), grams: safeGrams, ...macrosFor(row.food, safeGrams) };
}

/** Çiğ ↔ Pişmiş: gramajı koruyarak karşı kayda geç */
export function switchToPair(row, getFoodById) {
  if (!row.food?.pairId) return row;
  const pair = getFoodById(row.food.pairId);
  if (!pair) return row;
  const grams = finitePos(row.grams, 0);
  let unit = pair.units?.[row.unit] && Number(pair.units[row.unit]) > 0 ? row.unit : 'gr';
  const per = Number(pair.units?.[unit]) > 0 ? Number(pair.units[unit]) : 1;
  const amount = unit === 'gr' ? round1(grams) : round1(grams / per);
  return { ...row, food: pair, unit, amount, grams, ...macrosFor(pair, grams) };
}
