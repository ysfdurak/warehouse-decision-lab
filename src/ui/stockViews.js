/*
 * WDL — Kapasite ve Stok ekranları (Adres Yönetimi alt sekmeleri) — Aşama 3
 */
(function (WDL) {
  'use strict';
  var C = WDL.capacity, ST = WDL.stock, A = WDL.addressing, M = WDL.model, H = WDL.history, U = WDL.util;
  var store = WDL.store;

  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function v(x) { return x === null || x === undefined ? '' : x; }
  var STATE = { empty: __('fiziksel boş'), zero: __('sıfır stok (adres dolu)'), stocked: __('stoklu'), full: __('dolu'), over: __('kapasite aşımı'), invalid: __('geçersiz adres (rafı yok)') };

  var stockSearch = '', msg = '', formKeep = null;

  // ---------------- Kapasite ----------------
  function capRow(key, label, entry, inherited, locked, note) {
    var dis = locked ? ' disabled' : '';
    function inp(f, ph) { return '<input type="number" step="any" min="0" data-cf="' + f + '" value="' + esc(v(entry[f])) + '" placeholder="' + esc(ph === null || ph === undefined ? __('sınırsız') : ph) + '"' + dis + '>'; }
    return '<tr data-capkey="' + key + '"><td><b>' + label + '</b>' + (note ? '<br><small>' + note + '</small>' : '') + '</td><td>' + inp('carriers', inherited.carriers) + '</td><td>' + inp('maxWeightKg', inherited.maxWeightKg) + '</td><td>' + inp('maxHeightM', inherited.maxHeightM === null ? __('kat yüksekliği') : inherited.maxHeightM) + '</td><td><button class="btn" data-capsave="' + key + '"' + dis + '>' + __('Kaydet') + '</button></td></tr>';
  }

  function renderCapacity(el, tabs) {
    var p = store.plan, cap = p.capacity || C.defaults(), locked = store.isLocked(), t = C.totals(p);
    var d = cap.default || {};
    var h = '<div class="page"><h1>' + __('Adres Yönetimi') + '</h1>' + tabs + '<p class="lead">' + __('Fiziksel kapasite raf yapısından gelir; {0}adres kapasitesi{1} bir adrese konabilecek taşıyıcı (palet/kutu) sayısı ve sınırlarıdır. Boş bırakılan alan bir üst seviyeden devralınır: {2}depo → raf tipi → raf katı → adres{3}', ['<b>', '</b>', '<b>', '</b>']) + '.</p>' + (locked ? ('<div class="info warn" style="margin-bottom:12px">' + __('Onaylı plan kilitli: kapasite ayarları değiştirilemez.') + '</div>') : '') + '<div class="kpi"><div><b>' + t.physicalSlots + '</b><span>' + __('fiziksel yuva (raf yapısı)') + '</span></div><div><b>' + t.addresses + '</b><span>' + __('aktif adres') + '</span></div><div><b>' + t.addressCapacity + '</b><span>' + __('adres kapasitesi (taşıyıcı)') + '</span></div></div><table class="simple captable"><tr><th>' + __('Seviye') + '</th><th>' + __('Taşıyıcı adedi') + '</th><th>' + __('Azami ağırlık (kg)') + '</th><th>' + __('Azami yükseklik (m)') + '</th><th></th></tr>';
    h += capRow('default', __('Depo varsayılanı'), d, { carriers: 1, maxWeightKg: null, maxHeightM: null }, locked, __('Standart palet adresi: 1 palet'));
    Object.keys(M.RACK_TYPES).forEach(function (rt) {
      h += capRow('rackTypes:' + rt, __('Raf tipi: {0}', [M.RACK_TYPES[rt].label]), (cap.rackTypes || {})[rt] || {}, { carriers: v(d.carriers) || 1, maxWeightKg: d.maxWeightKg, maxHeightM: d.maxHeightM }, locked, __('boş = depodan'));
    });
    C.levelRows(p).forEach(function (row) {
      var up = Object.assign({}, d, (cap.rackTypes || {})[row.rackType] || {});
      h += capRow('levels:' + row.key, __('{0} · raf katı {1}', [M.RACK_TYPES[row.rackType].label, String(row.level).padStart(2, '0')]), (cap.levels || {})[row.key] || {}, { carriers: v(up.carriers) || 1, maxWeightKg: up.maxWeightKg, maxHeightM: up.maxHeightM }, locked, __('{0} adres · boş = raf tipinden', [row.count]));
    });
    h += '</table>';
    if (!C.levelRows(p).length) h += ('<p class="hint">' + __('Raf katı satırları adres oluşturulduktan sonra görünür.') + '</p>');
    // Adres istisnaları
    var over = Object.values(p.addresses).filter(function (a) { return a.capacity; }).sort(function (a, b) { return a.code.localeCompare(b.code); });
    h += '<h3 style="margin-top:20px">' + __('Adres bazında istisna') + '</h3><div class="card"><div class="form" style="grid-template-columns:2fr 1fr 1fr 1fr"><div class="field"><label>' + __('Adres kodları (virgülle) veya önek* (ör. 001-A01-001*)') + '</label><input type="text" id="capCodes"' + (locked ? ' disabled' : '') + '></div><div class="field"><label>' + __('Taşıyıcı') + '</label><input type="number" min="0" step="1" id="capC"' + (locked ? ' disabled' : '') + '></div><div class="field"><label>' + __('Azami kg') + '</label><input type="number" min="0" step="any" id="capW"' + (locked ? ' disabled' : '') + '></div><div class="field"><label>' + __('Azami m') + '</label><input type="number" min="0" step="any" id="capH"' + (locked ? ' disabled' : '') + '></div></div><div class="btnrow"><button class="btn primary" data-capaddr="set"' + (locked ? ' disabled' : '') + '>' + __('İstisnayı uygula') + '</button><button class="btn" data-capaddr="clear"' + (locked ? ' disabled' : '') + '>' + __('Bu adreslerden kaldır') + '</button></div>' + (msg ? '<div class="info" style="margin-top:8px">' + esc(msg) + '</div>' : '') + '</div>';
    if (over.length) h += '<table class="simple" style="margin-top:8px"><tr><th>' + __('Adres') + '</th><th>' + __('Taşıyıcı') + '</th><th>kg</th><th>m</th></tr>' + over.slice(0, 100).map(function (a) {
      return '<tr><td style="font-family:ui-monospace,monospace">' + esc(a.code) + '</td><td>' + v(a.capacity.carriers) + '</td><td>' + v(a.capacity.maxWeightKg) + '</td><td>' + v(a.capacity.maxHeightM) + '</td></tr>'; }).join('') + '</table>' + (over.length > 100 ? '<p class="hint">' + __('… {0} istisna daha', [over.length - 100]) + '</p>' : '');
    el.innerHTML = h + '</div>';
    msg = '';
  }

  function matchCodes(p, text) {
    var parts = String(text || '').split(/[,;\s]+/).map(function (x) { return x.trim(); }).filter(Boolean);
    var all = Object.values(p.addresses), ids = {};
    parts.forEach(function (pt) {
      if (pt.slice(-1) === '*') { var pre = pt.slice(0, -1); all.forEach(function (a) { if (a.code.indexOf(pre) === 0) ids[a.id] = 1; }); }
      else all.forEach(function (a) { if (a.code === pt) ids[a.id] = 1; });
    });
    return Object.keys(ids);
  }

  // ---------------- Stok ----------------
  function kpi(n, label) { return '<div><b>' + n + '</b><span>' + label + '</span></div>'; }

  function renderStock(el, tabs) {
    var p = store.plan, s = store.stock;
    var h = '<div class="page"><h1>' + __('Adres Yönetimi') + '</h1>' + tabs;
    if (!s) {
      h += '<p class="lead">' + __('Stok verisi fiziksel plandan bağımsız bir {0}stok setinde{1} tutulur ve adreslere adres kimliğiyle bağlanır. Onaylı planlarda da stok güncellenebilir.', ['<b>', '</b>']) + '</p><div class="cards"><div class="card"><h3>' + __('Stok seti yok') + '</h3><p>' + __('Bu plan soyu için açık stok seti bulunmuyor.') + '</p><div class="btnrow" style="flex-direction:column;align-items:stretch"><button class="btn primary" data-stk="new">' + __('Boş stok seti oluştur') + '</button><div class="field" style="margin-top:6px"><label>' + __('Sentetik stok doluluğu (%)') + '</label><input type="number" id="synFill" value="70" min="1" max="100"></div><button class="btn" data-stk="synthetic"' + (Object.keys(p.addresses).length ? '' : ' disabled') + '>' + __('Sentetik stok üret (test için)') + '</button><button class="btn" data-stk="sets">' + __('Kayıtlı stok setlerini aç…') + '</button><button class="btn" data-stk="importjson">' + __('Stok yedeği (JSON) yükle…') + '</button></div>' + (Object.keys(p.addresses).length ? '' : ('<p class="hint">' + __('Sentetik stok için önce adres oluşturun.') + '</p>')) + '</div></div></div>';
      el.innerHTML = h; return;
    }
    var set = s.plan, occ = store.occupancy, c = occ.counts;
    var carriers = Object.values(set.carriers);
    var totalQty = carriers.reduce(function (t, x) { return t + ST.qtyOf(x); }, 0);
    var stockIssues = store.issues.filter(function (i) { return i.layer === 'stock'; });
    var se = stockIssues.filter(function (i) { return i.severity === 'error'; }).length, sw = stockIssues.length - se;
    var pct = c.capacity ? Math.round(100 * c.carriersPlaced / c.capacity) : 0;
    h += '<p class="lead">' + __('Stok seti:') + ' <b>' + esc(set.name) + '</b> ' + __('· {0} taşıyıcı · {1} SKU tanımı{2}', [carriers.length, Object.keys(set.skus).length, set.lineageId && set.lineageId !== p.lineageId ? (' · <span style="color:var(--warn)">' + __('bu set başka bir plan soyuna ait') + '</span>') : '']) + '</p><div class="btnrow" style="margin-bottom:12px"><button class="btn" data-stk="undo"' + (H.canUndo(s) ? '' : ' disabled') + '>' + __('↶ Stok geri al') + '</button><button class="btn" data-stk="redo"' + (H.canRedo(s) ? '' : ' disabled') + '>' + __('↷ Stok yinele') + '</button><button class="btn" data-stk="importcsv">' + __('CSV içe aktar…') + '</button><button class="btn" data-stk="exportcsv">' + __('CSV dışa aktar') + '</button><button class="btn" data-stk="exportjson">' + __('Stok yedeği (JSON)') + '</button><button class="btn" data-stk="relink">' + __('Kodla yeniden eşleştir') + '</button><button class="btn" data-stk="sets">' + __('Diğer setler…') + '</button><button class="btn" data-stk="close">' + __('Seti kapat') + '</button><button class="btn danger" data-stk="delete">' + __('Seti sil') + '</button></div><div class="kpi">' + kpi(U.pctText(pct / 100), __('doluluk (taşıyıcı / kapasite)')) + (c.invalid ? kpi('<span style="color:var(--danger)">' + c.invalid + '</span>', __('geçersiz adres (rafı yok); {0} taşıyıcı', [c.carriersInvalid])) : '') + kpi(c.empty, __('fiziksel boş adres')) + kpi(c.zero, __('sıfır stok — adres dolu')) + kpi(c.stocked + c.full, __('stoklu adres')) + kpi('<span style="color:' + (c.over ? 'var(--danger)' : 'inherit') + '">' + c.over + '</span>', __('kapasite aşımı')) + kpi(totalQty.toLocaleString('tr-TR'), __('toplam miktar')) + kpi('<span style="color:' + (se ? 'var(--danger)' : 'inherit') + '">' + se + '</span> / ' + sw, __('stok hatası / uyarısı')) + '</div><div class="info" style="margin-bottom:12px">' + __('{0}Sıfır stok ≠ boş adres:{1} taşıyıcısı olup miktarı 0 olan adres fiziksel olarak doludur ve kapasiteden düşer. Depo Yerleşimi\'nde {2}Doluluk{3} düğmesiyle raflar doluluğa göre renklenir. Stok sorunları Doğrulama sekmesinde "Stok" etiketiyle görünür ve plan onayını engellemez.', ['<b>', '</b>', '<b>', '</b>']) + '</div>';
    // Ayarlar + taşıyıcı formu (hata sonrası girilen değerler korunur)
    var fk = formKeep || {}; formKeep = null;
    h += '<div class="cards"><div class="card"><h3>' + __('Taşıyıcı ekle / güncelle') + '</h3><div class="form"><div class="field"><label>' + __('Palet / taşıyıcı kimliği *') + '</label><input type="text" id="cId" value="' + esc(fk.id) + '"></div><div class="field"><label>' + __('Tip') + '</label><select id="cType"><option value="pallet">' + __('Palet') + '</option><option value="box"' + (fk.type === 'box' ? ' selected' : '') + '>' + __('Kutu (minirack)') + '</option></select></div><div class="field full"><label>' + __('Adres kodu (boş = adressiz)') + '</label><input type="text" id="cAddr" placeholder="001-A01-001-01" value="' + esc(fk.addressCode) + '"></div><div class="field"><label>SKU</label><input type="text" id="cSku" value="' + esc(fk.sku) + '"></div><div class="field"><label>' + __('Miktar') + '</label><input type="number" min="0" step="any" id="cQty" value="' + esc(fk.qty === undefined ? 0 : fk.qty) + '"></div><div class="field"><label>' + __('Ağırlık (kg)') + '</label><input type="number" min="0" step="any" id="cW" value="' + esc(fk.weightKg) + '"></div><div class="field"><label>' + __('Yükseklik (m)') + '</label><input type="number" min="0" step="any" id="cH" value="' + esc(fk.heightM) + '"></div></div><div class="btnrow"><button class="btn primary" data-stk="add">' + __('Yeni ekle') + '</button><button class="btn" data-stk="update">' + __('Var olanı güncelle') + '</button><button class="btn" data-stk="move">' + __('Yalnız adresini değiştir') + '</button></div>' + (msg ? '<div class="info' + (/^Hata/.test(msg) ? ' warn' : '') + '" style="margin-top:8px">' + esc(msg) + '</div>' : '') + '</div><div class="card"><h3>' + __('Stok kuralları') + '</h3><label class="check"><input type="checkbox" data-stk="multisku"' + (set.settings.multiSkuPerCarrier ? ' checked' : '') + '> ' + __('Bir palette birden fazla SKU olabilir') + '</label><p class="hint" style="font-size:12px;color:var(--muted)">' + __('Palet kimliği zorunlu ve benzersiz. Kapasite ayarları "Kapasite" sekmesinde. Minirack taşıyıcı tipi şimdilik "kutu" olarak kabul edildi (kesinleşmedi).') + '</p></div></div>';
    // Koridor kodu bazında doluluk
    var byA = {};
    Object.values(p.addresses).forEach(function (a) {
      if (a.status === 'inactive') return;
      var k = a.aisleCode, o = occ.byAddress[a.id], x = byA[k] = byA[k] || { n: 0, cap: 0, placed: 0, empty: 0, over: 0 };
      x.n++; x.cap += C.effective(p, a).carriers; if (o) { x.placed += o.carriers.length; if (o.state === 'over') x.over++; } else x.empty++;
    });
    var ks = Object.keys(byA).sort(function (a, b) { return a.localeCompare(b, 'tr', { numeric: true }); });
    if (ks.length) h += '<h3 style="margin-top:20px">' + __('Koridor kodlarına göre doluluk') + '</h3><table class="simple"><tr><th>' + __('Koridor') + '</th><th>' + __('Adres') + '</th><th>' + __('Boş') + '</th><th>' + __('Taşıyıcı / kapasite') + '</th><th>' + __('Doluluk') + '</th><th>' + __('Aşım') + '</th></tr>' + ks.map(function (k) {
      var x = byA[k], r = x.cap ? Math.round(100 * x.placed / x.cap) : 0;
      return '<tr><td>' + esc(k) + '</td><td>' + x.n + '</td><td>' + x.empty + '</td><td>' + x.placed + ' / ' + x.cap + '</td><td><div style="background:#eef2f6;border-radius:4px;width:120px;height:10px;display:inline-block;vertical-align:middle"><div style="background:#1f5fa8;height:10px;border-radius:4px;width:' + Math.min(100, r) + '%"></div></div> ' + U.pctText(r / 100) + '</td><td style="color:' + (x.over ? 'var(--danger)' : 'inherit') + '">' + x.over + '</td></tr>'; }).join('') + '</table>';
    // Taşıyıcı listesi
    var q = stockSearch.trim().toUpperCase();
    var stateOf = {};
    Object.values(occ.byAddress).forEach(function (o) { o.carriers.forEach(function (cc) { stateOf[cc.id] = o.state; }); });
    var unknownIds = {}; occ.unknown.forEach(function (cc) { unknownIds[cc.id] = 1; });
    var rows = carriers.filter(function (x) {
      if (!q) return true;
      return x.id.toUpperCase().indexOf(q) >= 0 || String(x.addressCode || '').toUpperCase().indexOf(q) >= 0 || (x.lines || []).some(function (l) { return l.sku.toUpperCase().indexOf(q) >= 0; });
    }).sort(function (a, b) { return String(a.addressCode || '').localeCompare(String(b.addressCode || ''), 'tr', { numeric: true }); });
    h += '<h3 style="margin-top:20px">' + __('Taşıyıcılar') + '</h3><div class="field" style="max-width:360px"><input type="search" id="stkSearch" placeholder="' + __a('Kimlik, SKU veya adresle ara') + '" value="' + esc(stockSearch) + '"></div>' + (rows.length ? '<table class="simple" style="margin-top:8px"><tr><th>' + __('Kimlik') + '</th><th>' + __('Tip') + '</th><th>' + __('Adres') + '</th><th>' + __('Adres durumu') + '</th><th>' + __('SKU × miktar') + '</th><th>kg</th><th></th></tr>' + rows.slice(0, 200).map(function (x) {
        var a = ST.resolve(p, x), st = unknownIds[x.id] ? ('<span style="color:var(--danger)">' + __('adres yok') + '</span>') : !x.addressId && !x.addressCode ? __('adressiz') : STATE[stateOf[x.id]] || '';
        if (stateOf[x.id] === 'over') st = '<span style="color:var(--danger)">' + st + '</span>'; if (stateOf[x.id] === 'zero') st = '<span style="color:var(--warn)">' + st + '</span>';
        return '<tr' + (a && a.rackId ? ' data-stkrack="' + a.rackId + '" style="cursor:pointer"' : '') + '><td style="font-family:ui-monospace,monospace">' + esc(x.id) + '</td><td>' + (x.type === 'box' ? __('Kutu') : __('Palet')) + '</td><td style="font-family:ui-monospace,monospace">' + esc(a ? a.code : x.addressCode || '—') + '</td><td>' + st + '</td><td>' + (x.lines || []).map(function (l) { return esc(l.sku) + ' × ' + l.qty; }).join('<br>') + '</td><td>' + v(x.weightKg) + '</td><td><button class="btn" data-stkedit="' + esc(x.id) + '">' + __('Düzenle') + '</button> <button class="btn danger" data-stkdel="' + esc(x.id) + '">' + __('Sil') + '</button></td></tr>';
      }).join('') + '</table>' + (rows.length > 200 ? '<p class="hint">' + __('İlk 200 / {0} gösteriliyor.', [rows.length]) + '</p>' : '') : ('<div class="empty">' + __('Taşıyıcı yok.') + '</div>'));
    el.innerHTML = h + '</div>';
    msg = '';
    var si = el.querySelector('#stkSearch');
    if (si) si.addEventListener('input', function () { stockSearch = si.value; var pos = si.selectionStart; renderStock(el, tabs); var n = el.querySelector('#stkSearch'); n.focus(); n.setSelectionRange(pos, pos); });
  }

  function render(tab, el, tabs) {
    if (tab === 'capacity') renderCapacity(el, tabs); else renderStock(el, tabs);
  }
  function rerender() { WDL.views.renderAddress(document.getElementById('view-module')); }

  function readCarrierForm() {
    function g(id) { var e = document.getElementById(id); return e ? e.value : ''; }
    return { id: g('cId'), type: g('cType'), addressCode: g('cAddr').trim(), lines: g('cSku').trim() ? [{ sku: g('cSku'), qty: g('cQty') === '' ? 0 : Number(g('cQty')) }] : [], weightKg: g('cW'), heightM: g('cH') };
  }

  function newSet(set) {
    store.loadStock(set, H.createHistory());
    return store.saveStockNow();
  }

  function onClick(e, tab) {
    var p = store.plan;
    var save = e.target.closest('[data-capsave]');
    if (save) {
      var key = save.getAttribute('data-capsave'), tr = save.closest('tr'), entry = {};
      tr.querySelectorAll('[data-cf]').forEach(function (i) { entry[i.getAttribute('data-cf')] = i.value; });
      var errs = C.check(entry);
      if (errs.length) { msg = __('Hata: {0}', [errs.join(' ')]); rerender(); return; }
      var path = key === 'default' ? ['default'] : [key.split(':')[0], key.split(':').slice(1).join(':')];
      store.exec(C.setLevelCommand(p, path, entry, 'Kapasite: ' + tr.querySelector('b').textContent));
      return;
    }
    var ca = e.target.closest('[data-capaddr]');
    if (ca) {
      var ids = matchCodes(p, document.getElementById('capCodes').value);
      if (!ids.length) { msg = __('Eşleşen adres yok.'); rerender(); return; }
      var en = ca.getAttribute('data-capaddr') === 'clear' ? {} : { carriers: document.getElementById('capC').value, maxWeightKg: document.getElementById('capW').value, maxHeightM: document.getElementById('capH').value };
      var er = C.check(en);
      if (er.length) { msg = __('Hata: {0}', [er.join(' ')]); rerender(); return; }
      if (ca.getAttribute('data-capaddr') === 'set' && !Object.keys(C.clean(en)).length) { msg = __('En az bir alan girin.'); rerender(); return; }
      var cmd = C.setAddressCommand(p, ids, en);
      msg = cmd.patches.length ? cmd.label + '.' : __('Değişiklik yok.');
      if (!store.exec(cmd)) rerender();
      return;
    }
    var tr2 = e.target.closest('tr[data-stkrack]');
    var del = e.target.closest('[data-stkdel]'), edt = e.target.closest('[data-stkedit]');
    if (del) { store.execStock(ST.deleteCarriers(store.stock.plan, [del.getAttribute('data-stkdel')])); store.emit('toast', { text: __('Taşıyıcı silindi.') }); return; }
    if (edt) {
      var c = store.stock.plan.carriers[edt.getAttribute('data-stkedit')], a = ST.resolve(p, c);
      var setv = function (id, val) { document.getElementById(id).value = val === null || val === undefined ? '' : val; };
      setv('cId', c.id); setv('cType', c.type); setv('cAddr', a ? a.code : c.addressCode); setv('cSku', c.lines[0] ? c.lines[0].sku : ''); setv('cQty', c.lines[0] ? c.lines[0].qty : 0); setv('cW', c.weightKg); setv('cH', c.heightM);
      document.getElementById('cId').scrollIntoView({ block: 'center' });
      return;
    }
    if (tr2 && !e.target.closest('button')) { WDL.ui.showView('layout'); store.setSelection([tr2.getAttribute('data-stkrack')]); WDL.panels.zoomToIds([tr2.getAttribute('data-stkrack')]); return; }
    var b = e.target.closest('[data-stk]'); if (!b || b.disabled) return;
    var k = b.getAttribute('data-stk'), s = store.stock;
    try {
      switch (k) {
        case 'new': newSet(ST.createSet({ name: __('Stok seti {0}', [new Date().toLocaleDateString('tr-TR')]), lineageId: p.lineageId })); break;
        case 'synthetic':
          var fill = Math.max(1, Math.min(100, Number(document.getElementById('synFill').value) || 70)) / 100;
          newSet(ST.synthetic(p, { fill: fill, name: __('Sentetik stok %{0}', [Math.round(fill * 100)]), seed: Date.now() % 100000 }));
          store.emit('toast', { text: __('Sentetik stok üretildi (gerçek veri içermez).') });
          break;
        case 'sets': setsDialog(); break;
        case 'importjson': WDL.ui.importStockJson(); break;
        case 'undo': store.undoStock(); break;
        case 'redo': store.redoStock(); break;
        case 'importcsv': importDialog(); break;
        case 'exportcsv': WDL.ui.downloadText(ST.exportCsv(s.plan, p), 'wdl-stok-' + OrtakZaman.yerelGun() + '.csv', 'text/csv'); break;
        case 'exportjson': WDL.ui.downloadText(JSON.stringify({ format: 'wdl-stock-bundle', schemaVersion: 1, exportedAt: new Date().toISOString(), set: s.plan, history: s.history }, null, 1), 'wdl-stok-seti-' + OrtakZaman.yerelGun() + '.json', 'application/json'); break;
        case 'relink': var sc = ST.syncCodesCommand(s.plan, p); store.execStock(sc); store.emit('toast', { text: __('{0} taşıyıcının adres bağlantısı güncellendi.', [sc.patches.length]) }); break;
        case 'close': store.saveStockNow().then(function () { WDL.db.setSetting('stock:' + p.lineageId, null); store.loadStock(null); }); break;
        case 'delete':
          if (!b.getAttribute('data-confirm')) { b.setAttribute('data-confirm', '1'); b.textContent = __('Emin misiniz? Seti sil'); return; }
          var sid = s.plan.id; WDL.db.deleteStock(sid).then(function () { WDL.db.setSetting('stock:' + p.lineageId, null); store.loadStock(null); store.emit('toast', { text: __('Stok seti silindi.') }); });
          break;
        case 'multisku': store.execStock(ST.settingsCommand(s.plan, { multiSkuPerCarrier: b.checked })); break;
        case 'add': store.execStock(ST.upsertCarrier(s.plan, p, readCarrierForm(), true)); msg = __('Taşıyıcı eklendi.'); rerender(); break;
        case 'update':
          var f = readCarrierForm();
          if (!s.plan.carriers[String(f.id).trim()]) throw new Error(__('Bu kimlikte taşıyıcı yok; "Yeni ekle"yi kullanın.'));
          store.execStock(ST.upsertCarrier(s.plan, p, f, false)); msg = __('Taşıyıcı güncellendi.'); rerender(); break;
        case 'move': var fm = readCarrierForm(); store.execStock(ST.moveCarrier(s.plan, p, String(fm.id).trim(), fm.addressCode)); msg = __('Taşıyıcı taşındı.'); rerender(); break;
      }
    } catch (err) {
      msg = __('Hata: {0}', [err.message]);
      var f2 = readCarrierForm(); formKeep = { id: f2.id, type: f2.type, addressCode: f2.addressCode, sku: f2.lines[0] ? f2.lines[0].sku : document.getElementById('cSku') && document.getElementById('cSku').value, qty: document.getElementById('cQty') && document.getElementById('cQty').value, weightKg: f2.weightKg, heightM: f2.heightM };
      rerender();
    }
  }

  // ---------------- Diyaloglar ----------------
  function importDialog() {
    var D = WDL.dialogs, rows = null, imp = null, silinecek = [], onaylandi = false;
    var html = '<header><h2>' + __('Stok CSV içe aktar') + '</h2><button class="btn" data-close>✕</button></header><div class="body"><div><div class="field"><label>' + __('Dosya (CSV veya Excel) — sütunlar sihirbazda eşleştirilir') + '</label><button class="btn" id="siPick" type="button">' + __('Dosya seç ve sütunları eşleştir…') + '</button> <span id="siName" class="hint"></span></div><div class="info" style="margin:8px 0">' + __('Aynı palet_id birden çok satırda olabilir (palette birden çok SKU). Adres, koda göre bu plandaki adresle eşleştirilir. palet_id boş satırlar reddedilir.') + '</div><div class="field"><label>' + __('Yöntem') + '</label><select id="siMode"><option value="merge">' + __('Birleştir — kimliğe göre ekle/güncelle') + '</option><option value="replace">' + __('Değiştir — setteki tüm taşıyıcıların yerine geçer') + '</option></select></div></div><div class="preview" style="padding:10px"><div id="siOut"><div class="empty">' + __('Dosya seçin.') + '</div></div></div></div><footer><span class="msg" id="siMsg"></span><button class="btn" data-close>' + __('Vazgeç') + '</button><button class="btn primary" id="siOk" disabled>' + __('İçe aktar') + '</button></footer>';
    D.open(html, function (root) {
      function list(a) { return a.slice(0, 4).map(function (x) { return esc(typeof x === 'string' ? x : __('satır {0}: {1}', [x.row, x.reason])); }).join(' · ') + (a.length > 4 ? ' …' : ''); }
      function update() {
        if (!rows) return;
        imp = ST.planImport(store.stock.plan, store.plan, rows);
        var n = Object.keys(imp.carriers).length;
        root.querySelector('#siOut').innerHTML = '<table class="simple"><tr><td>' + __('Veri satırı') + '</td><td><b>' + imp.total + '</b></td></tr><tr><td style="color:var(--ok)">' + __('Taşıyıcı') + '</td><td><b>' + n + '</b>' + (imp.existing ? ' ' + __('({0} tanesi sette var, güncellenecek)', [imp.existing]) : '') + '</td></tr><tr><td style="color:var(--danger)">' + __('Reddedilen satır') + '</td><td>' + imp.rejected.length + ' ' + list(imp.rejected) + '</td></tr>' + (imp.unusual.length ? '<tr id="siUnusual"><td style="color:var(--warn)">' + __('Olağan dışı miktar (1.000.000 üstü, aktarılır)') + '</td><td>' + imp.unusual.length + ' ' + list(imp.unusual.map(function (x) { return __('satır {0}: {1}', [x.row, WDL.importer.qtyText(x.qty)]); })) + '</td></tr>' : '') + '<tr><td style="color:var(--danger)">' + __('Çelişkili adres (aynı palet iki adreste)') + '</td><td>' + imp.conflicts.length + ' ' + list(imp.conflicts) + '</td></tr><tr><td style="color:var(--warn)">' + __('Bu planda olmayan adres') + '</td><td>' + imp.unknownAddress.length + ' ' + list(imp.unknownAddress) + '</td></tr><tr><td style="color:var(--warn)">' + __('Tek SKU kuralına aykırı') + '</td><td>' + imp.multiSku.length + ' ' + list(imp.multiSku) + '</td></tr></table><p class="hint">' + __('Uyarılı kayıtlar içe alınır ve Doğrulama\'da işaretlenir; reddedilen satırlar alınmaz.') + '</p>';
        // "Değiştir" dosyada olmayan taşıyıcıyı siler: bozuk satırı olan dosyayla yapılmaz, silinecekler önce gösterilir (29 Aralık 2026)
        silinecek = root.querySelector('#siMode').value === 'replace' ? Object.keys(store.stock.plan.carriers).filter(function (id) { return !imp.carriers[id]; }) : [];
        onaylandi = false;
        var engel = silinecek.length && rows.eksikOlabilir;
        root.querySelector('#siOk').disabled = !n || !!engel;
        root.querySelector('#siMsg').textContent = engel ? __('Dosyada sorunlu satır var: "Değiştir" yapılamaz, listede görünmeyen taşıyıcılar silinirdi. Dosyayı düzeltin ya da "Birleştir"i seçin.')
          : n ? __('Tek adımda geri alınabilir (Stok geri al).') : '';
      }
      root.querySelector('#siPick').addEventListener('click', function () {
        WDL.importer.open({ title: __('Stok verisi — sütun eşleştirme'), fields: WDL.importer.FIELDS.stock, warn: function (r) { return WDL.importer.askText(ST.planImport(store.stock.plan, store.plan, r).ask); }, onDone: function (r, name) { rows = r; root.querySelector('#siName').textContent = name; update(); } });
      });
      root.querySelector('#siMode').addEventListener('change', update);
      root.querySelector('#siOk').addEventListener('click', function () {
        if (silinecek.length && !onaylandi) {
          onaylandi = true;
          root.querySelector('#siMsg').textContent = __('Dosyada olmayan {0} taşıyıcı silinecek: {1}. Doğruysa "İçe aktar"a yeniden basın.', [silinecek.length, silinecek.slice(0, 20).join(', ') + (silinecek.length > 20 ? ' …' : '')]);
          return;
        }
        var cmd = ST.importCommand(store.stock.plan, imp, root.querySelector('#siMode').value);
        store.execStock(cmd); D.close(); store.emit('toast', { text: cmd.label });
      });
    });
  }

  function setsDialog() {
    var D = WDL.dialogs;
    WDL.db.listStock().then(function (list) {
      var lin = store.plan.lineageId, cur = store.stock && store.stock.plan.id;
      var html = '<header><h2>' + __('Stok setleri') + '</h2><button class="btn" data-close>✕</button></header><div class="body single"><div class="info">' + __('Stok setleri plandan bağımsız saklanır. Aynı plan soyundaki (taslak/onaylı sürümler) planlarla doğrudan kullanılabilir; başka bir plana ait set açılırsa "Kodla yeniden eşleştir" gerekir.') + '</div>' + (list.length ? '<table class="planlist"><tr><th>' + __('Set') + '</th><th>' + __('Taşıyıcı') + '</th><th>' + __('Son kayıt') + '</th><th></th></tr>' + list.map(function (r) {
          return '<tr><td><b>' + esc(r.name) + '</b>' + (r.id === cur ? (' <span class="badge">' + __('açık') + '</span>') : '') + (r.lineageId === lin ? '' : (' <span class="badge">' + __('başka plan') + '</span>')) + '</td><td>' + r.carriers + '</td><td>' + new Date(r.updatedAt).toLocaleString('tr-TR') + '</td><td><button class="btn" data-sopen="' + r.id + '">' + __('Aç') + '</button></td></tr>'; }).join('') + '</table>' : ('<div class="empty">' + __('Kayıtlı stok seti yok.') + '</div>')) + '</div><footer><button class="btn" data-close>' + __('Kapat') + '</button></footer>';
      D.open(html, function (root) {
        root.addEventListener('click', function (e) {
          var o = e.target.closest('[data-sopen]'); if (!o) return;
          WDL.db.loadStock(o.getAttribute('data-sopen')).then(function (rec) {
            D.close(); store.loadStock(ST.checkSet(rec.set), rec.history && rec.history.nodes ? rec.history : H.createHistory(), rec.updatedAt);
            WDL.db.setSetting('stock:' + store.plan.lineageId, rec.set.id);
          });
        });
      });
    });
  }

  WDL.stockViews = { render: render, onClick: onClick, importDialog: importDialog, setsDialog: setsDialog };
})(globalThis.WDL = globalThis.WDL || {});
