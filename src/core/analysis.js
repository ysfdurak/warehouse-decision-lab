/*
 * WDL — Karar kalitesi analizleri (Öneriler 1–3)
 *
 *  A1 Toplu deney: yerleşim × rota yöntemi × parti büyüklüğü × partileme ızgarası tek seferde çalışır.
 *  A2 Hassasiyet: süre parametreleri ±% kaydırılır; iş yükü, gereken toplamacı ve SIRALAMANIN değişip
 *     değişmediği gösterilir. Simülasyon yeniden çalışmaz (süre modeli toplamlar üzerinden doğrusaldır).
 *  A3 Dönem sınaması: yerleşim bir dönemin siparişleriyle kurulur (tam ABC), başka dönemin siparişleriyle
 *     sınanır. "Eğitim" ve "sınama" dönemi aynı olursa iyimser sonuç verir — ekranda uyarılır.
 *  A4 Kural kıyası (R8.8, Guerrazzi ve Vandin 2026): iki kural aynı sipariş bloklarında (gün; tarih yoksa 50'lik
 *     sipariş dilimi) eşleştirilmiş olarak çalışır. Fark ortalaması %95 güven aralığıyla verilir; aralık
 *     yarı genişliği A kuralının sipariş başı süresinin %5'ine inince (en az 5 blok) durulur. Aralık sıfırı içeriyorsa "fark anlamlı değil".
 *  A5 Birlikte sipariş (R6.18, Yamashita ve ark.): yalnız sıklık (ABC, λ = 0) ile sıklık + birliktelik (λ > 0)
 *     yerleşimi aynı siparişlerle toplam yürüme mesafesinde karşılaştırılır; en sık birlikte çıkan çiftler listelenir.
 */
