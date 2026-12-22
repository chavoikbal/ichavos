// İchavos — Harici kütüphanesiz saf Canvas/SVG grafik motoru

function setupCanvas(canvas, heightCss = 190) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const widthCss = Math.max(260, canvas.parentElement?.clientWidth || canvas.clientWidth || 320);
  canvas.style.width = `${widthCss}px`;
  canvas.style.height = `${heightCss}px`;
  canvas.width = Math.round(widthCss * dpr);
  canvas.height = Math.round(heightCss * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, widthCss, heightCss);
  return { ctx, w: widthCss, h: heightCss };
}

function cssVar(name, fallback) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function drawEmpty(ctx, w, h, msg) {
  ctx.fillStyle = cssVar('--text-muted', '#999');
  ctx.font = '500 13px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(msg || 'Henüz veri yok', w / 2, h / 2);
}

/** Çift sütun/hedef çizgili grafik (ör. Kalori Trendi veya Yakılan Kalori) */
export function drawBarTrendChart(canvas, { labels = [], values = [], target = 0, unit = 'kcal', emptyMsg = 'Henüz veri yok' }) {
  if (!canvas) return;
  const { ctx, w, h } = setupCanvas(canvas, 188);
  const hasAny = values.some((v) => Number(v) > 0);
  if (!hasAny) { drawEmpty(ctx, w, h, emptyMsg); return; }

  const pad = { top: 20, right: 12, bottom: 28, left: 42 };
  const pw = w - pad.left - pad.right;
  const ph = h - pad.top - pad.bottom;

  const maxData = Math.max(...values.map((v) => Number(v) || 0), Number(target) || 0, 1);
  const maxVal = maxData * 1.12;
  const primary = cssVar('--primary', '#E11D48');
  const secondary = cssVar('--secondary', '#FFB703');
  const muted = cssVar('--text-muted', '#A0A0B0');
  const gridCol = 'rgba(128,128,148,0.16)';

  // Yatay ızgara
  ctx.font = '500 10px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 3; i++) {
    const frac = i / 3;
    const y = pad.top + ph - ph * frac;
    ctx.strokeStyle = gridCol;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(w - pad.right, y);
    ctx.stroke();
    const labelVal = Math.round(maxVal * frac);
    ctx.fillStyle = muted;
    ctx.fillText(labelVal.toLocaleString('tr-TR'), pad.left - 6, y);
  }

  // Hedef çizgisi
  if (target > 0) {
    const ty = pad.top + ph - (Math.min(target, maxVal) / maxVal) * ph;
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad.left, ty);
    ctx.lineTo(w - pad.right, ty);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = secondary;
    ctx.textAlign = 'right';
    ctx.fillText(`Hedef ${Math.round(target)} ${unit}`, w - pad.right, Math.max(10, ty - 8));
  }

  // Çubuklar
  const n = Math.max(1, values.length);
  const slot = pw / n;
  const barW = Math.max(3, Math.min(22, slot * 0.62));
  const stepLabel = n > 14 ? 5 : n > 8 ? 2 : 1;

  for (let i = 0; i < n; i++) {
    const val = Math.max(0, Number(values[i]) || 0);
    const bh = (val / maxVal) * ph;
    const x = pad.left + i * slot + (slot - barW) / 2;
    const y = pad.top + ph - bh;
    if (bh > 0.5) {
      ctx.fillStyle = primary;
      const r = Math.min(4, barW / 2, bh);
      ctx.beginPath();
      ctx.moveTo(x, y + bh);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.lineTo(x + barW - r, y);
      ctx.quadraticCurveTo(x + barW, y, x + barW, y + r);
      ctx.lineTo(x + barW, y + bh);
      ctx.closePath();
      ctx.fill();
    }
    if (i % stepLabel === 0 || i === n - 1) {
      ctx.fillStyle = muted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(labels[i] || '', pad.left + i * slot + slot / 2, pad.top + ph + 8);
    }
  }
}

/** Çizgi grafiği (Vücut ağırlığı değişimi) */
export function drawLineChart(canvas, { points = [], emptyMsg = 'Henüz kilo kaydı yok' }) {
  if (!canvas) return;
  const { ctx, w, h } = setupCanvas(canvas, 180);
  const valid = points.filter((p) => Number.isFinite(Number(p.value)));
  if (!valid.length) { drawEmpty(ctx, w, h, emptyMsg); return; }

  const pad = { top: 20, right: 16, bottom: 28, left: 42 };
  const pw = w - pad.left - pad.right;
  const ph = h - pad.top - pad.bottom;

  const vals = valid.map((p) => Number(p.value));
  let minV = Math.min(...vals);
  let maxV = Math.max(...vals);
  if (maxV - minV < 1) { minV -= 1; maxV += 1; } else {
    const margin = (maxV - minV) * 0.18;
    minV -= margin;
    maxV += margin;
  }

  const primary = cssVar('--primary', '#E11D48');
  const muted = cssVar('--text-muted', '#A0A0B0');
  const text = cssVar('--text', '#FFFFFF');

  ctx.font = '500 10px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 3; i++) {
    const frac = i / 3;
    const y = pad.top + ph - ph * frac;
    ctx.strokeStyle = 'rgba(128,128,148,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(w - pad.right, y);
    ctx.stroke();
    ctx.fillStyle = muted;
    ctx.fillText((minV + (maxV - minV) * frac).toFixed(1).replace('.', ','), pad.left - 6, y);
  }

  const coords = valid.map((p, i) => ({
    x: valid.length === 1 ? pad.left + pw / 2 : pad.left + (i / (valid.length - 1)) * pw,
    y: pad.top + ph - ((Number(p.value) - minV) / (maxV - minV)) * ph,
    label: p.label,
    value: Number(p.value)
  }));

  if (coords.length > 1) {
    const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + ph);
    grad.addColorStop(0, cssVar('--accent-glow', 'rgba(225,29,72,0.28)'));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(coords[0].x, pad.top + ph);
    coords.forEach((c) => ctx.lineTo(c.x, c.y));
    ctx.lineTo(coords[coords.length - 1].x, pad.top + ph);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    coords.forEach((c, i) => (i === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y)));
    ctx.stroke();
  }

  const step = coords.length > 10 ? Math.ceil(coords.length / 5) : 1;
  coords.forEach((c, i) => {
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.arc(c.x, c.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = text;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (i % step === 0 || i === coords.length - 1) {
      ctx.fillStyle = muted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(c.label || '', c.x, pad.top + ph + 8);
    }
  });
}

/** SVG Kalori halkası markup */
export function calorieRingSVG(intakeKcal, targetKcal) {
  const r = 58;
  const c = 2 * Math.PI * r;
  const ratio = targetKcal > 0 ? Math.min(1.15, Math.max(0, intakeKcal / targetKcal)) : 0;
  const clamped = Math.min(1, ratio);
  const offset = c * (1 - clamped);
  const over = targetKcal > 0 && intakeKcal > targetKcal * 1.05;
  return `
    <svg class="cal-ring" width="144" height="144" viewBox="0 0 144 144" aria-hidden="true">
      <circle cx="72" cy="72" r="${r}" class="ring-track" stroke-width="11" fill="none"/>
      <circle cx="72" cy="72" r="${r}" class="ring-fill ${over ? 'over' : ''}" stroke-width="11" fill="none"
        stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
        stroke-linecap="round" transform="rotate(-90 72 72)"/>
    </svg>`;
}
