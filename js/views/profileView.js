// İchavos — Sekme 5: Profil & Ayarlar (BMR/TDEE, Hedefler, 9 Tema, Özel Arka Plan, JSON Yedekleme)
import { state, saveProfile, dataChanged } from '../store.js';
import { ACTIVITY_LEVELS, GOAL_TYPES, computeTargets } from '../calculators.js';
import { listThemes, selectTheme, compressImageFile, saveCustomBgImage, resetCustomBg, hasCustomBg, applyBackground, themeBadgeHTML } from '../themeEngine.js';
import { downloadBackup, parseAndValidateBackup, applyBackup, resetAllData } from '../backup.js';
import { icon, toast, numInput, choiceDialog, confirmDialog } from '../ui.js';
import { fmt, escapeHtml, round1, clamp } from '../utils.js';

export async function renderProfileView(root) {
  const p = state.profile;
  const themes = listThemes();
  const calc = computeTargets(p);

  root.innerHTML = `
    <div class="card-glass">
      <div class="card-head">
        <h2 class="card-title">Fiziksel Bilgiler &amp; BMR/TDEE</h2>
        <span class="badge">TDEE: ${fmt(calc.tdee, 0)} kcal</span>
      </div>
      <div class="grid-2">
        <label class="field"><span>Kilo (kg)</span>
          <input type="text" inputmode="decimal" class="input input-sm" data-p="weightKg" value="${fmt(p.weightKg)}">
        </label>
        <label class="field"><span>Boy (cm)</span>
          <input type="text" inputmode="numeric" class="input input-sm" data-p="heightCm" value="${fmt(p.heightCm, 0)}">
        </label>
        <label class="field"><span>Yaş</span>
          <input type="text" inputmode="numeric" class="input input-sm" data-p="age" value="${fmt(p.age, 0)}">
        </label>
        <label class="field"><span>Cinsiyet</span>
          <select class="input input-sm" data-p="gender">
            <option value="male" ${p.gender === 'male' ? 'selected' : ''}>Erkek</option>
            <option value="female" ${p.gender === 'female' ? 'selected' : ''}>Kadın</option>
          </select>
        </label>
      </div>
      <div class="grid-2" style="margin-top:8px">
        <label class="field"><span>Aktivite Düzeyi</span>
          <select class="input input-sm" data-p="activityLevel">
            ${ACTIVITY_LEVELS.map((a) => `<option value="${a.value}" ${Number(p.activityLevel) === a.value ? 'selected' : ''}>${escapeHtml(a.label)}</option>`).join('')}
          </select>
        </label>
        <label class="field"><span>Hedef</span>
          <select class="input input-sm" data-p="goalType">
            ${GOAL_TYPES.map((g) => `<option value="${g.value}" ${p.goalType === g.value ? 'selected' : ''}>${escapeHtml(g.label)}</option>`).join('')}
          </select>
        </label>
      </div>
      <button type="button" class="btn btn-primary btn-block" style="margin-top:10px" data-calc-targets>
        Otomatik Hedef Hesapla (${fmt(calc.kcal, 0)} kcal)
      </button>
    </div>

    <div class="card-glass">
      <div class="card-head">
        <h2 class="card-title">Günlük Hedefler</h2>
        ${p.targets.isManual ? '<span class="badge">Manuel</span>' : '<span class="badge">Otomatik</span>'}
      </div>
      <div class="grid-2">
        <label class="field"><span>Kalori (kcal)</span>
          <input type="text" inputmode="numeric" class="input input-sm" data-t="kcal" value="${fmt(p.targets.kcal, 0)}">
        </label>
        <label class="field"><span>Protein (g)</span>
          <input type="text" inputmode="numeric" class="input input-sm" data-t="protein" value="${fmt(p.targets.protein, 0)}">
        </label>
        <label class="field"><span>Karbonhidrat (g)</span>
          <input type="text" inputmode="numeric" class="input input-sm" data-t="carbs" value="${fmt(p.targets.carbs, 0)}">
        </label>
        <label class="field"><span>Yağ (g)</span>
          <input type="text" inputmode="numeric" class="input input-sm" data-t="fat" value="${fmt(p.targets.fat, 0)}">
        </label>
      </div>
      <label class="field" style="margin-top:8px"><span>Günlük Su Hedefi (ml)</span>
        <input type="text" inputmode="numeric" class="input input-sm" data-water-target value="${fmt(p.waterTargetMl, 0)}">
      </label>
      <label class="switch-row">
        <span class="small">Yakılan antrenman kalorisini günlük yeme hedefine ekle</span>
        <input type="checkbox" data-add-burned ${p.addBurnedToBudget ? 'checked' : ''}>
      </label>
      <button type="button" class="btn btn-soft btn-block" data-save-targets>Hedefleri Kaydet</button>
    </div>

    <div class="card-glass">
      <div class="card-head">
        <h2 class="card-title">Tema Galerisi (9 Tema)</h2>
        <span class="muted small">İchavos</span>
      </div>
      <div class="theme-grid">
        ${themes.map((t) => `
          <button type="button" class="theme-card ${p.themeId === t.id ? 'active' : ''}" data-pick-theme="${escapeHtml(t.id)}">
            ${themeBadgeHTML(t, 36)}
            <span class="theme-card-name">${escapeHtml(t.name)}</span>
            <span class="theme-swatch" style="background:${escapeHtml(t.palette.primary)}"></span>
          </button>`).join('')}
      </div>
    </div>

    <div class="card-glass">
      <div class="card-head">
        <h2 class="card-title">${icon('image', 16)} Arka Plan &amp; Cam Efekti</h2>
      </div>
      <div class="btn-row" style="margin-bottom:10px">
        <label class="btn btn-soft btn-sm" style="cursor:pointer">
          ${icon('upload', 15)} Kendi Fotoğrafını Yükle
          <input type="file" accept="image/*" hidden data-bg-file>
        </label>
        <button type="button" class="btn btn-ghost btn-sm" data-bg-reset ${!hasCustomBg() && !p.bgSettings.useCustomPhoto ? 'disabled' : ''}>
          Arka Planı Sıfırla
        </button>
      </div>
      <label class="field">
        <span>Karartma / Opaklık (<strong data-op-lbl>${Math.round((p.bgSettings.overlayOpacity ?? 0.76) * 100)}%</strong>)</span>
        <input type="range" min="40" max="92" step="2" value="${Math.round((p.bgSettings.overlayOpacity ?? 0.76) * 100)}" data-bg-opacity>
      </label>
      <label class="field" style="margin-top:8px">
        <span>Bulanıklık (<strong data-blur-lbl>${p.bgSettings.blurPx ?? 2}px</strong>)</span>
        <input type="range" min="0" max="12" step="1" value="${p.bgSettings.blurPx ?? 2}" data-bg-blur>
      </label>
    </div>

    <div class="card-glass">
      <div class="card-head">
        <h2 class="card-title">Yedekleme &amp; Veri Yönetimi</h2>
      </div>
      <div class="btn-row" style="margin-bottom:8px">
        <button type="button" class="btn btn-soft" data-backup-export>${icon('download', 16)} JSON İndir</button>
        <label class="btn btn-soft" style="cursor:pointer">
          ${icon('upload', 16)} Yedek Yükle
          <input type="file" accept="application/json,.json" hidden data-backup-file>
        </label>
      </div>
      <button type="button" class="btn btn-danger btn-block btn-sm" data-reset-all>${icon('trash', 15)} Tüm Verileri Sıfırla</button>
    </div>`;

  function readPhysicalInputs() {
    const w = numInput(root.querySelector('[data-p="weightKg"]'));
    const h = numInput(root.querySelector('[data-p="heightCm"]'));
    const a = numInput(root.querySelector('[data-p="age"]'));
    return {
      weightKg: w >= 25 && w <= 350 ? round1(w) : p.weightKg,
      heightCm: h >= 100 && h <= 240 ? Math.round(h) : p.heightCm,
      age: a >= 10 && a <= 100 ? Math.round(a) : p.age,
      gender: root.querySelector('[data-p="gender"]').value,
      activityLevel: Number(root.querySelector('[data-p="activityLevel"]').value),
      goalType: root.querySelector('[data-p="goalType"]').value
    };
  }

  root.querySelector('[data-calc-targets]').addEventListener('click', async () => {
    const phys = readPhysicalInputs();
    const res = computeTargets(phys);
    await saveProfile({
      ...phys,
      dismissedProfileBanner: true,
      targets: { kcal: res.kcal, protein: res.protein, carbs: res.carbs, fat: res.fat, isManual: false }
    });
    toast(`Hedefler güncellendi: ${fmt(res.kcal, 0)} kcal.`);
    renderProfileView(root);
  });

  root.querySelector('[data-save-targets]').addEventListener('click', async () => {
    const phys = readPhysicalInputs();
    const kcal = Math.max(800, Math.round(numInput(root.querySelector('[data-t="kcal"]')) || p.targets.kcal));
    const protein = Math.max(20, Math.round(numInput(root.querySelector('[data-t="protein"]')) || p.targets.protein));
    const carbs = Math.max(0, Math.round(numInput(root.querySelector('[data-t="carbs"]')) || p.targets.carbs));
    const fat = Math.max(10, Math.round(numInput(root.querySelector('[data-t="fat"]')) || p.targets.fat));
    const waterTargetMl = clamp(Math.round(numInput(root.querySelector('[data-water-target]')) || p.waterTargetMl), 500, 10000);
    const addBurnedToBudget = root.querySelector('[data-add-burned]').checked;
    await saveProfile({
      ...phys,
      waterTargetMl,
      addBurnedToBudget,
      dismissedProfileBanner: true,
      targets: { kcal, protein, carbs, fat, isManual: true }
    });
    toast('Hedefler kaydedildi.');
    renderProfileView(root);
  });

  root.querySelectorAll('[data-pick-theme]').forEach((b) => {
    b.addEventListener('click', async () => {
      await selectTheme(b.dataset.pickTheme);
      toast('Tema değiştirildi.');
      renderProfileView(root);
    });
  });

  // Özel arka plan fotoğrafı
  root.querySelector('[data-bg-file]').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file);
      await saveCustomBgImage(dataUrl);
      toast('Özel arka plan fotoğrafı kaydedildi.');
      renderProfileView(root);
    } catch (err) {
      toast(err.message || 'Fotoğraf yüklenemedi.', { type: 'error' });
    }
  });

  root.querySelector('[data-bg-reset]').addEventListener('click', async () => {
    await resetCustomBg();
    toast('Özel arka plan kaldırıldı; tema fotoğrafına dönüldü.');
    renderProfileView(root);
  });

  const opSlider = root.querySelector('[data-bg-opacity]');
  const blurSlider = root.querySelector('[data-bg-blur]');
  opSlider.addEventListener('input', () => {
    const val = Number(opSlider.value) / 100;
    root.querySelector('[data-op-lbl]').textContent = `${opSlider.value}%`;
    state.profile.bgSettings.overlayOpacity = val;
    applyBackground();
  });
  opSlider.addEventListener('change', () => saveProfile({ bgSettings: { overlayOpacity: Number(opSlider.value) / 100 } }));

  blurSlider.addEventListener('input', () => {
    const val = Number(blurSlider.value);
    root.querySelector('[data-blur-lbl]').textContent = `${val}px`;
    state.profile.bgSettings.blurPx = val;
    applyBackground();
  });
  blurSlider.addEventListener('change', () => saveProfile({ bgSettings: { blurPx: Number(blurSlider.value) } }));

  // Yedekleme
  root.querySelector('[data-backup-export]').addEventListener('click', async () => {
    await downloadBackup();
    toast('İchavos yedeği indirildi.');
  });

  root.querySelector('[data-backup-file]').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const validated = parseAndValidateBackup(text);
      const mode = await choiceDialog(
        'Yedeği İçe Aktar',
        `${validated.totalRecords} kayıt doğrulandı. Mevcut verilerin nasıl işlensin?`,
        [
          { label: 'Mevcut Verilerin Üzerine Yaz', hint: 'Tüm mevcut veriler silinir, yedek yüklenir.', value: 'overwrite', danger: true },
          { label: 'Mevcut Verilerle Birleştir', hint: 'Aynı ID’li kayıtlar tekrarlanmaz.', value: 'merge' }
        ]
      );
      if (!mode) return;
      await applyBackup(validated, mode);
      toast('Yedek başarıyla yüklendi.');
      location.reload();
    } catch (err) {
      toast(err.message || 'Yedek dosyası geçersiz.', { type: 'error' });
    }
  });

  root.querySelector('[data-reset-all]').addEventListener('click', async () => {
    const ok1 = await confirmDialog('Tüm besin, antrenman, kilo ve özel kayıtların silinecek. Devam edilsin mi?', { danger: true, okText: 'Devam Et' });
    if (!ok1) return;
    const ok2 = await confirmDialog('Bu işlem geri alınamaz! Önce JSON yedeği alman önerilir. Yine de sıfırlansın mı?', { title: 'Son Onay', danger: true, okText: 'Evet, Sıfırla' });
    if (!ok2) return;
    await resetAllData();
    toast('Tüm veriler sıfırlandı.');
    dataChanged('reset');
    location.reload();
  });
}
