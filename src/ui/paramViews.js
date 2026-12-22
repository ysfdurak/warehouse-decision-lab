/*
 * WDL — Parametreler ekranı
 * Kural değerlerinin tek giriş yeri (core/params.js). Değerler bu kurulumda saklanır (ayar: params), dosya olarak
 * dışa/içe aktarılır. Bir depoya özgü hiçbir değer kodda sabit değildir; koddaki sayılar yalnız örnek varsayılandır.
 */
(function (WDL) {
  'use strict';
  var P = WDL.params, store = WDL.store;
  var V = { filter: '', msg: '', onlyChanged: false, name: '', open: {} };

  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(v, d) { return d.type === 'bool' ? (v ? __('Evet') : __('Hayır')) : v === null ? __('boş') : String(v).replace('.', ','); }

  function save() {
    return WDL.db.setSetting('params', { values: P.overrides(), name: V.name, updatedAt: new Date().toISOString() })
      .catch(function (e) { store.emit('toast', { text: __('Parametreler kaydedilemedi: {0}', [e && e.message || e]) }); });
  }

  /** Açılışta kayıtlı parametre setini yükler ve hedeflere yazar (plan yüklenmeden önce çağrılır) */
  function boot() {
    return WDL.db.getSetting('params').then(function (rec) {
      V.name = (rec && rec.name) || '';
      var r = P.load((rec && rec.values) || {}, true);
      if (r.skipped.length) console.warn('Parametre seti: ' + r.skipped.length + ' değer atlandı', r.skipped);
    }).catch(function () { P.apply(); });
  }

  /** Değer değişince: sonuçlar eskimiştir, açık ekranların önbelleği temizlenir */
  function afterChange() {
    var S = WDL.simViews && WDL.simViews.state; if (S) WDL.simViews.api.clearResults();
    if (WDL.view3d) WDL.view3d.state.dirty = true;
    if (store.state) { store._cache = null; store.revalidate(true); store.emit('change', { reason: 'params' }); }
  }

  function row(d) {
    var v = P.get(d.key), ch = !P.isDefault(d.key), inp;
    if (d.type === 'bool') inp = '<input type="checkbox" data-pk="' + d.key + '"' + (v ? ' checked' : '') + ' aria-label="' + esc(d.label) + '">';
    else if (d.type === 'text') inp = '<input type="text" data-pk="' + d.key + '" value="' + esc(v) + '" aria-label="' + esc(d.label) + '">';
    else inp = '<input type="number" step="any" data-pk="' + d.key + '" value="' + (v === null ? '' : v) + '"' + (d.min !== null ? ' min="' + d.min + '"' : '') + (d.max !== null ? ' max="' + d.max + '"' : '') + (d.nullable ? ' placeholder="' + __a('sınırsız') + '"' : '') + ' aria-label="' + esc(d.label) + '">';
    return '<tr class="' + (ch ? 'pm-changed' : '') + '"><td class="pm-rule">' + esc(d.rule) + '</td><td>' + esc(d.label) + '</td><td class="pm-val">' + inp + '</td><td class="pm-unit">' + esc(d.unit) + '</td>' +
      '<td class="pm-def">' + esc(fmt(d.def, d)) + '</td><td>' + (ch ? '<button type="button" class="btn" data-pr="' + d.key + '" title="' + __a('Örnek varsayılana döndür') + '">↺</button>' : '') + '</td></tr>';
  }

  function render(el) {
    var q = V.filter.toLocaleLowerCase('tr'), changed = P.DEFS.filter(function (d) { return !P.isDefault(d.key); }).length, shown = 0;
    var body = P.GROUPS.map(function (g) {
      var list = P.DEFS.filter(function (d) { return d.group === g[0] && (!V.onlyChanged || !P.isDefault(d.key)) && (!q || (d.label + ' ' + d.rule + ' ' + d.unit + ' ' + d.key).toLocaleLowerCase('tr').indexOf(q) >= 0); });
      if (!list.length) return ''; shown += list.length;
      var ch = list.filter(function (d) { return !P.isDefault(d.key); }).length, open = V.open._all || q || V.onlyChanged || (g[0] in V.open ? V.open[g[0]] : ch > 0);
      return '<details class="card fold" data-pg="' + g[0] + '" style="margin-top:10px"' + (open ? ' open' : '') + '><summary><b>' + esc(g[1]) + '</b> <span class="hint">' + (ch ? __('{0} değer, {1} tanesi değişti', [list.length, ch]) : __('{0} değer', [list.length])) + '</span></summary>' + (g[2] ? '<p class="hint" style="margin:0 0 6px">' + esc(g[2]) + '</p>' : '') + '<table class="simple pm-table"><tr><th>' + __('Kural') + '</th><th>' + __('Parametre') + '</th><th>' + __('Değer') + '</th><th>' + __('Birim') + '</th><th>' + __('Örnek varsayılan') + '</th><th></th></tr>' + list.map(row).join('') + '</table></details>';
    }).join('');
    el.innerHTML = '<div class="page" id="paramPage"><h1>' + __('Parametreler') + '</h1><p class="lead">' + __('Hız, süre, eşik ve oran gibi bütün kural değerleri buradan girilir. Koddaki sayılar yalnız örnek varsayılandır; kendi deponuzun değerlerini girin. Değerler bu tarayıcıda saklanır, {0}tam yedek{1}le taşınır ve ayrıca dosya olarak paylaşılabilir.', ['<b>', '</b>']) + '</p><div class="info">' + __('İki düzey vardır. {0}Parametre seti{1} (bu ekran) yeni planların ve formların başlangıç değeridir; ayrı ekranı olmayan değerler doğrudan buradan okunur. {2}Plan ayarı{3}: Toplama ve Adresleme Simülasyonu ekranında bir plan için değiştirdiğiniz süre ve kural değerleri o plana özeldir. Açık planı parametre setine döndürmek için “Bu plana uygula”yı kullanın.', ['<b>', '</b>', '<b>', '</b>']) + '</div><div class="btnrow" style="margin:12px 0"><div class="field" style="flex:1 1 220px;min-width:180px"><label for="pmFilter">' + __('Ara (ad, kural no, birim)') + '</label><input type="text" id="pmFilter" value="' + esc(V.filter) + '" placeholder="' + __a('ör. R10, hız, palet') + '"></div><label class="check" style="align-self:flex-end;height:34px;display:flex;align-items:center;gap:6px"><input type="checkbox" id="pmChanged"' + (V.onlyChanged ? ' checked' : '') + '> ' + __('Yalnız değiştirdiklerim ({0})', [changed]) + '</label></div><div class="btnrow"><button type="button" class="btn primary" data-pa="export">' + __('Dışa aktar (.json)') + '</button><button type="button" class="btn" data-pa="import">' + __('İçe aktar') + '</button><button type="button" class="btn" data-pa="plan"' + (store.plan ? '' : ' disabled') + ' title="' + __a('Açık planın süre ve slotting ayarlarını bu parametre setine döndürür; toplama tipleri, bölgeler ve kalibrasyon kaydı korunur') + '">' + __('Bu plana uygula') + '</button><button type="button" class="btn" data-pa="resetall"' + (changed ? '' : ' disabled') + '>' + __('Tümünü örnek varsayılana döndür') + '</button></div><div class="field" style="max-width:420px;margin-top:10px"><label for="pmName">' + __('Parametre seti adı (dışa aktarılan dosyada görünür)') + '</label><input type="text" id="pmName" maxlength="120" value="' + esc(V.name) + '" placeholder="' + __a('ör. Bursa deposu 2026') + '"></div>' + (V.msg ? '<div class="info" id="pmMsg" role="status" style="margin-top:10px">' + esc(V.msg) + '</div>' : '') + (shown ? body : ('<p class="hint" style="margin-top:16px">' + __('Aramaya uyan parametre yok.') + '</p>')) + '<p class="hint" style="margin-top:16px">' + __('{0} parametre · {1} tanesi örnek varsayılandan farklı. Kural açıklamaları: docs/06-kural-setleri.md (⚙ işaretli satırlar).', [P.DEFS.length, changed]) + '</p></div>';
    var page = el.querySelector('#paramPage');
    page.addEventListener('change', onChange); page.addEventListener('click', onClick);
    page.querySelector('#pmFilter').addEventListener('input', function (e) {
      V.filter = e.target.value; clearTimeout(V.t); V.t = setTimeout(function () { render(el); var f = el.querySelector('#pmFilter'); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }, 250);
    });
    // Arama ya da süzgeç açtıysa kullanıcının seçimi sayılmaz
    page.addEventListener('toggle', function (e) { var g = e.target.getAttribute && e.target.getAttribute('data-pg'); if (g && !V.filter && !V.onlyChanged) V.open[g] = e.target.open; }, true);
    V.el = el;
  }
  function rerender(msg) { if (msg !== undefined) V.msg = msg; if (V.el && WDL.ui.activeView === 'params') render(V.el); }

  function onChange(e) {
    var t = e.target, k = t.getAttribute('data-pk');
    if (t.id === 'pmChanged') { V.onlyChanged = t.checked; rerender(''); return; }
    if (t.id === 'pmName') { V.name = t.value.trim(); save(); return; }
    if (!k) return;
    var d = P.byKey[k], raw = d.type === 'bool' ? t.checked : d.type === 'text' ? t.value : t.value === '' ? null : Number(t.value);
    try { P.set(k, raw); } catch (err) { t.classList.add('bad'); V.msg = err.message; var m = document.getElementById('pmMsg'); if (m) m.textContent = err.message; else rerender(); return; }
    save(); afterChange(); rerender(__('{0} = {1}{2} olarak kaydedildi. Önceki simülasyon sonuçları temizlendi; yeniden çalıştırın.', [d.label, fmt(P.get(k), d), d.unit ? ' ' + d.unit : '']));
  }

  function onClick(e) {
    var r = e.target.closest('[data-pr]');
    if (r) { var k = r.getAttribute('data-pr'); P.reset(k); save(); afterChange(); rerender(__('{0} örnek varsayılana döndü.', [P.byKey[k].label])); return; }
    var b = e.target.closest('[data-pa]'); if (!b || b.disabled) return;
    var a = b.getAttribute('data-pa');
    if (a === 'export') {
      var set = P.exportSet(V.name || __('Parametre seti'));
      WDL.ui.downloadText(JSON.stringify(set, null, 1), 'wdl-parametre-seti-' + new Date().toISOString().slice(0, 10) + '.json', 'application/json');
      rerender(__('Parametre seti indirildi ({0} değer). Dosya yalnız bu cihaza kaydedildi.', [P.DEFS.length]));
    }
    if (a === 'import') {
      var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json'; inp.id = 'pmFile'; inp.style.display = 'none'; document.body.appendChild(inp);
      inp.onchange = function () {
        var f = inp.files[0]; if (!f) { inp.remove(); return; }
        if (f.size > 1024 * 1024) { inp.remove(); rerender(__('Dosya çok büyük (1 MB sınırı).')); return; }
        f.text().then(importText).finally(function () { inp.remove(); });
      };
      inp.click();
    }
    if (a === 'resetall') {
      if (!b.getAttribute('data-confirm')) { b.setAttribute('data-confirm', '1'); b.textContent = __('Emin misiniz? Tüm değerler örnek varsayılana döner'); return; }
      P.reset(); save(); afterChange(); rerender(__('Tüm parametreler örnek varsayılana döndü.'));
    }
    if (a === 'plan') applyToPlan();
  }

  function importText(text) {
    var before = P.overrides();
    try {
      var r = P.importSet(text);
      if (r.name) V.name = r.name;
      save(); afterChange();
      rerender(__('Parametre seti yüklendi{0}: {1} değer.{2}', [r.name ? ' (' + r.name + ')' : '', r.applied, r.skipped.length ? ' ' + __('{0} değer atlandı: {1}{2}', [r.skipped.length, r.skipped.slice(0, 4).map(function (s) { return s.key + ' (' + s.error + ')'; }).join('; '), r.skipped.length > 4 ? ' …' : '']) : '']));
      return true;
    } catch (err) { P.load(before, true); rerender(__('İçe aktarılamadı: {0} Mevcut değerler korundu.', [err.message])); return false; }
  }

  /** Açık planın plan düzeyi ayarlarını parametre setine döndürür */
  function applyToPlan() {
    if (!store.plan || !WDL.simViews) return Promise.resolve();
    return WDL.simViews.ensure().then(function () {
      var S = WDL.simViews.state;
      S.time = P.planTime(S.time);
      S.rules = Object.assign({}, WDL.slotting.DEFAULTS, { startKey: S.rules && S.rules.startKey });
      S.maxMoves = P.get('slot.maxMoves'); S.minGain = P.get('slot.minGain'); S.lambda = P.get('slot.lambda'); S.iters = P.get('slot.iters'); S.batchSize = P.get('pick.batchSize'); S.ageWeight = P.get('pick.ageWeight');
      WDL.simViews.api.clearResults();
      return WDL.simViews.api.saveCfg();
    }).then(function () { rerender(__('“{0}” planının süre, kaynak ve slotting ayarları parametre setine döndürüldü. Toplama tipleri, bölgeler ve kalibrasyon kaydı korundu.', [store.plan.name])); });
  }

  WDL.paramViews = { render: render, boot: boot, importText: importText, applyToPlan: applyToPlan, state: V };
})(globalThis.WDL = globalThis.WDL || {});
