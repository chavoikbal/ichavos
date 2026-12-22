// İchavos — Web Audio API gong/bip sesli Fitness Dinlenme & Boks Raunt Sayacı
import { icon, openModal, toast } from './ui.js';
import { mmss, clamp } from './utils.js';

const STORAGE_KEY = 'ichavos_timer_prefs_v1';

function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      mode: p.mode === 'boxing' ? 'boxing' : 'rest',
      restPreset: Number(p.restPreset) || 90,
      rounds: clamp(Number(p.rounds) || 6, 1, 20),
      roundSec: clamp(Number(p.roundSec) || 180, 15, 600),
      restSec: clamp(Number(p.restSec) || 60, 10, 300),
      prepSec: clamp(p.prepSec !== undefined && Number.isFinite(Number(p.prepSec)) ? Number(p.prepSec) : 10, 0, 30),
      muted: !!p.muted
    };
  } catch (_) {
    return { mode: 'rest', restPreset: 90, rounds: 6, roundSec: 180, restSec: 60, prepSec: 10, muted: false };
  }
}

const prefs = loadPrefs();
function savePrefs() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs)); } catch (_) { /* yok say */ }
}

// ---------- Web Audio API Sentezleyici (Harici ses dosyası yok) ----------
let audioCtx = null;

function withSafeAudio(fn) {
  if (prefs.muted) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    const run = () => {
      try {
        fn(audioCtx);
      } catch (err) {
        console.warn('[İchavos] Ses sentezleme hatası:', err);
      }
    };
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().then(run).catch((err) => {
        console.warn('[İchavos] Ses bağlamı kilitli/sürdürülemedi:', err);
      });
      return;
    }
    run();
  } catch (err) {
    console.warn('[İchavos] AudioContext başlatılamadı:', err);
  }
}

function ensureAudio() {
  if (prefs.muted) return null;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch((err) => {
        console.warn('[İchavos] Ses kilidi açılamadı:', err);
      });
    }
    return audioCtx;
  } catch (err) {
    console.warn('[İchavos] AudioContext hatası:', err);
    return null;
  }
}

/** Çoklu harmonikli gerçekçi boks zil / gong sesi */
export function playGong() {
  withSafeAudio((ctx) => {
    const now = ctx.currentTime;
    const freqs = [330, 523.25, 659.25, 987.77, 1318.5, 1760];
    const gains = [0.22, 0.16, 0.18, 0.11, 0.08, 0.05];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.992, now + 1.5);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(gains[idx], now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.55);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.6);
    });
  });
}

/** Keskin bip sesi (son 10 sn ve 3-2-1) */
export function playBeep(freq = 880, dur = 0.11, vol = 0.18) {
  withSafeAudio((ctx) => {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  });
}

// ---------- Sayaç Durumu ----------
const timer = {
  mode: prefs.mode,
  running: false,
  phase: 'idle', // 'idle' | 'prep' | 'round' | 'rest' | 'done'
  remainingSec: prefs.mode === 'rest' ? prefs.restPreset : prefs.roundSec,
  phaseTotalSec: prefs.mode === 'rest' ? prefs.restPreset : prefs.roundSec,
  currentRound: 1,
  completedRounds: 0,
  elapsedBoxingWorkSec: 0,
  lastWholeSec: -1,
  intervalId: null,
  lastTickAt: 0,
  modalRef: null,
  onSaveBoxing: null
};

export function setOnSaveBoxing(cb) {
  timer.onSaveBoxing = cb;
}

function phaseMeta() {
  if (timer.mode === 'rest') {
    if (timer.phase === 'done') return { label: 'SÜRE DOLDU', cls: 'phase-done' };
    if (timer.running) return { label: 'DİNLENME', cls: 'phase-rest' };
    return { label: 'HAZIR', cls: 'phase-idle' };
  }
  switch (timer.phase) {
    case 'prep': return { label: 'HAZIRLIK', cls: 'phase-prep' };
    case 'round': return { label: `RAUNT ${timer.currentRound} / ${prefs.rounds}`, cls: 'phase-round' };
    case 'rest': return { label: `DİNLENME • RAUNT ${timer.currentRound}`, cls: 'phase-rest' };
    case 'done': return { label: 'İDMAN TAMAM!', cls: 'phase-done' };
    default: return { label: 'BOKS HAZIR', cls: 'phase-idle' };
  }
}

export function canSaveBoxingWorkout() {
  return timer.mode === 'boxing' && (timer.completedRounds >= 1 || timer.elapsedBoxingWorkSec >= 60);
}

