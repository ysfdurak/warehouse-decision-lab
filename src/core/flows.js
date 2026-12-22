/*
 * WDL — Mal kabul ve sevkiyat akışları (R19–R20)
 *
 * R19 MAL KABUL
 *  R19.1 Gelen araçlar kapı sırasına geliş saatine göre girer (ilk gelen ilk); boş kapı yoksa bekler.
 *  R19.2 Boşaltma süresi = palet × (boşaltma + kontrol) dk. Palet, boşaltılınca yerleştirmeye hazırdır.
 *  R19.3 Yerleştirme kuralı: 'nearest' (mal kabul noktasına en yakın boş palet adresi), 'abc' (A sınıfı ürün
 *        en iyi skorlu boş adrese, C en kötüye), 'consolidate' (aynı SKU'nun mevcut adresine en yakın boş adres;
 *        SKU yoksa en yakın). Uygun adres: aktif, palet tipi (minirack hariç), boş (taşıyıcı yok).
 *  R19.4 Forklift görevi = gidiş-dönüş koridor ağı mesafesi / hız + alma/bırakma + kat başı kaldırma süresi.
 *        Görevler hazır olma sırasıyla ilk boşalan forklifte verilir.
 *  R19.5 Boş adres kalmazsa palet "yer yok" sayılır — sessizce yerleştirilmez.
 * R20 SEVKİYAT
 *  R20.1 Geliş dalgası: siparişler geliş sırasıyla (R7.30 FIFO anahtarı: tarih, sonra sipariş no) dalgalara
 *        eşit sayıda gelir; sipariş geldiği dalgada çıkmaya adaydır (gün içine eşit yayılan sipariş akışı varsayımı).
 *  R20.2 Palet sayısı = sipariş hacmi / (palet hacmi × doluluk); hacim yoksa satır / (palet başına satır).
 *  R20.3 Toplama, dalga sırasıyla vardiya başından itibaren kapasiteyle ilerler (sipariş başı süre, toplamacı).
 *  R20.4 Dalga hazır = son siparişi toplandığında; yükleme = palet × yükleme dk / kapı sayısı;
 *        gecikme = hazır + yükleme > çıkış saati. Sevkiyat alanında palet, toplandığı andan yüklenene kadar durur.
 *  R20.5 Alan kapasitesi = sevkiyat alanı m² × kullanım payı / palet taban alanı (1,2 × 0,8 m) veya elle.
 *  R20.6 Dalga kapasitesi ve devretme: dalga en çok "kapasite" palet götürür (elle; boşsa önceki çıkıştan bu çıkışa
 *        kadar yüklenebilen palet = kapı × aralık saat × 60 / yükleme dk). Aday sipariş, en eskiden başlayarak
 *        (bekleyen önce, sonra FIFO) kalan kapasiteye sığıyorsa seçilir; sığmayan sonraki dalgaya devreder,
 *        arkadaki küçük sipariş boşluğu doldurabilir. Son dalgaya da sığmayan "gün sonunda devreden" sayılır.
 *  R20.7 Katı yaş sınırı k (Grosz ve Schnaars 2026, "FDGA-Cutoff"): bir sipariş en çok k dalga bekler. k dalgadır
 *        bekleyen sipariş o dalgada kapasiteye bakılmadan ZORUNLU seçilir; kapasite aşılırsa sessiz geçilmez,
 *        sonuç "kapasite yetmedi" uyarısıyla aşılan palet ve sipariş sayısını yazar. k = 0: devretme yok (her sipariş
 *        geldiği dalgada çıkar; eski eşit dağıtım). R7.30 yaş ağırlığı yumuşak önceliktir (toplama partisi), R20.7
 *        katı sınırdır (sevkiyat dalgası); ikisinde yaş aynı anahtar ve birimle (kaç parti / dalga geride) ölçülür.
 *  R20.8 Gün gün hesap: tarihli sette her gün yalnız o günün siparişiyle, kendi dalgalarında hesaplanır (sipariş günü =
 *        en erken satır tarihi). Son dalgaya sığmayan sipariş, verideki bir sonraki günün ilk dalgasına yaşıyla devreder;
 *        R20.7 yaşı gün atlayınca sıfırlanmaz. Tarihsiz sette tek gün vardır; karışık sette tarihsiz sipariş hesaba girmez, sayısı yazılır.
 */
