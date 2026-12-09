/*
 * WDL — Menü sayfaları: Genel Bakış, Veri Yönetimi ve henüz geliştirilmemiş modüller.
 * Kural: geliştirilmemiş özellik çalışıyormuş gibi gösterilmez.
 */
(function (WDL) {
  'use strict';
  var M = WDL.model, V = WDL.validation, store = WDL.store;

  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var MODULES = [
    { id: 'overview', name: 'Genel Bakış', status: 'ready' },
    { id: 'layout', name: 'Depo Yerleşimi', status: 'ready', phase: 1 },
    { id: 'address', name: 'Adres Yönetimi', status: 'ready', phase: 2,
      purpose: 'Fiziksel raflardan bağımsız ama onlara bağlı adres yapısını (Adres kodu–Koridor–Sıra–Raf katı, ör. 001-A01-500-01) tanımlamak. Adres kodu depo/depo içi katı, sıra palet pozisyonunu gösterir; hane sayıları Plan ayarlarından değiştirilebilir.',
      needs: ['Koridor kodları tanımlı fiziksel plan', 'Raf yüzlerinin koridorlara bağlanmış olması', 'Numaralandırma kuralları (başlangıç, yön, adım, tek/çift)'],
      planned: ['Koridor bazında adres başlangıç noktası ve yönü', 'Artan/azalan, tek/çift ve sıralı numaralandırma', 'Adres önizlemesi ve tekrar eden kimlik engeli', 'Excel/CSV ile mevcut adresleri içe alma ve raflarla eşleştirme'],
      open: ['Sıralı adreslemenin tüm alt kuralları', 'Karşılıklı yüzlerde varsayılan numaralandırma yöntemi'] },
    { id: 'slotting', name: 'Adresleme Simülasyonu', status: 'ready', phase: 4,
      purpose: 'Ürünlerin adreslere yerleşimini ABC (sipariş satır adedi) ve kapasite kurallarıyla simüle etmek.',
      needs: ['Onaylı fiziksel plan', 'Adres listesi (Aşama 2)', 'Kapasite hiyerarşisi ve stok/palet verisi (Aşama 3)', 'Sipariş satırı verisi'],
      planned: ['ABC sınıflandırma', 'Uygun olmayan adres engeli veya senaryo ihlali gösterimi', 'Senaryoların ayrı saklanması; gerçek stoğa dokunmaması'], open: ['Kapasite istisna senaryoları'] },
    { id: 'picking', name: 'Toplama Simülasyonu', status: 'ready', phase: 4,
      purpose: 'Yürünebilir koridor ağı üzerinde gerçek toplama mesafelerini hesaplamak.',
      needs: ['Bağlantılı koridor ağı (Doğrulama sekmesi kopuk koridor göstermemeli)', 'Raf erişim yüzleri', 'Adresler ve sipariş verisi'],
      planned: ['Koridor ağını düğüm/bağlantı grafiğine çevirme', 'En yakın sonraki lokasyon rotası', 'Rotayı plan üzerinde gösterme'], open: ['Başlangıç/bitiş noktası kuralları'] },
    { id: 'view3d', name: '3B Görünüm', status: 'ready', phase: 6 },
    { id: 'inbound', name: 'Mal Kabul', status: 'ready', phase: 5 },
    { id: 'outbound', name: 'Sevkiyat', status: 'ready', phase: 5 },
    { id: 'params', name: 'Parametreler', status: 'ready', phase: 6 },
    { id: 'results', name: 'Sonuçlar ve Karşılaştırma', status: 'ready', phase: 4,
      purpose: 'Alternatif yerleşim ve adresleme senaryolarını yan yana karşılaştırmak.',
      needs: ['En az iki simülasyon sonucu'], planned: ['Mesafe, doluluk ve ihlal karşılaştırmaları'], open: [] },
    { id: 'data', name: 'Veri Yönetimi', status: 'partial' }
  ];

  function statusLabel(s) {
    return s === 'ready' ? '<span class="status-ready">Kullanılabilir</span>' : s === 'partial' ? '<span class="status-partial">Kısmen</span>' : '<span class="status-none">Henüz geliştirilmedi</span>';
  }

  function check(ok, text) { return '<li>' + (ok ? '✅ ' : '⬜ ') + text + '</li>'; }

  function renderOverview(el) {
    var p = store.plan, s = p ? M.summary(p) : null, c = p ? V.counts(store.physicalIssues()) : { error: 0, warning: 0 };
    var linkedRacks = p ? Object.values(p.objects).filter(function (o) { return o.type === 'rack' && (o.faces.A.aisleId || o.faces.B.aisleId); }).length : 0;
    var h = '<div class="page"><h1>Genel Bakış</h1><p class="lead">Warehouse Decision Lab: depo fiziksel yerleşimi, adresleme ve simülasyon için yerel çalışan karar destek uygulaması. Bu sürüm fiziksel editör, adres yönetimi, kapasite ve stok, simülasyonlar, mal kabul ve sevkiyat modüllerini içerir.</p><div id="dashBox"></div>';
    h += '<div class="cards">';
    h += '<div class="card"><h3>Açık plan</h3>' + (p ? '<div class="row"><span>Ad</span><b>' + esc(p.name) + '</b></div><div class="row"><span>Depo</span><b>' + p.site.width + ' × ' + p.site.depth + ' m</b></div><div class="row"><span>Raf / koridor</span><b>' + s.racks + ' / ' + s.aisles + '</b></div><div class="row"><span>Adres birimi</span><b>' + s.positions + '</b></div><div class="row"><span>Doğrulama</span><b>' + c.error + ' hata, ' + c.warning + ' uyarı</b></div><div class="btnrow"><button class="btn primary" data-go="layout">Depo Yerleşimine git</button></div>' : '<p>Plan açık değil.</p>') + '</div>';
    h += '<div class="card"><h3>Sıradaki adım</h3><ul>' +
      check(p && p.site.width > 0, 'Depo ölçülerini tanımla') +
      check(s && s.racks > 0 && s.aisles > 0, 'Raf ve koridorları oluştur (Şablon önerilir)') +
      check(s && s.racks > 0 && linkedRacks === s.racks, 'Tüm rafları bir koridora bağla') +
      check(p && c.error === 0 && s.total > 0, 'Doğrulama hatalarını gider') +
      check(p && Object.keys(p.addresses || {}).length > 0, 'Adresleri oluştur veya içe aktar (Adres Yönetimi)') +
      check(!!store.stock, 'Stok setini aç veya içe aktar (Adres Yönetimi → Stok ve doluluk)') +
      check(WDL.simViews && WDL.simViews.state.scenarios.length > 0, 'Adresleme senaryosu oluştur ve toplama mesafesini karşılaştır') +
      check(p && p.status === 'approved', 'Planı onayla (Plan ayarları)') +
      '</ul><p class="hint" style="font-size:12px;color:var(--muted)">Simülasyonlar: Adresleme → Toplama → Sonuçlar. Kural setleri: docs/06-kural-setleri.md.</p></div>';
    h += '<div class="card"><h3>Veri gizliliği</h3><ul><li>Uygulama internet olmadan çalışır; dış kaynak yüklemez.</li><li>Veriler yalnızca bu tarayıcıda (IndexedDB) tutulur, hiçbir sunucuya gönderilmez.</li><li>Yerel kayıt <b>şifreli değildir</b>; paylaşılan bilgisayarlarda dikkat edin.</li><li>Testler sentetik veriyle yapılır.</li></ul></div>';
    h += '</div><h3 style="margin-top:20px">Modüller</h3><table class="simple"><tr><th>Menü</th><th>Durum</th><th>Aşama</th></tr>' +
      MODULES.map(function (m) { return '<tr><td><a href="#" data-go="' + m.id + '">' + m.name + '</a></td><td>' + statusLabel(m.status) + '</td><td>' + (m.phase ? 'Aşama ' + m.phase : '—') + '</td></tr>'; }).join('') + '</table></div>';
    el.innerHTML = h;
    if (WDL.dashboard && WDL.simViews) WDL.simViews.ensure().then(function () { WDL.dashboard.render(document.getElementById('dashBox')); });
  }

  function renderData(el) {
    var mode = WDL.db.mode();
    el.innerHTML = '<div class="page"><h1>Veri Yönetimi</h1><p class="lead">Yerel planlar, JSON yedekleme ve geri yükleme. İçe aktarım öncesi dosya doğrulanır; hatalı dosya mevcut planı bozmaz.</p><div class="cards">' +
      '<div class="card"><h3>Yerel planlar</h3><p>Depolama: <b>' + (mode === 'indexeddb' ? 'IndexedDB (kalıcı)' : 'Geçici bellek — sayfa kapanınca kaybolur') + '</b></p><div class="btnrow"><button class="btn primary" data-act="plans">Planları listele / aç</button><button class="btn" data-act="new">Yeni plan</button><button class="btn" data-act="sample">Örnek planı yükle</button></div></div>' +
      '<div class="card"><h3>JSON yedek</h3><p>Plan ve işlem geçmişi tek dosyada (<code>wdl-plan-bundle</code>, şema v' + M.SCHEMA_VERSION + ').</p><div class="btnrow"><button class="btn" data-act="export">Dışa aktar (.json)</button><button class="btn" data-act="import">İçe aktar…</button></div></div>' +
      '<div class="card"><h3>Tam yedek (önerilen)</h3><p>Tüm planlar, stok ve sipariş setleri, senaryolar, altlık görselleri ve ayarlar tek dosyada (<code>wdl-workspace-bundle</code>).</p><div class="btnrow"><button class="btn primary" data-act="wsexp">Tam yedek indir</button><button class="btn" data-act="wsimp">Tam yedekten geri yükle…</button></div>' +
      '<label class="check" style="margin-top:6px"><input type="checkbox" id="wsOverwrite"> Geri yüklerken aynı kimlikli kayıtların üzerine yaz (onaylı planlar her durumda korunur)</label></div>' +
      '<div class="card"><h3>Stok setleri</h3><p>Stok verisi plandan bağımsız saklanır (ayrı kayıt ve yedek: <code>wdl-stock-bundle</code>). Adres CSV ve stok CSV işlemleri Adres Yönetimi\'ndedir.</p><div class="btnrow"><button class="btn" data-act="stocksets"' + (store.plan ? '' : ' disabled') + '>Stok setlerini listele</button><button class="btn" data-act="stockjson"' + (store.plan ? '' : ' disabled') + '>Stok yedeği yükle…</button></div></div>' +
      '<div class="card"><h3>Henüz yok</h3><ul><li>Doğrudan .xlsx okuma — <span class="status-none">yerel kütüphane gerekir</span></li><li>Yerel şifreleme ve kullanıcı yetkileri — <span class="status-none">karar bekliyor</span></li></ul></div>' +
      '</div><div id="dataLab"></div><div id="diffLab"></div></div>';
    if (WDL.dataLab) WDL.dataLab.render();
    if (WDL.labViews) WDL.labViews.renderDiff();
  }

  function renderModule(el, id) {
    var m = MODULES.filter(function (x) { return x.id === id; })[0];
    var p = store.plan, s = p ? M.summary(p) : null, c = p ? V.counts(store.issues) : { error: 1 };
    var h = '<div class="page"><h1>' + m.name + '</h1><p class="lead">' + statusLabel(m.status) + ' · Planlanan aşama: ' + m.phase + '</p><div class="cards">' +
      '<div class="card"><h3>Bölümün amacı</h3><p>' + m.purpose + '</p></div>' +
      '<div class="card"><h3>Gereken veriler / ön koşullar</h3><ul>' + m.needs.map(function (n) { return '<li>' + n + '</li>'; }).join('') + '</ul>' +
      '<p style="font-size:12px;color:var(--muted)">Mevcut durum: ' + (p ? s.racks + ' raf, ' + s.aisles + ' koridor, ' + c.error + ' hata; plan ' + (p.status === 'approved' ? 'onaylı' : 'taslak') : 'plan yok') + '.</p></div>' +
      '<div class="card"><h3>Planlanan işlemler</h3><ul>' + m.planned.map(function (n) { return '<li>' + n + '</li>'; }).join('') + '</ul></div>' +
      (m.open.length ? '<div class="card"><h3>Kesinleşmemiş kurallar</h3><ul>' + m.open.map(function (n) { return '<li>' + n + '</li>'; }).join('') + '</ul></div>' : '') +
      '<div class="card"><h3>Sonraki adım</h3><p>Bu modül henüz geliştirilmedi ve bu ekranda hiçbir işlem yapılmaz. Önce Depo Yerleşimi\'nde fiziksel planı tamamlayıp onaylayın.</p><div class="btnrow"><button class="btn primary" data-go="layout">Depo Yerleşimine git</button></div></div>' +
      '</div></div>';
    el.innerHTML = h;
  }

  // ---------------- Adres Yönetimi (Aşama 2) ----------------
  var adrSearch = '', adrTab = 'list';
  function tabsHtml() {
    return '<div class="subtabs">' + [['list', 'Adresler'], ['profiles', 'Kural profilleri'], ['capacity', 'Kapasite'], ['stock', 'Stok ve doluluk']].map(function (t) {
      return '<button data-adrtab="' + t[0] + '"' + (adrTab === t[0] ? ' class="active"' : '') + '>' + t[1] + '</button>'; }).join('') + '</div>';
  }
  function renderAddress(el) {
    var p = store.plan;
    if (!p) { el.innerHTML = '<div class="page"><h1>Adres Yönetimi</h1><p>Önce bir plan açın.</p></div>'; return; }
    if (adrTab === 'profiles') { WDL.profileViews.render(el, tabsHtml()); return; }
    if (adrTab !== 'list' && WDL.stockViews) { WDL.stockViews.render(adrTab, el, tabsHtml()); return; }
    var A = WDL.addressing, AF = WDL.addressFormat, fmt = AF.normalize(p.settings.address), locked = store.isLocked();
    var all = Object.values(p.addresses || {});
    var inv = A.invalidAddresses(p);
    var act = all.filter(function (a) { return a.status !== 'inactive'; }).length;
    var imp = all.filter(function (a) { return a.source === 'imported'; }).length;
    var s = M.summary(p);
    var linked = Object.values(p.objects).filter(function (o) { return o.type === 'rack' && (o.faces.A.aisleId || o.faces.B.aisleId); }).length;
    var dis = locked ? ' disabled' : '';
    var h = '<div class="page"><h1>Adres Yönetimi</h1>' + tabsHtml() + '<p class="lead">Fiziksel raflardan adres üretir. Adresler raflara kimlikle bağlıdır: raf taşınınca adres kimliği ve kodu değişmez, konumu güncellenir. Biçim: <b>' + esc(AF.format({ aisle: 'A1', position: 1, level: 1 }, fmt)) + '</b> (Adres kodu–Koridor–Sıra–Raf katı).</p>' +
      (locked ? '<div class="info warn" style="margin-bottom:12px">Onaylı plan kilitli: adres oluşturma/silme kapalı. Taslak kopya üzerinde çalışın.</div>' : '') +
      '<div class="cards">' +
      '<div class="card"><h3>Durum</h3><div class="row"><span>Toplam adres</span><b>' + all.length + '</b></div><div class="row"><span>Aktif / pasif</span><b>' + act + ' / ' + (all.length - act) + '</b></div>' +
      '<div class="row"><span>Üretilen / içe aktarılan</span><b>' + (all.length - imp) + ' / ' + imp + '</b></div>' +
      '<div class="row"><span>Fiziksel adres birimi (kapasite)</span><b>' + s.positions + '</b></div>' +
      '<div class="row"><span>Koridora bağlı raf</span><b>' + linked + ' / ' + s.racks + '</b></div>' +
      '<div class="row"><span>Geçersiz (rafı yok / yuva yok)</span><b style="color:' + (inv.orphan.length + inv.slotMissing.length ? 'var(--danger)' : 'inherit') + '">' + (inv.orphan.length + inv.slotMissing.length) + '</b></div>' +
      '<div class="row"><span>Bağlantısız (eşleşmeyen)</span><b>' + inv.unbound.length + '</b></div></div>' +
      '<div class="card"><h3>İşlemler</h3><div class="btnrow" style="flex-direction:column;align-items:stretch">' +
      '<button class="btn primary" data-adr="generate"' + dis + '>Adres oluştur / yeniden numaralandır…</button>' +
      '<button class="btn" data-adr="import"' + dis + '>CSV\'den içe aktar ve eşleştir…</button>' +
      '<button class="btn" data-adr="export"' + (all.length ? '' : ' disabled') + '>CSV dışa aktar (Excel)</button>' +
      '<button class="btn" data-adr="clean"' + (locked || !(inv.orphan.length + inv.slotMissing.length) ? ' disabled' : '') + '>Geçersiz adresleri temizle</button>' +
      '<button class="btn" data-adr="unbound"' + (locked || !inv.unbound.length ? ' disabled' : '') + '>Bağlantısız adresleri sil</button>' +
      '<button class="btn danger" data-adr="clear"' + (locked || !all.length ? ' disabled' : '') + '>Tüm adresleri sil</button></div></div>' +
      '<div class="card"><h3>Kurallar</h3><ul style="font-size:13px">' +
      '<li><b>Model A</b> (varsayılan): sol yüz tek, sağ yüz çift; 1\'in karşısı 2.</li>' +
      '<li><b>Model B</b>: her yüz ayrı kod (A01/A02, A03/A04…), paralel numara.</li>' +
      '<li>Sıra = palet pozisyonu; minirack bölmeleri ardışık numara.</li>' +
      '<li>Raf katı: palet 01…, minirack 11, 12, 13.</li>' +
      '<li style="color:var(--muted)">Başlangıç/yön/adım ve kesinti kuralları geçici varsayılan; oluştururken seçilir.</li></ul>' +
      '<div class="btnrow"><button class="btn" data-adr="settings">Adres biçimi (Plan ayarları)</button></div></div>' +
      '</div>';
    // Koridor özeti
    var byAisle = {};
    all.forEach(function (a) { var k = a.aisleCode || '—'; var b = byAisle[k] = byAisle[k] || { n: 0, min: Infinity, max: -Infinity }; b.n++; b.min = Math.min(b.min, a.position); b.max = Math.max(b.max, a.position); });
    var keys = Object.keys(byAisle).sort(function (x, y) { return x.localeCompare(y, 'tr', { numeric: true }); });
    if (keys.length) h += '<h3 style="margin-top:20px">Koridor kodlarına göre</h3><div style="display:flex;flex-wrap:wrap;gap:6px">' + keys.map(function (k) {
      return '<span class="badge" style="font-size:12px;padding:4px 8px">' + esc(k) + ': ' + byAisle[k].n + ' adres · ' + byAisle[k].min + '–' + byAisle[k].max + '</span>'; }).join('') + '</div>';
    // Liste
    var q = adrSearch.trim().toUpperCase();
    var rows = all.filter(function (a) { return !q || a.code.toUpperCase().indexOf(q) >= 0; }).sort(function (a, b) { return a.code.localeCompare(b.code, 'tr', { numeric: true }); });
    h += '<h3 style="margin-top:20px">Adres listesi</h3><div class="field" style="max-width:360px"><input type="search" id="adrSearch" placeholder="Kodla ara (ör. A01-0)" value="' + esc(adrSearch) + '"></div>' +
      (all.length ? '<table class="simple" style="margin-top:8px"><tr><th>Adres</th><th>Koridor</th><th>Sıra</th><th>Raf katı</th><th>Raf / yüz / göz</th><th>Durum</th><th>Kaynak</th></tr>' +
        rows.slice(0, 300).map(function (a) {
          var r = a.rackId && p.objects[a.rackId];
          var where = !a.rackId ? '<span style="color:var(--warn)">bağlantısız</span>' : !r ? '<span style="color:var(--danger)">raf yok</span>' : esc(r.name || 'Raf') + ' · ' + a.face + ' · göz ' + (a.bay + 1);
          return '<tr' + (r ? ' data-rack="' + r.id + '" style="cursor:pointer"' : '') + '><td style="font-family:ui-monospace,monospace">' + esc(a.code) + '</td><td>' + esc(a.aisleCode) + '</td><td>' + a.position + '</td><td>' + a.level + '</td><td>' + where + '</td><td>' + (a.status === 'inactive' ? 'pasif' : 'aktif') + '</td><td>' + (a.source === 'imported' ? 'içe aktarım' : 'üretim') + '</td></tr>';
        }).join('') + '</table>' + (rows.length > 300 ? '<p class="hint">İlk 300 / ' + rows.length + ' satır gösteriliyor. Aramayı daraltın veya CSV dışa aktarın.</p>' : '')
        : '<div class="empty">Henüz adres yok. Fiziksel planda raf yüzlerinin koridorlara bağlı olduğundan emin olun, ardından "Adres oluştur"u kullanın.</div>') +
      '</div>';
    el.innerHTML = h;
    var si = el.querySelector('#adrSearch');
    if (si) si.addEventListener('input', function () { adrSearch = si.value; var pos = si.selectionStart; renderAddress(el); var n = el.querySelector('#adrSearch'); n.focus(); n.setSelectionRange(pos, pos); });
  }

  function onAddressClick(e) {
    var tb = e.target.closest('[data-adrtab]');
    if (tb) { adrTab = tb.getAttribute('data-adrtab'); renderAddress(document.getElementById('view-module')); return; }
    if (adrTab === 'profiles') { WDL.profileViews.onClick(e); return; }
    if (adrTab !== 'list' && WDL.stockViews) { WDL.stockViews.onClick(e, adrTab); return; }
    var b = e.target.closest('[data-adr]'), tr = e.target.closest('tr[data-rack]');
    var A = WDL.addressing, p = store.plan;
    if (tr) { WDL.ui.showView('layout'); store.setSelection([tr.getAttribute('data-rack')]); WDL.panels.zoomToIds([tr.getAttribute('data-rack')]); return; }
    if (!b || b.disabled) return;
    var k = b.getAttribute('data-adr');
    if (k === 'generate') WDL.dialogs.addressGenerate();
    if (k === 'import') WDL.dialogs.addressImport();
    if (k === 'settings') WDL.dialogs.planSettings();
    if (k === 'export') WDL.ui.downloadText(A.exportCsv(p), 'wdl-adresler-' + new Date().toISOString().slice(0, 10) + '.csv', 'text/csv');
    if (k === 'clean') { var inv = A.invalidAddresses(p); store.exec(A.deleteAddresses(p, inv.orphan.concat(inv.slotMissing).map(function (a) { return a.id; }), 'Geçersiz adresler temizlendi')); store.emit('toast', { text: 'Geçersiz adresler silindi.', undo: true }); }
    if (k === 'unbound') { store.exec(A.deleteAddresses(p, A.invalidAddresses(p).unbound.map(function (a) { return a.id; }), 'Bağlantısız adresler silindi')); store.emit('toast', { text: 'Bağlantısız adresler silindi.', undo: true }); }
    if (k === 'clear') {
      if (!b.getAttribute('data-confirm')) { b.setAttribute('data-confirm', '1'); b.textContent = 'Emin misiniz? Tümünü sil (' + Object.keys(p.addresses).length + ')'; return; }
      store.exec(A.deleteAddresses(p, Object.keys(p.addresses), 'Tüm adresler silindi')); store.emit('toast', { text: 'Tüm adresler silindi.', undo: true });
    }
  }

  WDL.views = { MODULES: MODULES, renderOverview: renderOverview, renderData: renderData, renderModule: renderModule, renderAddress: renderAddress, onAddressClick: onAddressClick, setAddressTab: function (t) { adrTab = t; } };
})(globalThis.WDL = globalThis.WDL || {});
