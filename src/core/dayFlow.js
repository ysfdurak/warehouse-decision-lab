/*
 * WDL — Uçtan uca gün simülasyonu (R24)
 *
 * Mal kabul, yerleştirme, ikmal, toplama, paketleme ve yükleme AYNI SAATTE çalışır: bir adımın gecikmesi sonrakine geçer.
 * Ayrı ekranlar (R7, R13, R19, R20) tek bir operasyonu inceler; bu motor onların çıktısını tek güne bağlar.
 *
 *  R24.1 Tek saat: olay tabanlı simülasyon. Kaynaklar: mal kabul kapısı, forklift, toplamacı, paketleyici, yükleme kapısı.
 *        Rastgelelik yoktur; aynı girdi aynı sonucu verir.
 *  R24.2 Stok gün içinde değişir: boşaltılıp adrese konan palet, konduğu yer toplama gözüyse göze, değilse yedeğe eklenir.
 *        Toplama gözü R13.1 ile aynıdır (alt katlar + minirack). Gözü olmayan SKU bulunduğu yerden toplanır.
 *  R24.3 Forklift ortaktır: yerleştirme (R19.4 süresi) ve ikmal (R10.7 palet hareketi süresi) aynı forkliftleri bekler.
 *        Öncelik: önce hazır olan / önce ikmal / önce yerleştirme.
 *  R24.4 İkmal kuralı: 'demand' = göz yetmeyince istenir; 'ahead' = günün ihtiyacı gözü aşan SKU'lar vardiya başında istenir.
 *  R24.5 Toplama turları gerçek rotalardan gelir (dalga başına toplama simülasyonu, R7 ve R10 süreleri ÷ verimlilik). Gözde
 *        yeterli ürün yoksa tur başlamaz, ikmali bekler; toplamacı sıradaki uygun tura geçer. Hiçbir yerde kalmayan ürün
 *        eksik toplanır ve sayısı yazılır (sessiz geçilmez).
 *  R24.6 Tur sırası: 'due' = çıkışı yakın olan önce, 'short' = kısa tur önce, 'fifo' = önce gelen önce.
 *  R24.7 Paketleme isteğe bağlıdır (paketleyici boşsa adım yoktur). Sipariş, bütün turları bitince paketlemeye geçer.
 *  R24.8 Yükleme: dalganın son siparişi hazır olunca, en geç çıkış saatinde bitecek biçimde başlar; kapılar dalgalar arasında
 *        ortaktır. Vardiya bitince başlamamış turlar kalır; o siparişler "bitmeyen" sayılır, araç kalanıyla yüklenir.
 *  R24.9 Darboğaz: her kaynağa bir kişi/kapı/araç eklenip gün yeniden çalıştırılır. Bitmeyen siparişi, sonra gecikme
 *        dakikasını, sonra sipariş akış süresini en çok azaltan kaynak darboğazdır. Doluluk tek başına ölçü değildir.
 *  R24.10 Akış süresi ayrıştırması: sipariş gelişinden yükleme bitişine geçen süre, siparişin en son biten turu üzerinden
 *        parçalanır (ürün bekleme, toplamacı bekleme, yürüme, sıkışma, alma, mola ve kayıp, ayrıştırma, paketleme, araç bekleme, yükleme).
 *        Değer katan = alma + ayrıştırma + paketleme.
 *  R24.11 Ayrıştırma isteğe bağlıdır: istasyon sayısı × istasyon başına adet/saat. Elle duvar ya da sorter aynı kutuya hızıyla
 *        girer; sorterın iç davranışı (şut, besleme, kat) burada yoktur, hızı Sorter Studio'dan ya da tekliften alınır.
 *  R24.12 İade: vardiyaya eşit yayılarak gelir. İade görevlisi varsa o, yoksa boşta kalan toplamacı işler. Satılabilir payı
 *        işlenince toplama gözüne döner ve aynı gün toplanabilir.
 *  R24.13 Sayım: günün en çok istenen SKU'larından başlar, toplamacılar yapar. Sayılan gözden o sırada ürün alınmaz.
 *        Zamanı: boşta kalınca ya da vardiya başında önce.
 *  R24.14 Koridor sıkışması (istenirse): R14 bekleme payı, o günün turları ve toplamacı sayısıyla hesaplanıp tur süresine eklenir;
 *        toplamacı eklenince pay da yeniden hesaplanır.
 *  R24.16 Fazla mesai: toplanan siparişin ayrıştırma, paketleme ve yüklemesi vardiya bitince de sürer (kullanıcı kararı, 23 Aralık
 *        2026). Vardiya sonrasında çalışılan saat ayrı yazılır; doluluk yalnız vardiya içindeki çalışmadan hesaplanır, %100'ü aşmaz.
 *  R24.15 Hacim çarpanı: siparişler kopyalanarak k katına çıkar; stok, araç, iade ve sayım değişmez.
 */
