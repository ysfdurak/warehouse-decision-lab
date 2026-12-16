/*
 * WDL — Veri atölyesi: sentetik / deneme verisini elle girme (Veri Yönetimi altında)
 * - SKU ana verisi (açık stok setinde): kod, ad, birim, ölçüler, ağırlık, kategori
 * - Sipariş satırları (simülasyonun açık sipariş seti): sipariş no, SKU, miktar, tarih
 * Excel'den kopyala-yapıştır desteklenir (sekme veya noktalı virgülle ayrılmış, ilk satır başlık).
 */
(function (WDL) {
  'use strict';
  var ST = WDL.stock, OR = WDL.orders, store = WDL.store;
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var tab = 'sku', q = '', msg = '', editing = null;   // editing: "Düzenle" ile forma alınan SKU kodu

  function render() {
    var el = document.getElementById('dataLab'); if (!el) return;
    var h = '<h3 style="margin-top:24px">' + __('Veri atölyesi — elle veri girişi') + '</h3><p class="lead" style="margin:0 0 8px">' + __('Test ve senaryo çalışmaları için veriyi burada girebilir veya Excel\'den yapıştırabilirsiniz. Gerçek şirket verisi kullanmayın; sentetik veri önerilir.') + '</p><div class="subtabs"><button data-dl-tab="sku"' + (tab === 'sku' ? ' class="active"' : '') + '>' + __('SKU ana verisi') + '</button><button data-dl-tab="ord"' + (tab === 'ord' ? ' class="active"' : '') + '>' + __('Sipariş satırları') + '</button></div>';
    h += tab === 'sku' ? skuHtml() : ordHtml();
    el.innerHTML = h + (msg ? '<div class="info" style="margin-top:8px">' + esc(msg) + '</div>' : '');
    if (msg) WDL.ui.notice(msg);
    msg = '';
  }

  function pasteBox(id) {
    return '<details class="help" style="margin-top:8px"><summary>' + __('Excel\'den yapıştır') + '</summary><textarea id="' + id + '" rows="5" style="width:100%;border:1px solid var(--line);border-radius:6px;padding:6px;font-family:ui-monospace,monospace" placeholder="' + __a('İlk satır başlık; hücreleri Excel\'den kopyalayıp buraya yapıştırın') + '"></textarea><div class="btnrow"><button class="btn" data-dl="paste-' + id + '">' + __('Sütunları eşleştir ve ekle') + '</button></div></details>';
  }

  function skuHtml() {
    var s = store.stock;
    if (!s) return ('<div class="empty">' + __('SKU ana verisi stok setinde tutulur. Önce Adres Yönetimi → Stok ve doluluk\'tan bir stok seti açın veya oluşturun.') + '</div>');
    var list = Object.values(s.plan.skus).filter(function (x) { return !q || (x.code + ' ' + (x.name || '')).toUpperCase().indexOf(q.toUpperCase()) >= 0; }).sort(function (a, b) { return a.code.localeCompare(b.code, 'tr', { numeric: true }); });
    var used = {}; Object.values(s.plan.carriers).forEach(function (c) { (c.lines || []).forEach(function (l) { used[l.sku] = 1; }); });
    var missing = Object.keys(used).filter(function (k) { return !s.plan.skus[k]; }).length;
    var h = '<div class="card"><div class="form" style="grid-template-columns:repeat(8,1fr)">' + [['sku', __('Kod *')], ['ad', __('Ad')], ['birim', __('Birim')], ['uzunluk_cm', __('Uzunluk cm')], ['genislik_cm', __('Genişlik cm')], ['yukseklik_cm', __('Yükseklik cm')], ['agirlik_kg', __('Birim ağırlık kg')], ['koli_ici_adet', __('Koli içi adet')], ['kategori', __('Kategori')]].map(function (x) {
        var p = x; return '<div class="field"><label>' + p[1] + '</label><input id="dlS_' + p[0] + '"' + (/_cm|_kg/.test(p[0]) ? ' type="number" min="0" step="any"' : '') + '></div>'; }).join('') + '</div><div class="btnrow"><button class="btn primary" data-dl="skuadd">' + __('Ekle / güncelle') + '</button><button class="btn" data-dl="skuimp">' + __('Excel/CSV içe aktar…') + '</button><button class="btn" data-dl="skuexp">' + __('CSV dışa aktar') + '</button>' + (missing ? '<button class="btn" data-dl="skufill">' + __('Stokta olup tanımsız {0} SKU\'yu ekle', [missing]) + '</button>' : '') + '</div>' + pasteBox('dlPasteSku') + '</div>';
    h += '<div class="field" style="max-width:320px;margin-top:10px"><input type="search" id="dlQ" placeholder="' + __a('SKU ara') + '" value="' + esc(q) + '"></div><table class="simple" style="margin-top:6px"><tr><th>' + __('Kod') + '</th><th>' + __('Ad') + '</th><th>' + __('Birim') + '</th><th>' + __('U×G×Y cm') + '</th><th>kg</th><th>' + __('Kategori') + '</th><th></th></tr>' + list.slice(0, 200).map(function (x) {
        return '<tr><td style="font-family:ui-monospace,monospace">' + esc(x.code) + '</td><td>' + esc(x.name) + '</td><td>' + esc(__v(x.unit)) + '</td><td>' + [x.lengthCm, x.widthCm, x.heightCm].map(function (v) { return v === null || v === undefined ? '—' : v; }).join('×') + '</td><td>' + (x.weightKg === null || x.weightKg === undefined ? '—' : x.weightKg) + (x.caseQty ? ' ' + __('· koli {0}', [x.caseQty]) : '') + '</td><td>' + esc(x.category) + '</td><td><button class="btn" aria-label="' + __a('Düzenle: {0}', [x.code]) + '" data-dl-skued="' + esc(x.code) + '">' + __('Düzenle') + '</button> <button class="btn danger" aria-label="' + __a('Sil: {0}', [x.code]) + '" data-dl-skudel="' + esc(x.code) + '">' + __('Sil') + '</button></td></tr>'; }).join('') + '</table>' + (list.length > 200 ? '<p class="hint">' + __('İlk 200 / {0}', [list.length]) + '</p>' : '') + '<p class="hint">' + __('Toplam {0} SKU. Değişiklikler stok seti geçmişine yazılır (Stok geri al).', [Object.keys(s.plan.skus).length]) + '</p>';
    return h;
  }

  function ordHtml() {
    var S = WDL.simViews.state, set = S.orderSet;
    if (store.plan && S.lineage !== store.plan.lineageId) { WDL.simViews.ensure().then(render); return ('<p>' + __('Yükleniyor…') + '</p>'); }
    var skuOpts = store.stock ? Object.keys(store.stock.plan.skus).slice(0, 2000).map(function (k) { return '<option value="' + esc(k) + '">'; }).join('') : '';
    var h = '<div class="card">' + (set ? '<div class="row"><span>' + __('Açık sipariş seti') + '</span><b>' + __('{0} · {1} satır', [esc(set.name), set.lines.length]) + '</b></div>' : ('<p>' + __('Açık sipariş seti yok.') + '</p>')) + '<div class="form" style="grid-template-columns:repeat(5,1fr);margin-top:8px"><div class="field"><label>' + __('Sipariş no *') + '</label><input id="dlO_no"></div><div class="field"><label>SKU *</label><input id="dlO_sku" list="dlSkuList"><datalist id="dlSkuList">' + skuOpts + '</datalist></div><div class="field"><label>' + __('Miktar') + '</label><input id="dlO_qty" type="number" min="0" step="any" value="1"></div><div class="field"><label>' + __('Tarih') + '</label><input id="dlO_date" type="date"></div><div class="field"><label>&nbsp;</label><button class="btn primary" data-dl="ordadd">' + __('Satır ekle') + '</button></div></div><div class="btnrow"><button class="btn" data-dl="ordnew">' + __('Yeni boş sipariş seti') + '</button><button class="btn" data-dl="ordimp">' + __('Excel/CSV içe aktar (seti değiştirir)…') + '</button></div>' + pasteBox('dlPasteOrd') + '</div>';
    if (set) {
      var lines = set.lines.map(function (l, i) { return { l: l, i: i }; }).filter(function (x) { return !q || (x.l.orderId + ' ' + x.l.sku).toUpperCase().indexOf(q.toUpperCase()) >= 0; });
      h += '<div class="field" style="max-width:320px;margin-top:10px"><input type="search" id="dlQ" placeholder="' + __a('Sipariş no veya SKU ara') + '" value="' + esc(q) + '"></div><table class="simple" style="margin-top:6px"><tr><th>' + __('Sipariş no') + '</th><th>SKU</th><th>' + __('Miktar') + '</th><th>' + __('Tarih') + '</th><th></th></tr>' + lines.slice(-300).reverse().map(function (x) {
          return '<tr><td>' + esc(x.l.orderId) + '</td><td>' + esc(x.l.sku) + '</td><td>' + x.l.qty + '</td><td>' + esc(x.l.date || '') + '</td><td><button class="btn danger" data-dl-orddel="' + x.i + '">' + __('Sil') + '</button></td></tr>'; }).join('') + '</table>' + (lines.length > 300 ? '<p class="hint">' + __('Son 300 / {0} satır gösteriliyor.', [lines.length]) + '</p>' : '');
    }
    return h;
  }

  function val(id) { var e = document.getElementById(id); return e ? e.value : ''; }

  function saveOrders(set, text) { WDL.simViews.api.clearResults(); return WDL.db.put('orders', set).then(function () { msg = text; render(); }); }

  function pasteRows(id) {
    var t = val(id); if (!t.trim()) throw new Error(__('Yapıştırılacak veri yok.'));
    return WDL.addressing.parseCsv(t);
  }

  function onClick(e) {
    var t = e.target;
    var tb = t.closest('[data-dl-tab]'); if (tb) { tab = tb.getAttribute('data-dl-tab'); q = ''; render(); return; }
    var sd = t.closest('[data-dl-skudel]'); if (sd) { store.execStock(ST.deleteSku(store.stock.plan, sd.getAttribute('data-dl-skudel'))); render(); return; }
    var se = t.closest('[data-dl-skued]');
    if (se) { editing = se.getAttribute('data-dl-skued'); var x = store.stock.plan.skus[se.getAttribute('data-dl-skued')]; [['sku', x.code], ['ad', x.name], ['birim', x.unit], ['uzunluk_cm', x.lengthCm], ['genislik_cm', x.widthCm], ['yukseklik_cm', x.heightCm], ['agirlik_kg', x.weightKg], ['koli_ici_adet', x.caseQty], ['kategori', x.category]].forEach(function (p) { document.getElementById('dlS_' + p[0]).value = p[1] === null || p[1] === undefined ? '' : p[1]; }); document.getElementById('dlS_ad').focus(); return; }
    var od = t.closest('[data-dl-orddel]');
    if (od) { var set0 = WDL.simViews.state.orderSet; set0.lines.splice(+od.getAttribute('data-dl-orddel'), 1); saveOrders(set0, __('Satır silindi.')); return; }
    var b = t.closest('[data-dl]'); if (!b) return;
    var k = b.getAttribute('data-dl'), S = WDL.simViews.state;
    try {
      if (k === 'skuadd') {
        var n = function (id) { var v = val(id); return v === '' ? null : Number(v); };
        // Kod elle yazıldıysa boş bırakılan alan "değiştirme" demektir; "Düzenle" ile açılan formda boş alan silmedir
        var code = val('dlS_sku').trim(), old = store.stock.plan.skus[code], keep = !!old && editing !== code;
        store.execStock(ST.upsertSku(store.stock.plan, { code: code, name: val('dlS_ad').trim(), unit: val('dlS_birim').trim() || 'adet', lengthCm: n('dlS_uzunluk_cm'), widthCm: n('dlS_genislik_cm'), heightCm: n('dlS_yukseklik_cm'), weightKg: n('dlS_agirlik_kg'), caseQty: n('dlS_koli_ici_adet'), category: val('dlS_kategori').trim() }, { keepBlank: keep, noUnit: !val('dlS_birim').trim() }));
        editing = null; msg = keep ? __('SKU kaydedildi; boş bıraktığınız alanların kayıtlı değeri korundu.') : __('SKU kaydedildi.'); render();
      }
      if (k === 'skuimp') WDL.importer.open({ title: __('SKU ana verisi — sütun eşleştirme'), fields: WDL.importer.FIELDS.skus, onDone: importSkuRows });
      if (k === 'paste-dlPasteSku') WDL.importer.open({ title: __('Yapıştırılan SKU verisi'), fields: WDL.importer.FIELDS.skus, onDone: importSkuRows }).loadRows(pasteRows('dlPasteSku'), __('yapıştırılan'));
      if (k === 'skuexp') {
        var rows = [['sku', 'ad', 'birim', 'uzunluk_cm', 'genislik_cm', 'yukseklik_cm', 'agirlik_kg', 'koli_ici_adet', 'kategori']].concat(Object.values(store.stock.plan.skus).map(function (x) { return [x.code, x.name, x.unit, x.lengthCm, x.widthCm, x.heightCm, x.weightKg, x.caseQty, x.category].map(function (v) { return v === null || v === undefined ? '' : WDL.util.csvNum(v); }); }));
        WDL.ui.downloadText('\uFEFF' + rows.map(function (r) { return r.join(';'); }).join('\r\n'), 'wdl-sku.csv', 'text/csv');
      }
      if (k === 'skufill') {
        var used = {}; Object.values(store.stock.plan.carriers).forEach(function (c) { (c.lines || []).forEach(function (l) { used[l.sku] = 1; }); });
        var rr = [['sku', 'ad', 'birim']].concat(Object.keys(used).filter(function (x) { return !store.stock.plan.skus[x]; }).map(function (x) { return [x, '', 'adet']; }));
        importSkuRows(rr);
      }
      if (k === 'ordnew') { WDL.simViews.setOrderSet(OR.createSet({ name: __('Elle girilen siparişler'), lineageId: store.plan.lineageId }), __('Boş sipariş seti oluşturuldu.')); render(); }
      if (k === 'ordadd') {
        if (!S.orderSet) WDL.simViews.setOrderSet(OR.createSet({ name: __('Elle girilen siparişler'), lineageId: store.plan.lineageId }), '');
        var no = val('dlO_no').trim(), sku = val('dlO_sku').trim(), qty = Number(val('dlO_qty') || 1), dt = val('dlO_date');
        if (!no || !sku) throw new Error(__('Sipariş no ve SKU zorunlu.'));
        if (!(qty > 0)) throw new Error(__('Miktar 0\'dan büyük olmalı.'));
        var line = { orderId: no, sku: sku, qty: qty }; if (dt) line.date = dt;
        S.orderSet.lines.push(line);
        saveOrders(S.orderSet, __('Satır eklendi ({0} satır).', [S.orderSet.lines.length]));
      }
      if (k === 'ordimp') WDL.importer.open({ title: __('Sipariş satırları — sütun eşleştirme'), fields: WDL.importer.FIELDS.orders, check: WDL.simViews.api.checkOrders, onDone: function (r, name) { WDL.simViews.loadOrderRows(r, name); render(); } });
      if (k === 'paste-dlPasteOrd') WDL.importer.open({ title: __('Yapıştırılan sipariş satırları'), fields: WDL.importer.FIELDS.orders, check: WDL.simViews.api.checkOrders, onDone: function (r) { appendOrders(r); } }).loadRows(pasteRows('dlPasteOrd'), __('yapıştırılan'));
    } catch (err) { msg = __('Hata: {0}', [err.message]); render(); }
  }

  function importSkuRows(rows) {
    var r = ST.importSkus(store.stock.plan, rows);
    store.execStock(r.cmd);
    msg = __('{0} SKU kaydedildi{1}.', [r.cmd.patches.length, r.rejected.length ? __(', {0} satır reddedildi ({1})', [r.rejected.length, r.rejected.slice(0, 2).map(function (x) { return __('satır {0}: {1}', [x.row, x.reason]); }).join('; ')]) : '']);
    render();
  }

  function appendOrders(rows) {
    var S = WDL.simViews.state, r = OR.fromCsv(rows, {});
    if (!S.orderSet) S.orderSet = OR.createSet({ name: __('Elle girilen siparişler'), lineageId: store.plan.lineageId });
    r.set.lines.forEach(function (l) { S.orderSet.lines.push(l); });
    WDL.simViews.setOrderSet(S.orderSet, __('{0} satır eklendi{1}.', [r.set.lines.length, r.rejected.length ? __(', {0} reddedildi', [r.rejected.length]) : '']));
    msg = __('{0} satır eklendi.', [r.set.lines.length]) + (r.rejected.length ? ' ' + WDL.importer.rejectedText(r.rejected) : ''); render();
  }

  function onInput(e) { if (e.target.id === 'dlQ') { q = e.target.value; var pos = e.target.selectionStart; render(); var n = document.getElementById('dlQ'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } } }

  WDL.dataLab = { render: render, onClick: onClick, onInput: onInput, importSkuRows: importSkuRows };
})(globalThis.WDL = globalThis.WDL || {});
