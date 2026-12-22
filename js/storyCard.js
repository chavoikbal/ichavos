// İchavos — Saf HTML5 Canvas 1080×1920 (9:16) Instagram Story Kartı Üreticisi
import { state } from './store.js';
import { currentTheme, getCustomBgUrl } from './themeEngine.js';
import { longDate, fmt, randomFrom, escapeHtml } from './utils.js';
import { openModal, icon, toast } from './ui.js';
import { dayBalance, totalVolume, computePRs } from './calculators.js';
import { getByDate, getAll } from './db.js';

const W = 1080;
const H = 1920;

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return; }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawCoverImage(ctx, img, alpha = 0.25) {
  if (!img) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  const scale = Math.max(W / img.width, H / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  ctx.restore();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 4) {
  const words = String(text || '').split(/\s+/);
  let line = '';
  let cy = y;
  let count = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      count++;
      if (count >= maxLines) { ctx.fillText(`${line}…`, x, cy); return cy + lineHeight; }
      ctx.fillText(line, x, cy);
      line = words[i];
      cy += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) { ctx.fillText(line, x, cy); cy += lineHeight; }
  return cy;
}

async function drawBaseBackdrop(ctx, theme) {
  const p = theme.palette;
  // Her zaman gradyan taban (arka plan resmi eksikse bile kusursuz)
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, p.bg);
  bgGrad.addColorStop(0.55, theme.mode === 'light' ? '#EBE6EA' : '#120D16');
  bgGrad.addColorStop(1, p.bg);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const customUrl = state.profile.bgSettings?.useCustomPhoto ? getCustomBgUrl() : null;
  const bgSrc = customUrl || theme.bgPhoto || theme.bgImage;
  const bgImg = await loadImage(bgSrc);
  if (bgImg) drawCoverImage(ctx, bgImg, customUrl ? 0.34 : 0.24);

  // Koyu vinyet
  const vig = ctx.createRadialGradient(W / 2, H * 0.36, 120, W / 2, H * 0.5, H * 0.72);
  vig.addColorStop(0, theme.mode === 'light' ? 'rgba(255,255,255,0.2)' : 'rgba(8,6,11,0.25)');
  vig.addColorStop(1, theme.mode === 'light' ? 'rgba(245,243,244,0.92)' : 'rgba(8,6,11,0.92)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  // Üst marka şeridi
  const logoImg = await loadImage('./assets/logo-ichavos.png');
  const emblemImg = theme.type === 'athlete' && theme.icon ? await loadImage(theme.icon) : null;
  if (logoImg) ctx.drawImage(logoImg, 84, 88, 72, 72);
  ctx.fillStyle = p.text;
  ctx.font = '800 48px Montserrat, system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('İCHAVOS', logoImg ? 174 : 84, 124);

  if (emblemImg) {
    ctx.drawImage(emblemImg, W - 166, 84, 82, 82);
  }
}

function drawFooter(ctx, theme, quoteText) {
  const p = theme.palette;
  ctx.fillStyle = p.surface;
  roundRect(ctx, 84, H - 300, W - 168, 188, 32);
  ctx.fill();
  ctx.strokeStyle = p.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = p.primary;
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText((theme.tag || theme.name || 'İCHAVOS').toUpperCase(), 124, H - 270);

  ctx.fillStyle = p.text;
  ctx.font = '600 32px system-ui, -apple-system, sans-serif';
  wrapText(ctx, `“${quoteText}”`, 124, H - 224, W - 248, 42, 2);

  ctx.fillStyle = p.textMuted;
  ctx.font = '600 24px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('İchavos • Offline Spor & Beslenme', W / 2, H - 64);
}