(function (WDL) {
  'use strict';
  var PK = WDL.picking, TM = WDL.timeModel, M = WDL.model, ST = WDL.stock;
  /** Varsayılanlar (parametre: params.js) */
  var DEFAULTS = { packSec: 45, sortRate: 220, returnMin: 3, resale: 80, countMin: 2 };
  var RULES = {
    pick: { due: __('Çıkışı yakın olan önce'), short: __('Kısa tur önce'), fifo: __('Önce gelen önce') },
    fork: { ready: __('Önce hazır olan'), repl: __('Önce ikmal'), put: __('Önce yerleştirme') },
    repl: { demand: __('Göz yetmeyince'), ahead: __('Vardiya başında, günün ihtiyacı kadar') },
    count: { idle: __('Toplamacı boşta kalınca'), first: __('Vardiya başında, toplamadan önce') }
  };
  var PEOPLE = { forklifts: 1, pickers: 1, sorters: 1, packers: 1, returners: 1 }; // kapı kişi değildir
  var RES = ['inDocks', 'forklifts', 'pickers', 'sorters', 'packers', 'returners', 'outDocks'], OPTIONAL = { sorters: 1, packers: 1, returners: 1 };
  function on(r) { return RES.filter(function (k) { return !OPTIONAL[k] || r[k]; }); }
  var STAGE = { inDocks: __('Mal kabul kapısı'), forklifts: __('Forklift'), pickers: __('Toplamacı'), sorters: __('Ayrıştırma istasyonu'), packers: __('Paketleyici'), returners: __('İade görevlisi'), outDocks: __('Yükleme kapısı') };

  // ---------- küçük öncelik kuyruğu ----------
  function Heap() { this.a = []; this.n = 0; }
  Heap.prototype.push = function (k, v) {
    var a = this.a, i = a.length; a.push({ k: k, s: this.n++, v: v });
    while (i) { var p = (i - 1) >> 1; if (!less(a[i], a[p])) break; var t = a[i]; a[i] = a[p]; a[p] = t; i = p; }
  };
  Heap.prototype.pop = function () {
    var a = this.a; if (!a.length) return null;
    var top = a[0], l = a.pop(); if (a.length) { a[0] = l; for (var i = 0; ;) { var c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && less(a[c + 1], a[c])) c++; if (!less(a[c], a[i])) break; var t = a[i]; a[i] = a[c]; a[c] = t; i = c; } }
    return top;
  };
  function less(x, y) { return x.k < y.k || (x.k === y.k && x.s < y.s); }

  /**
   * Çekirdek: hazır girdiyle günü çalıştırır (saatler ondalık saat).
   * d: { trucks: [{ id, arrive, pallets: [{ sku, qty, durH, toPick, noSpace }] }],
   *      tours: [{ orders, needs: {sku: qty}, h, walkH, handleH, due, release }], orders: { id: { wave, pallets, release } },
   *      waves: [{ departure }], stock: { pick: {sku: qty}, reserve: {sku: [qty]}, face: {sku: 1} } }
   * r: { inDocks, forklifts, pickers, packers, outDocks, start, end, unloadH, replH, packH, loadH, pickRule, forkRule, replRule }
   */
  function run(d, r) {
    var ev = new Heap(), now = 0, pick = Object.assign({}, d.stock.pick), reserve = {}, face = d.stock.face, comingIn = {}, comingRep = {}, need = {};
    Object.keys(d.stock.reserve).forEach(function (s) { reserve[s] = d.stock.reserve[s].slice(); });
    d.trucks.forEach(function (t) { t.pallets.forEach(function (p) { if (!p.noSpace) comingIn[p.sku] = (comingIn[p.sku] || 0) + p.qty; }); });
    var free = { inDocks: r.inDocks, forklifts: r.forklifts, pickers: r.pickers, sorters: r.sorters || 0, packers: r.packers || 0, returners: r.returners || 0, outDocks: 1 };
    var q = { inDocks: [], forklifts: [], pickers: new Heap(), sorters: [], packers: [], returners: [], outDocks: [] }, blocked = {}, nBlocked = 0;
    var busy = {}, log = {}, wait = {}, cnt = {}, side = [], locked = {}, crowd = r.congest && d.congestion ? d.congestion(r.pickers) : 0, retDone = 0, retQty = 0, cntDone = 0, retH = 0, cntH = 0;
    RES.forEach(function (k) { log[k] = []; busy[k] = 0; wait[k] = 0; cnt[k] = 0; });
    var first = d.trucks.reduce(function (a, t) { return Math.min(a, t.arrive); }, r.start), open = Math.min(first, r.start);
    var O = {}, W = d.waves.map(function (w) { return { departure: w.departure, left: 0, pallets: 0, orders: 0, done: false, ready: null }; });
    Object.keys(d.orders).forEach(function (id) { var o = d.orders[id]; O[id] = { id: id, wave: o.wave, pallets: o.pallets, units: o.units || 0, release: Math.max(o.release, r.start), tours: 0, staged: null }; W[o.wave].left++; });
    var T = d.tours.map(function (t, i) { t.orders.forEach(function (id) { O[id].tours++; }); return { i: i, t: t, blockedH: 0, st: null }; });
    var shortUnits = 0, replTasks = 0, putDone = 0, putLate = 0, walkH = 0, handleH = 0, putH = 0, replBusyH = 0, qlog = [], unfinished = 0, shiftOver = false;

    function use(k, h, from) { free[k]--; busy[k] += h; cnt[k]++; wait[k] += now - from; log[k].push([now, now + h]); }
    function at(t, fn) { ev.push(t, fn); }
    function prio(x) { return r.pickRule === 'short' ? x.t.h : r.pickRule === 'fifo' ? x.t.release * 1e4 + x.i : x.t.due * 1e6 + x.i; }

    // --- forklift ---
    function forkKey(x) { var base = x.ready; if (r.forkRule === 'repl') return (x.kind === 'repl' ? 0 : 1e6) + base; if (r.forkRule === 'put') return (x.kind === 'put' ? 0 : 1e6) + base; return base; }
    function forkGo() {
      while (free.forklifts > 0 && q.forklifts.length && now < r.end) {
        var b = 0; for (var i = 1; i < q.forklifts.length; i++) if (forkKey(q.forklifts[i]) < forkKey(q.forklifts[b])) b = i;
        forkStart(q.forklifts.splice(b, 1)[0]);
      }
    }
    function forkStart(x) {
      use('forklifts', x.h, x.ready); if (x.kind === 'put') putH += x.h; else replBusyH += x.h;
      at(now + x.h, function () {
        free.forklifts++;
        if (x.kind === 'put') { putDone++; comingIn[x.sku] -= x.qty; if (x.toPick || !face[x.sku]) pick[x.sku] = (pick[x.sku] || 0) + x.qty; else (reserve[x.sku] = reserve[x.sku] || []).push(x.qty); }
        else { comingRep[x.sku] -= x.qty; pick[x.sku] = (pick[x.sku] || 0) + x.qty; }
        wake(x.sku); forkGo(); pickGo();
      });
    }
    function askRepl(s, qty) {
      var have = (pick[s] || 0) + (comingRep[s] || 0), R = reserve[s] || [], made = false;
      while (have < qty && R.length) { var c = R.shift(); if (!(c > 0)) continue; have += c; comingRep[s] = (comingRep[s] || 0) + c; q.forklifts.push({ kind: 'repl', sku: s, qty: c, ready: now, h: r.replH }); replTasks++; made = true; }
      return made;
    }
    // --- toplama ---
    function wake(s) { var B = blocked[s]; if (!B) return; delete blocked[s]; B.forEach(function (x) { x.blockedH += now - x.bAt; nBlocked--; q.pickers.push(prio(x), x); }); }
    function lack(x) {
      for (var s in x.t.needs) {
        if (locked[s]) return s;              // göz şu anda sayılıyor
        var n = x.t.needs[s], a = pick[s] || 0; if (a >= n) continue;
        var all = a + (comingRep[s] || 0) + (reserve[s] || []).reduce(function (p, c) { return p + c; }, 0) + (comingIn[s] || 0);
        if (all <= a) continue;               // gelecek başka ürün yok: eldekiyle eksik toplanır
        return s;
      }
      return null;
    }
    function pickGo() {
      if (r.countRule === 'first') sideGo('count');
      while (free.pickers > 0 && now < r.end) {
        var n = q.pickers.pop(); if (!n) break; var x = n.v, s = lack(x);
        if (s) { if (!locked[s]) askRepl(s, x.t.needs[s]); x.bAt = now; (blocked[s] = blocked[s] || []).push(x); nBlocked++; continue; }
        for (var k in x.t.needs) { var a = pick[k] || 0, g = Math.min(a, x.t.needs[k]); shortUnits += x.t.needs[k] - g; pick[k] = a - g; }
        x.st = now; x.h = x.t.h * (1 + crowd); use('pickers', x.h, x.t.release + x.blockedH); walkH += x.t.walkH; handleH += x.t.handleH;
        (function (y) { at(now + y.h, function () { free.pickers++; y.t.orders.forEach(function (id) { var o = O[id]; if (!--o.tours) { o.last = y; o.picked = now; toSort(o); } }); pickGo(); }); })(x);
      }
      sideGo();
      forkGo();
    }
    // --- iade ve sayım: toplama turu bekletmeyen yan işler (R24.12–R24.13) ---
    function sideGo(only) {
      while (free.pickers > 0 && side.length && now < r.end) {
        var i = only ? side.findIndex(function (x) { return x.kind === only; }) : 0; if (i < 0) return;
        (function (x) {
          use('pickers', x.h, x.ready); if (x.kind === 'count') { cntH += x.h; locked[x.sku] = 1; } else retH += x.h;
          at(now + x.h, function () { free.pickers++; if (x.kind === 'count') { cntDone++; delete locked[x.sku]; wake(x.sku); } else restock(x); pickGo(); });
        })(side.splice(i, 1)[0]);
      }
    }
    function restock(x) { retDone++; if (x.qty) { retQty += x.qty; pick[x.sku] = (pick[x.sku] || 0) + x.qty; wake(x.sku); } }
    function retGo() { while (free.returners > 0 && q.returners.length && now < r.end) { (function (x) { use('returners', x.h, x.ready); at(now + x.h, function () { free.returners++; restock(x); retGo(); pickGo(); }); })(q.returners.shift()); } }
    // --- ayrıştırma, paketleme ve yükleme ---
    function toSort(o) { if (!r.sorters) return toPack(o); q.sorters.push(o); sortGo(); }
    function sortGo() { while (free.sorters > 0 && q.sorters.length) { (function (o) { o.sortAt = now; o.sortH = o.units / r.sortRate; use('sorters', o.sortH, o.picked); at(now + o.sortH, function () { free.sorters++; toPack(o); sortGo(); }); })(q.sorters.shift()); } }
    function toPack(o) { o.sorted = now; if (!r.packers) return stage(o); q.packers.push(o); packGo(); }
    function packGo() { while (free.packers > 0 && q.packers.length) { var o = q.packers.shift(); o.packAt = now; use('packers', r.packH, o.sorted); (function (y) { at(now + r.packH, function () { free.packers++; stage(y); packGo(); }); })(o); } }
    function stage(o) { o.staged = now; var w = W[o.wave]; w.pallets += o.pallets; w.orders++; w.left--; if (!w.left) waveReady(w); }
    function waveReady(w) { if (w.done || !w.orders) return; w.done = true; w.ready = now; w.h = w.pallets * r.loadH / r.outDocks; at(Math.max(now, w.departure - w.h), function () { q.outDocks.push(w); loadGo(); }); }
    function loadGo() { if (!free.outDocks || !q.outDocks.length) return; q.outDocks.sort(function (a, b) { return a.departure - b.departure; }); var w = q.outDocks.shift(); w.loadStart = now; w.loadEnd = now + w.h; use('outDocks', w.h, Math.max(w.ready, w.departure - w.h)); at(w.loadEnd, function () { free.outDocks++; loadGo(); }); }
    // --- mal kabul ---
    function dockGo() {
      while (free.inDocks > 0 && q.inDocks.length) {
        var t = q.inDocks.shift(), h = t.pallets.length * r.unloadH; t.startAt = now; use('inDocks', h, t.arrive);
        t.pallets.forEach(function (p, i) { at(now + (i + 1) * r.unloadH, function () { if (p.noSpace) return; q.forklifts.push({ kind: 'put', sku: p.sku, qty: p.qty, toPick: p.toPick, ready: now, h: p.durH }); forkGo(); }); });
        at(now + h, function () { free.inDocks++; dockGo(); });
      }
    }
    d.trucks.forEach(function (t) { var y = { id: t.id, arrive: t.arrive, pallets: t.pallets }; at(t.arrive, function () { q.inDocks.push(y); dockGo(); }); });
    at(r.start, function () {
      if (r.replRule !== 'ahead') return;
      T.forEach(function (x) { for (var s in x.t.needs) { need[s] = need[s] || { q: 0, due: x.t.due }; need[s].q += x.t.needs[s]; need[s].due = Math.min(need[s].due, x.t.due); } });
      Object.keys(need).sort(function (a, b) { return need[a].due - need[b].due || (a < b ? -1 : 1); }).forEach(function (s) { if (face[s] && (pick[s] || 0) < need[s].q) askRepl(s, need[s].q); });
      forkGo();
    });
    T.forEach(function (x) { x.t.release = Math.max(x.t.release, r.start); at(x.t.release, function () { q.pickers.push(prio(x), x); pickGo(); }); });
    (d.returns || []).forEach(function (x) { var t = Math.max(x.at, r.start); at(t, function () { var y = { kind: 'ret', sku: x.sku, qty: x.qty, h: r.returnH, ready: t }; if (r.returners) { q.returners.push(y); retGo(); } else { side.push(y); pickGo(); } }); });
    if ((d.counts || []).length) at(r.start - 1e-9, function () { d.counts.forEach(function (k) { side.push({ kind: 'count', sku: k, h: r.countH, ready: r.start }); }); if (r.countRule === 'first') at(r.start, pickGo); });
    if ((d.counts || []).length) at(r.start + 1e-9, pickGo);
    // Çeyrek saatte bir kuyruk fotoğrafı
    for (var h = Math.floor(open * 4) / 4; h <= Math.min(30, r.end + 2); h += 0.25) at(h + 1e-7, function () { qlog.push({ h: Math.round(now * 4) / 4, inDocks: q.inDocks.length, forklifts: q.forklifts.length, pickers: q.pickers.a.length + nBlocked, blocked: nBlocked, sorters: q.sorters.length, packers: q.packers.length, returners: q.returners.length + side.length, staged: W.reduce(function (a, w) { return a + (w.loadStart === undefined || now < w.loadStart ? w.pallets : 0); }, 0) }); });
    // Vardiya sonu: yeni tur ve yeni forklift görevi başlamaz; süren işler biter
    at(r.end, function () { shiftOver = true; });
    function closeDay() { if (!shiftOver || free.pickers < r.pickers || q.sorters.length || free.sorters < (r.sorters || 0) || q.packers.length || free.packers < (r.packers || 0)) return; shiftOver = false; W.forEach(function (w) { if (!w.done && w.orders) waveReady(w); }); }
    for (var e; (e = ev.pop());) { now = e.k; e.v(); closeDay(); }

    // --- sonuç ---
    var parts = { stock: 0, picker: 0, walk: 0, crowd: 0, handle: 0, loss: 0, sortWait: 0, sort: 0, packWait: 0, pack: 0, truck: 0, load: 0 }, leadSum = 0, nDone = 0, lateOrders = 0;
    Object.keys(O).forEach(function (id) {
      var o = O[id], w = W[o.wave]; if (o.staged === null || w.loadEnd === undefined) { unfinished++; return; }
      var x = o.last, t = x.t; nDone++; leadSum += w.loadEnd - o.release; if (w.loadEnd > w.departure + 1e-9) lateOrders++;
      parts.stock += x.blockedH; parts.picker += x.st - o.release - x.blockedH; parts.walk += t.walkH; parts.handle += t.handleH; parts.loss += t.h - t.walkH - t.handleH;
      parts.crowd += x.h - t.h; parts.sortWait += r.sorters ? o.sortAt - o.picked : 0; parts.sort += r.sorters ? o.sortH : 0;
      parts.packWait += r.packers ? o.packAt - o.sorted : 0; parts.pack += r.packers ? r.packH : 0; parts.truck += w.loadStart - o.staged; parts.load += w.h;
    });
    Object.keys(parts).forEach(function (k) { parts[k] = nDone ? parts[k] / nDone : 0; });
    var late = W.filter(function (w) { return w.loadEnd !== undefined; }), lateMin = late.reduce(function (a, w) { return a + Math.max(0, w.loadEnd - w.departure) * 60; }, 0);
    var overtimeH = 0, stages = on(r).map(function (k) {
      var n = k === 'outDocks' ? 1 : r[k], hrs = []; for (var i = 0; i < 24; i++) hrs.push(0);
      log[k].forEach(function (x) { for (var i = Math.floor(x[0]); i < 24 && i < x[1]; i++) hrs[i] += Math.max(0, Math.min(i + 1, x[1]) - Math.max(i, x[0])) / n; });
      var ot = log[k].reduce(function (a, x) { return a + Math.max(0, x[1] - Math.max(x[0], r.end)); }, 0);
      if (PEOPLE[k]) overtimeH += ot;
      return { key: k, label: STAGE[k], n: r[k], jobs: cnt[k], busyH: busy[k], overtimeH: ot, util: (busy[k] - ot) / (n * (r.end - (k === 'inDocks' || k === 'forklifts' || k === 'outDocks' ? open : r.start))), peakUtil: Math.max.apply(null, hrs), peakHour: hrs.indexOf(Math.max.apply(null, hrs)), avgWaitMin: cnt[k] ? 60 * wait[k] / cnt[k] : 0, hours: hrs };
    });
    putLate = d.trucks.reduce(function (a, t) { return a + t.pallets.filter(function (p) { return !p.noSpace; }).length; }, 0) - putDone;
    var capH = r.pickers * (r.end - r.start);
    return { orders: Object.keys(O).length, done: nDone, unfinished: unfinished, lateOrders: lateOrders, lateWaves: late.filter(function (w) { return w.loadEnd > w.departure + 1e-9; }).length, lateMin: lateMin, overtimeH: overtimeH,
      finish: late.length ? Math.max.apply(null, late.map(function (w) { return w.loadEnd; })) : null, avgLeadH: nDone ? leadSum / nDone : 0, parts: parts, valueShare: leadSum ? (parts.handle + parts.sort + parts.pack) * nDone / leadSum : 0,
      shortUnits: shortUnits, replTasks: replTasks, putaway: putDone, putawayLeft: putLate, noSpace: d.trucks.reduce(function (a, t) { return a + t.pallets.filter(function (p) { return p.noSpace; }).length; }, 0),
      labor: { walkH: walkH, handleH: handleH, crowdH: (busy.pickers - cntH - retH) * crowd / (1 + crowd), lossH: (busy.pickers - cntH - retH) / (1 + crowd) - walkH - handleH, countH: cntH, returnH: retH, idleH: Math.max(0, capH - busy.pickers), putH: putH, replH: replBusyH }, returns: { all: (d.returns || []).length, done: retDone, qty: retQty }, counts: { all: (d.counts || []).length, done: cntDone }, crowd: crowd, stages: stages, queue: qlog,
      waves: W.map(function (w) { return { departure: w.departure, orders: w.orders, pallets: w.pallets, left: w.left, ready: w.ready, loadStart: w.loadStart, loadEnd: w.loadEnd, lateMin: w.loadEnd === undefined ? null : Math.max(0, w.loadEnd - w.departure) * 60 }; }), open: open, r: r };
  }

  /**
   * Plan, stok, sipariş ve mal kabul verisinden bir günün girdisini kurar.
   * ctx: baseCtx + { assignment, stockSet, orderSet }; day: flows.outboundDays().days[i]; o: { rows (mal kabul satırları) | null,
   *      inbound (R19 ayarları), pickLevels, simOpts, time, spread }
   */
  function prepare(ctx, day, o) {
    var plan = ctx.plan, set = ctx.stockSet, by = WDL.orders.byOrder(ctx.orderSet), P = TM.normalize(o.time), util = P.utilization / 100, W = day.res.waves, sh = day.res.params.shiftStart;
    var pl = o.pickLevels || WDL.opsAnalysis.DEFAULTS.replenishment.pickLevels;
    function isPick(a) { return M.addrRackType(plan, a) === 'minirack' || (a.levelIndex || 0) < pl; }
    // Stok: göz ve yedek
    var stock = { pick: {}, reserve: {}, face: {} };
    Object.values(set.carriers).forEach(function (c) {
      var a = ST.resolve(plan, c); if (!a) return; var p = isPick(a);
      (c.lines || []).forEach(function (l) { var q = Number(l.qty) || 0; if (p) { stock.face[l.sku] = 1; stock.pick[l.sku] = (stock.pick[l.sku] || 0) + q; } else (stock.reserve[l.sku] = stock.reserve[l.sku] || []).push(q); });
    });
    Object.keys(stock.reserve).forEach(function (s) { if (stock.face[s]) return; stock.pick[s] = stock.reserve[s].reduce(function (a, b) { return a + b; }, 0); delete stock.reserve[s]; });
    // Mal kabul: araç ve palet görevleri (R19)
    var inb = o.rows && o.rows.length ? WDL.flows.inbound(ctx, o.rows, o.inbound) : null, trucks = [];
    if (inb) { var tb = {}; inb.tasks.forEach(function (t) { (tb[t.truck] = tb[t.truck] || []).push(t); });
      trucks = inb.truckList.map(function (t) { return { id: t.id, arrive: t.arrive, pallets: (tb[t.id] || []).map(function (x) { return { sku: x.sku, qty: x.qty, durH: x.durH || 0, noSpace: !!x.noSpace, toPick: !x.noSpace && isPick(plan.addresses[x.addressId]) }; }) }; }); }
    // Toplama turları: dalga dalga gerçek rota
    var tours = [], orders = {}, sims = [], unfound = 0, unfoundToday = 0, noStock = 0, inSku = {}; trucks.forEach(function (t) { t.pallets.forEach(function (p) { inSku[p.sku] = 1; }); });
    W.forEach(function (w, j) {
      var lines = []; w.orders.forEach(function (x) { (by[x.id] || []).forEach(function (l) { lines.push(l); }); }); if (!lines.length) return;
      var rel = {}; w.orders.forEach(function (x) { rel[x.id] = o.spread && x.arrive > 0 ? W[x.arrive - 1].departure : sh; });
      var sim = PK.simulate(Object.assign({}, ctx, { orderLines: lines }), Object.assign({}, o.simOpts, { heat: false, keepRoutes: 1e9, maxOrders: 1e9 })), has = {};
      unfound += sim.totals.unfound; sims.push(sim);
      sim.tours.forEach(function (t) {
        var q = TM.forType(P, t.type), s = TM.partSeconds(Object.assign({}, t, { tours: 1, found: t.lines }), q); t.orders.forEach(function (id) { has[id] = 1; });
        tours.push({ orders: t.orders.filter(function (id, i, a) { return a.indexOf(id) === i; }), needs: t.qtyBySku, walkH: s.travelSec / 3600, handleH: s.handlingSec / 3600, h: s.totalSec / 3600 / util, due: j, release: Math.max.apply(null, t.orders.map(function (id) { return rel[id]; })) });
      });
      w.orders.forEach(function (x) { if (has[x.id]) orders[x.id] = { wave: j, pallets: x.pallets, release: rel[x.id], units: (by[x.id] || []).reduce(function (a, l) { return a + (Number(l.qty) || 0); }, 0) }; else noStock++; });
      if (sim.totals.unfound) { var loc = PK.locations(plan, set, ctx.assignment); lines.forEach(function (l) { if (!loc[l.sku] && inSku[l.sku]) unfoundToday++; }); }
    });
    // R24.12–R24.13 iade ve sayım: SKU'lar günün siparişinden, sırası belirli (rastgelelik yok)
    var hot = {}; tours.forEach(function (t) { Object.keys(t.needs).forEach(function (k) { hot[k] = (hot[k] || 0) + 1; }); });
    var hs = Object.keys(hot).sort(function (a, b) { return hot[b] - hot[a] || (a < b ? -1 : 1); }), all = hs.concat(Object.keys(stock.pick).filter(function (k) { return !hot[k]; }).sort()), returns = [], shiftH = o.shiftHours || 8;
    for (var ri = 0; hs.length && ri < (o.returns || 0); ri++) returns.push({ at: sh + shiftH * (ri + 0.5) / o.returns, sku: hs[ri * 7 % hs.length], qty: (ri * 37 % 100) < (o.resale === undefined ? DEFAULTS.resale : o.resale) ? 1 : 0 });
    var cg = {};
    function congestion(n) {
      if (cg[n] === undefined) { var dl = 0, wk = 0; sims.forEach(function (x) { if (!x.tours.length) return; var c = WDL.opsAnalysis.congestion(x, P, n); dl += c.delaySec; wk += c.workSec; }); cg[n] = wk ? dl / wk : 0; }
      return cg[n];
    }
    return { returns: returns, counts: all.slice(0, o.counts || 0), congestion: congestion, trucks: trucks, tours: tours, orders: orders, waves: W.map(function (w) { return { departure: w.departure }; }), stock: stock, unfoundLines: unfound, unfoundToday: unfoundToday, noStockOrders: noStock, inbound: inb, date: day.date,
      workH: tours.reduce(function (a, t) { return a + t.h; }, 0), lines: tours.reduce(function (a, t) { return a + Object.keys(t.needs).length; }, 0) };
  }

  /** Sonuç sırası: önce bitmeyen sipariş, sonra gecikme (dk), sonra ortalama akış süresi (saat). Eksi: a daha iyi. */
  function cmp(a, b) { return a.unfinished - b.unfinished || (Math.abs(a.lateMin - b.lateMin) > 0.5 ? a.lateMin - b.lateMin : 0) || (Math.abs(a.avgLeadH - b.avgLeadH) > 1e-3 ? a.avgLeadH - b.avgLeadH : 0); }

  /** R24.9 Her kaynağa bir ekle, günü yeniden çalıştır. Dönüş etkisi büyükten küçüğe sıralı; ilk satır etkiliyse darboğaz odur. */
  function bottleneck(d, r, base) {
    base = base || run(d, r);
    var rows = on(r).map(function (k) {
      var q = Object.assign({}, r); q[k] = r[k] + 1; var x = run(d, q);
      return { key: k, label: STAGE[k], from: r[k], unfinished: x.unfinished - base.unfinished, lateMin: x.lateMin - base.lateMin, leadMin: 60 * (x.avgLeadH - base.avgLeadH), res: x };
    }).sort(function (a, b) { return cmp(a.res, b.res); });
    var top = rows[0], helps = cmp(top.res, base) < 0;
    return { rows: rows.map(function (x) { return { key: x.key, label: x.label, from: x.from, unfinished: x.unfinished, lateMin: x.lateMin, leadMin: x.leadMin }; }), key: helps ? top.key : null, label: helps ? top.label : null };
  }

  /** Kural denemesi: toplama sırası × forklift önceliği × ikmal kuralı, kaynak eklemeden */
  function tryRules(d, r) {
    var out = [];
    Object.keys(RULES.pick).forEach(function (a) { Object.keys(RULES.fork).forEach(function (b) { Object.keys(RULES.repl).forEach(function (c) {
      var x = run(d, Object.assign({}, r, { pickRule: a, forkRule: b, replRule: c }));
      out.push({ pickRule: a, forkRule: b, replRule: c, current: a === r.pickRule && b === r.forkRule && c === r.replRule, unfinished: x.unfinished, lateMin: x.lateMin, avgLeadH: x.avgLeadH, replTasks: x.replTasks, finish: x.finish });
    }); }); });
    return out.sort(function (x, y) { return cmp(x, y) || (y.current ? 1 : 0) - (x.current ? 1 : 0); });
  }

  /** R24.15 Hacim denemesi: siparişler k katına çıkar (kopya sipariş, aynı gün ve ürünler); kesirli kat için siparişlerin o payı eklenir */
  function scaleOrders(lines, k) {
    if (!(k > 0) || k === 1) return lines;
    var by = WDL.orders.byOrder({ lines: lines }), ids = Object.keys(by), out = [];
    ids.forEach(function (id, i) {
      var n = Math.floor(k) + (Math.floor((i + 1) * (k % 1) + 1e-9) > Math.floor(i * (k % 1) + 1e-9) ? 1 : 0);
      for (var c = 0; c < n; c++) by[id].forEach(function (l) { out.push(c ? Object.assign({}, l, { orderId: id + '·' + (c + 1) }) : l); });
    });
    return out;
  }

  WDL.dayFlow = { scaleOrders: scaleOrders, DEFAULTS: DEFAULTS, RULES: RULES, STAGE: STAGE, run: run, prepare: prepare, bottleneck: bottleneck, tryRules: tryRules, compare: cmp };
})(globalThis.WDL = globalThis.WDL || {});