export function getBoxingSummary() {
  const completed = Math.max(timer.completedRounds, timer.elapsedBoxingWorkSec >= 60 ? 1 : 0);
  const roundMin = Math.round((prefs.roundSec / 60) * 10) / 10;
  const durationMin = Math.max(1, Math.round(timer.elapsedBoxingWorkSec / 60) || Math.round(completed * roundMin));
  return {
    rounds: { count: completed, roundMin },
    durationMin
  };
}

function stopInterval() {
  if (timer.intervalId) { clearInterval(timer.intervalId); timer.intervalId = null; }
  timer.running = false;
}

function stepSecond(wholeSec) {
  if (wholeSec === timer.lastWholeSec) return;
  timer.lastWholeSec = wholeSec;
  if (wholeSec === 10 && (timer.phase === 'round' || timer.mode === 'rest')) {
    playBeep(740, 0.14, 0.15);
  } else if (wholeSec >= 1 && wholeSec <= 3) {
    playBeep(980, 0.1, 0.2);
  }
}

function advancePhase() {
  if (timer.mode === 'rest') {
    timer.remainingSec = 0;
    timer.phase = 'done';
    stopInterval();
    playGong();
    toast('Dinlenme süresi bitti! Sıradaki sete geç.', { type: 'info', title: 'Süre Doldu' });
    renderUI();
    return;
  }

  // Boks mod geçişleri
  if (timer.phase === 'prep') {
    timer.phase = 'round';
    timer.currentRound = 1;
    timer.remainingSec = prefs.roundSec;
    timer.phaseTotalSec = prefs.roundSec;
    timer.lastWholeSec = -1;
    playGong();
  } else if (timer.phase === 'round') {
    timer.completedRounds = Math.max(timer.completedRounds, timer.currentRound);
    if (timer.currentRound >= prefs.rounds) {
      timer.phase = 'done';
      timer.remainingSec = 0;
      stopInterval();
      playGong();
      toast(`${prefs.rounds} raunt tamamlandı!`, { type: 'success', title: 'Boks İdmanı Bitti' });
    } else {
      timer.phase = 'rest';
      timer.remainingSec = prefs.restSec;
      timer.phaseTotalSec = prefs.restSec;
      timer.lastWholeSec = -1;
      playGong();
    }
  } else if (timer.phase === 'rest') {
    timer.currentRound += 1;
    timer.phase = 'round';
    timer.remainingSec = prefs.roundSec;
    timer.phaseTotalSec = prefs.roundSec;
    timer.lastWholeSec = -1;
    playGong();
  }
  renderUI();
}

function tick() {
  if (!timer.running) return;
  const now = performance.now();
  const dt = Math.min(2, (now - timer.lastTickAt) / 1000);
  timer.lastTickAt = now;
  if (timer.mode === 'boxing' && timer.phase === 'round') {
    timer.elapsedBoxingWorkSec += dt;
  }
  timer.remainingSec -= dt;
  if (timer.remainingSec <= 0) {
    advancePhase();
    return;
  }
  stepSecond(Math.ceil(timer.remainingSec));
  renderUI(true);
}

export function startTimer() {
  ensureAudio();
  if (timer.running) return;
  if (timer.phase === 'idle' || timer.phase === 'done') {
    if (timer.mode === 'rest') {
      timer.phase = 'rest';
      timer.remainingSec = prefs.restPreset;
      timer.phaseTotalSec = prefs.restPreset;
      playBeep(880, 0.09, 0.14);
    } else {
      timer.completedRounds = 0;
      timer.elapsedBoxingWorkSec = 0;
      timer.currentRound = 1;
      if (prefs.prepSec > 0) {
        timer.phase = 'prep';
        timer.remainingSec = prefs.prepSec;
        timer.phaseTotalSec = prefs.prepSec;
        playBeep(660, 0.09, 0.14);
      } else {
        timer.phase = 'round';
        timer.remainingSec = prefs.roundSec;
        timer.phaseTotalSec = prefs.roundSec;
        playGong();
      }
    }
  }
  timer.lastWholeSec = -1;
  timer.running = true;
  timer.lastTickAt = performance.now();
  timer.intervalId = setInterval(tick, 200);
  renderUI();
}

export function pauseTimer() {
  stopInterval();
  renderUI();
}

export function resetTimer() {
  stopInterval();
  timer.phase = 'idle';
  timer.currentRound = 1;
  timer.completedRounds = 0;
  timer.elapsedBoxingWorkSec = 0;
  timer.lastWholeSec = -1;
  timer.remainingSec = timer.mode === 'rest' ? prefs.restPreset : prefs.roundSec;
  timer.phaseTotalSec = timer.remainingSec;
  renderUI();
}

