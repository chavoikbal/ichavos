// İchavos — Sekme 3: Antrenman Motoru (Boks / Fitness / Kardiyo / Şablonlar, RIR, Toplam Hacim, PR Kutlaması)
import { getByDate, getAll, put, del, bulkPut } from '../db.js';
import { state, setDate, dataChanged } from '../store.js';
import { allExercises, getExercise, FITNESS_MUSCLE_GROUPS, muscleLabel, refreshCustom, prepCustomExercise } from '../dataLoader.js';
import { calcWorkoutCalories, speedPace, totalVolume, detectPR, workoutDurationMin } from '../calculators.js';
import { openTimerModal } from '../timer.js';
import { openStoryModal } from '../storyCard.js';
import { themeBadgeHTML, currentTheme } from '../themeEngine.js';
import { dateBarHTML, icon, openModal, toast, numInput, promptDialog, confirmDialog } from '../ui.js';
import { addDays, todayStr, fmt, escapeHtml, uid, shortDate, randomFrom, normalizeText } from '../utils.js';

let activeTab = 'boks'; // 'boks' | 'fitness' | 'kardiyo' | 'sablonlar'
let activeMuscle = 'all';
let exSearch = '';
let pendingBoxingPrefill = null; // Sayaçtan gelen { rounds, durationMin }

export function prefillBoxingFromTimer(summary) {
  activeTab = 'boks';
  pendingBoxingPrefill = summary;
}

function findLastFitnessSession(allLogs, exerciseId) {
  const matches = allLogs
    .filter((l) => l.exerciseId === exerciseId && l.category === 'fitness' && Array.isArray(l.sets) && l.sets.length)
    .sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : (b.timestamp || 0) - (a.timestamp || 0)));
  return matches[0] || null;
}

function openCustomExerciseModal(defaultCat, onCreated) {
  const modal = openModal({
    title: 'Özel Hareket Ekle',
    size: 'sheet',
    body: `
      <form style="display:flex;flex-direction:column;gap:10px">
        <label class="field"><span>Hareket Adı *</span>
          <input type="text" class="input" name="name" required placeholder="Örn: Zottman Curl">
        </label>
        <div class="grid-2">
          <label class="field"><span>Kategori</span>
            <select class="input" name="category">
              <option value="fitness" ${defaultCat === 'fitness' ? 'selected' : ''}>Fitness</option>
              <option value="boks" ${defaultCat === 'boks' ? 'selected' : ''}>Boks</option>
              <option value="kardiyo" ${defaultCat === 'kardiyo' ? 'selected' : ''}>Kardiyo</option>
            </select>
          </label>
          <label class="field"><span>Kas Grubu</span>
            <select class="input" name="muscleGroup">
              ${FITNESS_MUSCLE_GROUPS.map((g) => `<option value="${g.id}">${escapeHtml(g.label)}</option>`).join('')}
              <option value="tam_vucut">Tam Vücut</option>
              <option value="kardiyo">Kardiyo</option>
            </select>
          </label>
        </div>
        <label class="field"><span>Tahmini MET Değeri</span>
          <input type="text" inputmode="decimal" class="input" name="met" value="5,5">
        </label>
        <button type="submit" class="btn btn-primary btn-block">Hareketi Kaydet</button>
      </form>`
  });

  modal.body.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const name = f.elements.name.value.trim();
    const category = f.elements.category.value;
    const muscleGroup = f.elements.muscleGroup.value;
    const met = Math.max(1.5, numInput(f.elements.met) || 5);
    if (!name) return;

    const trackingType = category === 'boks' ? 'rounds_or_time' : category === 'kardiyo' ? 'time_distance' : 'sets_reps_weight';
    const ex = prepCustomExercise({
      id: uid('cex'),
      name,
      aliases: [normalizeText(name)],
      category,
      muscleGroup,
      trackingType,
      met,
      intensityMultipliers: { hafif: 0.8, orta: 1.0, yuksek: 1.28 },
      isCustom: true
    });
    await put('custom_exercises', ex);
    await refreshCustom();
    toast(`"${name}" özel hareketlere eklendi.`);
    modal.close();
    onCreated?.(ex);
  });
}

