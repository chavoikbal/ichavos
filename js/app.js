// İchavos — Uygulama Başlatıcısı, 5 Sekmeli Router, Seri Hesabı ve Service Worker Kaydı
import { openDB, uniqueIndexKeys } from './db.js';
import { loadData, loadErrors } from './dataLoader.js';
import { state, loadProfile, on } from './store.js';
import { calcStreak } from './calculators.js';
import { initThemeEngine } from './themeEngine.js';
import { initTimer, setOnSaveBoxing } from './timer.js';
import { openStoryModal } from './storyCard.js';
import { initInAppGuard } from './inAppGuard.js';
import { toast } from './ui.js';
import { renderSummaryView } from './views/summaryView.js';
import { renderNutritionView } from './views/nutritionView.js';
import { renderWorkoutView, prefillBoxingFromTimer } from './views/workoutView.js';
import { renderStatsView } from './views/statsView.js';
import { renderProfileView } from './views/profileView.js';

const VIEWS = {
  ozet: renderSummaryView,
  beslenme: renderNutritionView,
  antrenman: renderWorkoutView,
  istatistik: renderStatsView,
  profil: renderProfileView
};

async function refreshStreak() {
  try {
    const [fDates, wDates] = await Promise.all([
      uniqueIndexKeys('food_logs', 'date'),
      uniqueIndexKeys('workout_logs', 'date')
    ]);
    const active = new Set([...fDates, ...wDates]);
    state.streak = calcStreak(active);
  } catch (_) {
    state.streak = 0;
  }
  const el = document.getElementById('streak-count');
  if (el) el.textContent = String(state.streak);
}

let rendering = false;
let rerenderQueued = false;

export async function renderCurrentView() {
  if (rendering) { rerenderQueued = true; return; }
  rendering = true;
  try {
    const root = document.getElementById('view-root');
    root._nutrAc?.abort();
    root._workAc?.abort();
    const fn = VIEWS[state.view] || renderSummaryView;
    await fn(root, { navigate });
  } catch (err) {
    console.error('[İchavos] Görünüm hatası:', err);
    toast('Görünüm yüklenirken hata oluştu.', { type: 'error' });
  } finally {
    rendering = false;
    if (rerenderQueued) {
      rerenderQueued = false;
      renderCurrentView();
    }
  }
}

export function navigate(viewId) {
  if (!VIEWS[viewId]) viewId = 'ozet';
  state.view = viewId;
  document.querySelectorAll('#bottom-nav .nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewId);
  });
  window.scrollTo({ top: 0, behavior: 'instant' });
  renderCurrentView();
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
  const notifyUpdateReady = (worker) => {
    toast('Yeni sürüm önbelleğe alındı.', {
      type: 'info',
      title: 'Güncelleme hazır',
      duration: 8000,
      action: {
        label: 'Yenile',
        onClick: () => {
          worker?.postMessage({ type: 'SKIP_WAITING' });
          location.reload();
        }
      }
    });
  };
  navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).then((reg) => {
    reg.update().catch(() => {});
    if (reg.waiting && navigator.serviceWorker.controller) notifyUpdateReady(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          notifyUpdateReady(installing);
        }
      });
    });
  }).catch((err) => {
    console.warn('[İchavos] SW kaydı atlandı:', err);
  });
}

async function boot() {
  initInAppGuard();
  await openDB();
  await loadProfile();
  await loadData();
  await initThemeEngine();
  initTimer();

  setOnSaveBoxing((summary) => {
    prefillBoxingFromTimer(summary);
    navigate('antrenman');
    toast('Boks sayaç verileri hazır — hareketi seçip kaydet.', { type: 'info' });
  });

  document.getElementById('bottom-nav')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-view]');
    if (btn) navigate(btn.dataset.view);
  });

  document.getElementById('btn-open-story')?.addEventListener('click', () => {
    openStoryModal({ mode: 'summary', date: state.date });
  });

  document.getElementById('streak-badge')?.addEventListener('click', () => {
    toast(state.streak > 0
      ? `${state.streak} gündür kesintisiz devam ediyorsun!`
      : 'Seriyi başlatmak için bugün bir öğün veya antrenman kaydet.', { type: 'info', title: 'Günlük Seri' });
  });

  on('date', () => renderCurrentView());
  on('profile', () => renderCurrentView());
  on('data', async () => {
    await refreshStreak();
    renderCurrentView();
  });

  await refreshStreak();
  await renderCurrentView();
  registerSW();

  const errs = loadErrors();
  if (errs.length) {
    toast(`Bazı veri dosyaları yüklenemedi: ${errs.join(', ')}`, { type: 'warn' });
  }
}

boot().catch((err) => {
  console.error('[İchavos] Başlatma hatası:', err);
  const root = document.getElementById('view-root');
  if (root) {
    root.innerHTML = `<div class="card-glass"><p>Uygulama başlatılamadı: ${err.message}</p></div>`;
  }
});
