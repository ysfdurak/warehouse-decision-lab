/*
 * WDL — Yayımlanmış gerçek ölçülerle karşılaştırma (portföy kuralı: site docs/GERCEK_VERI.md).
 * Kaynaklar, sapmalar ve açık kalanlar: docs/17-gercek-veri.md. Dış dosya yok; yalnız yayımlanmış özet sayılar kullanılır.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
require(path.join(__dirname, '..', 'src', 'i18n', 'i18n.js'));
['util', 'geometry', 'addressFormat', 'capacity', 'model', 'history', 'templates', 'validation', 'ops', 'addressing', 'stock', 'network', 'orders', 'slotting', 'picking', 'routing', 'heat', 'pickPath', 'timeModel', 'analysis', 'opsAnalysis', 'toolsKit', 'finance', 'flows', 'dayFlow', 'scene3d', 'serialization', 'params', 'sample']
  .forEach((f) => require(path.join(__dirname, '..', 'src', 'core', f + '.js')));
const { addressing: A, stock: ST, network: NW, orders: OR, slotting: SL, picking: PK, timeModel: TM, analysis: AN, opsAnalysis: OP, history: H, sample } = globalThis.WDL;

function simState() {
  const st = sample.buildSamplePlan();
  H.execute(st, A.prepare(st.plan, A.generate(st.plan, {}), 'keep').cmd);
  const p = st.plan, stock = ST.synthetic(p, { fill: 0.6, seed: 5 });
  const skus = [...new Set(Object.values(stock.carriers).map((c) => c.lines[0].sku))];
  const start = NW.anchorOptions(p).find((x) => /Sevkiyat alanı/.test(x.label));
  const g = NW.build(p, [start]);
  return { p, stock, skus, start, g, asg: SL.currentAssignment(p, stock) };
}
const S = simState();

test('mağaza düzeyinde toplama hızı yayımlanan elle toplama aralığında (saatte 60–120 satır)', () => {
  const ctx = { plan: S.p, stockSet: S.stock, assignment: S.asg, start: S.start, end: S.start, graph: S.g };
  const t = PK.simulate(Object.assign({ orderSet: OR.synthetic(S.skus, { orders: 300, seed: 3 }) }, ctx), { batchSize: 4 }).totals;
  const sn = TM.partSeconds(t, TM.forType(TM.normalize({}), '_all')).totalSec;
  const hiz = t.found / (sn / 3600);
  assert.ok(hiz >= 60 && hiz <= 120, 'satır/saat ' + hiz.toFixed(1));
});
test('yığın satır (11,34 adet, 6,87 m): varsayılanlar ölçülen 21,88 sn’den yavaş; önerilen değerler ±%15 içinde', () => {
  const D = TM.normalize({}), sn = (stop, line, unit, v) => stop + line + 11.34 * unit + 6.87 / v;
  const oran = sn(D.perStopSec, D.perLineSec, D.perUnitSec, 1.0) / 21.88;
  assert.ok(oran > 1.5 && oran < 2.5, 'bilinen sapma değişti, docs/17 güncellenmeli: ' + oran.toFixed(2));
  assert.ok(Math.abs(sn(2, 5, 1, 1.4) / 21.88 - 1) <= 0.15);
});