(function (WDL) {
  'use strict';
  var N = WDL.network, M = WDL.model, ST = WDL.stock, SL = WDL.slotting, PK = WDL.picking;

  function areaOf(plan, subtype) { return Object.values(plan.objects).filter(function (o) { return o.type === 'area' && o.subtype === subtype; }); }
  function doorsNear(plan, area) {
    if (!area) return 0;
    var bb = WDL.geometry.aabb(area);
    return Object.values(plan.objects).filter(function (o) { if (o.type !== 'door') return false; var c = WDL.geometry.center(o); return c.x >= bb.minX - 2 && c.x <= bb.maxX + 2 && c.y >= bb.minY - 2 && c.y <= bb.maxY + 2; }).length;
  }

  // ---------------- Mal kabul ----------------
  /** Varsayılanlar (parametre: params.js) */
  var DEFAULTS = {
    inbound: { unloadMin: 2, checkMin: 1, forklifts: 2, speedMps: 2.2, handleSec: 40, liftSecPerLevel: 6 },
    outbound: { waves: [12, 14, 16, 18], waveCapPallets: null, maxWaitWaves: 2, palletM3: 1.44, palletFill: 0.8, linesPerPallet: 40, loadMin: 3, usable: 0.6, palletFootM2: 0.96, shiftStart: 8, pickers: 4, perOrderSec: 90 }
  };

  function syntheticInbound(stockSet, opts) {
    opts = Object.assign({ trucks: 12, palletsMin: 6, palletsMax: 26, from: 7, to: 17, seed: 5 }, opts || {});
    var x = opts.seed; function rnd() { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; }
    var skus = Object.keys(stockSet.skus || {}); if (!skus.length) skus = Array.from(new Set(Object.values(stockSet.carriers).map(function (c) { return c.lines[0].sku; })));
    var rows = [];
    for (var t = 0; t < opts.trucks; t++) {
      var hour = opts.from + (opts.to - opts.from) * (t + rnd() * 0.8) / opts.trucks, n = opts.palletsMin + Math.floor(rnd() * (opts.palletsMax - opts.palletsMin + 1));
      var hh = Math.floor(hour), mm = Math.floor((hour - hh) * 60);
      for (var k = 0; k < n; k++) rows.push({ truck: 'ARC-' + String(t + 1).padStart(3, '0'), time: String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'), sku: skus[Math.floor(Math.pow(rnd(), 2) * skus.length)], qty: 20 + Math.floor(rnd() * 100), pallets: 1 });
    }
    return rows;
  }

  function hourOf(v) {
    var s = String(v || '').trim(), m = s.match(/(\d{1,2}):(\d{2})/);
    if (m) return +m[1] + +m[2] / 60;
    var n = WDL.util.parseNum(s); return isFinite(n) ? n : NaN;
  }

  /** rows: [{truck, time, sku, qty, pallets}] · ctx: { plan, stockSet, orderSet?, graph?, startPoint } */
  function inbound(ctx, rows, p) {
    p = Object.assign({ docks: null, rule: 'nearest' }, DEFAULTS.inbound, p || {});
    var plan = ctx.plan, set = ctx.stockSet, recv = areaOf(plan, 'receiving')[0];
    var docks = p.docks || Math.max(1, doorsNear(plan, recv));
    var start = ctx.startPoint || (recv ? { key: 'recv', x: WDL.geometry.center(recv).x, y: WDL.geometry.center(recv).y, label: recv.name } : null);
    if (!start) throw new Error(__('Mal kabul alanı yok: planda "Mal kabul alanı" türünde alan tanımlayın veya başlangıç noktası seçin.'));
    var g = ctx.graph || N.build(plan, [start]), src = g.keyNode[start.key];
    if (src === undefined) { g = N.build(plan, [start]); src = g.keyNode[start.key]; }
    var dist = N.dijkstra(g, src).dist;
    // Araçlar
    var trucks = {}, badTime = 0;
    rows.forEach(function (r) { var h = hourOf(r.time); if (!isFinite(h)) { badTime++; return; } var t = trucks[r.truck] = trucks[r.truck] || { id: r.truck, arrive: h, pallets: [] }; t.arrive = Math.min(t.arrive, h); for (var k = 0; k < Math.max(1, Math.round(WDL.util.parseNum(r.pallets) || 1)); k++) t.pallets.push({ sku: r.sku, qty: WDL.util.parseNum(r.qty) || 0 }); });
    var list = Object.values(trucks).sort(function (a, b) { return a.arrive - b.arrive; });
    var dockFree = []; for (var d = 0; d < docks; d++) dockFree.push(0);
    var tasks = [], waits = [];
    list.forEach(function (t) {
      var k = 0; for (var j = 1; j < docks; j++) if (dockFree[j] < dockFree[k]) k = j;
      var st = Math.max(t.arrive, dockFree[k]), per = (p.unloadMin + p.checkMin) / 60;
      t.dock = k + 1; t.start = st; t.wait = st - t.arrive; t.end = st + t.pallets.length * per; dockFree[k] = t.end; waits.push(t.wait);
      t.pallets.forEach(function (pl, i) { tasks.push({ truck: t.id, sku: pl.sku, qty: pl.qty, ready: st + (i + 1) * per }); });
    });
    // Boş uygun adresler
    var occ = ST.occupancy(plan, set), cand = [];
    Object.values(plan.addresses).forEach(function (a) {
      if (a.status === 'inactive' || !a.rackId || M.addrRackType(plan, a) !== 'pallet') return;
      var o = occ.byAddress[a.id]; if (o && o.carriers.length) return;
      var n = g.addrNode[a.id]; if (n === undefined || !isFinite(dist[n])) return;
      cand.push({ id: a.id, d: dist[n], lv: a.levelIndex || 0, node: n });
    });
    var used = {};
    var A = ctx.orderSet ? SL.abc(ctx.orderSet, {}) : null;
    var byD = cand.slice().sort(function (a, b) { return (a.d + 2 * a.lv) - (b.d + 2 * b.lv); });
    var skuLoc = {}; Object.values(set.carriers).forEach(function (c) { var a = ST.resolve(plan, c); if (a && g.addrNode[a.id] !== undefined) (skuLoc[c.lines[0] && c.lines[0].sku] = skuLoc[c.lines[0] && c.lines[0].sku] || []).push(g.addrNode[a.id]); });
    function pick(t) {
      var list2 = byD;
      if (p.rule === 'abc' && A) { var cls = A.bySku[t.sku] ? A.bySku[t.sku].cls : 'C'; if (cls === 'C') list2 = byD.slice().reverse(); else if (cls === 'B') { var mid = Math.floor(byD.length / 3); list2 = byD.slice(mid).concat(byD.slice(0, mid)); } }
      if (p.rule === 'consolidate' && skuLoc[t.sku]) {
        var ref = skuLoc[t.sku][0], dd = N.dijkstra(g, ref).dist, best = null;
        cand.forEach(function (c) { if (!used[c.id] && isFinite(dd[c.node]) && (!best || dd[c.node] < dd[best.node])) best = c; });
        if (best) return best;
      }
      for (var i = 0; i < list2.length; i++) if (!used[list2[i].id]) return list2[i];
      return null;
    }
    var fl = []; for (var f = 0; f < p.forklifts; f++) fl.push(0);
    var noSpace = 0, distSum = 0, busy = 0, done = 0, end = 0;
    tasks.sort(function (a, b) { return a.ready - b.ready; }).forEach(function (t) {
      var c = pick(t); if (!c) { noSpace++; t.noSpace = true; return; }
      used[c.id] = 1;
      var dur = (2 * c.d / p.speedMps + p.handleSec + c.lv * p.liftSecPerLevel) / 3600;
      t.addressId = c.id; t.level = c.lv; t.durH = dur;
      var k = 0; for (var j = 1; j < fl.length; j++) if (fl[j] < fl[k]) k = j;
      var st = Math.max(t.ready, fl[k]); fl[k] = st + dur; end = Math.max(end, fl[k]);
      distSum += 2 * c.d; busy += dur; done++;
    });
    var hours = []; for (var h = 0; h < 24; h++) { var occD = 0; list.forEach(function (t) { occD += Math.max(0, Math.min(h + 1, t.end) - Math.max(h, t.start)); }); hours.push({ hour: h, dockUse: occD / docks, arrivals: list.filter(function (t) { return Math.floor(t.arrive) === h; }).length }); }
    return { trucks: list.length, pallets: tasks.length, docks: docks, avgWaitH: waits.length ? waits.reduce(function (a, b) { return a + b; }, 0) / waits.length : 0, maxWaitH: waits.length ? Math.max.apply(null, waits) : 0,
      putaway: done, noSpace: noSpace, emptyBefore: cand.length, avgDistM: done ? distSum / done : 0, forkliftHours: busy, finishHour: end, lastUnload: Math.max.apply(null, dockFree), hours: hours, truckList: list, tasks: tasks, badTime: badTime, params: p };
  }

  // ---------------- Sevkiyat ----------------
  function outbound(ctx, p) {
    p = Object.assign({ docks: null, stagingPallets: null }, DEFAULTS.outbound, p || {});
    var plan = ctx.plan, set = ctx.stockSet, ship = areaOf(plan, 'shipping')[0];
    var docks = p.docks || Math.max(1, doorsNear(plan, ship));
    var cap = p.stagingPallets || (ship ? Math.floor(ship.length * ship.width * p.usable / p.palletFootM2) : null);
    var by = WDL.orders.byOrder(ctx.orderSet), W = p.waves.slice().sort(function (a, b) { return a - b; });
    if (!W.length) throw new Error(__('En az bir çıkış saati (dalga) girin.'));
    var k = Math.max(0, Math.floor(Number(p.maxWaitWaves) || 0));
    var ids = Object.keys(by).map(function (oid) { return { oid: oid, lines: by[oid] }; }).sort(function (a, b) { var x = PK.fifoKey(a), y = PK.fifoKey(b); return x < y ? -1 : x > y ? 1 : 0; }).map(function (o) { return o.oid; });
    var per = Math.ceil(ids.length / W.length) || 1, waves = W.map(function (h, j) {
      var from = j ? W[j - 1] : p.shiftStart, auto = p.loadMin > 0 ? Math.max(0, Math.floor(docks * Math.max(0, h - from) * 60 / p.loadMin + 1e-9)) : Infinity;
      return { departure: h, orders: [], pallets: 0, lines: 0, volM3: 0, unknownVol: 0, arrived: 0, carriedIn: 0, carriedOut: 0, forced: 0, forcedOver: 0, overPallets: 0, capacity: p.waveCapPallets > 0 ? p.waveCapPallets : auto };
    });
    // R20.1 geliş dalgası ve palet sayısı (R20.2)
    var info = {};
    ids.forEach(function (oid, i) {
      var vol = 0, unk = 0;
      by[oid].forEach(function (l) { var m = PK.skuMetrics((set.skus || {})[l.sku]); if (m.volumeL === null) unk++; else vol += m.volumeL * (Number(l.qty) || 0) / 1000; });
      var pal = unk ? Math.max(1, Math.ceil(by[oid].length / p.linesPerPallet)) : Math.max(1, Math.ceil(vol / (p.palletM3 * p.palletFill)));
      info[oid] = { id: oid, pallets: pal, arrive: Math.min(W.length - 1, Math.floor(i / per)), fifo: i, lines: by[oid].length, vol: vol, unk: unk };
      waves[info[oid].arrive].arrived++;
    });
    // R20.8 önceki günden devreden: yaşı eksi geliş dalgasıyla taşınır (arrive < 0), geçerli günün geleni sayılmaz
    var carried = (p.carry || []).map(function (o) { return Object.assign({}, o, { carried: true }); });
    // R20.6–R20.7 seçim: zorunlu (k dalgadır bekleyen) önce, sonra en eski sığan
    var pool = carried.slice(), maxWait = 0, worst = null, lateOrders = 0;
    waves.forEach(function (w, j) {
      ids.forEach(function (oid) { if (info[oid].arrive === j) pool.push(info[oid]); });
      w.carriedIn = pool.length - w.arrived;
      pool.sort(function (a, b) { return a.arrive - b.arrive || a.fifo - b.fifo; });
      var load = 0, keep = [];
      function take(o, forced) {
        load += o.pallets; if (forced) { w.forced++; if (load > w.capacity + 1e-9) { w.forcedOver++; w.overPallets = load - w.capacity; } }
        var wait = j - o.arrive; o.wait = wait; if (wait > 0) lateOrders++; if (wait > maxWait) { maxWait = wait; worst = o.id; }
        w.orders.push({ id: o.id, pallets: o.pallets, arrive: o.arrive, wait: wait, forced: !!forced, carried: !!o.carried }); w.pallets += o.pallets; w.lines += o.lines; w.volM3 += o.vol; w.unknownVol += o.unk;
      }
      pool.forEach(function (o) { if (j - o.arrive >= k) take(o, true); });
      pool.forEach(function (o) { if (j - o.arrive >= k) return; if (load + o.pallets <= w.capacity + 1e-9) take(o, false); else keep.push(o); });
      pool = keep; w.carriedOut = keep.length;
    });
    var leftover = pool.map(function (o) { return { id: o.id, pallets: o.pallets, arrive: o.arrive, wait: W.length - o.arrive }; });
    lateOrders += leftover.length;
    var carryOut = pool.map(function (o) { return { id: o.id, pallets: o.pallets, arrive: o.arrive - W.length, fifo: o.fifo - ids.length, lines: o.lines, vol: o.vol, unk: o.unk }; });
    // Toplama: dalga sırasıyla, kapasiteyle (saat başına sipariş = toplamacı × 3600 / sipariş başı sn)
    var rate = p.pickers * 3600 / p.perOrderSec, t = p.shiftStart, stagingEvents = [], late = 0;
    waves.forEach(function (w) {
      w.orders.forEach(function (o) { t += 1 / rate; o.done = t; stagingEvents.push([t, o.pallets]); });
      w.ready = t; w.loadH = w.pallets * p.loadMin / 60 / docks;
      w.loadStart = Math.max(w.ready, w.departure - w.loadH); w.loadEnd = w.loadStart + w.loadH;
      w.late = w.loadEnd > w.departure + 1e-9; w.lateH = Math.max(0, w.loadEnd - w.departure); if (w.late) late++;
      stagingEvents.push([w.loadEnd, -w.pallets]);
    });
    stagingEvents.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    var cur = 0, peak = 0, peakAt = null; stagingEvents.forEach(function (e) { cur += e[1]; if (cur > peak) { peak = cur; peakAt = e[0]; } });
    var forcedOver = waves.reduce(function (a, w) { return a + w.forcedOver; }, 0);
    return { waves: waves, docks: docks, maxWaitWaves: k, maxWait: maxWait, maxWaitOrder: worst, lateOrders: lateOrders, leftover: leftover, carryOut: carryOut, carriedIn: carried.length, orders: ids.length,
      forcedOrders: waves.reduce(function (a, w) { return a + w.forced; }, 0), forcedOverOrders: forcedOver, overCapWaves: waves.filter(function (w) { return w.forcedOver > 0; }).length,
      overPallets: waves.reduce(function (a, w) { return a + w.overPallets; }, 0), stagingCapacity: cap, stagingPeak: peak, stagingPeakAt: peakAt, overStaging: cap !== null && peak > cap, lateWaves: late, pallets: waves.reduce(function (s, w) { return s + w.pallets; }, 0), unknownVolLines: waves.reduce(function (s, w) { return s + w.unknownVol; }, 0), params: p };
  }

  /**
   * R20.8 Sevkiyatı gün gün hesaplar. Dönüş: { days: [{ date, res }], busiest, undated, carriedOver, lateDays, lateOrders, ... }.
   * lateOrders her siparişi bir kez sayar: akşam devreden sipariş ertesi gün de "bekledi" görünür, iki kez sayılmaz.
   */
  function outboundDays(ctx, p) {
    var by = WDL.orders.byOrder(ctx.orderSet), byDay = {}, undated = 0;
    Object.keys(by).forEach(function (oid) {
      var d = null; by[oid].forEach(function (l) { if (l.date && (!d || l.date < d)) d = l.date; });
      if (!d) undated++;
      var k = d || '', L = byDay[k] || (byDay[k] = []); by[oid].forEach(function (l) { L.push(l); });
    });
    var dates = Object.keys(byDay).filter(Boolean).sort();
    if (!dates.length) dates = byDay[''] ? [''] : [];
    else delete byDay[''];
    var carry = [], days = dates.map(function (d) {
      var res = outbound(Object.assign({}, ctx, { orderSet: { lines: byDay[d] } }), Object.assign({}, p, { carry: carry }));
      carry = res.carryOut; return { date: d || null, res: res };
    });
    function max(f) { var b = 0; days.forEach(function (x, i) { if (f(x.res) > f(days[b].res)) b = i; }); return b; }
    function sum(f) { return days.reduce(function (a, x) { return a + f(x.res); }, 0); }
    var over = days.slice(0, -1).reduce(function (a, x) { return a + x.res.leftover.length; }, 0);
    return { days: days, undated: dates[0] === '' ? 0 : undated, busiest: days.length ? max(function (r) { return r.stagingPeak; }) : -1, carriedOver: over,
      lateDays: days.filter(function (x) { return x.res.lateWaves > 0; }).length, overStagingDays: days.filter(function (x) { return x.res.overStaging; }).length,
      lateOrders: sum(function (r) { return r.lateOrders; }) - over, leftover: days.length ? days[days.length - 1].res.leftover.length : 0,
      orders: sum(function (r) { return r.orders; }), pallets: sum(function (r) { return r.pallets; }), avgPallets: days.length ? sum(function (r) { return r.pallets; }) / days.length : 0 };
  }

  WDL.flows = { outboundDays: outboundDays, DEFAULTS: DEFAULTS, inbound: inbound, outbound: outbound, syntheticInbound: syntheticInbound, hourOf: hourOf, areaOf: areaOf, doorsNear: doorsNear };
})(globalThis.WDL = globalThis.WDL || {});
