/*
 * WDL — Karar kalitesi analizleri (Öneriler 1–3)
 *
 *  A1 Toplu deney: yerleşim × rota yöntemi × parti büyüklüğü × partileme ızgarası tek seferde çalışır.
 *  A2 Hassasiyet: süre parametreleri ±% kaydırılır; iş yükü, gereken toplamacı ve SIRALAMANIN değişip
 *     değişmediği gösterilir. Simülasyon yeniden çalışmaz (süre modeli toplamlar üzerinden doğrusaldır).
 *  A3 Dönem sınaması: yerleşim bir dönemin siparişleriyle kurulur (tam ABC), başka dönemin siparişleriyle
 *     sınanır. "Eğitim" ve "sınama" dönemi aynı olursa iyimser sonuç verir — ekranda uyarılır.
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

  WDL.analysis = { experiment: experiment, sensitivity: sensitivity, periodTest: periodTest, SENS_FIELDS: SENS_FIELDS, scaled: scaled };
})(globalThis.WDL = globalThis.WDL || {});
