/*
 * WDL — Isı haritası verisi (Görselleştirme)
 *
 * Ölçüler:
 *  lines   — toplanan sipariş satırı (varsayılan; slotting ABC ile tutarlı)
 *  visits  — ziyaret (bir turda adrese ilk uğrama = 1)
 *  units   — toplanan adet
 *  traffic — koridor trafiği: turların koridorda yürüdüğü metre / koridor uzunluğu ≈ geçiş sayısı
 *
 * Kaynak iki türlüdür:
 *  fromPick(plan, simResult, metric) — toplama simülasyonu sonucundan (rota seçimini yansıtır)
 *  demand(plan, stockSet, assignment, orderLines, metric) — simülasyonsuz talep dağılımı:
 *     SKU'nun satırları, o SKU'yu taşıyan adreslere eşit bölünür (senaryo yan yana görünümü için).
 *
 * Görünüm: uzak görünümde raf toplamı, yakın görünümde göz (raf yüzü + göz + sıra; katlar toplanır).
 */
(function (WDL) {
  'use strict';

  var METRICS = {
    lines: { label: __('Sipariş satırı'), unit: __('satır') },
    visits: { label: __('Ziyaret (durak)'), unit: __('ziyaret') },
    units: { label: __('Toplanan adet'), unit: __('adet') },
    traffic: { label: __('Koridor trafiği'), unit: __('geçiş') }
  };

  /** Göz hücresi anahtarı (katlar toplanır); minirack eki bölmeleri ayrı hücredir */
  function cellKey(a) { return [a.rackId, a.face, a.bay, a.pos, a.slot].join('|') + (a.sub !== undefined && a.sub !== null ? '|i' : ''); }

  function finish(plan, byAddress, metric, extra) {
    var byRack = {}, byCell = {}, maxA = 0, maxR = 0, maxC = 0, total = 0;
    Object.keys(byAddress).forEach(function (aid) {
      var a = plan.addresses[aid], v = byAddress[aid]; if (!a || !(v > 0)) return;
      total += v; if (v > maxA) maxA = v;
      if (a.rackId) {
        byRack[a.rackId] = (byRack[a.rackId] || 0) + v;
        var ck = cellKey(a);
        byCell[ck] = (byCell[ck] || 0) + v;
      }
    });
    Object.keys(byRack).forEach(function (k) { if (byRack[k] > maxR) maxR = byRack[k]; });
    Object.keys(byCell).forEach(function (k) { if (byCell[k] > maxC) maxC = byCell[k]; });
    return Object.assign({ metric: metric, label: METRICS[metric].label, unit: METRICS[metric].unit, byAddress: byAddress, byRack: byRack, byCell: byCell,
      max: { address: maxA, rack: maxR, cell: maxC }, total: total, byAisle: {}, maxAisle: 0 }, extra || {});
  }

  function fromPick(plan, res, metric) {
    metric = METRICS[metric] ? metric : 'lines';
    if (!res.heat) throw new Error(__('Simülasyon ısı verisi olmadan çalıştırılmış.'));
    if (metric === 'traffic') {
      var by = {}, mx = 0;
      Object.keys(res.heat.aisleM).forEach(function (id) { var o = plan.objects[id]; if (!o || !(o.length > 0)) return; var v = res.heat.aisleM[id] / o.length; by[id] = v; if (v > mx) mx = v; });
      return finish(plan, {}, metric, { byAisle: by, maxAisle: mx });
    }
    var ba = {};
    Object.keys(res.heat.byAddress).forEach(function (aid) { ba[aid] = res.heat.byAddress[aid][metric]; });
    return finish(plan, ba, metric);
  }

  function demand(plan, stockSet, assignment, orderLines, metric) {
    metric = metric === 'units' ? 'units' : 'lines';
    var loc = WDL.picking.locations(plan, stockSet, assignment), ba = {};
    (orderLines || []).forEach(function (l) {
      var arr = loc[l.sku]; if (!arr || !arr.length) return;
      var v = (metric === 'units' ? Number(l.qty) || 0 : 1) / arr.length;
      arr.forEach(function (aid) { ba[aid] = (ba[aid] || 0) + v; });
    });
    return finish(plan, ba, metric);
  }

  /** Sıralı tek renk (turuncu; doluluk mavisinden ayrı): 0 → açık, 1 → koyu. Sıfır ayrı gösterilir. */
  var RAMP = [[253, 236, 226], [248, 196, 166], [240, 140, 96], [217, 89, 38], [160, 58, 18], [104, 33, 8]];
  function color(t) {
    t = Math.max(0, Math.min(1, t)); var x = t * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(x)), f = x - i;
    return 'rgb(' + [0, 1, 2].map(function (k) { return Math.round(RAMP[i][k] + (RAMP[i + 1][k] - RAMP[i][k]) * f); }).join(',') + ')';
  }
  /** Değer → 0..1 (karekök ölçek: Pareto dağılımında küçük değerler de görünür kalır) */
  function norm(v, max) { return max > 0 ? Math.sqrt(Math.max(0, v) / max) : 0; }

  /** İki dağılımın karşılaştırması için ortak ölçek (yan yana görünüm) */
  function sharedMax(a, b) { return { address: Math.max(a.max.address, b.max.address), rack: Math.max(a.max.rack, b.max.rack), cell: Math.max(a.max.cell, b.max.cell) }; }

  WDL.heat = { cellKey: cellKey, METRICS: METRICS, fromPick: fromPick, demand: demand, color: color, norm: norm, sharedMax: sharedMax, RAMP: RAMP };
})(globalThis.WDL = globalThis.WDL || {});
