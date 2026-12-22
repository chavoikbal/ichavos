// İchavos — Instagram / TikTok / Facebook iç tarayıcı tespiti ve uyarı bandı
import { icon, toast } from './ui.js';

const IN_APP_RE = /Instagram|FBAN|FBAV|TikTok|BytedanceWebview|Musical_ly|Snapchat|\bLine\//i;
const DISMISS_KEY = 'ichavos_inapp_dismissed_v1';

export function isInAppBrowser(ua = navigator.userAgent || '') {
  return IN_APP_RE.test(ua);
}

export function initInAppGuard() {
  const host = document.getElementById('inapp-banner');
  if (!host) return;
  if (!isInAppBrowser()) { host.hidden = true; return; }
  try {
    if (sessionStorage.getItem(DISMISS_KEY) === '1') { host.hidden = true; return; }
  } catch (_) { /* yok say */ }

  host.hidden = false;
  host.innerHTML = `
    <div class="inapp-text">
      ${icon('warn', 16)}
      <span>Verilerinin kaybolmaması için sağ üstten <strong>Safari / Chrome</strong> ile aç</span>
    </div>
    <div class="inapp-actions">
      <button type="button" class="btn btn-xs btn-primary" data-copy-link>${icon('link', 13)} Linki Kopyala</button>
      <button type="button" class="btn btn-xs btn-ghost" data-close-inapp>Kapat</button>
    </div>`;

  host.querySelector('[data-copy-link]')?.addEventListener('click', async () => {
    const url = location.href;
    try {
      await navigator.clipboard.writeText(url);
      toast('Bağlantı kopyalandı! Safari veya Chrome’a yapıştırabilirsin.', { type: 'success' });
    } catch (_) {
      window.prompt('Bağlantıyı kopyala:', url);
    }
  });

  host.querySelector('[data-close-inapp]')?.addEventListener('click', () => {
    host.hidden = true;
    try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch (_) { /* yok say */ }
  });
}
