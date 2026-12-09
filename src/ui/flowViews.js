/*
 * WDL — Mal Kabul ve Sevkiyat sayfaları (R19–R20). Hesaplar src/core/flows.js.
 * Sipariş seti, başlangıç noktaları ve süre parametreleri Toplama Simülasyonu ile ortaktır.
 */
(function (WDL) {
  'use strict';
  var store = WDL.store, FL = WDL.flows, TM = WDL.timeModel, U = WDL.util;
  var F = {
    inb: { rows: null, name: '', trucks: 12, from: 7, to: 17, docks: '', unloadMin: 2, checkMin: 1, forklifts: 2, speedMps: 2.2, handleSec: 40, liftSecPerLevel: 6, rule: 'nearest', res: null },
    out: { waves: '12, 14, 16, 18', pickers: '', perOrderSec: '', palletFill: 0.8, linesPerPallet: 40, loadMin: 3, docks: '', stagingPallets: '', shiftStart: 8, res: null }, msg: ''
  };
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function n1(x) { return x === null || x === undefined || !isFinite(x) ? '—' : U.round(x, 1).toLocaleString('tr-TR'); }
  function hm(h) { if (!isFinite(h)) return '—'; var m = Math.round(h * 60); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
  function num(id, label, v, step, ph) { return '<div class="field"><label>' + label + '</label><input type="number" data-fl="' + id + '" step="' + (step || 'any') + '" min="0" value="' + esc(v) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '></div>'; }
  function S() { return WDL.simViews.state; }

  function prereq(needOrders) {
    var miss = [];
    if (!Object.keys(store.plan.addresses || {}).length) miss.push(['adresler', 'address', 'Adres Yönetimi']);
    if (!store.stock) miss.push(['stok seti', 'address', 'Adres Yönetimi → Stok']);
    if (needOrders && !S().orderSet) miss.push(['sipariş seti', 'picking', 'Toplama Simülasyonu']);
    return miss;
  }

  /** Eksik ön koşullar: ne eksik, nerede tamamlanır (düğmeyle oraya gider) */
  function missBox(miss) {
    return '<div class="info warn"><b>Önce tamamlanması gerekenler:</b><ul style="margin:6px 0 8px 18px">' + miss.map(function (m) { return '<li>' + esc(m[0]) + ' — ' + esc(m[2]) + '</li>'; }).join('') + '</ul>' +
      '<div class="btnrow">' + miss.filter(function (m, i, a) { return a.findIndex(function (x) { return x[1] === m[1]; }) === i; }).map(function (m) { return '<button type="button" class="btn" data-go="' + m[1] + '">' + esc(m[2].split(' → ')[0]) + '\'ne git</button>'; }).join('') +
      '<button type="button" class="btn primary" data-example="1">Örnek veriyle dene</button></div></div>';
  }

  function renderInbound(el) {
    var I = F.inb, p = store.plan, recv = FL.areaOf(p, 'receiving')[0], dAuto = recv ? FL.doorsNear(p, recv) : 0, miss = prereq(false);
    var h = '<div class="page"><h1>Mal Kabul</h1><p class="lead">Gelen araçların kapı kuyruğu, boşaltma ve forkliftle adrese yerleştirme (putaway). Yerleştirme koridor ağı mesafesiyle hesaplanır; boş adres kalmazsa palet "yer yok" sayılır.</p>';
    if (miss.length) return (el.innerHTML = h + missBox(miss) + '</div>');
    h += '<div class="card"><h3>Gelen araç verisi</h3>' + (I.rows ? '<p><b>' + I.rows.length + '</b> palet satırı · ' + new Set(I.rows.map(function (r) { return r.truck; })).size + ' araç (' + esc(I.name) + ')</p>' : '<p class="hint">Satır = palet: araç no, geliş saati (SS:DD), SKU, miktar, [palet sayısı].</p>') +
      '<div class="form" style="grid-template-columns:repeat(3,1fr)">' + num('inb.trucks', 'Sentetik: araç sayısı', I.trucks, 1) + num('inb.from', 'İlk geliş (saat)', I.from, 0.5) + num('inb.to', 'Son geliş (saat)', I.to, 0.5) + '</div>' +
      '<div class="btnrow"><button class="btn" data-flb="inbimp">Dosyadan içe aktar</button><button class="btn" data-flb="inbsyn">Sentetik üret</button></div></div>' +
      '<h3 style="margin-top:20px">Kaynak ve kurallar (R19)</h3><div class="card"><div class="form" style="grid-template-columns:repeat(4,1fr)">' +
      num('inb.docks', 'Kapı sayısı', I.docks, 1, 'boş = planda ' + dAuto) + num('inb.unloadMin', 'Boşaltma (dk/palet)', I.unloadMin, 0.5) + num('inb.checkMin', 'Kontrol (dk/palet)', I.checkMin, 0.5) + num('inb.forklifts', 'Forklift', I.forklifts, 1) +
      num('inb.speedMps', 'Forklift hızı (m/sn)', I.speedMps, 0.1) + num('inb.handleSec', 'Alma + bırakma (sn)', I.handleSec, 1) + num('inb.liftSecPerLevel', 'Kat başı kaldırma (sn)', I.liftSecPerLevel, 1) +
      '<div class="field"><label>Yerleştirme kuralı</label><select data-fl="inb.rule">' + [['nearest', 'Mal kabule en yakın boş adres'], ['abc', 'ABC: hızlı ürün iyi adrese'], ['consolidate', 'Aynı SKU\'nun yanına']].map(function (o) { return '<option value="' + o[0] + '"' + (I.rule === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div></div>' +
      (recv ? '' : '<div class="info warn">Planda "Mal kabul alanı" yok; mesafeler için bir alan tanımlayın.</div>') +
      '<div class="btnrow"><button class="btn primary" data-flb="inbrun"' + (I.rows && recv ? '' : ' disabled') + '>Mal kabulü simüle et</button></div></div>';
    if (I.res) {
      var r = I.res, mx = Math.max.apply(null, r.hours.map(function (x) { return x.dockUse; }).concat([1]));
      h += '<h3 style="margin-top:20px">Sonuç</h3><div class="kpi"><div><b>' + r.trucks + ' / ' + r.pallets + '</b><span>araç / palet</span></div><div><b>' + r.docks + '</b><span>kapı</span></div><div><b>' + Math.round(r.avgWaitH * 60) + ' dk</b><span>ortalama araç bekleme (en çok ' + Math.round(r.maxWaitH * 60) + ' dk)</span></div>' +
        '<div><b>' + r.putaway + '</b><span>yerleştirilen palet</span></div><div><b style="color:' + (r.noSpace ? 'var(--danger)' : 'inherit') + '">' + r.noSpace + '</b><span>yer yok (boş uygun adres ' + r.emptyBefore + ')</span></div><div><b>' + n1(r.avgDistM) + ' m</b><span>palet başı gidiş-dönüş</span></div><div><b>' + n1(r.forkliftHours) + ' sa</b><span>forklift iş yükü</span></div><div><b>' + hm(r.finishHour) + '</b><span>son yerleştirme bitişi</span></div></div>' +
        (r.noSpace ? '<div class="info warn">' + r.noSpace + ' palet için boş palet adresi kalmadı — depolama kapasitesi yetersiz (R19.5). Yatırım/büyüme kartında depolama yılını kontrol edin.</div>' : '') +
        '<p class="hint">Saatlik kapı kullanımı (kapı başına doluluk)</p><svg viewBox="0 0 720 120" style="width:100%;max-width:760px" role="img" aria-label="Kapı kullanımı">' + r.hours.map(function (x, i) { var hh = 90 * x.dockUse / mx; return '<rect x="' + (20 + i * 29) + '" y="' + (100 - hh) + '" width="22" height="' + hh + '" rx="2" fill="#256abf"><title>' + i + ':00 · kullanım %' + Math.round(100 * x.dockUse) + ' · gelen ' + x.arrivals + '</title></rect><text x="' + (31 + i * 29) + '" y="114" font-size="9" text-anchor="middle" fill="#475467">' + i + '</text>'; }).join('') + '</svg>' +
        '<table class="simple"><tr><th>Araç</th><th>Geliş</th><th>Kapı</th><th>Başlangıç</th><th>Bekleme</th><th>Palet</th><th>Bitiş</th></tr>' + r.truckList.slice(0, 20).map(function (t) { return '<tr><td>' + esc(t.id) + '</td><td>' + hm(t.arrive) + '</td><td>' + t.dock + '</td><td>' + hm(t.start) + '</td><td>' + Math.round(t.wait * 60) + ' dk</td><td>' + t.pallets.length + '</td><td>' + hm(t.end) + '</td></tr>'; }).join('') + '</table>';
    }
    el.innerHTML = h + (F.msg ? '<div class="info">' + esc(F.msg) + '</div>' : '') + '</div>'; F.msg = '';
  }

  function renderOutbound(el) {
    var O = F.out, p = store.plan, s = S(), ship = FL.areaOf(p, 'shipping')[0], dAuto = ship ? FL.doorsNear(p, ship) : 0, miss = prereq(true);
    var h = '<div class="page"><h1>Sevkiyat</h1><p class="lead">Siparişlerin çıkış dalgalarına dağılımı, toplama bitişi, sevkiyat alanında bekleyen palet ve yükleme kapısı kapasitesi. Gecikme: dalga yüklemesi çıkış saatinden sonra biter.</p>';
    if (miss.length) return (el.innerHTML = h + missBox(miss) + '</div>');
    var lp = s.lastPick ? TM.compute(s.lastPick.res.totals, s.time, WDL.simViews.api.daysInData()) : null;
    h += '<div class="card"><p>Sipariş seti: <b>' + esc(s.orderSet.name) + '</b> · ' + Object.keys(WDL.orders.byOrder(WDL.simViews.api.orders())).length + ' sipariş' + (lp ? ' · son toplama simülasyonu: sipariş başı <b>' + TM.fmtDuration(lp.perOrderSec) + '</b>' : ' · toplama simülasyonu yok (sipariş başı süreyi girin)') + '</p><div class="form" style="grid-template-columns:repeat(4,1fr)">' +
      '<div class="field"><label>Çıkış saatleri (dalgalar)</label><input type="text" data-fl="out.waves" value="' + esc(O.waves) + '"></div>' + num('out.shiftStart', 'Toplama başlangıcı (saat)', O.shiftStart, 0.5) +
      num('out.pickers', 'Toplamacı', O.pickers, 1, s.time.pickers || 4) + num('out.perOrderSec', 'Sipariş başı toplama (sn)', O.perOrderSec, 1, lp ? Math.round(lp.perOrderSec) : 90) +
      num('out.palletFill', 'Palet doluluk payı (0–1)', O.palletFill, 0.05) + num('out.linesPerPallet', 'Hacim yoksa: satır / palet', O.linesPerPallet, 1) + num('out.loadMin', 'Yükleme (dk/palet)', O.loadMin, 0.5) + num('out.docks', 'Yükleme kapısı', O.docks, 1, 'boş = planda ' + dAuto) +
      num('out.stagingPallets', 'Sevkiyat alanı (palet)', O.stagingPallets, 1, ship ? 'boş = alandan ≈' + Math.floor(ship.length * ship.width * 0.6 / 0.96) : 'alan yok') + '</div>' +
      '<div class="btnrow"><button class="btn primary" data-flb="outrun">Sevkiyatı simüle et</button></div></div>';
    if (O.res) {
      var r = O.res;
      h += '<h3 style="margin-top:20px">Sonuç</h3><div class="kpi"><div><b>' + r.pallets + '</b><span>sevk paleti</span></div><div><b style="color:' + (r.overStaging ? 'var(--danger)' : 'inherit') + '">' + r.stagingPeak + (r.stagingCapacity ? ' / ' + r.stagingCapacity : '') + '</b><span>sevkiyat alanı zirvesi (' + hm(r.stagingPeakAt) + ')</span></div><div><b style="color:' + (r.lateWaves ? 'var(--danger)' : 'inherit') + '">' + r.lateWaves + '</b><span>geciken dalga</span></div><div><b>' + r.docks + '</b><span>yükleme kapısı</span></div></div>' +
        (r.overStaging ? '<div class="info warn">Sevkiyat alanı zirvede kapasiteyi aşıyor: dalga sayısını artırın, toplamayı dalgaya yakın başlatın veya alanı büyütün.</div>' : '') +
        (r.unknownVolLines ? '<div class="info warn">' + r.unknownVolLines + ' satırda SKU hacmi yok; palet sayısı "satır / palet" ile tahmin edildi.</div>' : '') +
        '<table class="simple"><tr><th>Çıkış</th><th>Sipariş</th><th>Satır</th><th>Palet</th><th>Toplama bitişi</th><th>Yükleme</th><th>Durum</th></tr>' + r.waves.map(function (w) { return '<tr><td><b>' + hm(w.departure) + '</b></td><td>' + w.orders.length + '</td><td>' + w.lines + '</td><td>' + w.pallets + '</td><td>' + hm(w.ready) + '</td><td>' + hm(w.loadStart) + '–' + hm(w.loadEnd) + '</td><td>' + (w.late ? '<b style="color:var(--danger)">' + Math.round(w.lateH * 60) + ' dk gecikme</b>' : 'zamanında') + '</td></tr>'; }).join('') + '</table>';
    }
    el.innerHTML = h + (F.msg ? '<div class="info">' + esc(F.msg) + '</div>' : '') + '</div>'; F.msg = '';
  }

  function read() {
    document.querySelectorAll('[data-fl]').forEach(function (i) {
      var k = i.getAttribute('data-fl').split('.'), o = F[k[0]];
      o[k[1]] = i.type === 'number' ? (i.value === '' ? '' : Number(i.value)) : i.value;
    });
  }
  function rerender() { WDL.ui.showView(WDL.ui.activeView); }

  function onClick(e) {
    var b = e.target.closest('[data-flb]'); if (!b) return;
    var k = b.getAttribute('data-flb'), I = F.inb, O = F.out, s = S();
    try {
      read();
      if (k === 'inbsyn') { I.rows = FL.syntheticInbound(store.stock.plan, { trucks: I.trucks || 12, from: I.from, to: I.to }); I.name = 'sentetik'; I.res = null; rerender(); }
      if (k === 'inbimp') WDL.importer.open({ title: 'Gelen araç verisi (mal kabul)', fields: [
        { key: 'truck', label: 'Araç / irsaliye no', required: true, aliases: ['arac', 'aracno', 'plaka', 'irsaliye', 'truck'] },
        { key: 'time', label: 'Geliş saati', required: true, aliases: ['saat', 'gelis', 'gelissaati', 'zaman', 'time', 'randevu'] },
        { key: 'sku', label: 'SKU', required: true, aliases: ['urun', 'urunkodu', 'malzeme', 'stokkodu'] },
        { key: 'qty', label: 'Miktar', aliases: ['adet', 'miktar', 'qty'] },
        { key: 'pallets', label: 'Palet sayısı', aliases: ['palet', 'paletsayisi', 'pallets'] }],
        onDone: function (rows, name) { I.rows = rows; I.name = name; I.res = null; F.msg = rows.length + ' satır alındı.'; rerender(); } });
      if (k === 'inbrun') {
        I.res = FL.inbound({ plan: store.plan, stockSet: store.stock.plan, orderSet: s.orderSet ? WDL.simViews.api.orders() : null }, I.rows,
          { docks: I.docks || null, unloadMin: I.unloadMin, checkMin: I.checkMin, forklifts: Math.max(1, I.forklifts || 1), speedMps: I.speedMps || 2.2, handleSec: I.handleSec, liftSecPerLevel: I.liftSecPerLevel, rule: I.rule });
        if (I.res.badTime) F.msg = I.res.badTime + ' satırın geliş saati okunamadı ve atlandı.';
        rerender();
      }
      if (k === 'outrun') {
        var waves = String(O.waves).split(/[,; ]+/).filter(Boolean).map(FL.hourOf);
        if (!waves.length || waves.some(function (x) { return !(x >= 0 && x <= 24); })) throw new Error('Çıkış saatleri 0–24 arası olmalı (ör. 12, 14:30, 18).');
        var lp = s.lastPick ? TM.compute(s.lastPick.res.totals, s.time, WDL.simViews.api.daysInData()) : null;
        O.res = FL.outbound({ plan: store.plan, stockSet: store.stock.plan, orderSet: WDL.simViews.api.orders() }, { waves: waves, shiftStart: O.shiftStart, pickers: O.pickers || s.time.pickers || 4, perOrderSec: O.perOrderSec || (lp ? lp.perOrderSec : 90),
          palletFill: O.palletFill || 0.8, linesPerPallet: O.linesPerPallet || 40, loadMin: O.loadMin, docks: O.docks || null, stagingPallets: O.stagingPallets || null });
        rerender();
      }
    } catch (err) { F.msg = 'Hata: ' + err.message; rerender(); }
  }

  WDL.flowViews = { IDS: ['inbound', 'outbound'], render: function (id, el) { WDL.simViews.ensure().then(function () { if (id === 'inbound') renderInbound(el); else renderOutbound(el); }); }, onClick: onClick, state: F };
})(globalThis.WDL = globalThis.WDL || {});
