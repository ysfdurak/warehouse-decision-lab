/*
 * WDL — Performans ölçümü (Node). Çalıştırma: node tools/bench.js [S|M|L]
 * Sentetik depo boyutları: S ≈ 3 bin, M ≈ 15 bin, L ≈ 50 bin adres.
 * Her adımın süresini ms olarak yazar; hızlandırma kararları bu ölçümlere göre verilir.
 */
'use strict';
const path = require('path');
require(require('path').join(__dirname, '..', 'src', 'i18n', 'i18n.js'));   // çekirdekteki __()
['util', 'geometry', 'addressFormat', 'capacity', 'model', 'history', 'templates', 'validation', 'ops', 'addressing', 'stock', 'network', 'orders', 'slotting', 'picking', 'routing', 'heat', 'pickPath', 'timeModel', 'analysis', 'opsAnalysis', 'toolsKit', 'finance', 'flows', 'serialization']
  .forEach((f) => require(path.join(__dirname, '..', 'src', 'core', f + '.js')));
const W = globalThis.WDL;
const SIZES = { S: { blocks: 1, aisles: 10, orders: 500 }, M: { blocks: 3, aisles: 16, orders: 2000 }, L: { blocks: 6, aisles: 30, orders: 5000 } };

function t(label, fn, out) { const a = process.hrtime.bigint(); const r = fn(); const ms = Number(process.hrtime.bigint() - a) / 1e6; out.push([label, ms]); return r; }

