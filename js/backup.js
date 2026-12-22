// İchavos — Yedekleme (JSON Dışa Aktar / Doğrula / Üzerine Yaz veya Birleştir İçe Aktar)
import { STORE_NAMES, dumpAll, restoreAll, clearAll } from './db.js';
import { todayStr } from './utils.js';

export const BACKUP_FORMAT = 'ichavos-backup';
export const BACKUP_VERSION = 1;

export async function createBackupPayload() {
  const stores = await dumpAll();
  return {
    app: 'İchavos',
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    stores
  };
}

export async function downloadBackup() {
  const payload = await createBackupPayload();
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ichavos-yedek-${todayStr()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return payload;
}

/**
 * Yedek dosyasını doğrular; bozuksa hata fırlatır (mevcut veriye dokunulmaz).
 * @param {string} rawText
 */
export function parseAndValidateBackup(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (_) {
    throw new Error('Geçersiz JSON dosyası: dosya bozuk veya okunamıyor.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Geçersiz yedek yapısı.');
  }
  const stores = parsed.stores && typeof parsed.stores === 'object' ? parsed.stores : null;
  if (!stores || (parsed.format && parsed.format !== BACKUP_FORMAT)) {
    throw new Error('Bu dosya geçerli bir İchavos yedeği değil.');
  }
  let totalRecords = 0;
  const recognized = {};
  for (const name of STORE_NAMES) {
    if (stores[name] !== undefined) {
      if (!Array.isArray(stores[name])) {
        throw new Error(`Yedek dosyasında "${name}" tablosu bozuk.`);
      }
      recognized[name] = stores[name];
      totalRecords += stores[name].length;
    }
  }
  if (!Object.keys(recognized).length) {
    throw new Error('Yedekte tanınan hiçbir veri tablosu bulunamadı.');
  }
  return {
    exportedAt: parsed.exportedAt || null,
    totalRecords,
    stores: recognized
  };
}

export async function applyBackup(validated, mode) {
  if (mode !== 'overwrite' && mode !== 'merge') {
    throw new Error('Geçersiz içe aktarma modu.');
  }
  return restoreAll(validated.stores, mode);
}

export async function resetAllData() {
  await clearAll();
}
