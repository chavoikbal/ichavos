// İchavos — IndexedDB Promise sarmalayıcı (ichavos_db v1)

export const DB_NAME = 'ichavos_db';
export const DB_VERSION = 1;

export const STORE_DEFS = {
  profile: { keyPath: 'id' },
  food_logs: { keyPath: 'id', indexes: ['date'] },
  workout_logs: { keyPath: 'id', indexes: ['date'] },
  custom_foods: { keyPath: 'id' },
  custom_exercises: { keyPath: 'id' },
  meal_templates: { keyPath: 'id' },
  workout_templates: { keyPath: 'id' },
  weight_logs: { keyPath: 'date' },
  water_logs: { keyPath: 'date' },
  user_assets: { keyPath: 'id' }
};
export const STORE_NAMES = Object.keys(STORE_DEFS);

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('Bu tarayıcı IndexedDB desteklemiyor.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, def] of Object.entries(STORE_DEFS)) {
        let store;
        if (!db.objectStoreNames.contains(name)) {
          store = db.createObjectStore(name, { keyPath: def.keyPath });
        } else {
          store = req.transaction.objectStore(name);
        }
        for (const idx of def.indexes || []) {
          if (!store.indexNames.contains(idx)) store.createIndex(idx, idx, { unique: false });
        }
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Veritabanı başka bir sekmede kilitli.'));
  });
  return dbPromise;
}

const reqToPromise = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

async function withStore(storeName, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let result;
    Promise.resolve(fn(store)).then((r) => { result = r; }, reject);
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('İşlem iptal edildi'));
  });
}

function cleanValue(val, path = 'kayıt') {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) {
      throw new Error(`Geçersiz sayısal değer (${val}) veritabanına yazılamaz: ${path}`);
    }
    return val;
  }
  if (Array.isArray(val)) {
    return val.map((item, i) => {
      if (item === undefined) throw new Error(`Tanımsız dizi öğesi veritabanına yazılamaz: ${path}[${i}]`);
      return cleanValue(item, `${path}[${i}]`);
    });
  }
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (v === undefined) continue;
      out[k] = cleanValue(v, `${path}.${k}`);
    }
    return out;
  }
  return val;
}

function sanitizeForDB(storeName, record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error(`Geçersiz ${storeName} kaydı.`);
  }
  const kp = STORE_DEFS[storeName]?.keyPath;
  if (kp) {
    const kv = record[kp];
    if (kv === undefined || kv === null || kv === '' || (typeof kv === 'number' && !Number.isFinite(kv))) {
      throw new Error(`${storeName} kaydında anahtar (${kp}) geçersiz.`);
    }
  }
  return cleanValue(record, storeName);
}

export const get = (store, key) => withStore(store, 'readonly', (s) => reqToPromise(s.get(key)));
export const getAll = (store) => withStore(store, 'readonly', (s) => reqToPromise(s.getAll()));
export const put = (store, value) => {
  const clean = sanitizeForDB(store, value);
  return withStore(store, 'readwrite', (s) => reqToPromise(s.put(clean)));
};
export const del = (store, key) => withStore(store, 'readwrite', (s) => reqToPromise(s.delete(key)));
export const clear = (store) => withStore(store, 'readwrite', (s) => reqToPromise(s.clear()));

export function bulkPut(store, values) {
  const cleanList = (values || []).map((v) => sanitizeForDB(store, v));
  return withStore(store, 'readwrite', (s) => {
    for (const v of cleanList) s.put(v);
    return cleanList.length;
  });
}
export function bulkDelete(store, keys) {
  return withStore(store, 'readwrite', (s) => {
    for (const k of keys) s.delete(k);
    return keys.length;
  });
}

/** Belirli bir tarihin kayıtları (date index) */
export function getByDate(store, date) {
  return withStore(store, 'readonly', (s) => reqToPromise(s.index('date').getAll(IDBKeyRange.only(date))));
}

/** Tarih aralığı (dahil) */
export function getByDateRange(store, from, to) {
  return withStore(store, 'readonly', (s) => {
    const range = IDBKeyRange.bound(from, to);
    if (s.indexNames.contains('date')) return reqToPromise(s.index('date').getAll(range));
    return reqToPromise(s.getAll(range)); // keyPath "date" olan depolar
  });
}

/** Bir indeksteki benzersiz anahtarlar (ör. kayıt olan tüm tarihler) */
export function uniqueIndexKeys(store, indexName) {
  return withStore(store, 'readonly', (s) => new Promise((resolve, reject) => {
    const keys = [];
    const req = s.index(indexName).openKeyCursor(null, 'nextunique');
    req.onsuccess = () => {
      const cur = req.result;
      if (cur) { keys.push(cur.key); cur.continue(); } else resolve(keys);
    };
    req.onerror = () => reject(req.error);
  }));
}

/** Tüm depoların dökümü (yedekleme) */
export async function dumpAll() {
  const out = {};
  for (const name of STORE_NAMES) out[name] = await getAll(name);
  return out;
}

/**
 * Tek atomik işlemde çoklu depo yazımı. Hata olursa tüm işlem geri alınır
 * (mevcut veriye dokunulmaz).
 * @param {Object<string, any[]>} data
 * @param {'overwrite'|'merge'} mode
 */
export async function restoreAll(data, mode) {
  const db = await openDB();
  const names = STORE_NAMES.filter((n) => Array.isArray(data[n]));
  const sanitized = {};
  for (const n of names) sanitized[n] = data[n].map((rec) => sanitizeForDB(n, rec));
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAMES, 'readwrite');
    let written = 0;
    tx.oncomplete = () => resolve(written);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Geri yükleme iptal edildi'));
    try {
      if (mode === 'overwrite') {
        for (const n of STORE_NAMES) tx.objectStore(n).clear();
        for (const n of names) for (const rec of sanitized[n]) { tx.objectStore(n).put(rec); written++; }
      } else {
        for (const n of names) {
          const store = tx.objectStore(n);
          for (const rec of sanitized[n]) {
            const key = rec[STORE_DEFS[n].keyPath];
            const r = store.getKey(key);
            r.onsuccess = () => { if (r.result === undefined) { store.add(rec); written++; } };
          }
        }
      }
    } catch (err) {
      try { tx.abort(); } catch (_) { /* yok say */ }
      reject(err);
    }
  });
}

export async function clearAll() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAMES, 'readwrite');
    for (const n of STORE_NAMES) tx.objectStore(n).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
