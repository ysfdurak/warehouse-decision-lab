/*
 * WDL — Yatırım ve büyüme (R17–R18)
 *
 * R17 Yatırım: nakit akışı = yıllık tasarruf (büyümeyle artar) − ek yıllık gider; yıl 0'da yatırım.
 *     NPV (iskonto oranı), IRR (ikiye bölme), geri ödeme (birikimli nakit ≥ 0 olduğu yıl, ara değerli).
 *     Ömrü ufuktan kısa kalem, ömrü dolunca yeniden alınır (yenileme). Vergi/enflasyon yok (GEÇİCİ).
 * R18 Büyüme: sipariş yıllık % büyür; tepe günü = ortalama × tepe katsayısı. Toplamacı ihtiyacı iş yüküyle
 *     doğrusal; depolama doluluğu stok büyümesiyle. İlk "yetmez" yılları işaretlenir (eşik %90 / %100).
 */
(function (WDL) {
  'use strict';

  /** Varsayılanlar (parametre: params.js). İskonto oranı belgede ve ekranda %30'du; çekirdek varsayılanı da %30'a eşitlendi (önceden 0,25). */
  var DEFAULTS = { invest: { rate: 0.30, horizon: 5 }, growth: { growth: 0.1, years: 5, peakFactor: 1.3 } };
  function npv(cf, rate) { return cf.reduce(function (s, c, t) { return s + c / Math.pow(1 + rate, t); }, 0); }
  function irr(cf) {
    if (!(cf.some(function (c) { return c > 0; }) && cf.some(function (c) { return c < 0; }))) return null;
    var lo = -0.99, hi = 10, flo = npv(cf, lo), fhi = npv(cf, hi);
    if (flo * fhi > 0) return null;
    for (var i = 0; i < 200; i++) { var mid = (lo + hi) / 2, fm = npv(cf, mid); if (flo * fm <= 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; } }
    return (lo + hi) / 2;
  }

  /** p: { items:[{name, amount, life}], annualSaving, extraAnnualCost, rate, horizon, growth } (oranlar 0–1) */
  function investment(p) {
    p = Object.assign({ items: [], annualSaving: 0, extraAnnualCost: 0, growth: 0 }, DEFAULTS.invest, p);
    var rows = [], cf = [], cum = 0, payback = null;
    for (var y = 0; y <= p.horizon; y++) {
      var capex = 0;
      p.items.forEach(function (it) { var life = Math.max(1, Math.round(it.life || p.horizon)); if (y % life === 0 && y < p.horizon) capex += Number(it.amount) || 0; });
      var saving = y === 0 ? 0 : p.annualSaving * Math.pow(1 + p.growth, y - 1), cost = y === 0 ? 0 : p.extraAnnualCost;
      var net = saving - cost - capex, prev = cum; cum += net; cf.push(net);
      if (payback === null && y > 0 && cum >= 0 && prev < 0) payback = y - 1 + (net > 0 ? -prev / net : 1);
      rows.push({ year: y, capex: capex, saving: saving, cost: cost, net: net, cumulative: cum, discounted: net / Math.pow(1 + p.rate, y) });
    }
    if (payback === null && cf[0] >= 0 && cum >= 0) payback = 0;
    return { rows: rows, npv: npv(cf, p.rate), irr: irr(cf), payback: payback, totalCapex: rows.reduce(function (s, r) { return s + r.capex; }, 0), params: p };
  }

  /** p: { dailyOrders, hoursPerDay, shiftHours, shiftsPerDay, utilization(%), pickers, growth, years, peakFactor, positions, occupied, stockGrowth } */
  function growth(p) {
    p = Object.assign({ stockGrowth: null, shiftsPerDay: 1, utilization: 85, shiftHours: 8 }, DEFAULTS.growth, p);
    var sg = p.stockGrowth === null || p.stockGrowth === undefined ? p.growth : p.stockGrowth, perShiftH = p.shiftHours * p.utilization / 100 * p.shiftsPerDay;
    var rows = [], firstPick = null, firstStore90 = null, firstStore100 = null;
    for (var y = 0; y <= p.years; y++) {
      var f = Math.pow(1 + p.growth, y), orders = p.dailyOrders * f, hours = p.hoursPerDay * f, peakH = hours * p.peakFactor;
      var need = perShiftH ? hours / perShiftH : null, needPeak = perShiftH ? peakH / perShiftH : null;
      var occ = p.positions ? p.occupied * Math.pow(1 + sg, y) / p.positions : null;
      var pickOk = p.pickers ? needPeak <= p.pickers : null;
      if (pickOk === false && firstPick === null) firstPick = y;
      if (occ !== null && occ >= 0.9 && firstStore90 === null) firstStore90 = y;
      if (occ !== null && occ >= 1 && firstStore100 === null) firstStore100 = y;
      rows.push({ year: y, dailyOrders: orders, hoursPerDay: hours, neededPerShift: need, neededPeak: needPeak, occupancy: occ, pickOk: pickOk });
    }
    return { rows: rows, firstPickShortYear: firstPick, firstStorage90Year: firstStore90, firstStorageFullYear: firstStore100, params: p };
  }

  WDL.finance = { DEFAULTS: DEFAULTS, npv: npv, irr: irr, investment: investment, growth: growth };
})(globalThis.WDL = globalThis.WDL || {});
