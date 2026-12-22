// İchavos — Sekme 2: Beslenme (Doğal Dil Parser, Önizle/Onayla, 13 Kategori, Şablonlar, Kopyalama)
import { getByDate, getAll, put, del, bulkPut } from '../db.js';
import { state, setDate, dataChanged } from '../store.js';
import { allFoods, getFood, FOOD_CATEGORIES, refreshCustom, prepCustomFood } from '../dataLoader.js';
import { parseFoodText, recalcRow, switchToPair, unitOptions, unitLabel, searchFoods, resolveUnit, macrosFor, buildRow } from '../foodParser.js';
import { dayBalance } from '../calculators.js';
import { openProteinSuggestionModal } from './summaryView.js';
import { dateBarHTML, icon, openModal, toast, numInput, pickDateDialog, promptDialog, confirmDialog } from '../ui.js';
import { addDays, todayStr, fmt, escapeHtml, uid, MEAL_TYPES, mealLabel, defaultMealType, normalizeText, round1 } from '../utils.js';

let activeCat = 'all';
let searchQuery = '';
let selectedMeal = defaultMealType();
let parsedRows = [];
let nlDraftText = '';

function openCustomFoodModal({ initialName = '', onCreated } = {}) {
  const catOpts = FOOD_CATEGORIES.filter((c) => c.id !== 'all')
    .map((c) => `<option value="${c.id}">${escapeHtml(c.label)}</option>`).join('');

  const modal = openModal({
    title: 'Manuel Ürün Ekle',
    size: 'sheet',
    body: `
      <form class="custom-food-form" style="display:flex;flex-direction:column;gap:10px">
        <label class="field"><span>Ürün Adı *</span>
          <input type="text" class="input" name="name" required value="${escapeHtml(initialName)}" placeholder="Örn: Ev Yapımı Tavuk Döner">
        </label>
        <div class="grid-2">
          <label class="field"><span>Kategori</span>
            <select class="input" name="category">${catOpts}</select>
          </label>
          <label class="field"><span>Porsiyon / Adet (gr)</span>
            <input type="text" inputmode="decimal" class="input" name="portionGr" placeholder="Opsiyonel (örn: 100)">
          </label>
        </div>
        <div class="grid-2">
          <label class="field"><span>100 gr Kalori (kcal) *</span>
            <input type="text" inputmode="decimal" class="input" name="kcal" required placeholder="165">
          </label>
          <label class="field"><span>100 gr Protein (g) *</span>
            <input type="text" inputmode="decimal" class="input" name="protein" required placeholder="31">
          </label>
        </div>
        <div class="grid-2">
          <label class="field"><span>100 gr Karbonhidrat (g)</span>
            <input type="text" inputmode="decimal" class="input" name="carbs" value="0">
          </label>
          <label class="field"><span>100 gr Yağ (g)</span>
            <input type="text" inputmode="decimal" class="input" name="fat" value="0">
          </label>
        </div>
        ${onCreated ? '' : `
        <label class="switch-row">
          <span>Kaydedince bugünkü günlüğe de ekle</span>
          <input type="checkbox" name="addNow" checked>
        </label>`}
        <button type="submit" class="btn btn-primary btn-block">Ürünü Kaydet</button>
      </form>`
  });

  modal.body.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get('name') || '').trim();
    const kcal = numInput(e.currentTarget.elements.kcal);
    const protein = numInput(e.currentTarget.elements.protein);
    const carbs = Math.max(0, numInput(e.currentTarget.elements.carbs) || 0);
    const fat = Math.max(0, numInput(e.currentTarget.elements.fat) || 0);
    const portionGr = numInput(e.currentTarget.elements.portionGr);

    if (!name || !(kcal >= 0) || !(protein >= 0)) {
      toast('Ürün adı, kalori ve protein geçerli olmalı.', { type: 'error' });
      return;
    }

    const units = { gr: 1 };
    if (portionGr > 0) units.porsiyon = portionGr;

    const item = prepCustomFood({
      id: uid('cf'),
      name,
      aliases: [normalizeText(name)],
      category: String(fd.get('category') || 'protein'),
      state: 'ready',
      pairId: null,
      defaultUnit: portionGr > 0 ? 'porsiyon' : 'gr',
      per100g: { kcal: Math.round(kcal), protein: round1(protein), carbs: round1(carbs), fat: round1(fat) },
      units,
      isCustom: true
    });

    await put('custom_foods', item);
    await refreshCustom();
    toast(`"${name}" özel ürünlere kaydedildi.`);

    if (fd.get('addNow') && !onCreated) {
      const r = resolveUnit(item, 100, 'gr');
      await put('food_logs', {
        id: uid('fl'),
        date: state.date,
        timestamp: Date.now(),
        mealType: selectedMeal,
        foodId: item.id,
        foodName: item.name,
        category: item.category,
        state: item.state,
        amount: r.amount,
        unit: r.unit,
        grams: r.grams,
        ...macrosFor(item, r.grams)
      });
      dataChanged('food');
    } else if (!onCreated) {
      dataChanged('custom_food');
    }
    modal.close();
    onCreated?.(item);
  });
}

