/*
 * WDL — Mal Kabul ve Sevkiyat sayfaları (R19–R20). Hesaplar src/core/flows.js.
 * Sipariş seti, başlangıç noktaları ve süre parametreleri Toplama Simülasyonu ile ortaktır.
 */
(function (WDL) {
  'use strict';
  var store = WDL.store, FL = WDL.flows, TM = WDL.timeModel, U = WDL.util;
  var F = {
    inb: { rows: null, name: '', trucks: 12, from: 7, to: 17, docks: '', unloadMin: 2, checkMin: 1, forklifts: 2, speedMps: 2.2, handleSec: 40, liftSecPerLevel: 6, rule: 'nearest', res: null },
    out: { waves: '12, 14, 16, 18', waveCap: '', maxWait: 2, pickers: '', perOrderSec: '', palletFill: 0.8, linesPerPallet: 40, loadMin: 3, docks: '', stagingPallets: '', shiftStart: 8, res: null, days: null, day: 0 }, msg: ''
  };
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function n1(x) { return x === null || x === undefined || !isFinite(x) ? '—' : U.round(x, 1).toLocaleString('tr-TR'); }
  function hm(h) { if (!isFinite(h)) return '—'; var m = Math.round(h * 60); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
  function num(id, label, v, step, ph) { return '<div class="field"><label>' + label + '</label><input type="number" data-fl="' + id + '" step="' + (step || 'any') + '" min="0" value="' + esc(v) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '></div>'; }
  function S() { return WDL.simViews.state; }

  function prereq(needOrders) {
    var miss = [];
    if (!Object.keys(store.plan.addresses || {}).length) miss.push(['adresler', 'address', __('Adres Yönetimi')]);
    if (!store.stock) miss.push([__('stok seti'), 'address', __('Adres Yönetimi → Stok')]);
    if (needOrders && !S().orderSet) miss.push([__('sipariş seti'), 'picking', __('Toplama Simülasyonu')]);
    return miss;
  }

  /** Eksik ön koşullar: ne eksik, nerede tamamlanır (düğmeyle oraya gider) */
  function missBox(miss) {
    return '<div class="info warn"><b>' + __('Önce tamamlanması gerekenler:') + '</b><ul style="margin:6px 0 8px 18px">' + miss.map(function (m) { return '<li>' + esc(m[0]) + ' — ' + esc(m[2]) + '</li>'; }).join('') + '</ul><div class="btnrow">' + miss.filter(function (m, i, a) { return a.findIndex(function (x) { return x[1] === m[1]; }) === i; }).map(function (m) { return '<button type="button" class="btn" data-go="' + m[1] + '">→ ' + esc(m[2].split(' → ')[0]) + '</button>'; }).join('') + '<button type="button" class="btn primary" data-example="1">' + __('Örnek veriyle dene') + '</button></div></div>';
  }

  function renderInbound(el) {
    var I = F.inb, p = store.plan, recv = FL.areaOf(p, 'receiving')[0], dAuto = recv ? FL.doorsNear(p, recv) : 0, miss = prereq(false);
    var h = ('<div class="page"><h1>' + __('Mal Kabul') + '</h1><p class="lead">' + __('Gelen araçların kapı kuyruğu, boşaltma ve forkliftle adrese yerleştirme (putaway). Yerleştirme koridor ağı mesafesiyle hesaplanır; boş adres kalmazsa palet "yer yok" sayılır.') + '</p>');
    if (miss.length) return (el.innerHTML = h + missBox(miss) + '</div>');
    h += '<div class="card"><h3>' + __('Gelen araç verisi') + '</h3>' + (I.rows ? '<p><b>' + I.rows.length + '</b> ' + __('palet satırı · {0} araç ({1})', [new Set(I.rows.map(function (r) { return r.truck; })).size, esc(I.name)]) + '</p>' : ('<p class="hint">' + __('Satır = palet: araç no, geliş saati (SS:DD), SKU, miktar, [palet sayısı].') + '</p>')) + '<div class="form" style="grid-template-columns:repeat(3,1fr)">' + num('inb.trucks', __('Sentetik: araç sayısı'), I.trucks, 1) + num('inb.from', __('İlk geliş (saat)'), I.from, 0.5) + num('inb.to', __('Son geliş (saat)'), I.to, 0.5) + '</div><div class="btnrow"><button class="btn" data-flb="inbimp">' + __('Dosyadan içe aktar') + '</button><button class="btn" data-flb="inbsyn">' + __('Sentetik üret') + '</button></div></div><h3 style="margin-top:20px">' + __('Kaynak ve kurallar (R19)') + '</h3><div class="card"><div class="form" style="grid-template-columns:repeat(4,1fr)">' + num('inb.docks', __('Kapı sayısı'), I.docks, 1, __('boş = planda {0}', [dAuto])) + num('inb.unloadMin', __('Boşaltma (dk/palet)'), I.unloadMin, 0.5) + num('inb.checkMin', __('Kontrol (dk/palet)'), I.checkMin, 0.5) + num('inb.forklifts', __('Forklift'), I.forklifts, 1) + num('inb.speedMps', __('Forklift hızı (m/sn)'), I.speedMps, 0.1) + num('inb.handleSec', __('Alma + bırakma (sn)'), I.handleSec, 1) + num('inb.liftSecPerLevel', __('Kat başı kaldırma (sn)'), I.liftSecPerLevel, 1) + '<div class="field"><label>' + __('Yerleştirme kuralı') + '</label><select data-fl="inb.rule">' + [['nearest', __('Mal kabule en yakın boş adres')], ['abc', __('ABC: hızlı ürün iyi adrese')], ['consolidate', __('Aynı SKU\'nun yanına')]].map(function (o) { return '<option value="' + o[0] + '"' + (I.rule === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div></div>' + (recv ? '' : ('<div class="info warn">' + __('Planda "Mal kabul alanı" yok; mesafeler için bir alan tanımlayın.') + '</div>')) + '<div class="btnrow"><button class="btn primary" data-flb="inbrun"' + (I.rows && recv ? '' : ' disabled') + '>' + __('Mal kabulü simüle et') + '</button></div></div>';
    if (I.res) {
      var r = I.res, mx = Math.max.apply(null, r.hours.map(function (x) { return x.dockUse; }).concat([1]));
      h += '<h3 style="margin-top:20px" data-result="flow" tabindex="-1">' + __('Sonuç') + '</h3>' + WDL.simViews.api.staleNote(r.st) + '<div class="kpi"><div><b>' + r.trucks + ' / ' + r.pallets + '</b><span>' + __('araç / palet') + '</span></div><div><b>' + r.docks + '</b><span>' + __('kapı') + '</span></div><div><b>' + __('{0} dk', [Math.round(r.avgWaitH * 60)]) + '</b><span>' + __('ortalama araç bekleme (en çok {0} dk)', [Math.round(r.maxWaitH * 60)]) + '</span></div><div><b>' + r.putaway + '</b><span>' + __('yerleştirilen palet') + '</span></div><div><b style="color:' + (r.noSpace ? 'var(--danger)' : 'inherit') + '">' + r.noSpace + '</b><span>' + __('yer yok (boş uygun adres {0})', [r.emptyBefore]) + '</span></div><div><b>' + n1(r.avgDistM) + ' m</b><span>' + __('palet başı gidiş-dönüş') + '</span></div><div><b>' + __('{0} sa', [n1(r.forkliftHours)]) + '</b><span>' + __('forklift iş yükü') + '</span></div><div><b>' + hm(r.finishHour) + '</b><span>' + __('son yerleştirme bitişi') + '</span></div></div>' + (r.noSpace ? '<div class="info warn">' + __('{0} palet için boş palet adresi kalmadı — depolama kapasitesi yetersiz (R19.5). Yatırım/büyüme kartında depolama yılını kontrol edin.', [r.noSpace]) + '</div>' : '') + '<p class="hint">' + __('Saatlik kapı kullanımı (kapı başına doluluk)') + '</p><svg viewBox="0 0 720 120" style="width:100%;max-width:760px" role="img" aria-label="' + __a('Kapı kullanımı') + '">' + r.hours.map(function (x, i) { var hh = 90 * x.dockUse / mx; return '<rect x="' + (20 + i * 29) + '" y="' + (100 - hh) + '" width="22" height="' + hh + '" rx="2" fill="#256abf"><title>' + __('{0}:00 · kullanım %{1} · gelen {2}', [i, Math.round(100 * x.dockUse), x.arrivals]) + '</title></rect><text x="' + (31 + i * 29) + '" y="114" font-size="9" text-anchor="middle" fill="#475467">' + i + '</text>'; }).join('') + '</svg><table class="simple"><tr><th>' + __('Araç') + '</th><th>' + __('Geliş') + '</th><th>' + __('Kapı') + '</th><th>' + __('Başlangıç') + '</th><th>' + __('Bekleme') + '</th><th>' + __('Palet') + '</th><th>' + __('Bitiş') + '</th></tr>' + r.truckList.slice(0, 20).map(function (t) { return '<tr><td>' + esc(t.id) + '</td><td>' + hm(t.arrive) + '</td><td>' + t.dock + '</td><td>' + hm(t.start) + '</td><td>' + __('{0} dk', [Math.round(t.wait * 60)]) + '</td><td>' + t.pallets.length + '</td><td>' + hm(t.end) + '</td></tr>'; }).join('') + '</table>';
    }
    el.innerHTML = h + msgBox() + '</div>';
  }

  function renderOutbound(el) {
    var O = F.out, p = store.plan, s = S(), ship = FL.areaOf(p, 'shipping')[0], dAuto = ship ? FL.doorsNear(p, ship) : 0, miss = prereq(true);
    var h = ('<div class="page"><h1>' + __('Sevkiyat') + '</h1><p class="lead">' + __('Siparişler dalgalara eşit gelir; dalga kapasitesini aşan sipariş sonraki dalgaya devreder, k dalga bekleyen sipariş zorunlu seçilir. Toplama bitişi, sevkiyat alanında bekleyen palet ve yükleme kapısı kapasitesi. Gecikme: dalga yüklemesi çıkış saatinden sonra biter.') + '</p>');
    if (miss.length) return (el.innerHTML = h + missBox(miss) + '</div>');
    var lp = s.lastPick ? TM.compute(s.lastPick.res.totals, s.time, WDL.simViews.api.daysInData()) : null;
    h += '<div class="card">' + spanNote() + '<p>' + __('Sipariş seti:') + ' <b>' + esc(s.orderSet.name) + '</b> ' + __('· {0} sipariş{1}', [Object.keys(WDL.orders.byOrder(WDL.simViews.api.orders())).length, lp ? ' ' + __('· son toplama simülasyonu: sipariş başı') + ' <b>' + TM.fmtDuration(lp.perOrderSec) + '</b>' : (' ' + __('· toplama simülasyonu yok (sipariş başı süreyi girin)'))]) + '</p><div class="form" style="grid-template-columns:repeat(4,1fr)"><div class="field"><label>' + __('Çıkış saatleri (dalgalar)') + '</label><input type="text" data-fl="out.waves" value="' + esc(O.waves) + '"></div>' + num('out.waveCap', __('Dalga kapasitesi (palet)'), O.waveCap, 1, __('boş = kapı ve aralıktan')) + num('out.maxWait', __('En çok bekleme (dalga, k)'), O.maxWait, 1, 2) + num('out.shiftStart', __('Toplama başlangıcı (saat)'), O.shiftStart, 0.5) + num('out.pickers', __('Toplamacı'), O.pickers, 1, s.time.pickers || 4) + num('out.perOrderSec', __('Sipariş başı toplama (sn)'), O.perOrderSec, 1, lp ? Math.round(lp.perOrderSec) : 90) + num('out.palletFill', __('Palet doluluk payı (0–1)'), O.palletFill, 0.05) + num('out.linesPerPallet', __('Hacim yoksa: satır / palet'), O.linesPerPallet, 1) + num('out.loadMin', __('Yükleme (dk/palet)'), O.loadMin, 0.5) + num('out.docks', __('Yükleme kapısı'), O.docks, 1, __('boş = planda {0}', [dAuto])) + num('out.stagingPallets', __('Sevkiyat alanı (palet)'), O.stagingPallets, 1, ship ? __('boş = alandan ≈{0}', [Math.floor(ship.length * ship.width * 0.6 / 0.96)]) : __('alan yok')) + '</div><div class="btnrow"><button class="btn primary" data-flb="outrun">' + __('Sevkiyatı simüle et') + '</button></div></div>';
    if (O.res) {
      var r = O.res;
      h += '<h3 style="margin-top:20px" data-result="flow" tabindex="-1">' + __('Sonuç') + '</h3>' + WDL.simViews.api.staleNote(r.st) + daysBlock(O) + '<div class="kpi"><div><b>' + r.pickers + '</b><span>' + __('toplamacı') + (r.pickersGiven ? '' : ' ' + __('(varsayılan)')) + '</span></div><div><b>' + r.pallets + '</b><span>' + __('sevk paleti') + '</span></div><div><b style="color:' + (r.overStaging ? 'var(--danger)' : 'inherit') + '">' + r.stagingPeak + (r.stagingCapacity ? ' / ' + r.stagingCapacity : '') + '</b><span>' + __('sevkiyat alanı zirvesi ({0})', [hm(r.stagingPeakAt)]) + '</span></div><div><b style="color:' + (r.lateWaves ? 'var(--danger)' : 'inherit') + '">' + r.lateWaves + '</b><span>' + __('geciken dalga') + '</span></div><div><b data-ob="maxWait">' + r.maxWait + '</b><span>' + __('en uzun bekleme (dalga; sınır k = {0})', [r.maxWaitWaves]) + '</span></div><div><b data-ob="lateOrders" style="color:' + (r.lateOrders ? 'var(--warn)' : 'inherit') + '">' + r.lateOrders + '</b><span>' + __('geciken sipariş (geldiği dalgada çıkmayan)') + '</span></div><div><b>' + r.docks + '</b><span>' + __('yükleme kapısı') + '</span></div></div>' + (r.overStaging ? ('<div class="info warn">' + __('Sevkiyat alanı zirvede kapasiteyi aşıyor: dalga sayısını artırın, toplamayı dalgaya yakın başlatın veya alanı büyütün.') + '</div>') : '') + (r.forcedOverOrders ? '<div class="info warn" data-ob="overcap"><b>' + __('Kapasite yetmedi.') + '</b> ' + (r.maxWaitWaves ? __('{0} dalgada {1} dalga bekleyen {2} sipariş kapasite aşılarak zorunlu seçildi; dalga kapasitesi toplam {3} palet aşıldı.', [r.overCapWaves, r.maxWaitWaves, r.forcedOverOrders, r.overPallets]) : __('Devretme kapalı (k = 0): {0} dalgada {1} sipariş kapasite aşılarak gönderildi; dalga kapasitesi toplam {2} palet aşıldı.', [r.overCapWaves, r.forcedOverOrders, r.overPallets])) + ' ' + __('Bu dalgaların yüklemesi önceki çıkıştan önce başlamak zorunda kalır: kapı, dalga ya da kapasiteyi artırın veya k sınırını gevşetin.') + '</div>' : '') + (r.leftover.length ? '<div class="info warn" data-ob="leftover">' + __('{0} sipariş ({1} palet) son dalgaya da sığmadı; gün sonunda devreder ve geciken sayılır.', [r.leftover.length, r.leftover.reduce(function (a, o) { return a + o.pallets; }, 0)]) + '</div>' : '') + (r.unknownVolLines ? '<div class="info warn">' + __('{0} satırda SKU hacmi yok; palet sayısı "satır / palet" ile tahmin edildi.', [r.unknownVolLines]) + '</div>' : '') + '<table class="simple"><tr><th>' + __('Çıkış') + '</th><th>' + __('Gelen') + '</th><th>' + __('Devralınan') + '</th><th>' + __('Çıkan sipariş') + '</th><th>' + __('Devreden') + '</th><th>' + __('Satır') + '</th><th>' + __('Palet / kapasite') + '</th><th>' + __('Toplama bitişi') + '</th><th>' + __('Yükleme') + '</th><th>' + __('Durum') + '</th></tr>' + r.waves.map(function (w) { return '<tr><td><b>' + hm(w.departure) + '</b></td><td>' + w.arrived + '</td><td>' + w.carriedIn + '</td><td>' + w.orders.length + (w.forced && r.maxWaitWaves ? ' <span class="hint">' + __('({0} zorunlu)', [w.forced]) + '</span>' : '') + '</td><td>' + w.carriedOut + '</td><td>' + w.lines + '</td><td' + (w.forcedOver ? ' style="color:var(--danger)"' : '') + '>' + w.pallets + ' / ' + (isFinite(w.capacity) ? w.capacity : '∞') + '</td><td>' + hm(w.ready) + '</td><td>' + hm(w.loadStart) + '–' + hm(w.loadEnd) + '</td><td>' + (w.late ? '<b style="color:var(--danger)">' + __('{0} dk gecikme', [Math.round(w.lateH * 60)]) + '</b>' : __('zamanında')) + '</td></tr>'; }).join('') + '</table>';
    }
    el.innerHTML = h + msgBox() + '</div>';
  }

  /** R20.8 Gün gün özet: dönem göstergeleri, günlerin tablosu ve ayrıntısı açılan gün */
  function daysBlock(O) {
    var D = O.days; if (!D) return '';
    var un = D.undated ? '<div class="info warn" data-ob="undated">' + __('{0} siparişin tarihi yok; hangi güne ait olduğu bilinmediği için hesaba girmedi.', [D.undated]) + '</div>' : '';
    if (D.days.length < 2) return un;
    var mx = Math.max.apply(null, D.days.map(function (x) { return x.res.stagingPeak; }).concat([1]));
    var h = '<div class="kpi" data-ob="period"><div><b>' + D.days.length + '</b><span>' + __('gün ({0} → {1})', [D.days[0].date, D.days[D.days.length - 1].date]) + '</span></div><div><b>' + n1(D.avgPallets) + '</b><span>' + __('günde ortalama sevk paleti') + '</span></div><div><b>' + D.days[D.busiest].res.stagingPeak + '</b><span>' + __('dönemin alan zirvesi (palet, {0})', [D.days[D.busiest].date]) + '</span></div><div><b data-ob="lateDays" style="color:' + (D.lateDays ? 'var(--danger)' : 'inherit') + '">' + D.lateDays + '</b><span>' + __('dalgası geciken gün') + '</span></div><div><b data-ob="carriedOver" style="color:' + (D.carriedOver ? 'var(--warn)' : 'inherit') + '">' + D.carriedOver + '</b><span>' + __('ertesi güne devreden sipariş') + '</span></div></div>';
    h += '<details class="card"' + (O.dayOpen ? ' open' : '') + ' data-daylist="1"><summary><b>' + __('Günler') + '</b> <span class="hint">' + __('{0} gün; satırdaki düğme o günün dalgalarını açar', [D.days.length]) + '</span></summary><div style="overflow:auto;max-height:340px"><table class="simple"><tr><th>' + __('Gün') + '</th><th>' + __('Sipariş') + '</th><th>' + __('Dünden devreden') + '</th><th>' + __('Palet') + '</th><th>' + __('Alan zirvesi') + '</th><th>' + __('Geciken dalga') + '</th><th>' + __('Yarına kalan') + '</th><th></th></tr>' + D.days.map(function (x, i) {
      var r = x.res; return '<tr' + (i === O.day ? ' style="background:var(--accent-weak, #e8f0fb)"' : '') + '><td><b>' + esc(x.date) + '</b></td><td>' + r.orders + '</td><td>' + r.carriedIn + '</td><td>' + r.pallets + '</td><td>' + r.stagingPeak + ' <span aria-hidden="true" style="display:inline-block;height:8px;background:#256abf;border-radius:2px;width:' + Math.round(60 * r.stagingPeak / mx) + 'px"></span></td><td' + (r.lateWaves ? ' style="color:var(--danger)"' : '') + '>' + r.lateWaves + '</td><td>' + r.leftover.length + '</td><td><button type="button" class="btn" data-flb="outday" data-day="' + i + '" aria-label="' + __a('{0} gününün dalgalarını göster', [x.date]) + '"' + (i === O.day ? ' disabled' : '') + '>' + __('Göster') + '</button></td></tr>';
    }).join('') + '</table></div></details>';
    return un + h + '<h3 style="margin-top:16px" data-ob="dayTitle">' + (O.day === D.busiest ? __('{0} günü (alanın en dolu olduğu gün)', [D.days[O.day].date]) : __('{0} günü', [D.days[O.day].date])) + '</h3>';
  }

  function read() {
    document.querySelectorAll('[data-fl]').forEach(function (i) {
      var k = i.getAttribute('data-fl').split('.'), o = F[k[0]];
      o[k[1]] = i.type === 'number' ? (i.value === '' ? '' : Number(i.value)) : i.value;
    });
  }
  function rerender() { WDL.ui.rerenderView(); }
  function msgBox() { var t = F.msg; F.msg = ''; if (!t) return ''; WDL.ui.notice(t); return '<div class="info">' + esc(t) + '</div>'; }
  /** Alan denetimi: boş alan varsayılanı kullanır; yazılan değer sınır dışındaysa sessizce değiştirilmez, hata verilir */
  function need(v, label, min, max) {
    if (v === '' || v === null || v === undefined) return null;
    if (!(v >= min) || (max !== undefined && v > max)) throw new Error(max !== undefined ? __('{0} {1} ile {2} arasında olmalı.', [label, n2(min), n2(max)]) : __('{0} en az {1} olmalı.', [label, n2(min)]));
    return v;
  }
  function n2(x) { return Number(x).toLocaleString('tr-TR'); }
  /** Hesaba giren dönem: tarihli set gün gün hesaplanır (R20.8) */
  function daySpan() {
    var o = WDL.simViews.api.orders(), d = WDL.orders.dateRange(o.lines), n = Object.keys(WDL.orders.byOrder(o)).length;
    return { orders: n, days: d.days, from: d.from, to: d.to };
  }
  function spanNote() {
    var d = daySpan();
    if (d.days < 2) return d.days ? '<p class="hint">' + __('Hesaba giren: {0} günü, {1} sipariş.', [d.from, d.orders]) + '</p>' : '';
    return '<p class="hint" data-ob="span">' + __('Hesaba giren: {0} → {1}, {2} gün, {3} sipariş (günde ortalama {4}). Her gün kendi siparişiyle ayrı hesaplanır; akşam sığmayan sipariş ertesi günün ilk dalgasına geçer.', [d.from, d.to, d.days, d.orders, n1(d.orders / d.days)]) + '</p>';
  }

  function onClick(e) {
    var b = e.target.closest('[data-flb]'); if (!b) return;
    var done = false;
    handle(b, function () { done = true; });
    // Sonuç üretildiyse sonuç başlığına, üretilmediyse basılan düğmeye (ekran yeniden çizildi)
    setTimeout(function () {
      var x = done && document.querySelector('#view-module [data-result=flow]') || document.querySelector('#view-module [data-flb="' + b.getAttribute('data-flb') + '"]');
      if (x && document.activeElement === document.body) { x.focus({ preventScroll: true }); if (done) x.scrollIntoView({ block: 'start' }); }
    }, 0);
  }
  function handle(b, finished) {
    var k = b.getAttribute('data-flb'), I = F.inb, O = F.out, s = S();
    try {
      read();
      if (k === 'inbsyn') { I.rows = FL.syntheticInbound(store.stock.plan, { trucks: need(I.trucks, __('Sentetik: araç sayısı'), 1, 500) || 12, from: I.from, to: I.to }); I.name = __('sentetik'); I.res = null; rerender(); }
      if (k === 'inbimp') WDL.importer.open({ title: __('Gelen araç verisi (mal kabul)'), fields: [
        { key: 'truck', label: __('Araç / irsaliye no'), required: true, aliases: ['arac', 'aracno', 'plaka', 'irsaliye', 'truck'] },
        { key: 'time', label: __('Geliş saati'), required: true, aliases: ['saat', 'gelis', 'gelissaati', 'zaman', 'time', 'randevu'] },
        { key: 'sku', label: 'SKU', required: true, aliases: ['urun', 'urunkodu', 'malzeme', 'stokkodu'] },
        { key: 'qty', label: __('Miktar'), aliases: ['adet', 'miktar', 'qty'] },
        { key: 'pallets', label: __('Palet sayısı'), aliases: ['palet', 'paletsayisi', 'pallets'] }],
        onDone: function (arr, name) { var rows = WDL.importer.toObjects(arr); I.rows = rows; I.name = name; I.res = null; F.msg = __('{0} satır alındı.', [rows.length]); rerender(); } });
      if (k === 'inbrun') {
        I.res = null;
        need(I.docks, __('Kapı sayısı'), 1); need(I.forklifts, __('Forklift'), 1); need(I.speedMps, __('Forklift hızı (m/sn)'), 0.1);
        [['unloadMin', __('Boşaltma (dk/palet)')], ['checkMin', __('Kontrol (dk/palet)')], ['handleSec', __('Alma + bırakma (sn)')], ['liftSecPerLevel', __('Kat başı kaldırma (sn)')]].forEach(function (x) { need(I[x[0]], x[1], 0); });
        I.res = FL.inbound({ plan: store.plan, stockSet: store.stock.plan, orderSet: s.orderSet ? WDL.simViews.api.orders() : null }, I.rows,
          { docks: I.docks || null, unloadMin: I.unloadMin, checkMin: I.checkMin, forklifts: Math.max(1, I.forklifts || 1), speedMps: I.speedMps || 2.2, handleSec: I.handleSec, liftSecPerLevel: I.liftSecPerLevel, rule: I.rule });
        if (I.res.badTime) F.msg = __('{0} satırın geliş saati okunamadı ve atlandı.', [I.res.badTime]);
        I.res.st = WDL.simViews.api.stamp(); finished(); rerender();
      }
      if (k === 'outday' && O.days) { O.day = +b.getAttribute('data-day'); O.dayOpen = true; O.res = O.days.days[O.day].res; rerender(); }
      if (k === 'outrun') {
        O.res = O.days = null;
        need(O.pickers, __('Toplamacı'), 1); need(O.docks, __('Yükleme kapısı'), 1); need(O.perOrderSec, __('Sipariş başı toplama (sn)'), 1); need(O.palletFill, __('Palet doluluk payı (0–1)'), 0.01, 1);
        need(O.linesPerPallet, __('Hacim yoksa: satır / palet'), 1); need(O.loadMin, __('Yükleme (dk/palet)'), 0); need(O.stagingPallets, __('Sevkiyat alanı (palet)'), 1); need(O.shiftStart, __('Toplama başlangıcı (saat)'), 0, 24);
        need(O.waveCap, __('Dalga kapasitesi (palet)'), 1); need(O.maxWait, __('En çok bekleme (dalga, k)'), 0, 20);
        if (O.maxWait !== '' && O.maxWait !== null && !Number.isInteger(O.maxWait)) throw new Error(__('{0} tam sayı olmalı.', [__('En çok bekleme (dalga, k)')]));
        var waves = String(O.waves).split(/[,; ]+/).filter(Boolean).map(FL.hourOf);
        if (!waves.length || waves.some(function (x) { return !(x >= 0 && x <= 24); })) throw new Error(__('Çıkış saatleri 0–24 arası olmalı (ör. 12, 14:30, 18).'));
        var lp = s.lastPick ? TM.compute(s.lastPick.res.totals, s.time, WDL.simViews.api.daysInData()) : null;
        O.days = FL.outboundDays({ plan: store.plan, stockSet: store.stock.plan, orderSet: WDL.simViews.api.orders() }, { waves: waves, shiftStart: O.shiftStart, pickers: O.pickers || s.time.pickers || 4, perOrderSec: O.perOrderSec || (lp ? lp.perOrderSec : 90),
          palletFill: O.palletFill || 0.8, linesPerPallet: O.linesPerPallet || 40, loadMin: O.loadMin, docks: O.docks || null, stagingPallets: O.stagingPallets || null, waveCapPallets: O.waveCap || null, maxWaitWaves: O.maxWait === '' || O.maxWait === null ? FL.DEFAULTS.outbound.maxWaitWaves : O.maxWait });
        if (!O.days.days.length) { O.days = null; throw new Error(__('Seçilen dönemde sipariş yok.')); }
        var stm = WDL.simViews.api.stamp(); O.day = O.days.busiest; O.dayOpen = false;
        O.days.days.forEach(function (x) { x.res.st = stm; x.res.pickers = O.pickers || s.time.pickers || 4; x.res.pickersGiven = !!(O.pickers || s.time.pickers); });
        O.res = O.days.days[O.day].res;
        finished(); rerender();
      }
    } catch (err) { F.msg = __('Hata: {0}', [err.message]); rerender(); }
  }

  WDL.flowViews = { IDS: ['inbound', 'outbound'], prereq: prereq, missBox: missBox, render: function (id, el) { WDL.simViews.ensure().then(function () { if (id === 'inbound') renderInbound(el); else renderOutbound(el); }); }, onClick: onClick, state: F };
})(globalThis.WDL = globalThis.WDL || {});
