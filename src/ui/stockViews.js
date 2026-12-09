/*
 * WDL — Kapasite ve Stok ekranları (Adres Yönetimi alt sekmeleri) — Aşama 3
 */
(function (WDL) {
  'use strict';
  var C = WDL.capacity, ST = WDL.stock, A = WDL.addressing, M = WDL.model, H = WDL.history, U = WDL.util;
  var store = WDL.store;

  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function v(x) { return x === null || x === undefined ? '' : x; }
  var STATE = { empty: 'fiziksel boş', zero: 'sıfır stok (adres dolu)', stocked: 'stoklu', full: 'dolu', over: 'kapasite aşımı' };

  var stockSearch = '', msg = '', formKeep = null;

  // ---------------- Kapasite ----------------
  function capRow(key, label, entry, inherited, locked, note) {
    var dis = locked ? ' disabled' : '';
    function inp(f, ph) { return '<input type="number" step="any" min="0" data-cf="' + f + '" value="' + esc(v(entry[f])) + '" placeholder="' + esc(ph === null || ph === undefined ? 'sınırsız' : ph) + '"' + dis + '>'; }
    return '<tr data-capkey="' + key + '"><td><b>' + label + '</b>' + (note ? '<br><small>' + note + '</small>' : '') + '</td><td>' + inp('carriers', inherited.carriers) + '</td><td>' + inp('maxWeightKg', inherited.maxWeightKg) + '</td><td>' + inp('maxHeightM', inherited.maxHeightM === null ? 'kat yüksekliği' : inherited.maxHeightM) + '</td>' +
      '<td><button class="btn" data-capsave="' + key + '"' + dis + '>Kaydet</button></td></tr>';
  }

  function renderCapacity(el, tabs) {
    var p = store.plan, cap = p.capacity || C.defaults(), locked = store.isLocked(), t = C.totals(p);
    var d = cap.default || {};
    var h = '<div class="page"><h1>Adres Yönetimi</h1>' + tabs +
      '<p class="lead">Fiziksel kapasite raf yapısından gelir; <b>adres kapasitesi</b> bir adrese konabilecek taşıyıcı (palet/kutu) sayısı ve sınırlarıdır. Boş bırakılan alan bir üst seviyeden devralınır: <b>depo → raf tipi → raf katı → adres</b>.</p>' +
      (locked ? '<div class="info warn" style="margin-bottom:12px">Onaylı plan kilitli: kapasite ayarları değiştirilemez.</div>' : '') +
      '<div class="kpi"><div><b>' + t.physicalSlots + '</b><span>fiziksel yuva (raf yapısı)</span></div><div><b>' + t.addresses + '</b><span>aktif adres</span></div><div><b>' + t.addressCapacity + '</b><span>adres kapasitesi (taşıyıcı)</span></div></div>' +
      '<table class="simple captable"><tr><th>Seviye</th><th>Taşıyıcı adedi</th><th>Azami ağırlık (kg)</th><th>Azami yükseklik (m)</th><th></th></tr>';
    h += capRow('default', 'Depo varsayılanı', d, { carriers: 1, maxWeightKg: null, maxHeightM: null }, locked, 'Standart palet adresi: 1 palet');
    Object.keys(M.RACK_TYPES).forEach(function (rt) {
      h += capRow('rackTypes:' + rt, 'Raf tipi: ' + M.RACK_TYPES[rt].label, (cap.rackTypes || {})[rt] || {}, { carriers: v(d.carriers) || 1, maxWeightKg: d.maxWeightKg, maxHeightM: d.maxHeightM }, locked, 'boş = depodan');
    });
    C.levelRows(p).forEach(function (row) {
      var up = Object.assign({}, d, (cap.rackTypes || {})[row.rackType] || {});
      h += capRow('levels:' + row.key, M.RACK_TYPES[row.rackType].label + ' · raf katı ' + String(row.level).padStart(2, '0'), (cap.levels || {})[row.key] || {}, { carriers: v(up.carriers) || 1, maxWeightKg: up.maxWeightKg, maxHeightM: up.maxHeightM }, locked, row.count + ' adres · boş = raf tipinden');
    });
    h += '</table>';
    if (!C.levelRows(p).length) h += '<p class="hint">Raf katı satırları adres oluşturulduktan sonra görünür.</p>';
    // Adres istisnaları
    var over = Object.values(p.addresses).filter(function (a) { return a.capacity; }).sort(function (a, b) { return a.code.localeCompare(b.code); });
    h += '<h3 style="margin-top:20px">Adres bazında istisna</h3><div class="card"><div class="form" style="grid-template-columns:2fr 1fr 1fr 1fr">' +
      '<div class="field"><label>Adres kodları (virgülle) veya önek* (ör. 001-A01-001*)</label><input type="text" id="capCodes"' + (locked ? ' disabled' : '') + '></div>' +
      '<div class="field"><label>Taşıyıcı</label><input type="number" min="0" step="1" id="capC"' + (locked ? ' disabled' : '') + '></div>' +
      '<div class="field"><label>Azami kg</label><input type="number" min="0" step="any" id="capW"' + (locked ? ' disabled' : '') + '></div>' +
      '<div class="field"><label>Azami m</label><input type="number" min="0" step="any" id="capH"' + (locked ? ' disabled' : '') + '></div></div>' +
      '<div class="btnrow"><button class="btn primary" data-capaddr="set"' + (locked ? ' disabled' : '') + '>İstisnayı uygula</button><button class="btn" data-capaddr="clear"' + (locked ? ' disabled' : '') + '>Bu adreslerden kaldır</button></div>' +
      (msg ? '<div class="info" style="margin-top:8px">' + esc(msg) + '</div>' : '') + '</div>';
    if (over.length) h += '<table class="simple" style="margin-top:8px"><tr><th>Adres</th><th>Taşıyıcı</th><th>kg</th><th>m</th></tr>' + over.slice(0, 100).map(function (a) {
      return '<tr><td style="font-family:ui-monospace,monospace">' + esc(a.code) + '</td><td>' + v(a.capacity.carriers) + '</td><td>' + v(a.capacity.maxWeightKg) + '</td><td>' + v(a.capacity.maxHeightM) + '</td></tr>'; }).join('') + '</table>' + (over.length > 100 ? '<p class="hint">… ' + (over.length - 100) + ' istisna daha</p>' : '');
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
    var h = '<div class="page"><h1>Adres Yönetimi</h1>' + tabs;
    if (!s) {
      h += '<p class="lead">Stok verisi fiziksel plandan bağımsız bir <b>stok setinde</b> tutulur ve adreslere adres kimliğiyle bağlanır. Onaylı planlarda da stok güncellenebilir.</p>' +
        '<div class="cards"><div class="card"><h3>Stok seti yok</h3><p>Bu plan soyu için açık stok seti bulunmuyor.</p><div class="btnrow" style="flex-direction:column;align-items:stretch">' +
        '<button class="btn primary" data-stk="new">Boş stok seti oluştur</button>' +
        '<div class="field" style="margin-top:6px"><label>Sentetik stok doluluğu (%)</label><input type="number" id="synFill" value="70" min="1" max="100"></div>' +
        '<button class="btn" data-stk="synthetic"' + (Object.keys(p.addresses).length ? '' : ' disabled') + '>Sentetik stok üret (test için)</button>' +
        '<button class="btn" data-stk="sets">Kayıtlı stok setlerini aç…</button><button class="btn" data-stk="importjson">Stok yedeği (JSON) yükle…</button></div>' +
        (Object.keys(p.addresses).length ? '' : '<p class="hint">Sentetik stok için önce adres oluşturun.</p>') + '</div></div></div>';
      el.innerHTML = h; return;
    }
    var set = s.plan, occ = store.occupancy, c = occ.counts;
    var carriers = Object.values(set.carriers);
    var totalQty = carriers.reduce(function (t, x) { return t + ST.qtyOf(x); }, 0);
    var stockIssues = store.issues.filter(function (i) { return i.layer === 'stock'; });
    var se = stockIssues.filter(function (i) { return i.severity === 'error'; }).length, sw = stockIssues.length - se;
    var pct = c.capacity ? Math.round(100 * c.carriersPlaced / c.capacity) : 0;
    h += '<p class="lead">Stok seti: <b>' + esc(set.name) + '</b> · ' + carriers.length + ' taşıyıcı · ' + Object.keys(set.skus).length + ' SKU tanımı' + (set.lineageId && set.lineageId !== p.lineageId ? ' · <span style="color:var(--warn)">bu set başka bir plan soyuna ait</span>' : '') + '</p>' +
      '<div class="btnrow" style="margin-bottom:12px">' +
      '<button class="btn" data-stk="undo"' + (H.canUndo(s) ? '' : ' disabled') + '>↶ Stok geri al</button><button class="btn" data-stk="redo"' + (H.canRedo(s) ? '' : ' disabled') + '>↷ Stok yinele</button>' +
      '<button class="btn" data-stk="importcsv">CSV içe aktar…</button><button class="btn" data-stk="exportcsv">CSV dışa aktar</button>' +
      '<button class="btn" data-stk="exportjson">Stok yedeği (JSON)</button><button class="btn" data-stk="relink">Kodla yeniden eşleştir</button>' +
      '<button class="btn" data-stk="sets">Diğer setler…</button><button class="btn" data-stk="close">Seti kapat</button><button class="btn danger" data-stk="delete">Seti sil</button></div>' +
      '<div class="kpi">' + kpi(pct + '%', 'doluluk (taşıyıcı / kapasite)') + kpi(c.empty, 'fiziksel boş adres') + kpi(c.zero, 'sıfır stok — adres dolu') + kpi(c.stocked + c.full, 'stoklu adres') +
      kpi('<span style="color:' + (c.over ? 'var(--danger)' : 'inherit') + '">' + c.over + '</span>', 'kapasite aşımı') + kpi(totalQty.toLocaleString('tr-TR'), 'toplam miktar') +
      kpi('<span style="color:' + (se ? 'var(--danger)' : 'inherit') + '">' + se + '</span> / ' + sw, 'stok hatası / uyarısı') + '</div>' +
      '<div class="info" style="margin-bottom:12px"><b>Sıfır stok ≠ boş adres:</b> taşıyıcısı olup miktarı 0 olan adres fiziksel olarak doludur ve kapasiteden düşer. Depo Yerleşimi\'nde <b>Doluluk</b> düğmesiyle raflar doluluğa göre renklenir. Stok sorunları Doğrulama sekmesinde "Stok" etiketiyle görünür ve plan onayını engellemez.</div>';
    // Ayarlar + taşıyıcı formu (hata sonrası girilen değerler korunur)
    var fk = formKeep || {}; formKeep = null;
    h += '<div class="cards"><div class="card"><h3>Taşıyıcı ekle / güncelle</h3><div class="form">' +
      '<div class="field"><label>Palet / taşıyıcı kimliği *</label><input type="text" id="cId" value="' + esc(fk.id) + '"></div>' +
      '<div class="field"><label>Tip</label><select id="cType"><option value="pallet">Palet</option><option value="box"' + (fk.type === 'box' ? ' selected' : '') + '>Kutu (minirack)</option></select></div>' +
      '<div class="field full"><label>Adres kodu (boş = adressiz)</label><input type="text" id="cAddr" placeholder="001-A01-001-01" value="' + esc(fk.addressCode) + '"></div>' +
      '<div class="field"><label>SKU</label><input type="text" id="cSku" value="' + esc(fk.sku) + '"></div><div class="field"><label>Miktar</label><input type="number" min="0" step="any" id="cQty" value="' + esc(fk.qty === undefined ? 0 : fk.qty) + '"></div>' +
      '<div class="field"><label>Ağırlık (kg)</label><input type="number" min="0" step="any" id="cW" value="' + esc(fk.weightKg) + '"></div><div class="field"><label>Yükseklik (m)</label><input type="number" min="0" step="any" id="cH" value="' + esc(fk.heightM) + '"></div>' +
      '</div><div class="btnrow"><button class="btn primary" data-stk="add">Yeni ekle</button><button class="btn" data-stk="update">Var olanı güncelle</button><button class="btn" data-stk="move">Yalnız adresini değiştir</button></div>' +
      (msg ? '<div class="info' + (/^Hata/.test(msg) ? ' warn' : '') + '" style="margin-top:8px">' + esc(msg) + '</div>' : '') + '</div>' +
      '<div class="card"><h3>Stok kuralları</h3><label class="check"><input type="checkbox" data-stk="multisku"' + (set.settings.multiSkuPerCarrier ? ' checked' : '') + '> Bir palette birden fazla SKU olabilir</label>' +
      '<p class="hint" style="font-size:12px;color:var(--muted)">Palet kimliği zorunlu ve benzersiz. Kapasite ayarları "Kapasite" sekmesinde. Minirack taşıyıcı tipi şimdilik "kutu" olarak kabul edildi (kesinleşmedi).</p></div></div>';
    // Koridor kodu bazında doluluk
    var byA = {};
    Object.values(p.addresses).forEach(function (a) {
      if (a.status === 'inactive') return;
      var k = a.aisleCode, o = occ.byAddress[a.id], x = byA[k] = byA[k] || { n: 0, cap: 0, placed: 0, empty: 0, over: 0 };
      x.n++; x.cap += C.effective(p, a).carriers; if (o) { x.placed += o.carriers.length; if (o.state === 'over') x.over++; } else x.empty++;
    });
    var ks = Object.keys(byA).sort(function (a, b) { return a.localeCompare(b, 'tr', { numeric: true }); });
    if (ks.length) h += '<h3 style="margin-top:20px">Koridor kodlarına göre doluluk</h3><table class="simple"><tr><th>Koridor</th><th>Adres</th><th>Boş</th><th>Taşıyıcı / kapasite</th><th>Doluluk</th><th>Aşım</th></tr>' + ks.map(function (k) {
      var x = byA[k], r = x.cap ? Math.round(100 * x.placed / x.cap) : 0;
      return '<tr><td>' + esc(k) + '</td><td>' + x.n + '</td><td>' + x.empty + '</td><td>' + x.placed + ' / ' + x.cap + '</td><td><div style="background:#eef2f6;border-radius:4px;width:120px;height:10px;display:inline-block;vertical-align:middle"><div style="background:#1f5fa8;height:10px;border-radius:4px;width:' + Math.min(100, r) + '%"></div></div> ' + r + '%</td><td style="color:' + (x.over ? 'var(--danger)' : 'inherit') + '">' + x.over + '</td></tr>'; }).join('') + '</table>';
    // Taşıyıcı listesi
    var q = stockSearch.trim().toUpperCase();
    var stateOf = {};
    Object.values(occ.byAddress).forEach(function (o) { o.carriers.forEach(function (cc) { stateOf[cc.id] = o.state; }); });
    var unknownIds = {}; occ.unknown.forEach(function (cc) { unknownIds[cc.id] = 1; });
    var rows = carriers.filter(function (x) {
      if (!q) return true;
      return x.id.toUpperCase().indexOf(q) >= 0 || String(x.addressCode || '').toUpperCase().indexOf(q) >= 0 || (x.lines || []).some(function (l) { return l.sku.toUpperCase().indexOf(q) >= 0; });
    }).sort(function (a, b) { return String(a.addressCode || '').localeCompare(String(b.addressCode || ''), 'tr', { numeric: true }); });
    h += '<h3 style="margin-top:20px">Taşıyıcılar</h3><div class="field" style="max-width:360px"><input type="search" id="stkSearch" placeholder="Kimlik, SKU veya adresle ara" value="' + esc(stockSearch) + '"></div>' +
      (rows.length ? '<table class="simple" style="margin-top:8px"><tr><th>Kimlik</th><th>Tip</th><th>Adres</th><th>Adres durumu</th><th>SKU × miktar</th><th>kg</th><th></th></tr>' + rows.slice(0, 200).map(function (x) {
        var a = ST.resolve(p, x), st = unknownIds[x.id] ? '<span style="color:var(--danger)">adres yok</span>' : !x.addressId && !x.addressCode ? 'adressiz' : STATE[stateOf[x.id]] || '';
        if (stateOf[x.id] === 'over') st = '<span style="color:var(--danger)">' + st + '</span>'; if (stateOf[x.id] === 'zero') st = '<span style="color:var(--warn)">' + st + '</span>';
        return '<tr' + (a && a.rackId ? ' data-stkrack="' + a.rackId + '" style="cursor:pointer"' : '') + '><td style="font-family:ui-monospace,monospace">' + esc(x.id) + '</td><td>' + (x.type === 'box' ? 'kutu' : 'palet') + '</td><td style="font-family:ui-monospace,monospace">' + esc(a ? a.code : x.addressCode || '—') + '</td><td>' + st + '</td><td>' +
          (x.lines || []).map(function (l) { return esc(l.sku) + ' × ' + l.qty; }).join('<br>') + '</td><td>' + v(x.weightKg) + '</td><td><button class="btn" data-stkedit="' + esc(x.id) + '">Düzenle</button> <button class="btn danger" data-stkdel="' + esc(x.id) + '">Sil</button></td></tr>';
      }).join('') + '</table>' + (rows.length > 200 ? '<p class="hint">İlk 200 / ' + rows.length + ' gösteriliyor.</p>' : '') : '<div class="empty">Taşıyıcı yok.</div>');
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
      if (errs.length) { msg = 'Hata: ' + errs.join(' '); rerender(); return; }
      var path = key === 'default' ? ['default'] : [key.split(':')[0], key.split(':').slice(1).join(':')];
      store.exec(C.setLevelCommand(p, path, entry, 'Kapasite: ' + tr.querySelector('b').textContent));
      return;
    }
    var ca = e.target.closest('[data-capaddr]');
    if (ca) {
      var ids = matchCodes(p, document.getElementById('capCodes').value);
      if (!ids.length) { msg = 'Eşleşen adres yok.'; rerender(); return; }
      var en = ca.getAttribute('data-capaddr') === 'clear' ? {} : { carriers: document.getElementById('capC').value, maxWeightKg: document.getElementById('capW').value, maxHeightM: document.getElementById('capH').value };
      var er = C.check(en);
      if (er.length) { msg = 'Hata: ' + er.join(' '); rerender(); return; }
      if (ca.getAttribute('data-capaddr') === 'set' && !Object.keys(C.clean(en)).length) { msg = 'En az bir alan girin.'; rerender(); return; }
      var cmd = C.setAddressCommand(p, ids, en);
      msg = cmd.patches.length ? cmd.label + '.' : 'Değişiklik yok.';
      if (!store.exec(cmd)) rerender();
      return;
    }
    var tr2 = e.target.closest('tr[data-stkrack]');
    var del = e.target.closest('[data-stkdel]'), edt = e.target.closest('[data-stkedit]');
    if (del) { store.execStock(ST.deleteCarriers(store.stock.plan, [del.getAttribute('data-stkdel')])); store.emit('toast', { text: 'Taşıyıcı silindi.' }); return; }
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
        case 'new': newSet(ST.createSet({ name: 'Stok seti ' + new Date().toLocaleDateString('tr-TR'), lineageId: p.lineageId })); break;
        case 'synthetic':
          var fill = Math.max(1, Math.min(100, Number(document.getElementById('synFill').value) || 70)) / 100;
          newSet(ST.synthetic(p, { fill: fill, name: 'Sentetik stok %' + Math.round(fill * 100), seed: Date.now() % 100000 }));
          store.emit('toast', { text: 'Sentetik stok üretildi (gerçek veri içermez).' });
          break;
        case 'sets': setsDialog(); break;
        case 'importjson': WDL.ui.importStockJson(); break;
        case 'undo': store.undoStock(); break;
        case 'redo': store.redoStock(); break;
        case 'importcsv': importDialog(); break;
        case 'exportcsv': WDL.ui.downloadText(ST.exportCsv(s.plan, p), 'wdl-stok-' + new Date().toISOString().slice(0, 10) + '.csv', 'text/csv'); break;
        case 'exportjson': WDL.ui.downloadText(JSON.stringify({ format: 'wdl-stock-bundle', schemaVersion: 1, exportedAt: new Date().toISOString(), set: s.plan, history: s.history }, null, 1), 'wdl-stok-seti-' + new Date().toISOString().slice(0, 10) + '.json', 'application/json'); break;
        case 'relink': var sc = ST.syncCodesCommand(s.plan, p); store.execStock(sc); store.emit('toast', { text: sc.patches.length + ' taşıyıcının adres bağlantısı güncellendi.' }); break;
        case 'close': store.saveStockNow().then(function () { WDL.db.setSetting('stock:' + p.lineageId, null); store.loadStock(null); }); break;
        case 'delete':
          if (!b.getAttribute('data-confirm')) { b.setAttribute('data-confirm', '1'); b.textContent = 'Emin misiniz? Seti sil'; return; }
          var sid = s.plan.id; WDL.db.deleteStock(sid).then(function () { WDL.db.setSetting('stock:' + p.lineageId, null); store.loadStock(null); store.emit('toast', { text: 'Stok seti silindi.' }); });
          break;
        case 'multisku': store.execStock(ST.settingsCommand(s.plan, { multiSkuPerCarrier: b.checked })); break;
        case 'add': store.execStock(ST.upsertCarrier(s.plan, p, readCarrierForm(), true)); msg = 'Taşıyıcı eklendi.'; rerender(); break;
        case 'update':
          var f = readCarrierForm();
          if (!s.plan.carriers[String(f.id).trim()]) throw new Error('Bu kimlikte taşıyıcı yok; "Yeni ekle"yi kullanın.');
          store.execStock(ST.upsertCarrier(s.plan, p, f, false)); msg = 'Taşıyıcı güncellendi.'; rerender(); break;
        case 'move': var fm = readCarrierForm(); store.execStock(ST.moveCarrier(s.plan, p, String(fm.id).trim(), fm.addressCode)); msg = 'Taşıyıcı taşındı.'; rerender(); break;
      }
    } catch (err) {
      msg = 'Hata: ' + err.message;
      var f2 = readCarrierForm(); formKeep = { id: f2.id, type: f2.type, addressCode: f2.addressCode, sku: f2.lines[0] ? f2.lines[0].sku : document.getElementById('cSku') && document.getElementById('cSku').value, qty: document.getElementById('cQty') && document.getElementById('cQty').value, weightKg: f2.weightKg, heightM: f2.heightM };
      rerender();
    }
  }

  // ---------------- Diyaloglar ----------------
  function importDialog() {
    var D = WDL.dialogs, rows = null, imp = null;
    var html = '<header><h2>Stok CSV içe aktar</h2><button class="btn" data-close>✕</button></header><div class="body"><div>' +
      '<div class="field"><label>Dosya (CSV veya Excel) — sütunlar sihirbazda eşleştirilir</label><button class="btn" id="siPick" type="button">Dosya seç ve sütunları eşleştir…</button> <span id="siName" class="hint"></span></div>' +
      '<div class="info" style="margin:8px 0">Aynı palet_id birden çok satırda olabilir (palette birden çok SKU). Adres, koda göre bu plandaki adresle eşleştirilir. palet_id boş satırlar reddedilir.</div>' +
      '<div class="field"><label>Yöntem</label><select id="siMode"><option value="merge">Birleştir — kimliğe göre ekle/güncelle</option><option value="replace">Değiştir — setteki tüm taşıyıcıların yerine geçer</option></select></div>' +
      '</div><div class="preview" style="padding:10px"><div id="siOut"><div class="empty">Dosya seçin.</div></div></div></div>' +
      '<footer><span class="msg" id="siMsg"></span><button class="btn" data-close>Vazgeç</button><button class="btn primary" id="siOk" disabled>İçe aktar</button></footer>';
    D.open(html, function (root) {
      function list(a) { return a.slice(0, 4).map(function (x) { return esc(typeof x === 'string' ? x : 'satır ' + x.row + ': ' + x.reason); }).join(' · ') + (a.length > 4 ? ' …' : ''); }
      function update() {
        if (!rows) return;
        imp = ST.planImport(store.stock.plan, store.plan, rows);
        var n = Object.keys(imp.carriers).length;
        root.querySelector('#siOut').innerHTML = '<table class="simple"><tr><td>Veri satırı</td><td><b>' + imp.total + '</b></td></tr>' +
          '<tr><td style="color:var(--ok)">Taşıyıcı</td><td><b>' + n + '</b>' + (imp.existing ? ' (' + imp.existing + ' tanesi sette var, güncellenecek)' : '') + '</td></tr>' +
          '<tr><td style="color:var(--danger)">Reddedilen satır</td><td>' + imp.rejected.length + ' ' + list(imp.rejected) + '</td></tr>' +
          '<tr><td style="color:var(--danger)">Çelişkili adres (aynı palet iki adreste)</td><td>' + imp.conflicts.length + ' ' + list(imp.conflicts) + '</td></tr>' +
          '<tr><td style="color:var(--warn)">Bu planda olmayan adres</td><td>' + imp.unknownAddress.length + ' ' + list(imp.unknownAddress) + '</td></tr>' +
          '<tr><td style="color:var(--warn)">Tek SKU kuralına aykırı</td><td>' + imp.multiSku.length + ' ' + list(imp.multiSku) + '</td></tr></table>' +
          '<p class="hint">Uyarılı kayıtlar içe alınır ve Doğrulama\'da işaretlenir; reddedilen satırlar alınmaz.</p>';
        root.querySelector('#siOk').disabled = !n;
        root.querySelector('#siMsg').textContent = n ? 'Tek adımda geri alınabilir (Stok geri al).' : '';
      }
      root.querySelector('#siPick').addEventListener('click', function () {
        WDL.importer.open({ title: 'Stok verisi — sütun eşleştirme', fields: WDL.importer.FIELDS.stock, onDone: function (r, name) { rows = r; root.querySelector('#siName').textContent = name; update(); } });
      });
      root.querySelector('#siOk').addEventListener('click', function () {
        var cmd = ST.importCommand(store.stock.plan, imp, root.querySelector('#siMode').value);
        store.execStock(cmd); D.close(); store.emit('toast', { text: cmd.label });
      });
    });
  }

  function setsDialog() {
    var D = WDL.dialogs;
    WDL.db.listStock().then(function (list) {
      var lin = store.plan.lineageId, cur = store.stock && store.stock.plan.id;
      var html = '<header><h2>Stok setleri</h2><button class="btn" data-close>✕</button></header><div class="body single">' +
        '<div class="info">Stok setleri plandan bağımsız saklanır. Aynı plan soyundaki (taslak/onaylı sürümler) planlarla doğrudan kullanılabilir; başka bir plana ait set açılırsa "Kodla yeniden eşleştir" gerekir.</div>' +
        (list.length ? '<table class="planlist"><tr><th>Set</th><th>Taşıyıcı</th><th>Son kayıt</th><th></th></tr>' + list.map(function (r) {
          return '<tr><td><b>' + esc(r.name) + '</b>' + (r.id === cur ? ' <span class="badge">açık</span>' : '') + (r.lineageId === lin ? '' : ' <span class="badge">başka plan</span>') + '</td><td>' + r.carriers + '</td><td>' + new Date(r.updatedAt).toLocaleString('tr-TR') + '</td><td><button class="btn" data-sopen="' + r.id + '">Aç</button></td></tr>'; }).join('') + '</table>' : '<div class="empty">Kayıtlı stok seti yok.</div>') +
        '</div><footer><button class="btn" data-close>Kapat</button></footer>';
      D.open(html, function (root) {
        root.addEventListener('click', function (e) {
          var o = e.target.closest('[data-sopen]'); if (!o) return;
          WDL.db.loadStock(o.getAttribute('data-sopen')).then(function (rec) {
            D.close(); store.loadStock(ST.checkSet(rec.set), rec.history && rec.history.nodes ? rec.history : H.createHistory());
            WDL.db.setSetting('stock:' + store.plan.lineageId, rec.set.id);
          });
        });
      });
    });
  }

  WDL.stockViews = { render: render, onClick: onClick, importDialog: importDialog, setsDialog: setsDialog };
})(globalThis.WDL = globalThis.WDL || {});