function openQuickAddFoodModal(food, onSaved) {
  const opts = unitOptions(food);
  let curUnit = food.defaultUnit && opts.includes(food.defaultUnit) ? food.defaultUnit : 'gr';
  let curAmount = curUnit === 'gr' || curUnit === 'ml' ? 100 : 1;
  let curFood = food;

  const modal = openModal({
    title: food.name,
    size: 'sheet',
    body: ''
  });

  function render() {
    const grams = Math.max(0, curAmount * (curFood.units[curUnit] || 1));
    const m = macrosFor(curFood, grams);
    const pair = curFood.pairId ? getFood(curFood.pairId) : null;
    modal.body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:12px">
        ${pair ? `
          <div class="btn-row">
            <button type="button" class="btn btn-soft btn-sm" data-switch-pair>
              ${icon('swap', 15)} ${curFood.state === 'raw' ? 'Çiğ → Pişmişe Geç' : 'Pişmiş → Çiğe Geç'}
            </button>
          </div>` : ''}
        <div class="grid-2">
          <label class="field"><span>Miktar</span>
            <input type="text" inputmode="decimal" class="input" data-qa-amt value="${fmt(curAmount)}">
          </label>
          <label class="field"><span>Birim</span>
            <select class="input" data-qa-unit>
              ${unitOptions(curFood).map((u) => `<option value="${u}" ${u === curUnit ? 'selected' : ''}>${escapeHtml(unitLabel(u))}</option>`).join('')}
            </select>
          </label>
        </div>
        <label class="field"><span>Öğün</span>
          <select class="input" data-qa-meal>
            ${MEAL_TYPES.map((mt) => `<option value="${mt.id}" ${mt.id === selectedMeal ? 'selected' : ''}>${escapeHtml(mt.label)}</option>`).join('')}
          </select>
        </label>
        <div class="card-glass" style="padding:10px;text-align:center">
          <strong data-qa-summary>${fmt(grams, 0)} gr • ${fmt(m.kcal, 0)} kcal</strong>
          <div class="muted small" data-qa-macros>P: ${fmt(m.protein)}g • K: ${fmt(m.carbs)}g • Y: ${fmt(m.fat)}g</div>
        </div>
        <button type="button" class="btn btn-primary btn-block" data-qa-save>Günlüğe Ekle</button>
      </div>`;

    const amtEl = modal.body.querySelector('[data-qa-amt]');
    const unitEl = modal.body.querySelector('[data-qa-unit]');
    const sumEl = modal.body.querySelector('[data-qa-summary]');
    const macEl = modal.body.querySelector('[data-qa-macros]');

    const updateLive = () => {
      const a = numInput(amtEl);
      curAmount = a > 0 ? a : 0;
      curUnit = unitEl.value;
      const g = curAmount * (curFood.units[curUnit] || 1);
      const mm = macrosFor(curFood, g);
      sumEl.textContent = `${fmt(g, 0)} gr • ${fmt(mm.kcal, 0)} kcal`;
      macEl.textContent = `P: ${fmt(mm.protein)}g • K: ${fmt(mm.carbs)}g • Y: ${fmt(mm.fat)}g`;
    };
    amtEl.addEventListener('input', updateLive);
    unitEl.addEventListener('change', updateLive);

    modal.body.querySelector('[data-switch-pair]')?.addEventListener('click', () => {
      const next = getFood(curFood.pairId);
      if (!next) return;
      curFood = next;
      if (!curFood.units[curUnit]) curUnit = 'gr';
      modal.el.querySelector('.modal-title').textContent = curFood.name;
      render();
    });

    modal.body.querySelector('[data-qa-save]').addEventListener('click', async () => {
      if (!(curAmount > 0)) {
        toast('Miktar 0’dan büyük olmalıdır.', { type: 'error' });
        return;
      }
      const g = Math.round(curAmount * (curFood.units[curUnit] || 1) * 10) / 10;
      const mm = macrosFor(curFood, g);
      selectedMeal = modal.body.querySelector('[data-qa-meal]').value;
      await put('food_logs', {
        id: uid('fl'),
        date: state.date,
        timestamp: Date.now(),
        mealType: selectedMeal,
        foodId: curFood.id,
        foodName: curFood.name,
        category: curFood.category,
        state: curFood.state,
        amount: curAmount,
        unit: curUnit,
        grams: g,
        ...mm
      });
      toast(`${curFood.name} eklendi.`);
      dataChanged('food');
      modal.close();
      onSaved?.();
    });
  }
  render();
}

function openEditFoodLogModal(log, onDone) {
  let food = getFood(log.foodId);
  let curAmount = Number(log.amount) || 1;
  let curUnit = log.unit || 'gr';
  let curMeal = log.mealType || 'hizli';

  const modal = openModal({ title: log.foodName, size: 'sheet', body: '' });

  function render() {
    const units = food ? unitOptions(food) : [curUnit];
    const grams = food ? curAmount * (food.units[curUnit] || 1) : (log.grams || 0);
    const m = food ? macrosFor(food, grams) : {
      kcal: Math.round((log.kcal / (log.amount || 1)) * curAmount),
      protein: round1((log.protein / (log.amount || 1)) * curAmount),
      carbs: round1((log.carbs / (log.amount || 1)) * curAmount),
      fat: round1((log.fat / (log.amount || 1)) * curAmount)
    };
    const pair = food?.pairId ? getFood(food.pairId) : null;

    modal.body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:12px">
        ${pair ? `<button type="button" class="btn btn-soft btn-sm" data-edit-pair>${icon('swap', 15)} ${food.state === 'raw' ? 'Pişmişe Geç' : 'Çiğe Geç'}</button>` : ''}
        <div class="grid-2">
          <label class="field"><span>Miktar</span>
            <input type="text" inputmode="decimal" class="input" data-ed-amt value="${fmt(curAmount)}">
          </label>
          <label class="field"><span>Birim</span>
            <select class="input" data-ed-unit>
              ${units.map((u) => `<option value="${u}" ${u === curUnit ? 'selected' : ''}>${escapeHtml(unitLabel(u))}</option>`).join('')}
            </select>
          </label>
        </div>
        <label class="field"><span>Öğün</span>
          <select class="input" data-ed-meal>
            ${MEAL_TYPES.map((mt) => `<option value="${mt.id}" ${mt.id === curMeal ? 'selected' : ''}>${escapeHtml(mt.label)}</option>`).join('')}
          </select>
        </label>
        <div class="card-glass" style="padding:10px;text-align:center">
          <strong data-ed-sum>${fmt(grams, 0)} gr • ${fmt(m.kcal, 0)} kcal</strong>
          <div class="muted small" data-ed-mac>P: ${fmt(m.protein)}g • K: ${fmt(m.carbs)}g • Y: ${fmt(m.fat)}g</div>
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-danger" data-ed-del>${icon('trash', 16)} Sil</button>
          <button type="button" class="btn btn-primary" data-ed-save>${icon('check', 16)} Güncelle</button>
        </div>
      </div>`;

    const amtEl = modal.body.querySelector('[data-ed-amt]');
    const unitEl = modal.body.querySelector('[data-ed-unit]');
    const sumEl = modal.body.querySelector('[data-ed-sum]');
    const macEl = modal.body.querySelector('[data-ed-mac]');

    const update = () => {
      const a = numInput(amtEl);
      curAmount = a > 0 ? a : 0;
      curUnit = unitEl.value;
      const g = food ? curAmount * (food.units[curUnit] || 1) : (log.grams || 0);
      const mm = food ? macrosFor(food, g) : m;
      sumEl.textContent = `${fmt(g, 0)} gr • ${fmt(mm.kcal, 0)} kcal`;
      macEl.textContent = `P: ${fmt(mm.protein)}g • K: ${fmt(mm.carbs)}g • Y: ${fmt(mm.fat)}g`;
    };
    amtEl.addEventListener('input', update);
    unitEl.addEventListener('change', update);

    modal.body.querySelector('[data-edit-pair]')?.addEventListener('click', () => {
      const p = getFood(food.pairId);
      if (!p) return;
      const curGrams = curAmount * (food.units[curUnit] || 1);
      food = p;
      curUnit = p.units[curUnit] ? curUnit : 'gr';
      curAmount = curUnit === 'gr' ? round1(curGrams) : round1(curGrams / (p.units[curUnit] || 1));
      modal.el.querySelector('.modal-title').textContent = food.name;
      render();
    });

    modal.body.querySelector('[data-ed-del]').addEventListener('click', async () => {
      await del('food_logs', log.id);
      toast('Kayıt silindi.');
      dataChanged('food');
      modal.close();
      onDone?.();
    });

    modal.body.querySelector('[data-ed-save]').addEventListener('click', async () => {
      if (!(curAmount > 0)) { toast('Miktar 0’dan büyük olmalıdır.', { type: 'error' }); return; }
      const g = food ? Math.round(curAmount * (food.units[curUnit] || 1) * 10) / 10 : log.grams;
      const mm = food ? macrosFor(food, g) : {
        kcal: Math.round((log.kcal / (log.amount || 1)) * curAmount),
        protein: round1((log.protein / (log.amount || 1)) * curAmount),
        carbs: round1((log.carbs / (log.amount || 1)) * curAmount),
        fat: round1((log.fat / (log.amount || 1)) * curAmount)
      };
      curMeal = modal.body.querySelector('[data-ed-meal]').value;
      await put('food_logs', {
        ...log,
        foodId: food ? food.id : log.foodId,
        foodName: food ? food.name : log.foodName,
        state: food ? food.state : log.state,
        mealType: curMeal,
        amount: curAmount,
        unit: curUnit,
        grams: g,
        ...mm
      });
      toast('Besin kaydı güncellendi.');
      dataChanged('food');
      modal.close();
      onDone?.();
    });
  }
  render();
}

