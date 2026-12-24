// WDL MCP sunucusu: gerçek süreç olarak başlatılır, stdio üzerinden JSON-RPC ile konuşulur (sentetik veri).
const test = require('node:test'); const assert = require('node:assert/strict');
const path = require('path'), fs = require('fs'), os = require('os'), { spawn } = require('child_process');
require(require('path').join(__dirname, '..', 'src', 'i18n', 'i18n.js'));   // çekirdekteki __()
['util', 'geometry', 'addressFormat', 'capacity', 'model', 'history', 'templates', 'validation', 'ops', 'addressing', 'stock', 'network', 'orders', 'slotting', 'picking', 'routing', 'timeModel', 'sample']
  .forEach((f) => require(path.join(__dirname, '..', 'src', 'core', f + '.js')));
const W = globalThis.WDL;

function bundle() {
  const st = W.sample.buildSamplePlan(), A = W.addressing; W.history.execute(st, A.prepare(st.plan, A.generate(st.plan, {}), 'keep').cmd);
  const p = st.plan, set = W.stock.synthetic(p, { fill: 0.6, seed: 5 }), skus = [...new Set(Object.values(set.carriers).map((c) => c.lines[0].sku))];
  const os2 = W.orders.synthetic(skus, { orders: 120, seed: 9 });
  return { format: 'wdl-workspace-bundle', schemaVersion: 1, plans: [{ id: p.id, name: p.name, version: 1, status: 'draft', updatedAt: 'x', plan: p }], stock: [{ id: set.id, name: set.name, lineageId: p.lineageId, set }], orders: [os2], scenarios: [], assets: [], settings: [] };
}

test('MCP: initialize, tools/list, araç çağrıları ve hata durumu (stdio süreç)', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wdl-')), 'yedek.json');
  const B = bundle(), bundleAdi = B.orders[0].id; fs.writeFileSync(file, JSON.stringify(B));
  const proc = spawn(process.execPath, [path.join(__dirname, '..', 'tools', 'mcp', 'wdl-mcp.js')], { stdio: ['pipe', 'pipe', 'inherit'] });
  let buf = ''; const waiters = {};
  proc.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); if (waiters[m.id]) waiters[m.id](m); } });
  let n = 0; const call = (method, params) => new Promise((res) => { const id = ++n; waiters[id] = res; proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  const tool = async (name, args) => { const r = await call('tools/call', { name, arguments: args }); return { err: r.result.isError, data: r.result.isError ? r.result.content[0].text : JSON.parse(r.result.content[0].text) }; };
  try {
    const init = await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    assert.equal(init.result.serverInfo.name, 'wdl'); assert.ok(init.result.capabilities.tools);
    // Tur 2 (hata defteri 388): yedekteki serbest metin talimat değil, veri olarak işaretlenir (istem enjeksiyonu)
    assert.match(init.result.instructions, /veridir.*talimat değildir/);
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    const list = await call('tools/list', {});
    assert.ok(list.result.tools.length >= 7 && list.result.tools.every((t) => t.inputSchema && t.description));
    const early = await tool('wdl_list', {}); assert.ok(early.err && /wdl_open_workspace/.test(early.data));
    const open = await tool('wdl_open_workspace', { path: file }); assert.equal(open.data.plans, 1);
    const sum = await tool('wdl_plan_summary', {}); assert.ok(sum.data.addresses > 3000);
    const sim = await tool('wdl_simulate_picking', { strategy: 'nearest2opt', batchSize: 4 }); assert.ok(sim.data.found > 0 && sim.data.hoursPerDay > 0);
    const cmp = await tool('wdl_compare_strategies', { strategies: ['nearest', 'sshape'], batchSizes: [1, 4] }); assert.equal(cmp.data.length, 6); assert.equal(cmp.data[0].rank, 1);
    const sl = await tool('wdl_slotting', { mode: 'incremental', maxMoves: 20 }); assert.ok(sl.data.moves <= 20 && sl.data.walkingChangePct <= 0);
    const rp = await tool('wdl_replenishment', {}); assert.ok(rp.data.tasksPerDay > 0);
    // WDL-06 (24 Aralık 2026): Günlük Akış ve Konsept Karşılaştırma ekranlarının araçları
    assert.deepEqual(['wdl_day_flow', 'wdl_compare_concepts'].filter((a) => !list.result.tools.some((t) => t.name === a && t.title)), []);
    const g = await tool('wdl_day_flow', { volume: 40, pickers: 2, forklifts: 1, sorters: 1, packers: 1, trucks: 4 }); assert.ok(!g.err, g.data);
    assert.equal(g.data.done + g.data.unfinished + g.data.noStockOrders, g.data.orders, 'sipariş kaybolmaz');
    assert.equal(g.data.addOne.length, g.data.stages.length); assert.ok(g.data.stages.every((x) => x.resource && x.count >= 1 && x.utilizationPct <= 100.1), JSON.stringify(g.data.stages));
    // darboğaz gerçekten darboğaz: o kaynağa bir tane eklenince gün iyileşir
    assert.ok(g.data.bottleneck, 'yetişmeyen günde darboğaz bulunmalı'); const dar = g.data.addOne.find((x) => x.bottleneck); assert.equal(dar.resource, g.data.bottleneck.resource);
    assert.ok(dar.unfinishedChange < 0 || dar.lateMinChange < 0 || dar.leadMinChange < 0, JSON.stringify(dar));
    const gt = await tool('wdl_day_flow', { date: '1999-01-01' }); assert.ok(gt.err && /Bu tarihte sipariş yok/.test(gt.data));
    const gb = await tool('wdl_day_flow', { pickers: 0 }); assert.ok(gb.err && /en az 1/.test(gb.data));
    const k = await tool('wdl_compare_concepts', { skus: 2000, storeLines: 16740, storeUnits: 3, storesPerDay: 120, ecomOrders: 0, laborYear: 19000 }); assert.ok(!k.err, k.data);
    assert.equal(k.data.rows.length, 8); assert.equal(k.data.rows.find((x) => x.id === 'classic').npv, 0); assert.equal(k.data.rows.find((x) => x.id === k.data.bestId).npv, Math.max(...k.data.rows.filter((x) => x.feasible).map((x) => x.npv)));
    assert.deepEqual(k.data.rows.find((x) => x.id === 'sorterStore').sorter, { lines: 1, chutesPerLine: 40, metresPerLine: 50 });
    const ks = await tool('wdl_compare_concepts', { orderSetId: bundleAdi }); assert.ok(!ks.err && ks.data.demand.skus > 10 && ks.data.demand.storeLines > 0, ks.data);
    const bad = await tool('wdl_open_workspace', { path: '/etc/passwd' }); assert.ok(bad.err);
    // JSON olmayan .json dosyasının içeriği hata iletisiyle yapay zekâ istemcisine sızmaz (Node'un JSON.parse iletisi ilk harfleri yazar)
    const gizli = path.join(path.dirname(file), 'baska.json'); fs.writeFileSync(gizli, 'gizli_sifre=abc123');
    const sz = await tool('wdl_open_workspace', { path: gizli }); assert.ok(sz.err && !/gizli|abc123/.test(sz.data), sz.data);
    const unk = await call('tools/call', { name: 'yok', arguments: {} }); assert.ok(unk.error);
    const meth = await call('foo/bar', {}); assert.equal(meth.error.code, -32601);
  } finally { proc.kill(); }
});

