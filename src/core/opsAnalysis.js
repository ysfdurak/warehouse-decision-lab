/*
 * WDL — Operasyon analizleri (Öneriler 4–6)
 *
 *  O1 İkmal (R13): toplama gözü = alt kat(lar) + minirack (ek dahil). SKU'nun günlük talebi, toplama gözündeki
 *     miktarla karşılaştırılır; bir ikmal = yedek (üst kat) taşıyıcının indirilmesi. Görev süresi parametredir.
 *  O2 Koridor sıkışması (R14): turlar toplamacılara sırayla dağıtılır (boşalan alır), turların zaman
 *     çizelgesinden koridorda bulunma aralıkları çıkarılır; aynı koridorda aynı anda ≥2 kişi = çakışma.
 *     Dar koridorda (genişlik < eşik) çakışma süresinin bir payı bekleme sayılır (GEÇİCİ katsayı).
 *  O3 Vardiya akışı (R15): sipariş gelişi 24 saatlik profile göre dağılır; kapasite = aktif toplamacı ×
 *     verimlilik / sipariş başı süre. 15 dk adımla kuyruk; kesim saatindeki birikim raporlanır.
 */
(function (WDL) {
  'use strict';
  /** Varsayılanlar (parametre: params.js) */
  var DEFAULTS = {
    replenishment: { pickLevels: 1, taskMin: 4, riskDays: 2 },
    congestion: { narrowWidth: 2.5, blockFactor: 0.5 },
    shift: { perOrderSec: 60, shiftStart: 8, shiftHours: 8, shiftsPerDay: 1, utilization: 85, cutoffHour: 16, stepMin: 15 }
  };
  var PK = WDL.picking, M = WDL.model, ST = WDL.stock;

  // ---------- O1 İkmal ----------
  function replenishment(plan, stockSet, lines, days, opts) {
    opts = Object.assign({}, DEFAULTS.replenishment, opts || {});
    days = Math.max(1, days || 1);
    function isPick(a) { return M.addrRackType(plan, a) === 'minirack' || (a.levelIndex || 0) < opts.pickLevels; }
    var by = {};
    function rec(s) { return by[s] = by[s] || { sku: s, demand: 0, lines: 0, pickQty: 0, pickCarriers: 0, resQty: 0, resCarriers: 0 }; }
    Object.values(stockSet.carriers).forEach(function (c) {
      var a = ST.resolve(plan, c); if (!a) return; var pick = isPick(a);
      (c.lines || []).forEach(function (l) { var r = rec(l.sku), q = Number(l.qty) || 0; if (pick) { r.pickQty += q; r.pickCarriers++; } else { r.resQty += q; r.resCarriers++; } });
    });
    lines.forEach(function (l) { var r = rec(l.sku); r.demand += Number(l.qty) || 0; r.lines++; });
    var rows = [], tasks = 0, noFace = 0, risk = 0;
    Object.values(by).forEach(function (r) {
      if (!r.demand) return;
      r.daily = r.demand / days;
      r.cover = r.daily ? r.pickQty / r.daily : Infinity;
      var unit = r.resCarriers ? r.resQty / r.resCarriers : r.pickCarriers ? r.pickQty / r.pickCarriers : 0;
      r.tasksPerDay = unit > 0 ? r.daily / unit : 0;
      r.flag = !r.pickCarriers ? __('Toplama gözünde yok') : !(r.pickQty > 0) ? __('Toplama gözü boş (sıfır stok)') : !r.resCarriers && r.cover < opts.riskDays ? __('Yedek yok, tükenme riski') : r.cover < 1 ? __('Günlük talep gözü aşıyor') : '';
      if (!r.pickCarriers) noFace++; else if (r.flag) risk++;
      tasks += r.tasksPerDay; rows.push(r);
    });
    rows.sort(function (a, b) { return b.tasksPerDay - a.tasksPerDay; });
    return { rows: rows, tasksPerDay: tasks, hoursPerDay: tasks * opts.taskMin / 60, noFace: noFace, risk: risk, skus: rows.length, opts: opts };
  }

  // ---------- O2 Koridor sıkışması ----------
  /** Tur zaman çizelgesi → [{a, t0, t1}] koridor bulunma aralıkları */
  function aisleIntervals(tl) {
    var out = [], P = tl.points;
    function segAisle(i) { return P[i - 1] && P[i].a && P[i - 1].a === P[i].a ? P[i].a : null; }
    function push(a, t0, t1) { if (!a || t1 <= t0) return; var l = out[out.length - 1]; if (l && l.a === a && Math.abs(l.t1 - t0) < 1e-6) l.t1 = t1; else out.push({ a: a, t0: t0, t1: t1 }); }
    tl.events.forEach(function (e) {
      if (e.kind === 'stop') { var p = P[tl.stops[e.stop].idx]; push(p && p.a, e.t0, e.t1); return; }
      if (e.kind !== 'walk' || e.d1 <= e.d0) return;
      for (var i = 1; i < P.length; i++) {
        var s0 = tl.cum[i - 1], s1 = tl.cum[i], lo = Math.max(s0, e.d0), hi = Math.min(s1, e.d1);
        if (hi <= lo) continue;
        var f = function (d) { return e.t0 + (e.t1 - e.t0) * (d - e.d0) / (e.d1 - e.d0); };
        push(segAisle(i), f(lo), f(hi));
      }
    });
    return out;
  }

  function congestion(res, timeParams, pickers, opts) {
    opts = Object.assign({}, DEFAULTS.congestion, opts || {});
    pickers = Math.max(1, Math.round(pickers || 1));
    var free = []; for (var k = 0; k < pickers; k++) free.push(0);
    var spans = {}, work = 0;
    res.tours.forEach(function (tour) {
      if (!tour.stops) return;
      var tl = PK.tourTimeline(res, tour, timeParams), k = 0;
      for (var j = 1; j < free.length; j++) if (free[j] < free[k]) k = j;
      var st = free[k]; free[k] += tl.totalSec; work += tl.totalSec;
      aisleIntervals(tl).forEach(function (iv) { (spans[iv.a] = spans[iv.a] || []).push({ t0: st + iv.t0, t1: st + iv.t1, p: k }); });
    });
    var plan = res.plan, rows = [], overlapT = 0, delayT = 0;
    Object.keys(spans).forEach(function (a) {
      var ev = []; spans[a].forEach(function (s) { ev.push([s.t0, 1], [s.t1, -1]); });
      ev.sort(function (x, y) { return x[0] - y[0] || x[1] - y[1]; });
      var cur = 0, peak = 0, last = 0, over = 0, busy = 0;
      ev.forEach(function (e) { var dt = e[0] - last; if (cur >= 2) over += dt; if (cur >= 1) busy += dt; cur += e[1]; if (cur > peak) peak = cur; last = e[0]; });
      var o = plan.objects[a], narrow = o && o.width < opts.narrowWidth, delay = narrow ? over * opts.blockFactor : 0;
      overlapT += over; delayT += delay;
      rows.push({ aisleId: a, code: o ? o.code || o.name || '' : '', width: o ? o.width : null, narrow: narrow, busySec: busy, overlapSec: over, peak: peak, delaySec: delay });
    });
    rows.sort(function (x, y) { return y.overlapSec - x.overlapSec; });
    var makespan = Math.max.apply(null, free);
    return { rows: rows, pickers: pickers, tours: res.tours.length, workSec: work, makespanSec: makespan, overlapSec: overlapT, delaySec: delayT, delayShare: work ? delayT / work : 0, opts: opts,
      perPickerSec: free.slice(), jain: jain(free) };
  }

  /**
   * R14.4 Jain adalet endeksi: (Σx)² / (n·Σx²). 1 = herkese eşit yük, 1/n = bütün yük tek kişide.
   * Toplamacı ya da ekipman başına iş süresiyle hesaplanır; kural kıyasında "toplam süre kısaldı ama yük
   * tek kişiye mi bindi?" sorusunu cevaplar. Hepsi 0 ise 1 (kimse çalışmadı, adaletsizlik yok).
   */
  function jain(xs) {
    var s = 0, q = 0; xs.forEach(function (x) { s += x; q += x * x; });
    return q > 0 ? s * s / (xs.length * q) : 1;
  }

  /**
   * R14.5 Olay günlüğü: sıkışma hesabındaki toplamacı ataması ve tur zaman çizelgeleriyle her tur bir vaka,
   * her adım bir olay. Sütunlar süreç madenciliği araçlarının (Disco, ProM, pm4py) beklediği biçimde:
   * vaka, etkinlik, kaynak, başlangıç ve bitiş zaman damgası. Süreç haritası bu dosyadan o araçlarda çizilir.
   * t0: vardiya başlangıcı (ISO, isteğe bağlı; yoksa 2026-01-01T08:00:00Z).
   */
  function eventLog(res, timeParams, pickers, t0) {
    pickers = Math.max(1, Math.round(pickers || 1));
    var base = Date.parse(t0 || '2026-01-01T08:00:00Z'), free = [], rows = [];
    for (var k = 0; k < pickers; k++) free.push(0);
    var ad = { start: __('Tur başlangıcı'), walk: __('Yürüme'), stop: __('Toplama durağı') };
    function iso(sec) { return new Date(base + Math.round(sec * 1000)).toISOString().replace('.000Z', 'Z'); }
    res.tours.forEach(function (tour, i) {
      if (!tour.stops) return;
      var tl = PK.tourTimeline(res, tour, timeParams), p = 0;
      for (var j = 1; j < free.length; j++) if (free[j] < free[p]) p = j;
      var st = free[p]; free[p] += tl.totalSec;
      tl.events.forEach(function (e) {
        if (e.t1 <= e.t0 && e.kind !== 'start') return;
        rows.push({ caseId: 'T' + (i + 1), activity: ad[e.kind] || e.kind, resource: __('Toplamacı {0}', [p + 1]), start: iso(st + e.t0), end: iso(st + e.t1),
          orders: (tour.orders || []).join(' '), stop: e.kind === 'stop' ? (tl.stops[e.stop] || {}).skus.join(' ') : '' });
      });
    });
    return rows;
  }

  // ---------- O3 Vardiya akışı ----------
  var PROFILES = {
    flat: { label: __('Vardiya boyunca düz'), fn: null },
    morning: { label: __('Sabah yoğun (08–12 tepe)'), w: [0, 0, 0, 0, 0, 0, 1, 2, 6, 8, 8, 7, 5, 4, 4, 3, 3, 2, 1, 1, 0, 0, 0, 0] },
    evening: { label: __('Akşamdan biriken (e-ticaret)'), w: [3, 2, 1, 1, 1, 1, 2, 3, 4, 5, 5, 5, 5, 5, 5, 5, 5, 6, 7, 8, 8, 7, 6, 4] }
  };

  function shiftFlow(p) {
    p = Object.assign({ dailyOrders: 0, pickers: 1, profile: 'flat', custom: null, backlog0: 0 }, DEFAULTS.shift, p);
    var w;
    if (p.custom && p.custom.length === 24) w = p.custom.map(Number);
    else if (p.profile === 'flat' || !PROFILES[p.profile]) { w = []; for (var h = 0; h < 24; h++) w.push(inShift(h + 0.5, p) ? 1 : 0); }
    else w = PROFILES[p.profile].w.slice();
    var sw = w.reduce(function (a, b) { return a + b; }, 0) || 1;
    var steps = 24 * 60 / p.stepMin, back = p.backlog0, rows = [], done = 0, idle = 0, cap = 0, atCut = null, maxB = 0, clear = null;
    for (var i = 0; i < steps; i++) {
      var hour = i * p.stepMin / 60, arr = p.dailyOrders * w[Math.floor(hour)] / sw * (p.stepMin / 60);
      var c = inShift(hour + 1e-6, p) ? p.pickers * p.stepMin * 60 * (p.utilization / 100) / Math.max(1, p.perOrderSec) : 0;
      back += arr; var pr = Math.min(back, c); back -= pr; done += pr; cap += c; idle += c - pr;
      if (back > maxB) maxB = back;
      if (atCut === null && hour + p.stepMin / 60 >= p.cutoffHour - 1e-9) atCut = back;
      if (clear === null && back < 0.5 && done > 0 && i > 0 && hour >= p.shiftStart) clear = hour + p.stepMin / 60;
      var hi = Math.floor(hour); rows[hi] = rows[hi] || { hour: hi, arrived: 0, processed: 0, capacity: 0, backlog: 0 };
      rows[hi].arrived += arr; rows[hi].processed += pr; rows[hi].capacity += c; rows[hi].backlog = back;
    }
    return { rows: rows, processed: done, endBacklog: back, backlogAtCutoff: atCut, maxBacklog: maxB, utilization: cap ? (cap - idle) / cap : 0, params: p };
  }
  function inShift(hour, p) {
    for (var k = 0; k < p.shiftsPerDay; k++) { var s = (p.shiftStart + k * p.shiftHours) % 24, e = s + p.shiftHours; if ((hour >= s && hour < e) || (e > 24 && hour < e - 24)) return true; }
    return false;
  }

  WDL.opsAnalysis = { jain: jain, eventLog: eventLog, DEFAULTS: DEFAULTS, replenishment: replenishment, congestion: congestion, aisleIntervals: aisleIntervals, shiftFlow: shiftFlow, PROFILES: PROFILES, inShift: inShift };
})(globalThis.WDL = globalThis.WDL || {});
