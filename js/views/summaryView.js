// İchavos — Sekme 1: Özet Görünümü
import { getByDate, get, put, getAll } from '../db.js';
import { state, saveProfile, setDate, dataChanged } from '../store.js';
import { allFoods } from '../dataLoader.js';
import { unitLabel } from '../foodParser.js';
import { dayBalance, totalVolume, suggestForRemaining } from '../calculators.js';
import { calorieRingSVG } from '../charts.js';
import { currentTheme, currentQuote, nextQuote, themeBadgeHTML } from '../themeEngine.js';
import { openStoryModal } from '../storyCard.js';
import { dateBarHTML, icon, openModal, toast } from '../ui.js';
import { addDays, todayStr, fmt, escapeHtml, clamp, defaultMealType, uid } from '../utils.js';

export function openProteinSuggestionModal(remainingProtein, remainingKcal, onAdded) {
  const suggestions = suggestForRemaining(allFoods(), remainingProtein, remainingKcal, { max: 5 });
  const modal = openModal({
    title: `${fmt(remainingProtein)} g Proteinin Kaldı`,
    size: 'sheet',
    body: suggestions.length
      ? `<p class="muted small">Kalan ${fmt(remainingKcal, 0)} kcal bütçene uygun yüksek proteinli öneriler:</p>
         <div class="suggest-list">
           ${suggestions.map((s, idx) => `
             <div class="suggest-row">
               <div>
                 <div class="list-item-title">${escapeHtml(s.food.name)}</div>
                 <div class="list-item-sub">${fmt(s.amount)} ${escapeHtml(unitLabel(s.unit))} (${fmt(s.grams, 0)} gr) — <strong>${fmt(s.protein)}g P</strong> • ${fmt(s.kcal, 0)} kcal</div>
               </div>
               <button type="button" class="btn btn-primary btn-sm" data-add-sug="${idx}">+ Ekle</button>
             </div>`).join('')}
         </div>`
      : `<p class="muted">Kalan kalori (${fmt(remainingKcal, 0)} kcal) içinde uygun öneri bulunamadı.</p>`
  });

  modal.body.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-add-sug]');
    if (!btn) return;
    const s = suggestions[Number(btn.dataset.addSug)];
    if (!s) return;
    await put('food_logs', {
      id: uid('fl'),
      date: state.date,
      timestamp: Date.now(),
      mealType: defaultMealType(),
      foodId: s.food.id,
      foodName: s.food.name,
      category: s.food.category,
      state: s.food.state,
      amount: s.amount,
      unit: s.unit,
      grams: s.grams,
      kcal: s.kcal,
      protein: s.protein,
      carbs: s.carbs,
      fat: s.fat
    });
    toast(`${s.food.name} günlüğe eklendi (+${fmt(s.protein)}g P).`);
    dataChanged('food');
    modal.close();
    onAdded?.();
  });
}