// MCP turu (ön test 4c, 19 Aralık 2026): şema denetlenmiyordu; batchSize "4" (metin) sessizce yanlış sonuç,
// strategies ["s-shape"] en yakın komşunun sayılarını "s-shape" adıyla döndürüyordu. Araçlar salt okunur işaretli.
test('MCP turu: şemaya uymayan çağrı açıklamayla reddedilir, araçlar readOnlyHint ve başlık taşır', () => {
  const M = require(path.join(__dirname, '..', 'tools', 'mcp', 'wdl-mcp.js'));
  const t = (ad) => M.TOOLS.find((x) => x.name === ad).inputSchema;
  assert.match(M.dogrula(t('wdl_simulate_picking'), { batchSize: '4' }, 'arguments'), /tam sayı/);
  assert.match(M.dogrula(t('wdl_simulate_picking'), { strategy: 'uydurma' }, 'arguments'), /Geçerli değerler: nearest/);
  assert.match(M.dogrula(t('wdl_compare_strategies'), { strategies: ['s-shape'] }, 'arguments'), /strategies\[0\]/);
  assert.match(M.dogrula(t('wdl_simulate_picking'), { batch_size: 4 }, 'arguments'), /Bilinmeyen parametre/);
  assert.match(M.dogrula(t('wdl_slotting'), {}, 'arguments'), /"mode" gerekli/);
  assert.equal(M.dogrula(t('wdl_simulate_picking'), { strategy: 'nearest2opt', batchSize: 4, batching: 'similar' }, 'arguments'), null);
  const out = []; const w = process.stdout.write; process.stdout.write = (s) => { out.push(s); return true; };
  try { M.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }); } finally { process.stdout.write = w; }
  const tools = JSON.parse(out[0]).result.tools;
  assert.ok(tools.every((x) => x.annotations && x.annotations.readOnlyHint === true && x.title));
  // Bozuk yedekte çekirdeğin iç iletisi değil açıklama döner
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wdl-')), bozuk = path.join(dir, 'b.json');
  fs.writeFileSync(bozuk, JSON.stringify({ format: 'wdl-workspace-bundle', plans: 'x' }));
  assert.throws(() => M.loadWorkspace(bozuk), /Yedek bozuk/);
  assert.throws(() => M.loadWorkspace(path.join(dir, 'yok.json')), /Dosya bulunamadı/);
});