/**
 * Günlük Özet veya PR Story PNG üretir.
 * @param {'summary'|'pr'} mode
 * @param {Object} data
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function renderStoryCanvas(mode, data) {
  const theme = currentTheme();
  const p = theme.palette;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  await drawBaseBackdrop(ctx, theme);

  if (mode === 'pr' && data.pr) {
    const pr = data.pr;
    ctx.fillStyle = p.primary;
    ctx.font = '800 34px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('YENİ KİŞİSEL REKOR • PR', W / 2, 270);

    ctx.fillStyle = p.textMuted;
    ctx.font = '600 30px system-ui, -apple-system, sans-serif';
    ctx.fillText(longDate(pr.date), W / 2, 325);

    // Ana PR kartı
    ctx.fillStyle = p.surface;
    roundRect(ctx, 84, 410, W - 168, 760, 44);
    ctx.fill();
    ctx.strokeStyle = p.primary;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = p.text;
    ctx.font = '800 54px system-ui, -apple-system, sans-serif';
    wrapText(ctx, pr.exerciseName, W / 2, 520, W - 260, 66, 2);

    ctx.fillStyle = p.primary;
    ctx.font = '900 148px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${fmt(pr.weightKg)} kg`, W / 2, 740);

    ctx.fillStyle = p.secondary;
    ctx.font = '700 48px system-ui, -apple-system, sans-serif';
    ctx.fillText(`× ${pr.reps} tekrar`, W / 2, 855);

    // 1RM rozeti
    ctx.fillStyle = p.surfaceAlt;
    roundRect(ctx, 240, 955, W - 480, 120, 28);
    ctx.fill();
    ctx.fillStyle = p.textMuted;
    ctx.font = '600 26px system-ui, -apple-system, sans-serif';
    ctx.fillText('TAHMİNİ 1RM (EPLEY)', W / 2, 995);
    ctx.fillStyle = p.text;
    ctx.font = '800 44px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${fmt(pr.est1RM)} kg`, W / 2, 1045);

    const slogan = randomFrom(theme.prMessages) || 'Yeni rekor kırıldı!';
    ctx.fillStyle = p.text;
    ctx.font = '700 38px system-ui, -apple-system, sans-serif';
    wrapText(ctx, slogan, W / 2, 1320, W - 200, 52, 3);

    drawFooter(ctx, theme, randomFrom(theme.quotes) || slogan);
    return canvas;
  }

  // ---- Günlük Özet Kartı ----
  const { date, balance, streak, workouts, fitnessVolume } = data;

  ctx.fillStyle = p.textMuted;
  ctx.font = '600 30px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(longDate(date), 84, 224);

  // Streak rozeti
  ctx.fillStyle = p.surfaceAlt;
  roundRect(ctx, 84, 260, 270, 58, 29);
  ctx.fill();
  ctx.strokeStyle = p.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = p.secondary;
  ctx.font = '800 26px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`SERİ: ${streak} GÜN`, 219, 289);

  // Kalori halkası
  const cx = W / 2;
  const cy = 585;
  const r = 210;
  ctx.lineWidth = 34;
  ctx.strokeStyle = theme.mode === 'light' ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.10)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  const ratio = balance.effectiveTarget > 0 ? Math.min(1, balance.intake.kcal / balance.effectiveTarget) : 0;
  ctx.strokeStyle = p.primary;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
  ctx.stroke();

  ctx.fillStyle = p.text;
  ctx.font = '900 92px system-ui, -apple-system, sans-serif';
  ctx.fillText(fmt(balance.intake.kcal, 0), cx, cy - 18);
  ctx.fillStyle = p.textMuted;
  ctx.font = '600 32px system-ui, -apple-system, sans-serif';
  ctx.fillText(`/ ${fmt(balance.effectiveTarget, 0)} kcal`, cx, cy + 52);

  // Alınan / Yakılan / Net şeridi
  ctx.fillStyle = p.surface;
  roundRect(ctx, 84, 860, W - 168, 170, 32);
  ctx.fill();
  ctx.strokeStyle = p.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  const cols = [
    ['ALINAN', `${fmt(balance.intake.kcal, 0)} kcal`, p.text],
    ['YAKILAN', `${fmt(balance.burned, 0)} kcal`, p.secondary],
    ['NET', `${fmt(balance.net, 0)} kcal`, p.primary]
  ];
  cols.forEach(([lbl, val, col], idx) => {
    const x = 84 + ((W - 168) / 3) * (idx + 0.5);
    ctx.fillStyle = p.textMuted;
    ctx.font = '700 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(lbl, x, 916);
    ctx.fillStyle = col;
    ctx.font = '800 40px system-ui, -apple-system, sans-serif';
    ctx.fillText(val, x, 976);
  });

  // P / K / Y kutuları
  const macros = [
    ['PROTEİN', `${fmt(balance.intake.protein)} g`, p.primary],
    ['KARB', `${fmt(balance.intake.carbs)} g`, p.secondary],
    ['YAĞ', `${fmt(balance.intake.fat)} g`, p.text]
  ];
  const mw = (W - 168 - 36) / 3;
  macros.forEach(([lbl, val, col], i) => {
    const x = 84 + i * (mw + 18);
    ctx.fillStyle = p.surface;
    roundRect(ctx, x, 1064, mw, 152, 28);
    ctx.fill();
    ctx.strokeStyle = p.border;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = p.textMuted;
    ctx.font = '700 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(lbl, x + mw / 2, 1112);
    ctx.fillStyle = col;
    ctx.font = '800 42px system-ui, -apple-system, sans-serif';
    ctx.fillText(val, x + mw / 2, 1168);
  });

  // Antrenman & Hacim özeti
  ctx.fillStyle = p.surface;
  roundRect(ctx, 84, 1250, W - 168, 320, 32);
  ctx.fill();
  ctx.strokeStyle = p.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = p.primary;
  ctx.font = '800 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('GÜNÜN ANTRENMANI', 124, 1300);

  if (!workouts.length) {
    ctx.fillStyle = p.textMuted;
    ctx.font = '600 32px system-ui, -apple-system, sans-serif';
    ctx.fillText('Bugün dinlenme veya henüz idman kaydı yok.', 124, 1378);
  } else {
    ctx.fillStyle = p.text;
    ctx.font = '700 34px system-ui, -apple-system, sans-serif';
    const names = workouts.slice(0, 3).map((w) => w.exerciseName).join(' • ');
    wrapText(ctx, names + (workouts.length > 3 ? ` (+${workouts.length - 3})` : ''), 124, 1364, W - 248, 44, 2);

    ctx.fillStyle = p.secondary;
    ctx.font = '700 30px system-ui, -apple-system, sans-serif';
    const subParts = [`${workouts.length} hareket`, `${fmt(balance.burned, 0)} kcal yakıldı`];
    if (fitnessVolume > 0) subParts.push(`Toplam Hacim: ${fmt(fitnessVolume, 0)} kg`);
    ctx.fillText(subParts.join('  •  '), 124, 1495);
  }

  drawFooter(ctx, theme, randomFrom(theme.quotes) || 'Her gün biraz daha güçlü.');
  return canvas;
}

/** Önizleme modalını açar (Günlük Özet / PR Kartı seçilebilir) */
export async function openStoryModal({ mode = 'summary', date = state.date, pr = null, allPrs = [] } = {}) {
  if (!allPrs.length) {
    try { allPrs = computePRs(await getAll('workout_logs')); } catch (_) { allPrs = []; }
  }
  const modal = openModal({
    title: 'Instagram Story Kartı',
    size: 'sheet',
    body: `
      <div class="story-modal">
        <div class="seg-ctrl" data-st-tabs>
          <button type="button" class="seg-btn ${mode === 'summary' ? 'active' : ''}" data-st-mode="summary">Günlük Özet</button>
          <button type="button" class="seg-btn ${mode === 'pr' ? 'active' : ''}" data-st-mode="pr" ${!pr && !allPrs.length ? 'disabled' : ''}>PR / Rekor</button>
        </div>
        ${allPrs.length > 1 ? `
          <label class="field story-pr-pick" ${mode !== 'pr' ? 'hidden' : ''}>
            <span>Rekor Seç</span>
            <select class="input input-sm" data-st-pr-select>
              ${allPrs.map((x, idx) => `<option value="${idx}" ${pr?.exerciseId === x.exerciseId ? 'selected' : ''}>${escapeHtml(x.exerciseName)} — ${fmt(x.weightKg)} kg × ${x.reps}</option>`).join('')}
            </select>
          </label>` : ''}
        <div class="story-preview-box">
          <img class="story-preview-img" alt="Story Önizleme">
          <div class="story-loading">Kart hazırlanıyor…</div>
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-soft" data-st-download>${icon('download', 18)} PNG İndir</button>
          <button type="button" class="btn btn-primary" data-st-share>${icon('story', 18)} Paylaş</button>
        </div>
      </div>`
  });

  let curMode = mode;
  let curPr = pr || allPrs[0] || null;
  let lastCanvas = null;

  const imgEl = modal.body.querySelector('.story-preview-img');
  const loadingEl = modal.body.querySelector('.story-loading');
  const prPicker = modal.body.querySelector('.story-pr-pick');

  async function refresh() {
    loadingEl.hidden = false;
    if (prPicker) prPicker.hidden = curMode !== 'pr';
    const [foods, workouts] = await Promise.all([getByDate('food_logs', date), getByDate('workout_logs', date)]);
    const balance = dayBalance(foods, workouts, state.profile);
    const fitnessVolume = workouts
      .filter((w) => w.category === 'fitness')
      .reduce((acc, w) => acc + totalVolume(w.sets), 0);

    lastCanvas = await renderStoryCanvas(curMode, {
      date,
      balance,
      streak: state.streak,
      workouts,
      fitnessVolume,
      pr: curPr
    });
    imgEl.src = lastCanvas.toDataURL('image/png');
    loadingEl.hidden = true;
  }

  modal.body.querySelectorAll('[data-st-mode]').forEach((b) => {
    b.addEventListener('click', () => {
      if (b.disabled) return;
      curMode = b.dataset.stMode;
      modal.body.querySelectorAll('[data-st-mode]').forEach((x) => x.classList.toggle('active', x === b));
      refresh();
    });
  });

  modal.body.querySelector('[data-st-pr-select]')?.addEventListener('change', (e) => {
    curPr = allPrs[Number(e.target.value)] || curPr;
    refresh();
  });

  const canvasToBlob = () => new Promise((res) => lastCanvas.toBlob(res, 'image/png'));

  const triggerPngDownload = async (blobArg = null) => {
    const blob = blobArg || await canvasToBlob();
    if (!blob) {
      toast('Story görseli oluşturulamadı.', { type: 'error' });
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ichavos-story-${curMode === 'pr' ? 'pr-' : ''}${date}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Story görseli indirildi.');
  };

  modal.body.querySelector('[data-st-download]').addEventListener('click', () => {
    if (lastCanvas) triggerPngDownload();
  });

  modal.body.querySelector('[data-st-share]').addEventListener('click', async () => {
    if (!lastCanvas) return;
    const blob = await canvasToBlob();
    if (!blob) {
      toast('Story görseli oluşturulamadı.', { type: 'error' });
      return;
    }
    try {
      const file = new File([blob], `ichavos-story-${curMode === 'pr' ? 'pr-' : ''}${date}.png`, { type: 'image/png' });
      const canShareFiles = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
      if (canShareFiles && typeof navigator.share === 'function') {
        await navigator.share({ files: [file], title: 'İchavos Story', text: 'İchavos ile bugünkü ilerlemem' });
        return;
      }
    } catch (err) {
      console.warn('[İchavos] Paylaşım başarısız, PNG indirmeye geçiliyor:', err);
    }
    await triggerPngDownload(blob);
  });

  await refresh();
}
