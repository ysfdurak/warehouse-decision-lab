/*
 * WDL — Referans senaryolar: cevabı elle bilinen küçük durumlar (Ö-005, Pernas-Álvarez ve Crespo-Pereira 2026).
 * Her değişiklikte çalışır (npm test, CI). Bir hesap değiştiğinde "test geçti ama sonuç saçma" durumunu yakalar:
 * beklenen değer kodun kendi çıktısından değil, kapalı biçimli bir formülden ya da elle sayımdan gelir.
 * Tüm testler sentetik veriyle çalışır.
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
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);
/** Tek siparişlik sipariş seti */
const set = (lines) => ({ id: 'ref', lines });

test('R1 tek durak: gidiş-dönüş mesafesi = 2 × en yakın adrese en kısa yol (başlangıç = bitiş)', () => {
  const loc = PK.locations(S.p, S.stock, S.asg), sku = Object.keys(loc)[0];
  const dist = NW.dijkstra(S.g, S.g.keyNode[S.start.key]).dist;
  const d = Math.min(...loc[sku].map((aid) => dist[S.g.addrNode[aid]]).filter(Number.isFinite));   // R7.7: en yakın adres
  const ctx = { plan: S.p, stockSet: S.stock, assignment: S.asg, start: S.start, end: S.start, graph: S.g };
  const r = PK.simulate(Object.assign({ orderSet: set([{ orderId: 'O1', sku, qty: 1 }]) }, ctx), { batchSize: 1 });
  near(r.totals.distance, 2 * d);
  assert.equal(r.totals.tours, 1); assert.equal(r.totals.found, 1);
});

test('R2 aynı adresteki iki satır tek durak; ikinci satır mesafe eklemez', () => {
  const loc = PK.locations(S.p, S.stock, S.asg), sku = Object.keys(loc)[0];
  const ctx = { plan: S.p, stockSet: S.stock, assignment: S.asg, start: S.start, end: S.start, graph: S.g };
  const one = PK.simulate(Object.assign({ orderSet: set([{ orderId: 'O1', sku, qty: 1 }]) }, ctx)).totals;
  const two = PK.simulate(Object.assign({ orderSet: set([{ orderId: 'O1', sku, qty: 1 }, { orderId: 'O1', sku, qty: 3 }]) }, ctx)).totals;
  near(two.distance, one.distance); assert.equal(two.lines, 2); assert.equal(two.units, 4);
});

test('R3 parti = sipariş sayısı: tek turda toplanan iki sipariş, iki ayrı turdan uzun olamaz', () => {
  const loc = PK.locations(S.p, S.stock, S.asg), skus = Object.keys(loc).slice(0, 2);
  const lines = [{ orderId: 'O1', sku: skus[0], qty: 1 }, { orderId: 'O2', sku: skus[1], qty: 1 }];
  const ctx = { plan: S.p, stockSet: S.stock, assignment: S.asg, start: S.start, end: S.start, graph: S.g };
  const ayri = PK.simulate(Object.assign({ orderSet: set(lines) }, ctx), { batchSize: 1 }).totals;
  const birlikte = PK.simulate(Object.assign({ orderSet: set(lines) }, ctx), { batchSize: 2 }).totals;
  assert.equal(ayri.tours, 2); assert.equal(birlikte.tours, 1);
  assert.ok(birlikte.distance <= ayri.distance + 1e-9, 'üçgen eşitsizliği');
});

test('R4 tur süresi = tur başı + mesafe / hız + durak + satır + adet (elle hesap)', () => {
  const loc = PK.locations(S.p, S.stock, S.asg), sku = Object.keys(loc)[0];
  const ctx = { plan: S.p, stockSet: S.stock, assignment: S.asg, start: S.start, end: S.start, graph: S.g };
  const res = PK.simulate(Object.assign({ orderSet: set([{ orderId: 'O1', sku, qty: 2 }]) }, ctx), { keepRoutes: 5 });
  const tp = { profile: 'yaya', speedMps: 1, perTourSec: 30, perStopSec: 10, perLineSec: 5, perUnitSec: 2, perLevelSec: 0, lateral: false, distanceFactor: 1 };
  const tl = PK.tourTimeline(res, res.tours[0], tp), P = TM.forType(tp, res.tours[0].type);
  const beklenen = P.perTourSec + tl.totalM * (P.distanceFactor || 1) / P.speedMps + P.perStopSec + P.perLineSec + 2 * P.perUnitSec + (res.tours[0].levelSum || 0) * P.perLevelSec;
  near(tl.totalSec, beklenen, 1e-6);
});

test('R5 vardiya akışı: kapasite = toplamacı × 3600 / sipariş süresi; işlenen = kapasite × saat', () => {
  // 2 kişi, sipariş 60 sn, verim %100 → saatte 120 sipariş; 08–16 arası 8 saat → 960 (talep 2000, yetmez)
  const r = OP.shiftFlow({ dailyOrders: 2000, perOrderSec: 60, pickers: 2, shiftStart: 8, shiftHours: 8, utilization: 100, cutoffHour: 16 });
  near(r.processed, 960);
  // Talep kapasitenin altında → hepsi işlenir, birikim sıfır
  const ok = OP.shiftFlow({ dailyOrders: 500, perOrderSec: 60, pickers: 2, shiftStart: 8, shiftHours: 8, utilization: 100, cutoffHour: 17 });
  near(ok.processed, 500); near(ok.endBacklog, 0);
});

test('R6 Jain adalet endeksi: eşit yük 1, bütün yük tek kişide 1/n', () => {
  near(OP.jain([5, 5, 5, 5]), 1);
  near(OP.jain([8, 0, 0, 0]), 0.25);
  near(OP.jain([1, 3]), 16 / 20);   // (1+3)² / (2 × (1+9))
  near(OP.jain([0, 0]), 1);
});

test('R7 güven aralığı: 1..5 için ortalama 3, yarı genişlik t(4) × s / √n = 2,776 × 1,5811 / 2,2361', () => {
  const c = AN.meanCI([1, 2, 3, 4, 5]);
  near(c.mean, 3); near(c.sd, Math.sqrt(2.5)); near(c.half, 2.776 * Math.sqrt(2.5) / Math.sqrt(5), 1e-9);
  assert.equal(AN.tCrit(1), 12.706); assert.equal(AN.tCrit(100), 1.96);
  assert.equal(AN.meanCI([7]).half, Infinity, 'tek gözlemde aralık yok');
});

test('R8 bekleme: sıralı partilemede hiçbir sipariş FIFO sırasının gerisinde kalmaz', () => {
  const list = ['O3', 'O1', 'O2', 'O4'].map((oid, i) => ({ oid, lines: [{ sku: 'x', date: '2026-01-0' + (i + 1) }] }));
  const w = PK.waitStats(list, list, 2);
  assert.equal(w.max, 0); assert.equal(w.late, 0);
  // Ters sıra: FIFO'da ilk partide olan O3 ve O1 ikinci partiye düşer → ikisi de 1 parti geç
  const rev = list.slice().reverse(), w2 = PK.waitStats(list, rev, 2);
  assert.equal(w2.max, 1); assert.equal(w2.late, 2); assert.equal(w2.sum, 2); assert.equal(w2.batches, 2);
});