function openExerciseLogModal(exercise, allLogs, prefill = null) {
  const isBox = exercise.trackingType === 'rounds_or_time';
  const isFit = exercise.trackingType === 'sets_reps_weight';
  const isCar = exercise.trackingType === 'time_distance';

  const lastFit = isFit ? findLastFitnessSession(allLogs, exercise.id) : null;
  let sets = [{ reps: 10, weightKg: '', rir: '' }, { reps: 10, weightKg: '', rir: '' }, { reps: 10, weightKg: '', rir: '' }];
  let intensity = 'orta';
  let isManualCal = false;
  let manualCalVal = 0;

  const modal = openModal({
    title: exercise.name,
    size: 'sheet',
    body: ''
  });

  function draftEntry() {
    const body = modal.body;
    if (isBox) {
      const useDirect = body.querySelector('[data-box-mode]')?.value === 'minutes';
      const roundsCount = numInput(body.querySelector('[data-b-rounds]'));
      const roundMin = numInput(body.querySelector('[data-b-rmin]'));
      const directMin = numInput(body.querySelector('[data-b-dmin]'));
      const entry = {
        category: 'boks',
        intensity,
        rounds: !useDirect && roundsCount > 0 && roundMin > 0 ? { count: roundsCount, roundMin } : null,
        durationMin: useDirect ? directMin : 0
      };
      entry.durationMin = workoutDurationMin(entry);
      return entry;
    }
    if (isFit) {
      const dur = numInput(body.querySelector('[data-f-dur]'));
      const cleanSets = sets.map((s) => ({
        reps: Math.max(0, Math.round(Number(String(s.reps).replace(',', '.')) || 0)),
        weightKg: Math.max(0, Number(String(s.weightKg).replace(',', '.')) || 0),
        rir: s.rir === '' || s.rir === null ? null : Math.min(5, Math.max(0, Math.round(Number(s.rir))))
      })).filter((s) => s.reps > 0);
      const entry = { category: 'fitness', intensity, sets: cleanSets, durationMin: dur > 0 ? dur : 0 };
      entry.durationMin = workoutDurationMin(entry);
      return entry;
    }
    // Kardiyo
    const dur = numInput(body.querySelector('[data-c-dur]'));
    const dist = numInput(body.querySelector('[data-c-dist]'));
    return {
      category: 'kardiyo',
      intensity,
      durationMin: dur > 0 ? dur : 0,
      distanceKm: dist > 0 ? dist : null
    };
  }

  function updateCaloriePreview() {
    const entry = draftEntry();
    const calEl = modal.body.querySelector('[data-cal-box]');
    if (!isManualCal && calEl) {
      calEl.value = String(calcWorkoutCalories(entry, exercise, state.profile));
    }
    if (isFit) {
      const volEl = modal.body.querySelector('[data-live-vol]');
      if (volEl) volEl.textContent = `${fmt(totalVolume(entry.sets), 0)} kg`;
    }
    if (isCar) {
      const spEl = modal.body.querySelector('[data-cardio-pace]');
      const sp = speedPace(entry.distanceKm, entry.durationMin);
      if (spEl) spEl.textContent = sp ? `Hız: ${fmt(sp.speed)} km/sa • Tempo: ${sp.paceLabel} dk/km` : '';
    }
  }

  const initRounds = prefill?.rounds?.count || 6;
  const initRoundMin = prefill?.rounds?.roundMin || 3;
  const initDirectMin = prefill?.durationMin || 20;

  modal.body.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:12px">
      ${isBox ? `
        <label class="field"><span>Kayıt Şekli</span>
          <select class="input input-sm" data-box-mode>
            <option value="rounds" selected>Raunt × Dakika</option>
            <option value="minutes">Doğrudan Toplam Dakika</option>
          </select>
        </label>
        <div class="grid-2" data-box-rounds-grp>
          <label class="field"><span>Raunt Sayısı</span>
            <input type="text" inputmode="decimal" class="input" data-b-rounds value="${fmt(initRounds)}">
          </label>
          <label class="field"><span>Raunt Süresi (dk)</span>
            <input type="text" inputmode="decimal" class="input" data-b-rmin value="${fmt(initRoundMin)}">
          </label>
        </div>
        <label class="field" data-box-min-grp hidden><span>Toplam Süre (dk)</span>
          <input type="text" inputmode="decimal" class="input" data-b-dmin value="${fmt(initDirectMin)}">
        </label>` : ''}

      ${isFit ? `
        ${lastFit ? `
          <div class="prev-session-box">
            <div><strong>Son Seans (${shortDate(lastFit.date)}):</strong> ${lastFit.sets.map((s) => `${s.weightKg > 0 ? `${fmt(s.weightKg)} kg × ` : ''}${s.reps}`).join(' • ')}</div>
            <button type="button" class="btn btn-soft btn-xs" data-fill-prev>${icon('copy', 13)} Önceki Setleri Doldur</button>
          </div>` : ''}
        <div class="set-row set-hdr"><span>#</span><span>Tekrar</span><span>Ağırlık (kg)</span><span>RIR</span><span></span></div>
        <div class="set-rows" data-set-rows></div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-soft btn-sm" data-add-set>${icon('plus', 15)} Set Ekle</button>
          <span class="volume-pill">Toplam Hacim: <strong data-live-vol>0 kg</strong></span>
        </div>
        <label class="field"><span>Toplam Süre (dk, opsiyonel)</span>
          <input type="text" inputmode="decimal" class="input input-sm" data-f-dur placeholder="Boşsa set × 2,5 dk">
        </label>` : ''}

      ${isCar ? `
        <div class="grid-2">
          <label class="field"><span>Süre (dk) *</span>
            <input type="text" inputmode="decimal" class="input" data-c-dur value="30">
          </label>
          <label class="field"><span>Mesafe (km, opsiyonel)</span>
            <input type="text" inputmode="decimal" class="input" data-c-dist placeholder="Örn: 5,2">
          </label>
        </div>
        <div class="muted small" data-cardio-pace></div>` : ''}

      ${!isFit ? `
        <div class="field"><span>Yoğunluk</span>
          <div class="seg-ctrl" data-int-ctrl>
            <button type="button" class="seg-btn" data-int="hafif">Hafif</button>
            <button type="button" class="seg-btn active" data-int="orta">Orta</button>
            <button type="button" class="seg-btn" data-int="yuksek">Yüksek</button>
          </div>
        </div>` : ''}

      <div class="grid-2">
        <label class="field"><span>Yakılan Kalori (kcal)</span>
          <input type="text" inputmode="numeric" class="input" data-cal-box value="0">
        </label>
        <label class="field"><span>Not (opsiyonel)</span>
          <input type="text" class="input" data-notes placeholder="Örn: İyi tempo">
        </label>
      </div>

      <button type="button" class="btn btn-primary btn-block" data-save-ex>${icon('check', 18)} Antrenmanı Kaydet</button>
    </div>`;

  function renderSets() {
    const host = modal.body.querySelector('[data-set-rows]');
    if (!host) return;
    host.innerHTML = sets.map((s, idx) => `
      <div class="set-row" data-srow="${idx}">
        <span class="set-idx">${idx + 1}</span>
        <input type="text" inputmode="numeric" class="input input-sm" value="${escapeHtml(s.reps)}" data-sfield="reps" placeholder="10" aria-label="Tekrar">
        <input type="text" inputmode="decimal" class="input input-sm" value="${escapeHtml(s.weightKg)}" data-sfield="weightKg" placeholder="0" aria-label="Ağırlık kg">
        <input type="text" inputmode="numeric" class="input input-sm" value="${escapeHtml(s.rir)}" data-sfield="rir" placeholder="-" aria-label="RIR 0-5">
        <button type="button" class="icon-btn sm danger" data-del-set="${idx}" aria-label="Seti sil">${icon('close', 14)}</button>
      </div>`).join('');
    updateCaloriePreview();
  }

  if (isFit) renderSets();
  else updateCaloriePreview();

  modal.body.addEventListener('click', async (e) => {
    const intBtn = e.target.closest('[data-int]');
    if (intBtn) {
      intensity = intBtn.dataset.int;
      modal.body.querySelectorAll('[data-int]').forEach((b) => b.classList.toggle('active', b === intBtn));
      updateCaloriePreview();
      return;
    }
    if (e.target.closest('[data-add-set]')) {
      const last = sets[sets.length - 1] || { reps: 10, weightKg: '', rir: '' };
      sets.push({ ...last });
      renderSets();
      return;
    }
    const delSet = e.target.closest('[data-del-set]');
    if (delSet) {
      if (sets.length <= 1) return;
      sets.splice(Number(delSet.dataset.delSet), 1);
      renderSets();
      return;
    }
    if (e.target.closest('[data-fill-prev]') && lastFit) {
      sets = lastFit.sets.map((s) => ({
        reps: s.reps,
        weightKg: s.weightKg ? String(s.weightKg).replace('.', ',') : '',
        rir: s.rir != null ? String(s.rir) : ''
      }));
      renderSets();
      toast('Önceki seans setleri dolduruldu.');
      return;
    }
    if (e.target.closest('[data-save-ex]')) {
      const entry = draftEntry();
      if (isFit && !entry.sets.length) {
        toast('En az 1 geçerli tekrar sayısı gir.', { type: 'error' });
        return;
      }
      if (!isFit && !(entry.durationMin > 0)) {
        toast('Süre 0’dan büyük olmalıdır.', { type: 'error' });
        return;
      }
      const calVal = Math.max(0, Math.round(numInput(modal.body.querySelector('[data-cal-box]')) || 0));
      const notes = modal.body.querySelector('[data-notes]')?.value.trim() || '';

      const record = {
        id: uid('wl'),
        date: state.date,
        timestamp: Date.now(),
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        category: exercise.category,
        muscleGroup: exercise.muscleGroup,
        intensity: entry.intensity,
        durationMin: entry.durationMin,
        rounds: entry.rounds || null,
        sets: entry.sets || null,
        distanceKm: entry.distanceKm || null,
        caloriesBurned: calVal,
        isManualCalorie: isManualCal,
        notes
      };

      await put('workout_logs', record);
      dataChanged('workout');

      // PR kontrolü
      const pr = detectPR(allLogs, record);
      if (pr) {
        const theme = currentTheme();
        const msg = randomFrom(theme.prMessages) || 'Yeni kişisel rekor kırdın!';
        toast(`${pr.exerciseName}: ${fmt(pr.weightKg)} kg × ${pr.reps} — ${msg}`, {
          type: 'pr',
          title: 'YENİ REKOR (PR)!',
          iconHtml: themeBadgeHTML(theme, 26),
          action: { label: 'PR Story Oluştur', onClick: () => openStoryModal({ mode: 'pr', date: record.date, pr }) }
        });
      } else {
        toast(`${exercise.name} kaydedildi (${fmt(calVal, 0)} kcal).`);
      }
      modal.close();
    }
  });

  modal.body.addEventListener('input', (e) => {
    if (e.target.matches('[data-cal-box]')) {
      isManualCal = true;
      manualCalVal = numInput(e.target) || 0;
      void manualCalVal;
      return;
    }
    const srow = e.target.closest('[data-srow]');
    if (srow) {
      const idx = Number(srow.dataset.srow);
      const field = e.target.dataset.sfield;
      if (sets[idx] && field) sets[idx][field] = e.target.value;
    }
    updateCaloriePreview();
  });

  modal.body.querySelector('[data-box-mode]')?.addEventListener('change', (e) => {
    const isMin = e.target.value === 'minutes';
    modal.body.querySelector('[data-box-rounds-grp]').hidden = isMin;
    modal.body.querySelector('[data-box-min-grp]').hidden = !isMin;
    updateCaloriePreview();
  });
}

export async function renderWorkoutView(root) {
  const date = state.date;
  const pool = allExercises();
  const [dayLogs, allLogs, templates] = await Promise.all([
    getByDate('workout_logs', date),
    getAll('workout_logs'),
    getAll('workout_templates')
  ]);

  const catExercises = pool.filter((e) => e.category === activeTab);
  // Son yapılanlar (seçili kategori)
  const recentMap = new Map();
  [...allLogs].filter((l) => l.category === activeTab)
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .forEach((l) => {
      if (!recentMap.has(l.exerciseId) && recentMap.size < 6) {
        const ex = getExercise(l.exerciseId);
        if (ex) recentMap.set(l.exerciseId, ex);
      }
    });
  const recents = [...recentMap.values()];

  function filteredExercises() {
    const q = normalizeText(exSearch);
    return catExercises.filter((e) => {
      if (activeTab === 'fitness' && activeMuscle !== 'all' && e.muscleGroup !== activeMuscle) return false;
      if (!q) return true;
      return (e._search || []).some((s) => s.includes(q));
    }).slice(0, 40);
  }

  const totalBurned = dayLogs.reduce((a, w) => a + (w.caloriesBurned || 0), 0);

  root.innerHTML = `
    ${dateBarHTML(date)}

    <div class="seg-ctrl" role="tablist">
      <button type="button" class="seg-btn ${activeTab === 'boks' ? 'active' : ''}" data-wtab="boks">Boks</button>
      <button type="button" class="seg-btn ${activeTab === 'fitness' ? 'active' : ''}" data-wtab="fitness">Fitness</button>
      <button type="button" class="seg-btn ${activeTab === 'kardiyo' ? 'active' : ''}" data-wtab="kardiyo">Kardiyo</button>
      <button type="button" class="seg-btn ${activeTab === 'sablonlar' ? 'active' : ''}" data-wtab="sablonlar">Şablonlar</button>
    </div>

    ${pendingBoxingPrefill && activeTab === 'boks' ? `
      <div class="setup-banner">
        <span>Sayaç hazır: <strong>${pendingBoxingPrefill.rounds.count} raunt × ${pendingBoxingPrefill.rounds.roundMin} dk</strong> — Hareket seç!</span>
        <button type="button" class="icon-btn sm" data-clear-prefill>${icon('close', 16)}</button>
      </div>` : ''}

    ${activeTab === 'sablonlar' ? `
      <div class="card-glass">
        <div class="card-head">
          <h2 class="card-title">Antrenman Şablonları</h2>
          <button type="button" class="btn btn-soft btn-xs" data-open-timer-btn>${icon('timer', 14)} Sayaç</button>
        </div>
        ${templates.length
          ? templates.map((t) => `
              <div class="list-item">
                <div class="list-item-main">
                  <div class="list-item-title">${escapeHtml(t.name)}</div>
                  <div class="list-item-sub">${t.items.map((i) => i.exerciseName).join(', ')}</div>
                </div>
                <div style="display:flex;gap:6px">
                  <button type="button" class="btn btn-primary btn-xs" data-run-wtpl="${escapeHtml(t.id)}">Yükle</button>
                  <button type="button" class="icon-btn sm danger" data-del-wtpl="${escapeHtml(t.id)}">${icon('trash', 15)}</button>
                </div>
              </div>`).join('')
          : `<p class="muted small">Henüz antrenman şablonun yok. Günlük antrenman kaydı yaptıktan sonra aşağıdaki "Şablon Kaydet" butonunu kullanabilirsin.</p>`}
      </div>` : `
      <div class="card-glass">
        <div class="card-head">
          <h2 class="card-title">${activeTab === 'boks' ? 'Boks Hareketleri' : activeTab === 'fitness' ? 'Fitness Hareketleri' : 'Kardiyo'}</h2>
          <div style="display:flex;gap:6px">
            <button type="button" class="btn btn-soft btn-xs" data-open-timer-btn>${icon('timer', 14)} Sayaç</button>
            <button type="button" class="btn btn-primary btn-xs" data-new-custom-ex>${icon('plus', 14)} Özel</button>
          </div>
        </div>

        ${recents.length ? `
          <div class="muted small" style="margin-bottom:4px">Son Yapılanlar</div>
          <div class="chips-row" style="margin-bottom:8px">
            ${recents.map((ex) => `<button type="button" class="chip chip-quick" data-pick-ex="${escapeHtml(ex.id)}">${escapeHtml(ex.name)}</button>`).join('')}
          </div>` : ''}

        <div class="search-box" style="margin-bottom:8px">
          ${icon('search', 17)}
          <input type="search" class="input" data-ex-search value="${escapeHtml(exSearch)}" placeholder="Hareket ara...">
        </div>

        ${activeTab === 'fitness' ? `
          <div class="chips-row" data-muscle-chips>
            <button type="button" class="chip ${activeMuscle === 'all' ? 'active' : ''}" data-muscle="all">Tümü</button>
            ${FITNESS_MUSCLE_GROUPS.map((g) => `<button type="button" class="chip ${activeMuscle === g.id ? 'active' : ''}" data-muscle="${g.id}">${escapeHtml(g.label)}</button>`).join('')}
          </div>` : ''}

        <div data-ex-list>
          ${filteredExercises().map((ex) => `
            <div class="list-item" data-pick-ex="${escapeHtml(ex.id)}">
              <div class="list-item-main">
                <div class="list-item-title">${escapeHtml(ex.name)}</div>
                <div class="list-item-sub">${escapeHtml(muscleLabel(ex.muscleGroup))} • MET ${fmt(ex.met)}</div>
              </div>
              <span class="btn btn-soft btn-xs">+ Seç</span>
            </div>`).join('')}
        </div>
      </div>`}

    <div class="card-glass">
      <div class="card-head">
        <h2 class="card-title">Bugünkü İdmanlar (${fmt(totalBurned, 0)} kcal)</h2>
        ${dayLogs.length ? `<button type="button" class="btn btn-soft btn-xs" data-save-wtpl>${icon('bookmark', 14)} Şablon Kaydet</button>` : ''}
      </div>
      ${dayLogs.length
        ? dayLogs.map((w) => {
            const vol = w.category === 'fitness' ? totalVolume(w.sets) : 0;
            const details = w.category === 'fitness'
              ? `${w.sets?.length || 0} set${vol > 0 ? ` • Toplam Hacim: ${fmt(vol, 0)} kg` : ''}`
              : w.category === 'boks' && w.rounds
                ? `${w.rounds.count} raunt × ${fmt(w.rounds.roundMin)} dk`
                : `${fmt(w.durationMin)} dk${w.distanceKm ? ` • ${fmt(w.distanceKm)} km` : ''}`;
            return `
              <div class="list-item">
                <div class="list-item-main">
                  <div class="list-item-title">${escapeHtml(w.exerciseName)}</div>
                  <div class="list-item-sub">${details}${w.notes ? ` • ${escapeHtml(w.notes)}` : ''}</div>
                </div>
                <div style="display:flex;align-items:center;gap:6px">
                  <strong>${fmt(w.caloriesBurned, 0)} kcal</strong>
                  <button type="button" class="icon-btn sm danger" data-del-wlog="${escapeHtml(w.id)}" aria-label="Sil">${icon('trash', 15)}</button>
                </div>
              </div>`;
          }).join('')
        : `<p class="muted small">Bu tarihte henüz antrenman kaydı yok.</p>`}
    </div>`;

  // Tarih çubuğu
  root.querySelectorAll('[data-date-nav]').forEach((b) => b.addEventListener('click', () => setDate(addDays(date, Number(b.dataset.dateNav)))));
  root.querySelector('[data-date-today]')?.addEventListener('click', (e) => { e.stopPropagation(); setDate(todayStr()); });
  const nd = root.querySelector('.date-native');
  root.querySelector('[data-date-pick]')?.addEventListener('click', (e) => { if (!e.target.closest('[data-date-today]')) nd?.showPicker ? nd.showPicker() : nd?.click(); });
  nd?.addEventListener('change', () => { if (nd.value) setDate(nd.value); });

  root.querySelectorAll('[data-wtab]').forEach((b) => {
    b.addEventListener('click', () => { activeTab = b.dataset.wtab; exSearch = ''; renderWorkoutView(root); });
  });
  root.querySelector('[data-clear-prefill]')?.addEventListener('click', () => { pendingBoxingPrefill = null; renderWorkoutView(root); });
  root.querySelectorAll('[data-open-timer-btn]').forEach((b) => b.addEventListener('click', openTimerModal));
  root.querySelector('[data-new-custom-ex]')?.addEventListener('click', () => openCustomExerciseModal(activeTab, () => renderWorkoutView(root)));

  const searchEl = root.querySelector('[data-ex-search]');
  const exListEl = root.querySelector('[data-ex-list]');
  function refreshExList() {
    const list = filteredExercises();
    exListEl.innerHTML = list.length
      ? list.map((ex) => `
          <div class="list-item" data-pick-ex="${escapeHtml(ex.id)}">
            <div class="list-item-main">
              <div class="list-item-title">${escapeHtml(ex.name)}</div>
              <div class="list-item-sub">${escapeHtml(muscleLabel(ex.muscleGroup))} • MET ${fmt(ex.met)}</div>
            </div>
            <span class="btn btn-soft btn-xs">+ Seç</span>
          </div>`).join('')
      : `<p class="muted small" style="padding:10px 0">Hareket bulunamadı.</p>`;
  }

  searchEl?.addEventListener('input', () => { exSearch = searchEl.value; refreshExList(); });
  root.querySelector('[data-muscle-chips]')?.addEventListener('click', (e) => {
    const m = e.target.closest('[data-muscle]');
    if (!m) return;
    activeMuscle = m.dataset.muscle;
    root.querySelectorAll('[data-muscle]').forEach((b) => b.classList.toggle('active', b === m));
    refreshExList();
  });

  if (root._workAc) root._workAc.abort();
  root._workAc = new AbortController();
  root.addEventListener('click', async (e) => {
    const pick = e.target.closest('[data-pick-ex]');
    if (pick) {
      const ex = getExercise(pick.dataset.pickEx);
      if (ex) {
        const pf = ex.category === 'boks' ? pendingBoxingPrefill : null;
        pendingBoxingPrefill = null;
        openExerciseLogModal(ex, allLogs, pf);
      }
      return;
    }
    const delW = e.target.closest('[data-del-wlog]');
    if (delW) {
      await del('workout_logs', delW.dataset.delWlog);
      toast('Antrenman kaydı silindi.');
      dataChanged('workout');
      return;
    }
    if (e.target.closest('[data-save-wtpl]')) {
      const name = await promptDialog('Antrenman Şablonu Kaydet', { label: 'Şablon Adı', placeholder: 'Örn: İtiş Günü / Boks' });
      if (!name) return;
      await put('workout_templates', {
        id: uid('wtpl'),
        name,
        category: dayLogs[0]?.category || 'fitness',
        items: dayLogs.map((w) => ({
          exerciseId: w.exerciseId,
          exerciseName: w.exerciseName,
          category: w.category,
          muscleGroup: w.muscleGroup,
          defaultIntensity: w.intensity,
          defaultRounds: w.rounds,
          defaultSets: w.sets,
          defaultDurationMin: w.durationMin
        }))
      });
      toast(`"${name}" antrenman şablonu kaydedildi.`);
      return;
    }
    const runT = e.target.closest('[data-run-wtpl]');
    if (runT) {
      const tpl = templates.find((t) => t.id === runT.dataset.runWtpl);
      if (!tpl) return;
      const copies = tpl.items.map((it) => {
        const ex = getExercise(it.exerciseId);
        const entry = {
          id: uid('wl'),
          date,
          timestamp: Date.now(),
          exerciseId: it.exerciseId,
          exerciseName: it.exerciseName,
          category: it.category,
          muscleGroup: it.muscleGroup,
          intensity: it.defaultIntensity || 'orta',
          durationMin: it.defaultDurationMin || 20,
          rounds: it.defaultRounds || null,
          sets: it.defaultSets || null,
          distanceKm: null,
          isManualCalorie: false,
          notes: `Şablon: ${tpl.name}`
        };
        entry.caloriesBurned = calcWorkoutCalories(entry, ex, state.profile);
        return entry;
      });
      await bulkPut('workout_logs', copies);
      toast(`"${tpl.name}" bugüne yüklendi.`);
      dataChanged('workout');
      return;
    }
    const delT = e.target.closest('[data-del-wtpl]');
    if (delT) {
      const ok = await confirmDialog('Bu antrenman şablonu silinsin mi?', { danger: true, okText: 'Sil' });
      if (!ok) return;
      await del('workout_templates', delT.dataset.delWtpl);
      renderWorkoutView(root);
    }
  }, { signal: root._workAc.signal });
}