function run(size) {
  const cfg = SIZES[size], out = [];
  const st = { plan: W.model.createPlan({ width: 40 + cfg.aisles * 9, depth: 20 + cfg.blocks * 42 }), history: W.history.createHistory() };
  const p = st.plan;
  const door = W.model.createObject('area', { subtype: 'shipping', name: 'Sevkiyat' }); door.x = 2; door.y = p.site.depth - 8; door.length = 20; door.width = 6;
  const main = W.model.createObject('aisle', { code: 'ANA', addressable: false }); main.x = 2; main.y = p.site.depth - 13; main.length = p.site.width - 4; main.width = 4;
  W.history.execute(st, W.ops.addObjects(p, [door, main]));
  t('şablon + ekleme (' + cfg.blocks + ' blok)', () => {
    for (let b = 0; b < cfg.blocks; b++) {
      const L = String.fromCharCode(65 + b);
      const r = W.templates.rackBlock({ layout: 'backToBack', orientation: 'vertical', originX: 2, originY: 2 + b * 42, rackLength: 27, bayCount: 10, positionsPerBay: 3, levels: 5, codeStart: L + '01', codeEnd: L + String(cfg.aisles).padStart(2, '0'), crossAisles: true }, []);
      W.history.execute(st, W.ops.addObjects(p, r.objects, r.group));
    }
    // bloklar ara koridorlarla ana koridora bağlansın diye dikey bir toplayıcı koridor
    const col = W.model.createObject('aisle', { code: 'TOP', addressable: false }); Object.assign(col, W.geometry.fromWorldBox(p.site.width - 6, 2, 4, p.site.depth - 15, 90));
    W.history.execute(st, W.ops.addObjects(p, [col]));
  }, out);
  out.push(['— nesne sayısı', Object.keys(p.objects).length]);
  const issues = t('fiziksel doğrulama', () => W.validation.validatePlan(p), out);
  out.push(['— doğrulama bulgusu', issues.length]);
  const gen = t('adres üretimi (generate)', () => W.addressing.generate(p, {}), out);
  const prep = t('adres hazırlama (prepare)', () => W.addressing.prepare(p, gen, 'keep'), out);
  t('adres komutunu uygula', () => W.history.execute(st, prep.cmd), out);
  out.push(['— adres', Object.keys(p.addresses).length]);
  t('doğrulama (adreslerle)', () => W.validation.validatePlan(p), out);
  const json = t('plan JSON serileştirme', () => JSON.stringify({ plan: p, history: st.history }), out);
  out.push(['— kayıt boyutu (MB)', Math.round(json.length / 1e5) / 10]);
  const stock = t('sentetik stok (%70)', () => W.stock.synthetic(p, { fill: 0.7 }), out);
  out.push(['— taşıyıcı', Object.keys(stock.carriers).length]);
  const occ = t('doluluk (occupancy)', () => W.stock.occupancy(p, stock), out);
  t('stok doğrulama', () => W.stock.validate(p, stock, issues), out);
  t('raf doluluğu (store.rackOccupancy eşdeğeri)', () => { const ro = {}; Object.values(p.addresses).forEach((a) => { const x = ro[a.rackId] = ro[a.rackId] || { cap: 0, placed: 0 }; x.cap += W.capacity.effective(p, a).carriers; const o = occ.byAddress[a.id]; if (o) x.placed += o.carriers.length; }); }, out);
  // Hızlandırılmış yollar (store.revalidate artık bunları kullanır)
  t('fiziksel doğrulama (adres katmanı önbellekte)', () => W.validation.validatePlan(p, { skipAddressLayer: true }), out);
  const eff = W.capacity.resolver(p);
  const occ2 = t('doluluk — kapasite önbelleğiyle', () => W.stock.occupancy(p, stock, eff), out);
  t('stok doğrulama — doluluk yeniden kullanılarak', () => W.stock.validate(p, stock, issues, occ2, eff), out);
  t('raf doluluğu — kapasite önbelleğiyle', () => { const ro = {}; Object.values(p.addresses).forEach((a) => { const x = ro[a.rackId] = ro[a.rackId] || { cap: 0, placed: 0 }; x.cap += eff(a).carriers; const o = occ2.byAddress[a.id]; if (o) x.placed += o.carriers.length; }); }, out);
  out.push(['— geçmiş yama sayısı', W.history.patchCount(st.history)]);
  const hc = JSON.parse(JSON.stringify(st.history));
  for (let i = 0; i < 8; i++) { const o = Object.values(p.objects).find((x) => x.type === 'column') || Object.values(p.objects)[0]; W.history.execute({ plan: p, history: hc }, W.ops.updateProps(p, [o.id], { x: o.x })); }
  t('boyut bazlı geçmiş sıkıştırma (150k)', () => W.history.compactBySize(hc, 150000, 5), out);
  out.push(['— sıkıştırma sonrası kayıt (MB)', Math.round(JSON.stringify({ plan: p, history: hc }).length / 1e5) / 10]);
  const skus = [...new Set(Object.values(stock.carriers).map((c) => c.lines[0].sku))];
  const orders = W.orders.synthetic(skus, { orders: cfg.orders });
  const start = W.network.anchorOptions(p)[0];
  const g = t('koridor ağı (graph)', () => W.network.build(p, [start]), out);
  out.push(['— düğüm', g.nodes.length]);
  const opts = { startPoint: start };
  t('slotting — tam', () => W.slotting.run(p, stock, orders, opts, g), out);
  t('slotting — artımlı (50 hareket)', () => W.slotting.incremental(p, stock, orders, Object.assign({ maxMoves: 50 }, opts), g), out);
  t('slotting — artımlı (200 hareket)', () => W.slotting.incremental(p, stock, orders, Object.assign({ maxMoves: 200 }, opts), g), out);
  const cur = W.slotting.currentAssignment(p, stock);
  t('toplama (' + cfg.orders + ' sipariş)', () => W.picking.simulate({ plan: p, stockSet: stock, assignment: cur, orderSet: orders, start, end: start, graph: g }), out);
  t('toplama + ısı verisi + 3 toplama tipi', () => W.picking.simulate({ plan: p, stockSet: stock, assignment: cur, orderSet: orders, start, end: start, graph: g }, { heat: true, pickTypes: W.timeModel.TYPE_PRESETS }), out);
  t('toplama — en iyisini seç (3 yöntem/tur), parti 4', () => W.picking.simulate({ plan: p, stockSet: stock, assignment: cur, orderSet: orders, start, end: start, graph: g }, { strategy: 'best', batchSize: 4 }), out);
  t('toplama — benzer partileme, parti 8', () => W.picking.simulate({ plan: p, stockSet: stock, assignment: cur, orderSet: orders, start, end: start, graph: g }, { batchSize: 8, batching: 'similar' }), out);
  t('slotting takas + birliktelik (20k deneme)', () => W.slotting.improve(p, stock, orders, cur, { startPoint: start, lambda: 0.5 }, g), out);
  t('parmak izi (fingerprint)', () => W.slotting.fingerprint(p, stock, orders), out);
  return out;
}

const sizes = process.argv[2] ? [process.argv[2]] : ['S', 'M', 'L'];
sizes.forEach((s) => {
  console.log('\n=== ' + s + ' ===');
  run(s).forEach(([k, v]) => console.log((k.startsWith('—') ? '   ' : '') + k.padEnd(44) + (typeof v === 'number' && !k.startsWith('—') ? v.toFixed(1) + ' ms' : v)));
});
