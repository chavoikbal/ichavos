// İchavos — Sekme 4: İstatistik (7/30 Gün Grafikleri, Kilo Takibi, Fitness PR Tablosu + PR Story)
import { getAll, put } from '../db.js';
import { state, saveProfile, dataChanged } from '../store.js';
import { computePRs, sumFoods, sumBurned } from '../calculators.js';
import { drawBarTrendChart, drawLineChart } from '../charts.js';
import { openStoryModal } from '../storyCard.js';
import { icon, toast, numInput } from '../ui.js';
import { lastNDays, shortDate, todayStr, fmt, escapeHtml, round1 } from '../utils.js';

let rangeDays = 7;

export async function renderStatsView(root) {
  const [foodLogs, workoutLogs, weightLogs] = await Promise.all([
    getAll('food_logs'),
    getAll('workout_logs'),
    getAll('weight_logs')
  ]);

  const days = lastNDays(rangeDays, todayStr());
  const dailyIntake = days.map((d) => sumFoods(foodLogs.filter((l) => l.date === d)).kcal);
  const dailyBurned = days.map((d) => sumBurned(workoutLogs.filter((w) => w.date === d)));
  const labels = days.map((d) => shortDate(d));

  const activeFoodDays = dailyIntake.filter((k) => k > 0);
  const avgIntake = activeFoodDays.length ? Math.round(activeFoodDays.reduce((a, b) => a + b, 0) / activeFoodDays.length) : 0;
  const workoutCount = workoutLogs.filter((w) => days.includes(w.date)).length;
  const totalBurned = dailyBurned.reduce((a, b) => a + b, 0);

  // Kilo kayıtları (eskiden yeniye)
  const sortedWeights = [...weightLogs].sort((a, b) => (a.date > b.date ? 1 : -1));
  const recentWeights = sortedWeights.slice(-20);
  const latestW = sortedWeights[sortedWeights.length - 1]?.weightKg ?? state.profile.weightKg;
  const firstW = recentWeights[0]?.weightKg;
  const weightDiff = recentWeights.length >= 2 ? round1(latestW - firstW) : null;

  const prs = computePRs(workoutLogs);

  root.innerHTML = `
    <div class="seg-ctrl" role="tablist">
      <button type="button" class="seg-btn ${rangeDays === 7 ? 'active' : ''}" data-range="7">Son 7 Gün</button>
      <button type="button" class="seg-btn ${rangeDays === 30 ? 'active' : ''}" data-range="30">Son 30 Gün</button>
    </div>

    <div class="card-glass">
      <div class="card-head">
        <h2 class="card-title">Kalori Trendi</h2>
        <span class="muted small">Ort: <strong>${fmt(avgIntake, 0)} kcal</strong></span>
      </div>
      <canvas class="chart-canvas" data-chart-cal></canvas>
    </div>

    <div class="card-glass">
      <div class="card-head">
        <h2 class="card-title">Antrenman &amp; Yakılan Kalori</h2>
        <span class="muted small">${workoutCount} kayıt • ${fmt(totalBurned, 0)} kcal</span>
      </div>
      <canvas class="chart-canvas" data-chart-burn></canvas>
    </div>

    <div class="card-glass">
      <div class="card-head">
        <h2 class="card-title">Vücut Ağırlığı</h2>
        ${weightDiff !== null ? `<span class="badge">${weightDiff > 0 ? '+' : ''}${fmt(weightDiff)} kg</span>` : ''}
      </div>
      <div style="display:flex;gap:8px;margin-bottom:10px">
        <input type="text" inputmode="decimal" class="input input-sm" data-weight-in value="${fmt(latestW)}" placeholder="Örn: 78,5" aria-label="Bugünkü kilo (kg)">
        <button type="button" class="btn btn-primary btn-sm" data-save-weight>Kilo Kaydet</button>
      </div>
      <canvas class="chart-canvas" data-chart-weight></canvas>
    </div>

    <div class="card-glass">
      <div class="card-head">
        <h2 class="card-title">${icon('trophy', 17)} Fitness PR Tablosu</h2>
        <span class="muted small">${prs.length} hareket</span>
      </div>
      ${prs.length
        ? prs.map((pr, idx) => `
            <div class="pr-row">
              <div class="list-item-main">
                <div class="list-item-title">${escapeHtml(pr.exerciseName)}</div>
                <div class="list-item-sub">${fmt(pr.weightKg)} kg × ${pr.reps} • 1RM ~<strong>${fmt(pr.est1RM)} kg</strong> • ${shortDate(pr.date)}</div>
              </div>
              <button type="button" class="btn btn-soft btn-xs" data-pr-story="${idx}">${icon('story', 14)} PR Story</button>
            </div>`).join('')
        : `<p class="muted small">Henüz ağırlıklı fitness kaydın yok. Set ekledikçe kişisel rekorların burada listelenir.</p>`}
    </div>`;

  // Grafikleri çiz
  drawBarTrendChart(root.querySelector('[data-chart-cal]'), {
    labels,
    values: dailyIntake,
    target: state.profile.targets.kcal,
    unit: 'kcal',
    emptyMsg: 'Seçili aralıkta beslenme verisi yok'
  });

  drawBarTrendChart(root.querySelector('[data-chart-burn]'), {
    labels,
    values: dailyBurned,
    target: 0,
    unit: 'kcal',
    emptyMsg: 'Seçili aralıkta antrenman verisi yok'
  });

  drawLineChart(root.querySelector('[data-chart-weight]'), {
    points: recentWeights.map((w) => ({ label: shortDate(w.date), value: w.weightKg })),
    emptyMsg: 'Henüz kilo kaydı yok'
  });

  root.querySelectorAll('[data-range]').forEach((b) => {
    b.addEventListener('click', () => { rangeDays = Number(b.dataset.range); renderStatsView(root); });
  });

  root.querySelector('[data-save-weight]').addEventListener('click', async () => {
    const w = numInput(root.querySelector('[data-weight-in]'));
    if (!(w >= 25 && w <= 350)) {
      toast('Lütfen geçerli bir kilo gir (25–350 kg).', { type: 'error' });
      return;
    }
    const val = round1(w);
    await put('weight_logs', { date: todayStr(), weightKg: val });
    await saveProfile({ weightKg: val });
    toast(`Bugünkü kilo (${fmt(val)} kg) kaydedildi.`);
    dataChanged('weight');
  });

  root.querySelectorAll('[data-pr-story]').forEach((b) => {
    b.addEventListener('click', () => {
      const pr = prs[Number(b.dataset.prStory)];
      if (pr) openStoryModal({ mode: 'pr', date: pr.date, pr, allPrs: prs });
    });
  });
}