export function addRestSeconds(sec = 15) {
  if (timer.phase === 'idle' || timer.phase === 'done') {
    prefs.restPreset = clamp(prefs.restPreset + sec, 15, 600);
    savePrefs();
    timer.remainingSec = prefs.restPreset;
    timer.phaseTotalSec = prefs.restPreset;
  } else {
    timer.remainingSec = clamp(timer.remainingSec + sec, 1, 900);
    timer.phaseTotalSec = Math.max(timer.phaseTotalSec, timer.remainingSec);
  }
  renderUI();
}

export function switchMode(mode) {
  if (mode === timer.mode) return;
  prefs.mode = mode;
  timer.mode = mode;
  savePrefs();
  resetTimer();
}

// ---------- Üst Bar Kapsülü & Modal Çizimi ----------
function renderPill() {
  const pill = document.getElementById('timer-pill');
  if (!pill) return;
  const active = timer.running || (timer.phase !== 'idle' && timer.phase !== 'done');
  pill.hidden = !active;
  if (!active) return;
  const m = phaseMeta();
  pill.className = `timer-pill ${m.cls}`;
  pill.innerHTML = `${icon('timer', 14)}<span>${timer.mode === 'boxing' ? `R${timer.currentRound}` : 'Dinlenme'}</span><strong>${mmss(timer.remainingSec)}</strong>`;
}

function modalMarkup() {
  const m = phaseMeta();
  const ratio = timer.phaseTotalSec > 0 ? clamp(timer.remainingSec / timer.phaseTotalSec, 0, 1) : 1;
  const r = 74;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - ratio);
  const showSaveBox = canSaveBoxingWorkout() && !timer.running;

  return `
    <div class="timer-sheet ${m.cls}">
      <div class="seg-ctrl" role="tablist">
        <button type="button" class="seg-btn ${timer.mode === 'rest' ? 'active' : ''}" data-t-mode="rest">Fitness Dinlenme</button>
        <button type="button" class="seg-btn ${timer.mode === 'boxing' ? 'active' : ''}" data-t-mode="boxing">Boks Raunt</button>
      </div>

      <div class="timer-dial-wrap">
        <svg class="timer-dial" width="180" height="180" viewBox="0 0 180 180">
          <circle cx="90" cy="90" r="${r}" class="dial-track" stroke-width="10" fill="none"/>
          <circle cx="90" cy="90" r="${r}" class="dial-fill" stroke-width="10" fill="none"
            stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
            stroke-linecap="round" transform="rotate(-90 90 90)"/>
        </svg>
        <div class="timer-center">
          <span class="timer-phase-badge">${m.label}</span>
          <strong class="timer-clock" data-t-clock>${mmss(timer.remainingSec)}</strong>
          ${timer.mode === 'boxing' ? `<span class="timer-sub">Tamamlanan: ${timer.completedRounds} raunt</span>` : ''}
        </div>
      </div>

      <div class="timer-controls">
        <button type="button" class="btn btn-soft" data-t-reset aria-label="Sıfırla">${icon('reset', 18)} Sıfırla</button>
        <button type="button" class="btn btn-primary btn-lg" data-t-toggle>
          ${timer.running ? `${icon('pause', 20)} Duraklat` : `${icon('play', 20)} ${timer.phase === 'idle' || timer.phase === 'done' ? 'Başlat' : 'Devam Et'}`}
        </button>
        <button type="button" class="btn btn-soft" data-t-plus15>+15 sn</button>
      </div>

      ${showSaveBox ? `
        <button type="button" class="btn btn-secondary btn-block timer-save-box" data-t-save-boxing>
          ${icon('dumbbell', 18)} Bu İdmanı Kaydet (${getBoxingSummary().rounds.count} raunt • ${getBoxingSummary().durationMin} dk)
        </button>` : ''}

      ${timer.mode === 'rest' ? `
        <div class="timer-presets">
          ${[60, 90, 120, 180].map((s) => `<button type="button" class="chip ${prefs.restPreset === s ? 'active' : ''}" data-t-preset="${s}">${s} sn</button>`).join('')}
        </div>
        <div class="timer-custom-row">
          <label class="field-inline"><span>Özel (sn)</span>
            <input type="number" class="input input-sm" min="10" max="900" value="${prefs.restPreset}" data-t-custom-rest>
          </label>
          <button type="button" class="btn btn-soft btn-sm" data-t-apply-rest>Ayarla</button>
        </div>` : `
        <div class="boxing-cfg-grid">
          <label class="field"><span>Raunt Sayısı</span>
            <input type="number" class="input input-sm" min="1" max="20" value="${prefs.rounds}" data-b-cfg="rounds">
          </label>
          <label class="field"><span>Raunt (sn)</span>
            <input type="number" class="input input-sm" min="15" max="600" step="15" value="${prefs.roundSec}" data-b-cfg="roundSec">
          </label>
          <label class="field"><span>Dinlenme (sn)</span>
            <input type="number" class="input input-sm" min="10" max="300" step="5" value="${prefs.restSec}" data-b-cfg="restSec">
          </label>
          <label class="field"><span>Hazırlık (sn)</span>
            <input type="number" class="input input-sm" min="0" max="30" step="5" value="${prefs.prepSec}" data-b-cfg="prepSec">
          </label>
        </div>`}
    </div>`;
}