function openTemplatesModal(onAdded) {
  getAll('meal_templates').then((templates) => {
    const modal = openModal({
      title: 'Favori Öğün Şablonları',
      size: 'sheet',
      body: templates.length
        ? `<div class="template-list">
            ${templates.map((t) => {
              const totalKcal = t.items.reduce((a, i) => a + (i.kcal || 0), 0);
              return `
                <div class="list-item">
                  <div class="list-item-main">
                    <div class="list-item-title">${escapeHtml(t.name)}</div>
                    <div class="list-item-sub">${t.items.length} besin • ${fmt(totalKcal, 0)} kcal • ${escapeHtml(mealLabel(t.mealType))}</div>
                  </div>
                  <div style="display:flex;gap:6px">
                    <button type="button" class="btn btn-primary btn-xs" data-apply-tpl="${escapeHtml(t.id)}">Ekle</button>
                    <button type="button" class="icon-btn sm danger" data-del-tpl="${escapeHtml(t.id)}" aria-label="Sil">${icon('trash', 15)}</button>
                  </div>
                </div>`;
            }).join('')}
          </div>`
        : `<p class="muted small">Henüz kayıtlı öğün şablonu yok. Günlükteki bir öğün başlığında yer imi simgesine basarak şablon oluşturabilirsin.</p>`
    });

    modal.body.addEventListener('click', async (e) => {
      const appBtn = e.target.closest('[data-apply-tpl]');
      if (appBtn) {
        const tpl = templates.find((t) => t.id === appBtn.dataset.applyTpl);
        if (!tpl) return;
        const rows = tpl.items.map((it) => ({
          ...it,
          id: uid('fl'),
          date: state.date,
          timestamp: Date.now(),
          mealType: selectedMeal || tpl.mealType || 'ogle'
        }));
        await bulkPut('food_logs', rows);
        toast(`"${tpl.name}" şablonu eklendi.`);
        dataChanged('food');
        modal.close();
        onAdded?.();
      }
      const delBtn = e.target.closest('[data-del-tpl]');
      if (delBtn) {
        const ok = await confirmDialog('Bu şablon silinsin mi?', { danger: true, okText: 'Sil' });
        if (!ok) return;
        await del('meal_templates', delBtn.dataset.delTpl);
        modal.close();
        openTemplatesModal(onAdded);
      }
    });
  });
}