(function (WDL) {
  'use strict';
  var PK = WDL.picking, TM = WDL.timeModel, SL = WDL.slotting, OR = WDL.orders;

  /** layouts: [{key,label,assignment}], grid: {strategies:[], batchSizes:[], batchings:[]}, base: simulate opts */
  function experiment(ctx, layouts, grid, base, timeParams, days) {
    var rows = [], t0 = Date.now();
    layouts.forEach(function (L) {
      grid.strategies.forEach(function (st) {
        grid.batchSizes.forEach(function (bs) {
          (grid.batchings || ['sequential']).forEach(function (bm) {
            if (bs === 1 && bm === 'similar') return; // tek siparişte partileme anlamsız
            var o = Object.assign({}, base, { strategy: st, batchSize: bs, batching: bm, heat: false });
            var t = PK.simulate(Object.assign({ assignment: L.assignment }, ctx), o).totals, tm = TM.compute(t, timeParams, days);
            rows.push({ layout: L.label, layoutKey: L.key, strategy: st, batchSize: bs, batching: bm, distance: t.distance, tours: t.tours, perOrderSec: tm.perOrderSec, hoursPerDay: tm.hoursPerDay, needed: tm.resources.neededPerShift, costPerYear: tm.costPerYear });
          });
        });
      });
    });
    rows.sort(function (a, b) { return a.hoursPerDay - b.hoursPerDay; });
    var baseRow = rows.filter(function (r) { return r.layoutKey === 'current' && r.strategy === 'nearest' && r.batchSize === 1; })[0] || rows[rows.length - 1];
    rows.forEach(function (r, i) { r.rank = i + 1; r.vsBase = baseRow ? r.hoursPerDay / baseRow.hoursPerDay - 1 : null; });
    return { rows: rows, ms: Date.now() - t0, base: baseRow };
  }

  var SENS_FIELDS = [
    ['speed', __('Yürüme hızı')], ['perLineSec', __('Satır başı süre')], ['perStopSec', __('Durak başı süre')], ['perTourSec', __('Tur hazırlığı')],
    ['perUnitSec', __('Adet başı süre')], ['distanceFactor', __('Mesafe katsayısı')], ['utilization', __('Verimlilik')], ['ordersPerDay', __('Günlük sipariş')]
  ];

  function scaled(params, field, f, dailyOrders) {
    var q = TM.normalize(params);
    if (field === 'speed') { Object.keys(q.profiles).forEach(function (k) { q.profiles[k] = Object.assign({}, q.profiles[k], { speedMps: q.profiles[k].speedMps * f }); }); q.pickTypes = q.pickTypes.map(function (t) { return t.speedMps ? Object.assign({}, t, { speedMps: t.speedMps * f }) : t; }); }
    else if (field === 'ordersPerDay') q.ordersPerDay = (q.ordersPerDay || dailyOrders) * f;
    else if (field === 'utilization') q.utilization = Math.min(100, q.utilization * f);
    else { q[field] = q[field] * f; q.pickTypes = q.pickTypes.map(function (t) { return t[field] !== undefined && t[field] !== '' && t[field] !== null ? Object.assign({}, t, (function () { var o = {}; o[field] = t[field] * f; return o; })()) : t; }); }
    return q;
  }

  /** rows: [{label, t: totals}] (karşılaştırma satırları). deltas: [-0.2, -0.1, 0.1, 0.2] */
  function sensitivity(rows, params, days, deltas) {
    deltas = deltas || [-0.2, -0.1, 0.1, 0.2];
    var base = rows.map(function (r) { return TM.compute(r.t, params, days); });
    var order0 = rank(base), daily = base[0] ? base[0].dailyOrders : 0;
    var out = SENS_FIELDS.map(function (f) {
      var cells = deltas.map(function (d) {
        var q = scaled(params, f[0], 1 + d, daily), res = rows.map(function (r) { return TM.compute(r.t, q, days); });
        return { delta: d, hours: res[0].hoursPerDay, needed: res[0].resources.neededPerShift, flip: rank(res).join() !== order0.join(), best: rows[rank(res)[0]].label };
      });
      var span = Math.max.apply(null, cells.map(function (c) { return c.hours; })) - Math.min.apply(null, cells.map(function (c) { return c.hours; }));
      return { field: f[0], label: f[1], cells: cells, span: span, flips: cells.some(function (c) { return c.flip; }) };
    });
    out.sort(function (a, b) { return b.span - a.span; });
    return { base: { hours: base[0] && base[0].hoursPerDay, needed: base[0] && base[0].resources.neededPerShift, best: rows[order0[0]] && rows[order0[0]].label }, fields: out, deltas: deltas };
  }
  function rank(res) { return res.map(function (r, i) { return i; }).sort(function (a, b) { return res[a].hoursPerDay - res[b].hoursPerDay; }); }

  /**
   * Dönem sınaması: train/test = {from, to} (yyyy-mm-dd). ctx: { plan, stockSet, orderSet(tam set), start, end, graph }
   * Dönüş: her dönem için mevcut ve eğitim yerleşiminin satır başı mesafesi ve kazancı.
   */
  function periodTest(ctx, train, test, slotOpts, simOpts, timeParams) {
    var all = ctx.orderSet, trL = OR.filterLines(all, train.from, train.to), teL = OR.filterLines(all, test.from, test.to);
    if (!trL.length || !teL.length) throw new Error(__('Eğitim veya sınama döneminde sipariş satırı yok.'));
    var trSet = { id: all.id, lines: trL }, teSet = { id: all.id, lines: teL };
    var res = SL.run(ctx.plan, ctx.stockSet, trSet, Object.assign({ startPoint: ctx.start }, slotOpts), ctx.graph);
    var cur = SL.currentAssignment(ctx.plan, ctx.stockSet);
    function ev(set, asg) { var t = PK.simulate(Object.assign({}, ctx, { orderSet: set, assignment: asg }), Object.assign({}, simOpts, { heat: false })).totals; return { perLine: t.avgPerLine, perOrderSec: TM.compute(t, timeParams, OR.dateRange(set.lines).days).perOrderSec, found: t.found }; }
    var out = { train: { cur: ev(trSet, cur), lay: ev(trSet, res.assignment), lines: trL.length }, test: { cur: ev(teSet, cur), lay: ev(teSet, res.assignment), lines: teL.length } };
    ['train', 'test'].forEach(function (k) { out[k].gain = out[k].cur.perLine ? 1 - out[k].lay.perLine / out[k].cur.perLine : 0; });
    out.retention = out.train.gain ? out.test.gain / out.train.gain : null; // sınamada korunan kazanç payı
    out.overlap = !(train.to < test.from || test.to < train.from);
    // SKU sınıf kayması: eğitimde A olup sınamada A olmayan SKU payı
    var aTr = SL.abc(trSet, slotOpts), aTe = SL.abc(teSet, slotOpts), A = Object.keys(aTr.bySku).filter(function (s) { return aTr.bySku[s].cls === 'A'; });
    out.aDrift = A.length ? A.filter(function (s) { return !aTe.bySku[s] || aTe.bySku[s].cls !== 'A'; }).length / A.length : 0;
    out.moves = Object.keys(res.assignment).filter(function (c) { return res.assignment[c] !== cur[c]; }).length;
    return out;
  }

  // ---------- A4 Kural kıyası ----------
  // t dağılımı, çift yönlü %95 (serbestlik derecesi 1–30); üstünde 1,96
  var T975 = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086, 2.080, 2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045, 2.042];
  function tCrit(df) { return df < 1 ? Infinity : df <= 30 ? T975[df - 1] : 1.96; }
  /** Ortalama ve %95 güven aralığı (t). n < 2 iken aralık sonsuz. */
  function meanCI(xs) {
    var n = xs.length, m = n ? xs.reduce(function (a, b) { return a + b; }, 0) / n : 0;
    var sd = n > 1 ? Math.sqrt(xs.reduce(function (a, x) { return a + (x - m) * (x - m); }, 0) / (n - 1)) : Infinity;
    var half = n > 1 ? tCrit(n - 1) * sd / Math.sqrt(n) : Infinity;
    return { n: n, mean: m, sd: sd, half: half, lo: m - half, hi: m + half };
  }
  /** Sipariş blokları: en az 5 farklı gün varsa gün, yoksa sipariş numarası sırasıyla `size`'lık dilimler. */
  function orderBlocks(lines, size) {
    var byDay = {}, days = 0;
    lines.forEach(function (l) { if (l.date) { if (!byDay[l.date]) { byDay[l.date] = []; days++; } byDay[l.date].push(l); } });
    if (days >= 5 && Object.keys(byDay).reduce(function (a, d) { return a + byDay[d].length; }, 0) === lines.length)
      return { basis: 'day', blocks: Object.keys(byDay).sort().map(function (d) { return { key: d, lines: byDay[d] }; }) };
    var by = OR.byOrder({ lines: lines }), ids = Object.keys(by).sort(), out = [];
    for (var i = 0; i < ids.length; i += size) out.push({ key: '#' + (out.length + 1), lines: [].concat.apply([], ids.slice(i, i + size).map(function (o) { return by[o]; })) });
    return { basis: 'chunk', blocks: out };
  }
  /**
   * ruleA/ruleB: { label, assignment, strategy, batchSize, batching, ageWeight }. Ölçü: sipariş başı saniye (süre modeli).
   * opts: { relHalf: 0,05, minBlocks: 5, maxBlocks: 60, blockSize: 50 }. Dönüş diff = B − A (negatif: B daha hızlı).
   */
  function compareRules(ctx, ruleA, ruleB, base, timeParams, opts) {
    opts = Object.assign({ relHalf: 0.05, minBlocks: 5, maxBlocks: 60, blockSize: 50 }, opts || {});
    var B = orderBlocks(ctx.orderLines || ctx.orderSet.lines, opts.blockSize), a = [], b = [], d = [], stopped = false, t0 = Date.now();
    function run(rule, lines) {
      var o = Object.assign({}, base, { heat: false, keepRoutes: 0 }, pickKeys(rule));
      var t = PK.simulate(Object.assign({}, ctx, { assignment: rule.assignment, orderLines: lines }), o).totals;
      return TM.compute(t, timeParams, 1).perOrderSec;
    }
    for (var i = 0; i < B.blocks.length && i < opts.maxBlocks; i++) {
      var x = run(ruleA, B.blocks[i].lines), y = run(ruleB, B.blocks[i].lines);
      if (!isFinite(x) || !isFinite(y)) continue;
      a.push(x); b.push(y); d.push(y - x);
      var ci = meanCI(d);
      if (d.length >= opts.minBlocks && Math.abs(ci.mean) > 0 && ci.half <= opts.relHalf * Math.abs(meanCI(a).mean)) { stopped = true; break; }
    }
    var D = meanCI(d), A = meanCI(a);
    return { basis: B.basis, blocksAvailable: B.blocks.length, used: d.length, stoppedEarly: stopped, a: A, b: meanCI(b), diff: D,
      rel: A.mean ? D.mean / A.mean : null, relHalf: A.mean ? D.half / A.mean : null,
      significant: d.length >= 2 && (D.lo > 0 || D.hi < 0), labels: [ruleA.label, ruleB.label], ms: Date.now() - t0 };
  }
  function pickKeys(r) { var o = {}; ['strategy', 'batchSize', 'batching', 'ageWeight'].forEach(function (k) { if (r[k] !== undefined) o[k] = r[k]; }); return o; }

  // ---------- A5 Birlikte sipariş: ABC ile kıyas ----------
  /** slotOpts: SL.improve ayarları (λ dahil). Dönüş: mevcut, yalnız ABC (λ=0), ABC + birliktelik satırları ve en sık çiftler. */
  function affinityCompare(ctx, baseAssignment, slotOpts, simOpts, topN) {
    var lam = Number(slotOpts.lambda) > 0 ? Number(slotOpts.lambda) : IMPROVE_LAMBDA;
    var so = Object.assign({ startPoint: ctx.start }, slotOpts);
    var r0 = SL.improve(ctx.plan, ctx.stockSet, ctx.orderSet, baseAssignment, Object.assign({}, so, { lambda: 0 }), ctx.graph);
    var r1 = SL.improve(ctx.plan, ctx.stockSet, ctx.orderSet, baseAssignment, Object.assign({}, so, { lambda: lam }), ctx.graph);
    function dist(asg) { var t = PK.simulate(Object.assign({}, ctx, { assignment: asg }), Object.assign({}, simOpts, { heat: false, keepRoutes: 0 })).totals; return { distance: t.distance, perOrder: t.avgPerOrder, found: t.found }; }
    var rows = [{ key: 'current', distance: 0 }, { key: 'abc', moves: r0.moves.length }, { key: 'affinity', lambda: lam, moves: r1.moves.length }];
    [baseAssignment, r0.assignment, r1.assignment].forEach(function (asg, i) { Object.assign(rows[i], dist(asg)); });
    rows.forEach(function (r) { r.vsAbc = rows[1].distance ? r.distance / rows[1].distance - 1 : null; });
    // En sık birlikte çıkan SKU çiftleri (aynı siparişte); sipariş başına en fazla 30 SKU (slotting ile aynı sınır)
    var by = OR.byOrder(ctx.orderSet), co = {};
    Object.keys(by).forEach(function (o) {
      var sk = Object.keys(by[o].reduce(function (m, l) { m[l.sku] = 1; return m; }, {})).sort().slice(0, 30);
      for (var i = 0; i < sk.length; i++) for (var j = i + 1; j < sk.length; j++) { var k = sk[i] + '\u0000' + sk[j]; co[k] = (co[k] || 0) + 1; }
    });
    var pairs = Object.keys(co).sort(function (x, y) { return co[y] - co[x] || (x < y ? -1 : 1); }).slice(0, topN || 5)
      .map(function (k) { var p = k.split('\u0000'); return { a: p[0], b: p[1], orders: co[k] }; });
    return { rows: rows, pairs: pairs, orders: Object.keys(by).length, lambda: lam };
  }
  var IMPROVE_LAMBDA = (SL.IMPROVE_DEFAULTS && SL.IMPROVE_DEFAULTS.lambda) || 0.5;

  WDL.analysis = { experiment: experiment, sensitivity: sensitivity, periodTest: periodTest, SENS_FIELDS: SENS_FIELDS, scaled: scaled,
    meanCI: meanCI, tCrit: tCrit, orderBlocks: orderBlocks, compareRules: compareRules, affinityCompare: affinityCompare };
})(globalThis.WDL = globalThis.WDL || {});