function renderUI(tickOnly = false) {
  renderPill();
  if (!timer.modalRef) return;
  if (tickOnly) {
    const clock = timer.modalRef.body.querySelector('[data-t-clock]');
    const dial = timer.modalRef.body.querySelector('.dial-fill');
    const badge = timer.modalRef.body.querySelector('.timer-phase-badge');
    if (clock && dial && badge) {
      clock.textContent = mmss(timer.remainingSec);
      const ratio = timer.phaseTotalSec > 0 ? clamp(timer.remainingSec / timer.phaseTotalSec, 0, 1) : 1;
      const circ = 2 * Math.PI * 74;
      dial.setAttribute('stroke-dashoffset', (circ * (1 - ratio)).toFixed(1));
      badge.textContent = phaseMeta().label;
      return;
    }
  }
  timer.modalRef.body.innerHTML = modalMarkup();
}

export function openTimerModal() {
  if (timer.modalRef) return timer.modalRef;
  const muteBtn = () => `<button type="button" class="icon-btn" data-t-mute aria-label="Ses aç/kapat">${icon(prefs.muted ? 'mute' : 'sound', 20)}</button>`;
  const modal = openModal({
    title: 'İdman Sayacı',
    size: 'sheet',
    headerExtra: muteBtn(),
    body: modalMarkup(),
    onClose: () => { timer.modalRef = null; }
  });
  timer.modalRef = modal;

  modal.el.querySelector('[data-t-mute]')?.addEventListener('click', (e) => {
    prefs.muted = !prefs.muted;
    savePrefs();
    e.currentTarget.innerHTML = icon(prefs.muted ? 'mute' : 'sound', 20);
    if (!prefs.muted) playBeep(880, 0.08, 0.12);
  });

  modal.body.addEventListener('click', (e) => {
    const modeBtn = e.target.closest('[data-t-mode]');
    if (modeBtn) return switchMode(modeBtn.dataset.tMode);
    if (e.target.closest('[data-t-toggle]')) return timer.running ? pauseTimer() : startTimer();
    if (e.target.closest('[data-t-reset]')) return resetTimer();
    if (e.target.closest('[data-t-plus15]')) return addRestSeconds(15);
    const preset = e.target.closest('[data-t-preset]');
    if (preset) {
      prefs.restPreset = Number(preset.dataset.tPreset);
      savePrefs();
      resetTimer();
      return;
    }
    if (e.target.closest('[data-t-apply-rest]')) {
      const val = Number(modal.body.querySelector('[data-t-custom-rest]')?.value);
      if (val >= 10) {
        prefs.restPreset = clamp(Math.round(val), 10, 900);
        savePrefs();
        resetTimer();
      }
      return;
    }
    if (e.target.closest('[data-t-save-boxing]')) {
      const summary = getBoxingSummary();
      modal.close();
      timer.onSaveBoxing?.(summary);
    }
  });

  modal.body.addEventListener('change', (e) => {
    const cfg = e.target.closest('[data-b-cfg]');
    if (!cfg) return;
    const key = cfg.dataset.bCfg;
    const bounds = { rounds: [1, 20], roundSec: [15, 600], restSec: [10, 300], prepSec: [0, 30] }[key];
    const parsed = cfg.value.trim() === '' ? NaN : Number(cfg.value);
    const v = clamp(Math.round(Number.isFinite(parsed) ? parsed : prefs[key]), bounds[0], bounds[1]);
    prefs[key] = v;
    cfg.value = v;
    savePrefs();
    if (!timer.running && timer.phase === 'idle') resetTimer();
  });

  return modal;
}

export function initTimer() {
  document.getElementById('timer-pill')?.addEventListener('click', openTimerModal);
  document.getElementById('btn-open-timer')?.addEventListener('click', openTimerModal);
  renderPill();
}