function previewRowHTML(row, idx) {
  if (!row.matched) {
    return `
      <div class="parse-row unmatched" data-prow="${idx}">
        <div class="parse-row-top">
          <div>
            <span class="badge badge-warn">Tanınmadı</span>
            <strong style="margin-left:6px">${escapeHtml(row.raw)}</strong>
          </div>
          <div style="display:flex;gap:4px">
            <button type="button" class="btn btn-primary btn-xs" data-manual-add="${idx}">Manuel Ekle</button>
            <button type="button" class="icon-btn sm" data-rem-prow="${idx}" aria-label="Kaldır">${icon('close', 15)}</button>
          </div>
        </div>
      </div>`;
  }
  const hasPair = !!row.food.pairId;
  return `
    <div class="parse-row" data-prow="${idx}">
      <div class="parse-row-top">
        <div style="min-width:0">
          <div class="list-item-title">${escapeHtml(row.food.name)}</div>
          <div class="list-item-sub">${fmt(row.grams, 0)} gr • <strong>${fmt(row.kcal, 0)} kcal</strong> (P:${fmt(row.protein)} K:${fmt(row.carbs)} Y:${fmt(row.fat)})</div>
        </div>
        <div style="display:flex;gap:4px;flex-shrink:0">
          ${hasPair ? `<button type="button" class="btn btn-soft btn-xs" data-pair-prow="${idx}" title="Çiğ / Pişmiş Değiştir">${icon('swap', 13)} ${row.food.state === 'raw' ? 'Çiğ' : 'Pişmiş'}</button>` : ''}
          <button type="button" class="icon-btn sm" data-rem-prow="${idx}" aria-label="Kaldır">${icon('close', 15)}</button>
        </div>
      </div>
      <div class="parse-row-controls">
        <input type="text" inputmode="decimal" class="input input-sm" value="${fmt(row.amount)}" data-amt-prow="${idx}" aria-label="Miktar">
        <select class="input input-sm" data-unit-prow="${idx}" aria-label="Birim">
          ${unitOptions(row.food).map((u) => `<option value="${u}" ${u === row.unit ? 'selected' : ''}>${escapeHtml(unitLabel(u))}</option>`).join('')}
        </select>
        <span class="muted small" style="padding:0 4px">${fmt(row.kcal, 0)} kcal</span>
      </div>
    </div>`;
}

