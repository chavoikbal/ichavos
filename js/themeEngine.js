// İchavos — Tema motoru: 9 tema, sabit silik arka plan, opaklık/blur, dönen motivasyon sözleri
import { get, put, del } from './db.js';
import { getThemes, getTheme } from './dataLoader.js';
import { state, saveProfile, on } from './store.js';
import { clamp, escapeHtml } from './utils.js';

let quoteTimer = null;
let quoteIndex = 0;
let currentQuotes = [];
let customBgUrl = null;
let currentThemeObj = null;

function setCssVars(theme) {
  const root = document.documentElement;
  const p = theme.palette;
  const isLight = theme.mode === 'light';
  root.dataset.theme = theme.id;
  root.dataset.mode = isLight ? 'light' : 'dark';
  const vars = {
    '--bg': p.bg,
    '--surface': isLight ? p.surface : 'rgba(10, 8, 12, 0.08)',
    '--bg-card': isLight ? p.surface : 'rgba(10, 8, 12, 0.08)',
    '--surface-alt': isLight ? p.surfaceAlt : 'rgba(10, 8, 12, 0.12)',
    '--surface-bar': isLight ? p.surfaceAlt : 'rgba(10, 8, 12, 0.18)',
    '--text': p.text,
    '--text-muted': isLight ? p.textMuted : '#D2CCD8',
    '--primary': p.primary,
    '--secondary': p.secondary,
    '--border': isLight ? p.border : 'rgba(255, 255, 255, 0.15)',
    '--accent-glow': p.accentGlow
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', p.bg);
}

export async function loadCustomBgAsset() {
  try {
    const rec = await get('user_assets', 'custom_bg_image');
    customBgUrl = rec?.dataUrl || null;
  } catch (_) {
    customBgUrl = null;
  }
  return customBgUrl;
}

export const hasCustomBg = () => !!customBgUrl;
export const getCustomBgUrl = () => customBgUrl;

export const DEFAULT_OVERLAY_OPACITY = 0.24;
export const DEFAULT_BLUR_PX = 1;

export async function saveCustomBgImage(dataUrl) {
  await put('user_assets', { id: 'custom_bg_image', dataUrl, updatedAt: Date.now() });
  customBgUrl = dataUrl;
  await saveProfile({ bgSettings: { useCustomPhoto: true } });
  applyBackground();
}

export async function resetCustomBg() {
  try { await del('user_assets', 'custom_bg_image'); } catch (_) { /* yok say */ }
  customBgUrl = null;
  await saveProfile({ bgSettings: { useCustomPhoto: false, overlayOpacity: DEFAULT_OVERLAY_OPACITY, blurPx: DEFAULT_BLUR_PX } });
  applyBackground();
}

/**
 * Seçilen telefon fotoğrafını istemcide en fazla 1600px genişliğe ve %80 kaliteye sıkıştırır.
 * @param {File} file
 * @returns {Promise<string>}
 */
export function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('Lütfen geçerli bir görsel dosyası seç.'));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1600;
        let { naturalWidth: w, naturalHeight: h } = img;
        if (w > maxDim || h > maxDim) {
          const scale = maxDim / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        // WebP küçükse WebP, değilse JPEG %80
        let out = canvas.toDataURL('image/webp', 0.8);
        if (!out.startsWith('data:image/webp')) out = canvas.toDataURL('image/jpeg', 0.8);
        resolve(out);
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Görsel okunamadı.'));
    };
    img.src = url;
  });
}