export async function renderSummaryView(root, { navigate }) {
  const date = state.date;
  const profile = state.profile;
  const [foods, workouts, waterRec, allWorkouts] = await Promise.all([
    getByDate('food_logs', date),
    getByDate('workout_logs', date),
    get('water_logs', date),
    getAll('workout_logs')
  ]);
  const balance = dayBalance(foods, workouts, profile);
  const targets = profile.targets;
  const waterMl = Number(waterRec?.totalMl) || 0;
  const waterTarget = Number(profile.waterTargetMl) || 3000;
  const waterPct = clamp((waterMl / waterTarget) * 100, 0, 100);

  const theme = currentTheme();
  const quote = currentQuote();
  const fitnessVol = workouts.filter((w) => w.category === 'fitness').reduce((a, w) => a + totalVolume(w.sets), 0);
  const showSuggest = balance.remainingProtein >= 10 && balance.remaining >= 100;

  const pct = (val, tgt) => clamp(tgt > 0 ? (val / tgt) * 100 : 0, 0, 100).toFixed(0);

  root.innerHTML = `
    ${!profile.dismissedProfileBanner ? `
      <div class="setup-banner">
        <button type="button" class="setup-banner-link" data-go-profile>Kendi hedeflerini hesapla →</button>
        <button type="button" class="icon-btn sm" data-dismiss-banner aria-label="Kapat">${icon('close', 16)}</button>
      </div>` : ''}

    ${dateBarHTML(date)}

    <div class="card-glass quote-card" data-quote-card title="Sonraki söz için dokun">
      ${themeBadgeHTML(theme, 38)}
      <div class="quote-body">
        <div class="quote-tag">${escapeHtml(theme.name)}</div>
        <div class="quote-text" data-quote-text>${escapeHtml(quote)}</div>
      </div>
    </div>

    <div class="card-glass">
      <div class="cal-hero">
        <div class="cal-ring-wrap">
          ${calorieRingSVG(balance.intake.kcal, balance.effectiveTarget)}
          <div class="cal-ring-center">
            <strong>${fmt(balance.intake.kcal, 0)}</strong>
            <span>/ ${fmt(balance.effectiveTarget, 0)} kcal</span>
          </div>
        </div>
        <div class="macro-bars">
          <div>
            <div class="macro-row-head"><span>Protein</span><strong>${fmt(balance.intake.protein)} / ${fmt(targets.protein, 0)}g</strong></div>
            <div class="macro-bar-track"><div class="macro-bar-fill fill-p" style="width:${pct(balance.intake.protein, targets.protein)}%"></div></div>
          </div>
          <div>
            <div class="macro-row-head"><span>Karbonhidrat</span><strong>${fmt(balance.intake.carbs)} / ${fmt(targets.carbs, 0)}g</strong></div>
            <div class="macro-bar-track"><div class="macro-bar-fill fill-c" style="width:${pct(balance.intake.carbs, targets.carbs)}%"></div></div>
          </div>
          <div>
            <div class="macro-row-head"><span>Yağ</span><strong>${fmt(balance.intake.fat)} / ${fmt(targets.fat, 0)}g</strong></div>
            <div class="macro-bar-track"><div class="macro-bar-fill fill-f" style="width:${pct(balance.intake.fat, targets.fat)}%"></div></div>
          </div>
        </div>
      </div>

      <div class="balance-strip">
        <div class="balance-cell"><span>Alınan</span><strong>${fmt(balance.intake.kcal, 0)}</strong></div>
        <div class="balance-cell"><span>Yakılan</span><strong>${fmt(balance.burned, 0)}</strong></div>
        <div class="balance-cell"><span>Net</span><strong>${fmt(balance.net, 0)}</strong></div>
        <div class="balance-cell"><span>Kalan</span><strong class="${balance.remaining >= 0 ? 'pos' : 'neg'}">${fmt(balance.remaining, 0)}</strong></div>
      </div>
    </div>

    ${showSuggest ? `
      <button type="button" class="btn suggest-cta" data-open-suggest>
        <span>${icon('spark', 17)} <strong>${fmt(balance.remainingProtein, 0)}g</strong> proteinin kaldı — Ne yiyebilirim?</span>
        ${icon('chevR', 18)}
      </button>` : ''}

    <div class="card-glass water-card">
      <div class="water-info">
        <div class="card-title">${icon('drop', 16)} Su Takibi</div>
        <div class="muted small">${fmt(waterMl, 0)} / ${fmt(waterTarget, 0)} ml</div>
        <div class="water-bar"><div style="width:${waterPct.toFixed(0)}%"></div></div>
      </div>
      <div class="water-controls">
        <button type="button" class="btn btn-soft btn-sm" data-water="-250" aria-label="250 ml azalt">${icon('minus', 16)} 250</button>
        <button type="button" class="btn btn-primary btn-sm" data-water="250" aria-label="250 ml ekle">${icon('plus', 16)} 250</button>
      </div>
    </div>

    <div class="card-glass">
      <div class="card-head">
        <h2 class="card-title">Günün Antrenmanı</h2>
        <button type="button" class="btn btn-xs btn-soft" data-open-story-summary>${icon('story', 14)} Story</button>
      </div>
      ${workouts.length
        ? `<div class="list-item-sub" style="margin-bottom:8px">
             ${workouts.length} hareket • ${fmt(balance.burned, 0)} kcal yakıldı
             ${fitnessVol > 0 ? ` • Hacim: <strong>${fmt(fitnessVol, 0)} kg</strong>` : ''}
           </div>
           ${workouts.slice(0, 4).map((w) => `
             <div class="list-item">
               <div class="list-item-main">
                 <div class="list-item-title">${escapeHtml(w.exerciseName)}</div>
                 <div class="list-item-sub">${w.durationMin ? `${fmt(w.durationMin)} dk` : ''}${w.rounds ? ` • ${w.rounds.count} raunt` : ''}${w.sets?.length ? ` • ${w.sets.length} set` : ''}</div>
               </div>
               <div class="list-item-right">${fmt(w.caloriesBurned, 0)} kcal</div>
             </div>`).join('')}`
        : `<p class="muted small">Bugün henüz antrenman kaydı yok.</p>`}
      <div class="btn-row" style="margin-top:10px">
        <button type="button" class="btn btn-soft" data-go="beslenme">${icon('food', 17)} Besin Ekle</button>
        <button type="button" class="btn btn-primary" data-go="antrenman">${icon('dumbbell', 17)} Antrenman Ekle</button>
      </div>
    </div>`;

  // Olaylar
  root.querySelector('[data-go-profile]')?.addEventListener('click', () => navigate('profil'));
  root.querySelector('[data-dismiss-banner]')?.addEventListener('click', () => saveProfile({ dismissedProfileBanner: true }));
  root.querySelector('[data-quote-card]')?.addEventListener('click', () => nextQuote());
  root.querySelector('[data-open-suggest]')?.addEventListener('click', () => {
    openProteinSuggestionModal(balance.remainingProtein, balance.remaining);
  });
  root.querySelector('[data-open-story-summary]')?.addEventListener('click', () => openStoryModal({ mode: 'summary', date }));

  root.querySelectorAll('[data-go]').forEach((b) => {
    b.addEventListener('click', () => navigate(b.dataset.go));
  });

  // Su ekle/azalt
  root.querySelectorAll('[data-water]').forEach((b) => {
    b.addEventListener('click', async () => {
      const delta = Number(b.dataset.water);
      const nextMl = Math.max(0, waterMl + delta);
      await put('water_logs', { date, totalMl: nextMl });
      dataChanged('water');
      toast(delta > 0 ? `+250 ml su eklendi (${fmt(nextMl, 0)} ml).` : `Su güncellendi (${fmt(nextMl, 0)} ml).`);
    });
  });

  // Tarih çubuğu
  root.querySelectorAll('[data-date-nav]').forEach((b) => {
    b.addEventListener('click', () => setDate(addDays(date, Number(b.dataset.dateNav))));
  });
  root.querySelector('[data-date-today]')?.addEventListener('click', (e) => {
    e.stopPropagation();
    setDate(todayStr());
  });
  const nativeDate = root.querySelector('.date-native');
  root.querySelector('[data-date-pick]')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-date-today]')) return;
    if (nativeDate?.showPicker) nativeDate.showPicker();
    else nativeDate?.click();
  });
  nativeDate?.addEventListener('change', () => { if (nativeDate.value) setDate(nativeDate.value); });
  void allWorkouts;
}
