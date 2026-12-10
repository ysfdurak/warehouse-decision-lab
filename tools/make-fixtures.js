/*
 * Örnek ve sözleşme (contract) dosyalarını üretir. Çalıştırma: node tools/make-fixtures.js
 * - samples/: kullanıcının deneyebileceği sentetik veriler
 * - tests/fixtures/contract.json: JS ve Python testlerinin ORTAK beklentisi (adres kodları, sayılar)
 */
'use strict';
const path = require('path'), fs = require('fs');
require(require('path').join(__dirname, '..', 'src', 'i18n', 'i18n.js'));   // çekirdekteki __()
['util', 'geometry', 'addressFormat', 'capacity', 'model', 'history', 'templates', 'validation', 'ops', 'addressing', 'stock', 'network', 'orders', 'slotting', 'picking', 'timeModel', 'serialization', 'sample']
  .forEach((f) => require(path.join(__dirname, '..', 'src', 'core', f + '.js')));
const W = globalThis.WDL, D = path.join(__dirname, '..', 'samples'), F = path.join(__dirname, '..', 'tests', 'fixtures');

const st = W.sample.buildSamplePlan();
fs.writeFileSync(path.join(D, 'ornek-depo-sentetik.json'), JSON.stringify(W.serialization.exportBundle(st.plan, st.history), null, 1));
W.history.execute(st, W.addressing.prepare(st.plan, W.addressing.generate(st.plan, {}), 'keep').cmd);
fs.writeFileSync(path.join(D, 'ornek-depo-adresli.json'), JSON.stringify(W.serialization.exportBundle(st.plan, null), null, 1));
const stock = W.stock.synthetic(st.plan, { fill: 0.7, seed: 42, name: 'Sentetik stok %70' });
fs.writeFileSync(path.join(D, 'ornek-stok.json'), JSON.stringify({ format: 'wdl-stock-bundle', schemaVersion: 1, exportedAt: new Date().toISOString(), set: stock, history: null }, null, 1));
fs.writeFileSync(path.join(D, 'ornek-stok.csv'), W.stock.exportCsv(stock, st.plan));
const skus = [...new Set(Object.values(stock.carriers).map((c) => c.lines[0].sku))];
fs.writeFileSync(path.join(D, 'ornek-siparisler.csv'), W.orders.exportCsv(W.orders.synthetic(skus, { orders: 500, seed: 11, days: 20 })));
fs.writeFileSync(path.join(D, 'ornek-adresler.csv'), W.addressing.exportCsv(st.plan));

// Sözleşme: küçük, kararlı kimlikli plan (kimlikler sabitlenir ki dosya her üretimde aynı kalsın)
const c = { plan: W.model.createPlan({ name: 'Sözleşme planı', width: 40, depth: 30 }), history: W.history.createHistory() };
c.plan.id = 'plan_contract'; c.plan.lineageId = 'plan_contract'; c.plan.createdAt = c.plan.updatedAt = '2026-01-01T00:00:00.000Z';
const blk = W.templates.rackBlock({ layout: 'backToBack', orientation: 'vertical', originX: 2, originY: 2, rackLength: 5.4, bayCount: 2, positionsPerBay: 3, levels: 2, codeStart: 'A01', codeEnd: 'A02', crossAisles: true }, []);
const mini = W.templates.rackBlock({ layout: 'single', orientation: 'vertical', originX: 20, originY: 2, rackLength: 2.7, bayCount: 1, positionsPerBay: 1, levels: 3, levelStart: 11, rackType: 'minirack', slotsPerPosition: 3, codeStart: 'M01', codeEnd: 'M01', crossAisles: false }, []);
let n = 0; const rid = {};
blk.objects.concat(mini.objects).forEach((o) => { rid[o.id] = o.type + '_' + (++n); });
const fix = (o) => { o.id = rid[o.id]; o.groupId = null; o.createdAt = '2026-01-01T00:00:00.000Z'; if (o.faces) ['A', 'B'].forEach((s) => { if (o.faces[s].aisleId) o.faces[s].aisleId = rid[o.faces[s].aisleId]; }); return o; };
const objs = blk.objects.concat(mini.objects).map(fix);
W.history.execute(c, W.ops.addObjects(c.plan, objs));
Object.values(c.plan.objects).forEach((o) => { o.planVersion = 1; });
const gen = W.addressing.generate(c.plan, {});
let k = 0;
gen.items.forEach((it) => {
  const id = 'adr_' + String(++k).padStart(4, '0');
  c.plan.addresses[id] = { id, code: it.code, siteCode: it.siteCode, aisleCode: it.aisleCode, position: it.position, level: it.level, rackId: it.rackId, face: it.face, bay: it.bay, pos: it.pos, slot: it.slot, levelIndex: it.levelIndex, aisleId: it.aisleId, status: it.status, source: 'generated', batchId: 'b', createdAt: '2026-01-01T00:00:00.000Z' };
});
const codes = Object.values(c.plan.addresses).map((a) => a.code).sort();
const bundle = W.serialization.exportBundle(c.plan, null); bundle.exportedAt = '2026-01-01T00:00:00.000Z';
fs.writeFileSync(path.join(F, 'contract.json'), JSON.stringify({
  description: 'JS ve Python testlerinin ortak sözleşmesi. node tools/make-fixtures.js ile üretilir.',
  bundle, expected: { objects: Object.keys(c.plan.objects).length, addresses: codes.length, codes, minirackLevels: [11, 12, 13] }
}, null, 1));
console.log('Örnekler ve sözleşme üretildi:', codes.length, 'adres');