export async function renderNutritionView(root) {
  const date = state.date;
  const pool = allFoods();
  const [dayLogs, allLogs, dayWorkouts] = await Promise.all([
    getByDate('food_logs', date),
    getAll('food_logs'),
    getByDate('workout_logs', date)
  ]);
  const balance = dayBalance(dayLogs, dayWorkouts, state.profile);
  const showSuggest = balance.remainingProtein >= 10 && balance.remaining >= 100;

  // Son Kullanılanlar (en son 8 benzersiz besin)
  const recentMap = new Map();
  [...allLogs].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)).forEach((l) => {
    if (!recentMap.has(l.foodId) && recentMap.size < 8) {
      const f = getFood(l.foodId);
      if (f) recentMap.set(l.foodId, f);
    }
  });
  const recents = [...recentMap.values()];

  // Katalog filtreleme
  let catalogList = [];
  if (searchQuery.trim()) {
    const hits = searchFoods(searchQuery, pool, { limit: 40, minScore: 0.48 });
    catalogList = hits.map((h) => h.food).filter((f) => activeCat === 'all' || f.category === activeCat);
  } else {
    catalogList = (activeCat === 'all' ? pool : pool.filter((f) => f.category === activeCat)).slice(0, 28);
  }

  root.innerHTML = `
    ${dateBarHTML(date)}

    <div class="btn-row">
      <button type="button" class="btn btn-soft btn-sm" data-copy-yesterday>${icon('copy', 15)} Dünü Bugüne Kopyala</button>
      <button type="button" class="btn btn-soft btn-sm" data-open-templates>${icon('bookmark', 15)} Şablonlar</button>
      <button type="button" class="btn btn-primary btn-sm" data-new-custom-food>${icon('plus', 15)} Manuel Ürün</button>
    </div>

    ${showSuggest ? `
      <button type="button" class="btn suggest-cta" data-open-suggest>
        <span>${icon('spark', 16)} <strong>${fmt(balance.remainingProtein, 0)}g</strong> proteinin kaldı — Ne yiyebilirim?</span>
        ${icon('chevR', 17)}
      </button>` : ''}

    <div class="card-glass">
      <div class="card-head">
        <h2 class="card-title">Hızlı Yaz &amp; Çözümle</h2>
        <select class="input input-sm" style="width:auto;min-width:120px" data-meal-select aria-label="Öğün seç">
          ${MEAL_TYPES.map((mt) => `<option value="${mt.id}" ${mt.id === selectedMeal ? 'selected' : ''}>${escapeHtml(mt.label)}</option>`).join('')}
        </select>
      </div>
      <textarea class="input" data-nl-input placeholder="Örn: 100 gr pirinç, 200g tavuk göğsü, 3 yumurta, 1 yemek kaşığı zeytinyağı ve 1 kutu kola zero">${escapeHtml(nlDraftText)}</textarea>
      <div class="btn-row" style="margin-top:8px">
        <button type="button" class="btn btn-primary btn-block" data-nl-parse>Çözümle &amp; Önizle</button>
      </div>

      <div id="nl-preview-area">
        ${parsedRows.length ? `
          <div class="parse-preview-list">
            ${parsedRows.map((r, i) => previewRowHTML(r, i)).join('')}
          </div>
          <div class="btn-row" style="margin-top:10px">
            <button type="button" class="btn btn-ghost btn-sm" data-clear-preview>Temizle</button>
            <button type="button" class="btn btn-primary" data-commit-preview>${icon('check', 17)} Onayla ve Kaydet</button>
          </div>` : ''}
      </div>
    </div>

    <div class="card-glass">
      <div class="card-head">
        <h2 class="card-title">Besin Kataloğu</h2>
        <span class="muted small">${pool.length} besin</span>
      </div>
      ${recents.length ? `
        <div class="muted small" style="margin-bottom:4px">Son Kullanılanlar</div>
        <div class="chips-row" style="margin-bottom:8px">
          ${recents.map((f) => `<button type="button" class="chip chip-quick" data-pick-food="${escapeHtml(f.id)}">+ ${escapeHtml(f.name)}</button>`).join('')}
        </div>` : ''}
      <div class="search-box" style="margin-bottom:8px">
        ${icon('search', 17)}
        <input type="search" class="input" data-food-search value="${escapeHtml(searchQuery)}" placeholder="Besin ara (tavuk, pilav, lor...)">
      </div>
      <div class="chips-row" data-cat-chips>
        ${FOOD_CATEGORIES.map((c) => `<button type="button" class="chip ${activeCat === c.id ? 'active' : ''}" data-cat="${c.id}">${escapeHtml(c.label)}</button>`).join('')}
      </div>
      <div class="catalog-list" data-catalog-list>
        ${catalogList.length
          ? catalogList.map((f) => `
              <div class="list-item" data-pick-food="${escapeHtml(f.id)}">
                <div class="list-item-main">
                  <div class="list-item-title">${escapeHtml(f.name)}</div>
                  <div class="list-item-sub">100g: ${fmt(f.per100g.kcal, 0)} kcal • P:${fmt(f.per100g.protein)}g • K:${fmt(f.per100g.carbs)}g • Y:${fmt(f.per100g.fat)}g</div>
                </div>
                <span class="btn btn-soft btn-xs">+ Ekle</span>
              </div>`).join('')
          : `<p class="muted small" style="padding:10px 0">Eşleşen besin bulunamadı. "Manuel Ürün" ile ekleyebilirsin.</p>`}
      </div>
    </div>

    <div class="card-glass">
      <div class="card-head">
        <h2 class="card-title">Günün Öğünleri</h2>
        <strong>${fmt(balance.intake.kcal, 0)} kcal</strong>
      </div>
      ${dayLogs.length
        ? MEAL_TYPES.map((mt) => {
            const items = dayLogs.filter((l) => l.mealType === mt.id);
            if (!items.length) return '';
            const mSum = items.reduce((a, x) => a + (x.kcal || 0), 0);
            return `
              <div style="margin-bottom:12px">
                <div class="meal-group-head">
                  <strong>${escapeHtml(mt.label)} <span class="muted small">(${fmt(mSum, 0)} kcal)</span></strong>
                  <div class="meal-group-actions">
                    <button type="button" class="icon-btn sm" data-copy-meal="${mt.id}" title="Öğünü Kopyala">${icon('copy', 15)}</button>
                    <button type="button" class="icon-btn sm" data-save-meal-tpl="${mt.id}" title="Şablon Olarak Kaydet">${icon('bookmark', 15)}</button>
                  </div>
                </div>
                ${items.map((l) => `
                  <div class="list-item" data-edit-log="${escapeHtml(l.id)}">
                    <div class="list-item-main">
                      <div class="list-item-title">${escapeHtml(l.foodName)}</div>
                      <div class="list-item-sub">${fmt(l.amount)} ${escapeHtml(unitLabel(l.unit))} (${fmt(l.grams, 0)} gr) • P:${fmt(l.protein)} K:${fmt(l.carbs)} Y:${fmt(l.fat)}</div>
                    </div>
                    <div class="list-item-right">${fmt(l.kcal, 0)} kcal</div>
                  </div>`).join('')}
              </div>`;
          }).join('')
        : `<p class="muted small">Bu tarihte henüz besin kaydı yok.</p>`}
    </div>`;

  // Tarih çubuğu
  root.querySelectorAll('[data-date-nav]').forEach((b) => b.addEventListener('click', () => setDate(addDays(date, Number(b.dataset.dateNav)))));
  root.querySelector('[data-date-today]')?.addEventListener('click', (e) => { e.stopPropagation(); setDate(todayStr()); });
  const nd = root.querySelector('.date-native');
  root.querySelector('[data-date-pick]')?.addEventListener('click', (e) => { if (!e.target.closest('[data-date-today]')) nd?.showPicker ? nd.showPicker() : nd?.click(); });
  nd?.addEventListener('change', () => { if (nd.value) setDate(nd.value); });

  // Üst aksiyonlar
  root.querySelector('[data-meal-select]').addEventListener('change', (e) => { selectedMeal = e.target.value; });
  root.querySelector('[data-open-suggest]')?.addEventListener('click', () => openProteinSuggestionModal(balance.remainingProtein, balance.remaining));
  root.querySelector('[data-new-custom-food]').addEventListener('click', () => openCustomFoodModal({}));
  root.querySelector('[data-open-templates]').addEventListener('click', () => openTemplatesModal(() => renderNutritionView(root)));

  root.querySelector('[data-copy-yesterday]').addEventListener('click', async () => {
    const yest = addDays(date, -1);
    const yLogs = await getByDate('food_logs', yest);
    if (!yLogs.length) { toast('Önceki günde kopyalanacak kayıt yok.', { type: 'warn' }); return; }
    const copies = yLogs.map((l) => ({ ...l, id: uid('fl'), date, timestamp: Date.now() }));
    await bulkPut('food_logs', copies);
    toast(`${copies.length} besin önceki günden kopyalandı.`);
    dataChanged('food');
  });

  // NL Parser
  const nlInput = root.querySelector('[data-nl-input]');
  nlInput.addEventListener('input', () => { nlDraftText = nlInput.value; });
  root.querySelector('[data-nl-parse]').addEventListener('click', () => {
    const txt = nlInput.value.trim();
    nlDraftText = nlInput.value;
    if (!txt) { toast('Lütfen yediğin besinleri yaz.', { type: 'warn' }); return; }
    parsedRows = parseFoodText(txt, allFoods(), getFood);
    if (!parsedRows.length) { toast('Ayrıştırılacak öğe bulunamadı.', { type: 'warn' }); return; }
    renderNutritionView(root);
  });

  const previewHost = root.querySelector('#nl-preview-area');
  previewHost?.addEventListener('click', (e) => {
    const rem = e.target.closest('[data-rem-prow]');
    if (rem) {
      parsedRows.splice(Number(rem.dataset.remProw), 1);
      renderNutritionView(root);
      return;
    }
    const sw = e.target.closest('[data-pair-prow]');
    if (sw) {
      const idx = Number(sw.dataset.pairProw);
      parsedRows[idx] = switchToPair(parsedRows[idx], getFood);
      renderNutritionView(root);
      return;
    }
    const man = e.target.closest('[data-manual-add]');
    if (man) {
      const idx = Number(man.dataset.manualAdd);
      const row = parsedRows[idx];
      openCustomFoodModal({
        initialName: row.query || row.raw,
        onCreated: (newFood) => {
          parsedRows[idx] = buildRow(row, newFood, row.qty, row.unit);
          renderNutritionView(root);
        }
      });
      return;
    }
    if (e.target.closest('[data-clear-preview]')) {
      parsedRows = [];
      nlDraftText = '';
      renderNutritionView(root);
      return;
    }
    if (e.target.closest('[data-commit-preview]')) {
      const matched = parsedRows.filter((r) => r.matched && r.grams > 0);
      if (!matched.length) { toast('Kaydedilecek eşleşmiş besin yok.', { type: 'warn' }); return; }
      const entries = matched.map((r) => ({
        id: uid('fl'),
        date,
        timestamp: Date.now(),
        mealType: selectedMeal,
        foodId: r.food.id,
        foodName: r.food.name,
        category: r.food.category,
        state: r.food.state,
        amount: r.amount,
        unit: r.unit,
        grams: r.grams,
        kcal: r.kcal,
        protein: r.protein,
        carbs: r.carbs,
        fat: r.fat
      }));
      bulkPut('food_logs', entries).then(() => {
        parsedRows = [];
        nlDraftText = '';
        toast(`${entries.length} besin günlüğe kaydedildi.`);
        dataChanged('food');
      });
    }
  });

  previewHost?.addEventListener('change', (e) => {
    const unitSel = e.target.closest('[data-unit-prow]');
    const amtIn = e.target.closest('[data-amt-prow]');
    if (!unitSel && !amtIn) return;
    const idx = Number((unitSel || amtIn).dataset.unitProw ?? (unitSel || amtIn).dataset.amtProw);
    const row = parsedRows[idx];
    if (!row) return;
    if (unitSel) row.unit = unitSel.value;
    if (amtIn) {
      const a = numInput(amtIn);
      row.amount = a > 0 ? a : 0;
    }
    parsedRows[idx] = recalcRow(row);
    renderNutritionView(root);
  });

  // Arama & Kategori çipleri (odağı koruyarak yalnızca listeyi güncelle)
  const searchEl = root.querySelector('[data-food-search]');
  const catListEl = root.querySelector('[data-catalog-list]');
  function refreshCatalogOnly() {
    const p = allFoods();
    let list;
    if (searchQuery.trim()) {
      list = searchFoods(searchQuery, p, { limit: 40, minScore: 0.48 }).map((h) => h.food).filter((f) => activeCat === 'all' || f.category === activeCat);
    } else {
      list = (activeCat === 'all' ? p : p.filter((f) => f.category === activeCat)).slice(0, 28);
    }
    catListEl.innerHTML = list.length
      ? list.map((f) => `
          <div class="list-item" data-pick-food="${escapeHtml(f.id)}">
            <div class="list-item-main">
              <div class="list-item-title">${escapeHtml(f.name)}</div>
              <div class="list-item-sub">100g: ${fmt(f.per100g.kcal, 0)} kcal • P:${fmt(f.per100g.protein)}g • K:${fmt(f.per100g.carbs)}g • Y:${fmt(f.per100g.fat)}g</div>
            </div>
            <span class="btn btn-soft btn-xs">+ Ekle</span>
          </div>`).join('')
      : `<p class="muted small" style="padding:10px 0">Eşleşen besin bulunamadı.</p>`;
  }

  searchEl.addEventListener('input', () => {
    searchQuery = searchEl.value;
    refreshCatalogOnly();
  });

  root.querySelector('[data-cat-chips]').addEventListener('click', (e) => {
    const c = e.target.closest('[data-cat]');
    if (!c) return;
    activeCat = c.dataset.cat;
    root.querySelectorAll('[data-cat]').forEach((b) => b.classList.toggle('active', b === c));
    refreshCatalogOnly();
  });

  if (root._nutrAc) root._nutrAc.abort();
  root._nutrAc = new AbortController();
  root.addEventListener('click', (e) => {
    const pick = e.target.closest('[data-pick-food]');
    if (pick) {
      const f = getFood(pick.dataset.pickFood);
      if (f) openQuickAddFoodModal(f);
      return;
    }
    const ed = e.target.closest('[data-edit-log]');
    if (ed) {
      const log = dayLogs.find((l) => l.id === ed.dataset.editLog);
      if (log) openEditFoodLogModal(log);
      return;
    }
    const cp = e.target.closest('[data-copy-meal]');
    if (cp) {
      const mId = cp.dataset.copyMeal;
      const items = dayLogs.filter((l) => l.mealType === mId);
      pickDateDialog(`${mealLabel(mId)} Öğününü Kopyala`, todayStr()).then(async (targetDate) => {
        if (!targetDate) return;
        const copies = items.map((l) => ({ ...l, id: uid('fl'), date: targetDate, timestamp: Date.now() }));
        await bulkPut('food_logs', copies);
        toast(`${copies.length} besin ${targetDate} tarihine kopyalandı.`);
        dataChanged('food');
      });
      return;
    }
    const sv = e.target.closest('[data-save-meal-tpl]');
    if (sv) {
      const mId = sv.dataset.saveMealTpl;
      const items = dayLogs.filter((l) => l.mealType === mId);
      promptDialog('Öğün Şablonu Kaydet', { label: 'Şablon Adı', placeholder: 'Örn: Kahvaltı Klasiğim' }).then(async (name) => {
        if (!name) return;
        await put('meal_templates', {
          id: uid('mtpl'),
          name,
          mealType: mId,
          items: items.map(({ foodId, foodName, category, state: st, amount, unit, grams, kcal, protein, carbs, fat }) => ({
            foodId, foodName, category, state: st, amount, unit, grams, kcal, protein, carbs, fat
          }))
        });
        toast(`"${name}" şablon olarak kaydedildi.`);
      });
    }
  }, { signal: root._nutrAc.signal });
}