export function applyBackground() {
  const imgEl = document.getElementById('bg-photo');
  const overlayEl = document.getElementById('bg-overlay');
  if (!imgEl || !overlayEl) return;

  const theme = currentThemeObj || getTheme(state.profile.themeId);
  const themeDefOpacity = Number(theme.overlayOpacity ?? theme.bgStyle?.overlayOpacity ?? theme.bgStyle?.opacity ?? DEFAULT_OVERLAY_OPACITY);
  const themeDefBlur = Number(theme.blurPx ?? theme.bgStyle?.blurPx ?? DEFAULT_BLUR_PX);
  const cfg = state.profile.bgSettings || { useCustomPhoto: false, overlayOpacity: themeDefOpacity, blurPx: themeDefBlur };
  const opacity = clamp(Number(cfg.overlayOpacity ?? themeDefOpacity), 0, 0.92);
  const blurPx = clamp(Number(cfg.blurPx ?? themeDefBlur), 0, 12);

  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--bg-overlay-opacity', String(opacity));
  rootStyle.setProperty('--bg-blur', `${blurPx}px`);

  const useCustom = !!cfg.useCustomPhoto && !!customBgUrl;
  const src = useCustom ? customBgUrl : (theme.bgPhoto || theme.bgImage);

  if (src) {
    imgEl.style.display = 'block';
    imgEl.style.backgroundImage = `url("${src}")`;
    if (useCustom) {
      imgEl.style.backgroundPosition = 'center center';
      imgEl.style.backgroundSize = 'cover';
      imgEl.style.opacity = '1';
      rootStyle.setProperty('--bg-photo-opacity', '1');
      imgEl.style.filter = blurPx > 0 ? `blur(${blurPx}px)` : 'none';
    } else {
      const bs = theme.bgStyle || {};
      imgEl.style.backgroundPosition = bs.position || 'center center';
      imgEl.style.backgroundSize = bs.size || 'cover';
      const photoOpacity = clamp(1 - Math.max(0, opacity - DEFAULT_OVERLAY_OPACITY) * 0.85, 0.25, 1);
      imgEl.style.opacity = String(photoOpacity);
      rootStyle.setProperty('--bg-photo-opacity', String(photoOpacity));
      const baseFilter = bs.filter ? `${bs.filter} ` : '';
      const blurPart = blurPx > 0 ? `blur(${blurPx}px)` : '';
      imgEl.style.filter = `${baseFilter}${blurPart}`.trim() || 'none';
    }

    // Görsel yüklenemezse sessizce gizle (kırık resim ikonu yok)
    if (!useCustom) {
      const probe = new Image();
      probe.onerror = () => { imgEl.style.display = 'none'; };
      probe.src = src;
    }
  } else {
    imgEl.style.display = 'none';
    imgEl.style.backgroundImage = '';
    rootStyle.setProperty('--bg-photo-opacity', '1');
  }

  // Vinyet + Karartma katmanı
  if (opacity <= 0) {
    overlayEl.style.background = 'none';
    return;
  }
  const rgb = theme.mode === 'light' ? '245, 243, 244' : '8, 7, 11';
  const centerAlpha = +(opacity * 0.65).toFixed(3);
  overlayEl.style.background = `radial-gradient(ellipse at 50% 25%, rgba(${rgb}, ${centerAlpha}) 0%, rgba(${rgb}, ${opacity}) 92%)`;
}

export function applyTheme(themeId) {
  const theme = getTheme(themeId || state.profile.themeId);
  currentThemeObj = theme;
  setCssVars(theme);
  applyBackground();
  resetQuotes(theme);
  return theme;
}

export async function selectTheme(themeId) {
  const theme = getTheme(themeId);
  const overlayOpacity = Number(theme.overlayOpacity ?? theme.bgStyle?.overlayOpacity ?? theme.bgStyle?.opacity ?? DEFAULT_OVERLAY_OPACITY);
  const blurPx = Number(theme.blurPx ?? theme.bgStyle?.blurPx ?? DEFAULT_BLUR_PX);
  await saveProfile({
    themeId,
    bgSettings: {
      ...state.profile.bgSettings,
      overlayOpacity,
      blurPx
    }
  });
  return applyTheme(themeId);
}

export function currentTheme() {
  return currentThemeObj || getTheme(state.profile.themeId);
}

export function listThemes() {
  return getThemes();
}

// ---------- Dönen Motivasyon Sözleri ----------
function resetQuotes(theme) {
  currentQuotes = Array.isArray(theme.quotes) && theme.quotes.length
    ? theme.quotes
    : ['Disiplin, motivasyonun bittiği yerde başlar.'];
  quoteIndex = Math.floor(Math.random() * currentQuotes.length);
  startQuoteTimer(theme.quoteRotationSec || 14);
}

export function currentQuote() {
  if (!currentQuotes.length) resetQuotes(currentTheme());
  return currentQuotes[quoteIndex % currentQuotes.length];
}

export function nextQuote() {
  if (!currentQuotes.length) return '';
  quoteIndex = (quoteIndex + 1) % currentQuotes.length;
  updateQuoteDOM();
  startQuoteTimer(currentTheme().quoteRotationSec || 14);
  return currentQuotes[quoteIndex];
}

function updateQuoteDOM() {
  const el = document.querySelector('[data-quote-text]');
  if (!el) return;
  el.classList.add('fade-swap');
  setTimeout(() => {
    el.textContent = currentQuote();
    el.classList.remove('fade-swap');
  }, 180);
}

function startQuoteTimer(sec = 14) {
  if (quoteTimer) clearInterval(quoteTimer);
  quoteTimer = setInterval(() => {
    if (document.hidden) return;
    if (!document.querySelector('[data-quote-text]')) return;
    nextQuote();
  }, clamp(sec, 5, 60) * 1000);
}

/** Tema ikonu SVG (kırılırsa güvenli geri dönüş) */
export function themeBadgeHTML(theme = currentTheme(), size = 32) {
  const src = theme.icon || './assets/icons/icon-192.png';
  return `<img class="theme-emblem" src="${escapeHtml(src)}" width="${size}" height="${size}" alt="${escapeHtml(theme.name)}" onerror="this.style.display='none'">`;
}

export async function initThemeEngine() {
  await loadCustomBgAsset();
  applyTheme(state.profile.themeId);
  on('profile', () => {
    const t = getTheme(state.profile.themeId);
    if (!currentThemeObj || currentThemeObj.id !== t.id) applyTheme(t.id);
    else applyBackground();
  });
}
