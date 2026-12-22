/*
 * WDL — Menü sayfaları: Genel Bakış, Veri Yönetimi ve henüz geliştirilmemiş modüller.
 * Kural: geliştirilmemiş özellik çalışıyormuş gibi gösterilmez.
 */
(function (WDL) {
  'use strict';
  var M = WDL.model, V = WDL.validation, store = WDL.store;

  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var MODULES = [
    { id: 'overview', name: __('Genel Bakış'), status: 'ready' },
    { id: 'layout', name: __('Depo Yerleşimi'), status: 'ready', phase: 1 },
    { id: 'address', name: __('Adres Yönetimi'), status: 'ready', phase: 2,
      purpose: __('Fiziksel raflardan bağımsız ama onlara bağlı adres yapısını (Adres kodu–Koridor–Sıra–Raf katı, ör. 001-A01-500-01) tanımlamak. Adres kodu depo/depo içi katı, sıra palet pozisyonunu gösterir; hane sayıları Plan ayarlarından değiştirilebilir.'),
      needs: [__('Koridor kodları tanımlı fiziksel plan'), __('Raf yüzlerinin koridorlara bağlanmış olması'), __('Numaralandırma kuralları (başlangıç, yön, adım, tek/çift)')],
      planned: [__('Koridor bazında adres başlangıç noktası ve yönü'), __('Artan/azalan, tek/çift ve sıralı numaralandırma'), __('Adres önizlemesi ve tekrar eden kimlik engeli'), __('Excel/CSV ile mevcut adresleri içe alma ve raflarla eşleştirme')],
      open: [__('Sıralı adreslemenin tüm alt kuralları'), __('Karşılıklı yüzlerde varsayılan numaralandırma yöntemi')] },
    { id: 'slotting', name: __('Adresleme Simülasyonu'), status: 'ready', phase: 4,
      purpose: __('Ürünlerin adreslere yerleşimini ABC (sipariş satır adedi) ve kapasite kurallarıyla simüle etmek.'),
      needs: [__('Onaylı fiziksel plan'), __('Adres listesi (Aşama 2)'), __('Kapasite hiyerarşisi ve stok/palet verisi (Aşama 3)'), __('Sipariş satırı verisi')],
      planned: [__('ABC sınıflandırma'), __('Uygun olmayan adres engeli veya senaryo ihlali gösterimi'), __('Senaryoların ayrı saklanması; gerçek stoğa dokunmaması')], open: [__('Kapasite istisna senaryoları')] },
    { id: 'picking', name: __('Toplama Simülasyonu'), status: 'ready', phase: 4,
      purpose: __('Yürünebilir koridor ağı üzerinde gerçek toplama mesafelerini hesaplamak.'),
      needs: [__('Bağlantılı koridor ağı (Doğrulama sekmesi kopuk koridor göstermemeli)'), __('Raf erişim yüzleri'), __('Adresler ve sipariş verisi')],
      planned: [__('Koridor ağını düğüm/bağlantı grafiğine çevirme'), __('En yakın sonraki lokasyon rotası'), __('Rotayı plan üzerinde gösterme')], open: [__('Başlangıç/bitiş noktası kuralları')] },
    { id: 'view3d', name: __('3B Görünüm'), status: 'ready', phase: 6 },
    { id: 'inbound', name: __('Mal Kabul'), status: 'ready', phase: 5 },
    { id: 'outbound', name: __('Sevkiyat'), status: 'ready', phase: 5 },
    { id: 'dayflow', name: __('Günlük Akış'), status: 'ready', phase: 7 },
    { id: 'params', name: __('Parametreler'), status: 'ready', phase: 6 },
    { id: 'results', name: __('Sonuçlar ve Karşılaştırma'), status: 'ready', phase: 4,
      purpose: __('Alternatif yerleşim ve adresleme senaryolarını yan yana karşılaştırmak.'),
      needs: [__('En az iki simülasyon sonucu')], planned: [__('Mesafe, doluluk ve ihlal karşılaştırmaları')], open: [] },
    { id: 'concepts', name: __('Konsept Karşılaştırma'), status: 'ready', phase: 7 },
    { id: 'data', name: __('Veri Yönetimi'), status: 'partial' }
  ];

  function statusLabel(s) {
    return s === 'ready' ? ('<span class="status-ready">' + __('Kullanılabilir') + '</span>') : s === 'partial' ? ('<span class="status-partial">' + __('Kısmen') + '</span>') : ('<span class="status-none">' + __('Henüz geliştirilmedi') + '</span>');
  }

  function check(ok, text) { return '<li>' + (ok ? '✅ ' : '⬜ ') + text + '</li>'; }

  function renderOverview(el) {
    var p = store.plan, s = p ? M.summary(p) : null, c = p ? V.counts(store.physicalIssues()) : { error: 0, warning: 0 }, all = p ? V.counts(store.issues) : c, noAddr = p && store.issues.some(function (i) { return i.code === 'ADDR_INCOMPLETE'; });
    var linkedRacks = p ? Object.values(p.objects).filter(function (o) { return o.type === 'rack' && (o.faces.A.aisleId || o.faces.B.aisleId); }).length : 0;
    var h = ('<div class="page"><h1>' + __('Genel Bakış') + '</h1><p class="lead">' + __('Warehouse Decision Lab: depo fiziksel yerleşimi, adresleme ve simülasyon için yerel çalışan karar destek uygulaması. Bu sürüm fiziksel editör, adres yönetimi, kapasite ve stok, simülasyonlar, mal kabul ve sevkiyat modüllerini içerir.') + '</p><div id="dashBox"></div>');
    h += '<div class="cards">';
    h += '<div class="card"><h3>' + __('Açık plan') + '</h3>' + (p ? '<div class="row"><span>' + __('Ad') + '</span><b>' + esc(p.name) + '</b></div><div class="row"><span>' + __('Depo') + '</span><b>' + p.site.width + ' × ' + p.site.depth + ' m</b></div><div class="row"><span>' + __('Raf / koridor') + '</span><b>' + s.racks + ' / ' + s.aisles + '</b></div><div class="row"><span>' + __('Adres birimi') + '</span><b>' + s.positions + '</b></div><div class="row"><span>' + __('Doğrulama') + '</span><b>' + __('{0} hata, {1} uyarı', [all.error, all.warning]) + '</b></div><div class="btnrow"><button class="btn primary" data-go="layout">' + __('Depo Yerleşimine git') + '</button></div>' : ('<p>' + __('Plan açık değil.') + '</p>')) + '</div>';
    h += '<div class="card"><h3>' + __('Sıradaki adım') + '</h3><ul>' + check(p && p.site.width > 0, __('Depo ölçülerini tanımla')) + check(s && s.racks > 0 && s.aisles > 0, __('Raf ve koridorları oluştur (Şablon önerilir)')) + check(s && s.racks > 0 && linkedRacks === s.racks, __('Tüm rafları bir koridora bağla')) + check(p && c.error === 0 && s.total > 0, __('Doğrulama hatalarını gider')) + check(p && Object.keys(p.addresses || {}).length > 0 && !noAddr, noAddr ? __('Eksik adresleri oluştur: bazı gözlerin adresi yok (Adres Yönetimi)') : __('Adresleri oluştur veya içe aktar (Adres Yönetimi)')) + check(!!store.stock, __('Stok setini aç veya içe aktar (Adres Yönetimi → Stok ve doluluk)')) + check(WDL.simViews && WDL.simViews.state.scenarios.length > 0, __('Adresleme senaryosu oluştur ve toplama mesafesini karşılaştır')) + check(p && p.status === 'approved', __('Planı onayla (Plan ayarları)')) + '</ul><p class="hint" style="font-size:12px;color:var(--muted)">'  + __('Simülasyonlar: Adresleme → Toplama → Sonuçlar. Kural değerleri: Parametreler.') + '</p></div>';
    h += ('<div class="card"><h3>' + __('Veri gizliliği') + '</h3><ul><li>' + __('Uygulama internet olmadan çalışır; dış kaynak yüklemez.') + '</li><li>' + __('Veriler yalnızca bu tarayıcıda (IndexedDB) tutulur, hiçbir sunucuya gönderilmez.') + '</li><li>' + __('Yerel kayıt {0}şifreli değildir{1}; paylaşılan bilgisayarlarda dikkat edin.', ['<b>', '</b>']) + '</li><li>' + __('Testler sentetik veriyle yapılır.') + '</li></ul></div>');
    h += '</div><h3 style="margin-top:20px">' + __('Modüller') + '</h3><table class="simple"><tr><th>' + __('Menü') + '</th><th>' + __('Durum') + '</th></tr>' + MODULES.map(function (m) { return '<tr><td><a href="#" data-go="' + m.id + '">' + m.name + '</a></td><td>' + statusLabel(m.status) + '</td></tr>'; }).join('') + '</table></div>';
    el.innerHTML = h;
    if (WDL.dashboard && WDL.simViews) WDL.simViews.ensure().then(function () { WDL.dashboard.render(document.getElementById('dashBox')); });
  }

  function renderData(el) {
    var mode = WDL.db.mode();
    el.innerHTML = '<div class="page"><h1>' + __('Veri Yönetimi') + '</h1><p class="lead">' + __('Yerel planlar, JSON yedekleme ve geri yükleme. İçe aktarım öncesi dosya doğrulanır; hatalı dosya mevcut planı bozmaz.') + '</p><div class="cards"><div class="card"><h3>' + __('Yerel planlar') + '</h3><p>' + __('Depolama:') + ' <b>' + (mode === 'indexeddb' ? __('IndexedDB (kalıcı)') : __('Geçici bellek — sayfa kapanınca kaybolur')) + '</b></p><div class="btnrow"><button class="btn primary" data-act="plans">' + __('Planları listele / aç') + '</button><button class="btn" data-act="new">' + __('Yeni plan') + '</button><button class="btn" data-act="sample">' + __('Örnek planı yükle') + '</button></div></div><div class="card"><h3>' + __('JSON yedek') + '</h3><p>' + __('Plan ve işlem geçmişi tek dosyada (') + '<code>wdl-plan-bundle</code>' + __(', şema v{0}).', [M.SCHEMA_VERSION]) + '</p><div class="btnrow"><button class="btn" data-act="export">' + __('Dışa aktar (.json)') + '</button><button class="btn" data-act="import">' + __('İçe aktar…') + '</button></div></div><div class="card"><h3>' + __('Tam yedek (önerilen)') + '</h3><p>' + __('Tüm planlar, stok ve sipariş setleri, senaryolar, altlık görselleri ve ayarlar tek dosyada (') + '<code>wdl-workspace-bundle</code>).</p><div class="btnrow"><button class="btn primary" data-act="wsexp">' + __('Tam yedek indir') + '</button><button class="btn" data-act="wsimp">' + __('Tam yedekten geri yükle…') + '</button></div><label class="check" style="margin-top:6px"><input type="checkbox" id="wsOverwrite"> ' + __('Geri yüklerken aynı kimlikli kayıtların üzerine yaz (onaylı planlar her durumda korunur)') + '</label></div><div class="card"><h3>' + __('Stok setleri') + '</h3><p>' + __('Stok verisi plandan bağımsız saklanır (ayrı kayıt ve yedek:') + ' <code>wdl-stock-bundle</code>' + __('). Adres CSV ve stok CSV işlemleri Adres Yönetimi\'ndedir.') + '</p><div class="btnrow"><button class="btn" data-act="stocksets"' + (store.plan ? '' : ' disabled') + '>' + __('Stok setlerini listele') + '</button><button class="btn" data-act="stockjson"' + (store.plan ? '' : ' disabled') + '>' + __('Stok yedeği yükle…') + '</button></div></div><div class="card"><h3>' + __('Henüz yok') + '</h3><ul><li>' + __('Yerel şifreleme ve kullanıcı yetkileri —') + ' <span class="status-none">' + __('karar bekliyor') + '</span></li></ul></div></div><div id="dataLab"></div><div id="diffLab"></div></div>';
    if (WDL.dataLab) WDL.dataLab.render();
    if (WDL.labViews) WDL.labViews.renderDiff();
  }

  function renderModule(el, id) {
    var m = MODULES.filter(function (x) { return x.id === id; })[0];
    var p = store.plan, s = p ? M.summary(p) : null, c = p ? V.counts(store.issues) : { error: 1 };
    var h = '<div class="page"><h1>' + m.name + '</h1><p class="lead">' + __('{0} · Planlanan aşama: {1}', [statusLabel(m.status), m.phase]) + '</p><div class="cards"><div class="card"><h3>' + __('Bölümün amacı') + '</h3><p>' + m.purpose + '</p></div><div class="card"><h3>' + __('Gereken veriler / ön koşullar') + '</h3><ul>' + m.needs.map(function (n) { return '<li>' + n + '</li>'; }).join('') + '</ul><p style="font-size:12px;color:var(--muted)">' + __('Mevcut durum: {0}.', [p ? __('{0} raf, {1} koridor, {2} hata; plan {3}', [s.racks, s.aisles, c.error, p.status === 'approved' ? __('onaylı') : __('taslak')]) : __('plan yok')]) + '</p></div><div class="card"><h3>' + __('Planlanan işlemler') + '</h3><ul>' + m.planned.map(function (n) { return '<li>' + n + '</li>'; }).join('') + '</ul></div>' + (m.open.length ? '<div class="card"><h3>' + __('Kesinleşmemiş kurallar') + '</h3><ul>' + m.open.map(function (n) { return '<li>' + n + '</li>'; }).join('') + '</ul></div>' : '') + '<div class="card"><h3>' + __('Sonraki adım') + '</h3><p>' + __('Bu modül henüz geliştirilmedi ve bu ekranda hiçbir işlem yapılmaz. Önce Depo Yerleşimi\'nde fiziksel planı tamamlayıp onaylayın.') + '</p><div class="btnrow"><button class="btn primary" data-go="layout">' + __('Depo Yerleşimine git') + '</button></div></div></div></div>';
    el.innerHTML = h;
  }

  // ---------------- Adres Yönetimi (Aşama 2) ----------------
  var adrSearch = '', adrTab = 'list';
  function tabsHtml() {
    return '<div class="subtabs">' + [['list', __('Adresler')], ['profiles', __('Kural profilleri')], ['capacity', __('Kapasite')], ['stock', __('Stok ve doluluk')]].map(function (t) {
      return '<button data-adrtab="' + t[0] + '"' + (adrTab === t[0] ? ' class="active"' : '') + '>' + t[1] + '</button>'; }).join('') + '</div>';
  }
  function renderAddress(el) {
    var p = store.plan;
    if (!p) { el.innerHTML = ('<div class="page"><h1>' + __('Adres Yönetimi') + '</h1><p>' + __('Önce bir plan açın.') + '</p></div>'); return; }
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
    var h = '<div class="page"><h1>' + __('Adres Yönetimi') + '</h1>' + tabsHtml() + '<p class="lead">' + __('Fiziksel raflardan adres üretir. Adresler raflara kimlikle bağlıdır: raf taşınınca adres kimliği ve kodu değişmez, konumu güncellenir. Biçim:') + ' <b>' + esc(AF.format({ aisle: 'A1', position: 1, level: 1 }, fmt)) + '</b> ' + __('(Adres kodu–Koridor–Sıra–Raf katı).') + '</p>' + (locked ? ('<div class="info warn" style="margin-bottom:12px">' + __('Onaylı plan kilitli: adres oluşturma/silme kapalı. Taslak kopya üzerinde çalışın.') + '</div>') : '') + '<div class="cards"><div class="card"><h3>' + __('Durum') + '</h3><div class="row"><span>' + __('Toplam adres') + '</span><b>' + all.length + '</b></div><div class="row"><span>' + __('Aktif / pasif') + '</span><b>' + act + ' / ' + (all.length - act) + '</b></div><div class="row"><span>' + __('Üretilen / içe aktarılan') + '</span><b>' + (all.length - imp) + ' / ' + imp + '</b></div><div class="row"><span>' + __('Fiziksel adres birimi (kapasite)') + '</span><b>' + s.positions + '</b></div><div class="row"><span>' + __('Koridora bağlı raf') + '</span><b>' + linked + ' / ' + s.racks + '</b></div><div class="row"><span>' + __('Geçersiz (rafı yok / yuva yok)') + '</span><b style="color:' + (inv.orphan.length + inv.slotMissing.length ? 'var(--danger)' : 'inherit') + '">' + (inv.orphan.length + inv.slotMissing.length) + '</b></div><div class="row"><span>' + __('Bağlantısız (eşleşmeyen)') + '</span><b>' + inv.unbound.length + '</b></div></div><div class="card"><h3>' + __('İşlemler') + '</h3><div class="btnrow" style="flex-direction:column;align-items:stretch"><button class="btn primary" data-adr="generate"' + dis + '>' + __('Adres oluştur / yeniden numaralandır…') + '</button><button class="btn" data-adr="import"' + dis + '>' + __('CSV\'den içe aktar ve eşleştir…') + '</button><button class="btn" data-adr="export"' + (all.length ? '' : ' disabled') + '>' + __('CSV dışa aktar (Excel)') + '</button><button class="btn" data-adr="clean"' + (locked || !(inv.orphan.length + inv.slotMissing.length) ? ' disabled' : '') + '>' + __('Geçersiz adresleri temizle') + '</button><button class="btn" data-adr="unbound"' + (locked || !inv.unbound.length ? ' disabled' : '') + '>' + __('Bağlantısız adresleri sil') + '</button><button class="btn danger" data-adr="clear"' + (locked || !all.length ? ' disabled' : '') + '>' + __('Tüm adresleri sil') + '</button></div></div><div class="card"><h3>' + __('Kurallar') + '</h3><ul style="font-size:13px"><li>' + __('{0}Model A{1} (varsayılan): sol yüz tek, sağ yüz çift; 1\'in karşısı 2.', ['<b>', '</b>']) + '</li><li>' + __('{0}Model B{1}: her yüz ayrı kod (A01/A02, A03/A04…), paralel numara.', ['<b>', '</b>']) + '</li><li>' + __('Sıra = palet pozisyonu; minirack bölmeleri ardışık numara.') + '</li><li>' + __('Raf katı: palet 01…, minirack 11, 12, 13.') + '</li><li style="color:var(--muted)">' + __('Başlangıç/yön/adım ve kesinti kuralları geçici varsayılan; oluştururken seçilir.') + '</li></ul><div class="btnrow"><button class="btn" data-adr="settings">' + __('Adres biçimi (Plan ayarları)') + '</button></div></div></div>';
    // Koridor özeti
    var byAisle = {};
    all.forEach(function (a) { var k = a.aisleCode || '—'; var b = byAisle[k] = byAisle[k] || { n: 0, min: Infinity, max: -Infinity }; b.n++; b.min = Math.min(b.min, a.position); b.max = Math.max(b.max, a.position); });
    var keys = Object.keys(byAisle).sort(function (x, y) { return x.localeCompare(y, 'tr', { numeric: true }); });
    if (keys.length) h += '<h3 style="margin-top:20px">' + __('Koridor kodlarına göre') + '</h3><div style="display:flex;flex-wrap:wrap;gap:6px">' + keys.map(function (k) {
      return '<span class="badge" style="font-size:12px;padding:4px 8px">' + __('{0}: {1} adres · {2}–{3}', [esc(k), byAisle[k].n, byAisle[k].min, byAisle[k].max]) + '</span>'; }).join('') + '</div>';
    // Liste
    var q = adrSearch.trim().toUpperCase();
    var rows = all.filter(function (a) { return !q || a.code.toUpperCase().indexOf(q) >= 0; }).sort(function (a, b) { return a.code.localeCompare(b.code, 'tr', { numeric: true }); });
    h += '<h3 style="margin-top:20px">' + __('Adres listesi') + '</h3><div class="field" style="max-width:360px"><input type="search" id="adrSearch" placeholder="' + __a('Kodla ara (ör. A01-0)') + '" value="' + esc(adrSearch) + '"></div>' + (all.length ? '<table class="simple" style="margin-top:8px"><tr><th>' + __('Adres') + '</th><th>' + __('Koridor') + '</th><th>' + __('Sıra') + '</th><th>' + __('Raf katı') + '</th><th>' + __('Raf / yüz / göz') + '</th><th>' + __('Durum') + '</th><th>' + __('Kaynak') + '</th></tr>' + rows.slice(0, 300).map(function (a) {
          var r = a.rackId && p.objects[a.rackId];
          var where = !a.rackId ? ('<span style="color:var(--warn)">' + __('bağlantısız') + '</span>') : !r ? ('<span style="color:var(--danger)">' + __('raf yok') + '</span>') : __('{0} · {1} · göz {2}', [esc(r.name || __('Raf')), a.face, a.bay + 1]);
          return '<tr' + (r ? ' data-rack="' + r.id + '" style="cursor:pointer"' : '') + '><td style="font-family:ui-monospace,monospace">' + esc(a.code) + '</td><td>' + esc(a.aisleCode) + '</td><td>' + a.position + '</td><td>' + a.level + '</td><td>' + where + '</td><td>' + (a.status === 'inactive' ? __('pasif') : __('aktif')) + '</td><td>' + (a.source === 'imported' ? __('içe aktarım') : __('üretim')) + '</td></tr>';
        }).join('') + '</table>' + (rows.length > 300 ? '<p class="hint">' + __('İlk 300 / {0} satır gösteriliyor. Aramayı daraltın veya CSV dışa aktarın.', [rows.length]) + '</p>' : '')
        : ('<div class="empty">' + __('Henüz adres yok. Fiziksel planda raf yüzlerinin koridorlara bağlı olduğundan emin olun, ardından "Adres oluştur"u kullanın.') + '</div>')) + '</div>';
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
    if (k === 'clean') { var inv = A.invalidAddresses(p); store.exec(A.deleteAddresses(p, inv.orphan.concat(inv.slotMissing).map(function (a) { return a.id; }), __('Geçersiz adresler temizlendi'))); store.emit('toast', { text: __('Geçersiz adresler silindi.'), undo: true }); }
    if (k === 'unbound') { store.exec(A.deleteAddresses(p, A.invalidAddresses(p).unbound.map(function (a) { return a.id; }), __('Bağlantısız adresler silindi'))); store.emit('toast', { text: __('Bağlantısız adresler silindi.'), undo: true }); }
    if (k === 'clear') {
      if (!b.getAttribute('data-confirm')) { b.setAttribute('data-confirm', '1'); b.textContent = __('Emin misiniz? Tümünü sil ({0})', [Object.keys(p.addresses).length]); return; }
      store.exec(A.deleteAddresses(p, Object.keys(p.addresses), __('Tüm adresler silindi'))); store.emit('toast', { text: __('Tüm adresler silindi.'), undo: true });
    }
  }

  WDL.views = { MODULES: MODULES, renderOverview: renderOverview, renderData: renderData, renderModule: renderModule, renderAddress: renderAddress, onAddressClick: onAddressClick, setAddressTab: function (t) { adrTab = t; } };
})(globalThis.WDL = globalThis.WDL || {});
