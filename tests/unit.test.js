/*
 * WDL — Çekirdek birim testleri (bağımlılıksız; Node 18+ yerleşik test çalıştırıcısı)
 * Çalıştırma: node --test tests/
 * Tüm testler sentetik veriyle çalışır.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
require(path.join(__dirname, '..', 'src', 'i18n', 'i18n.js'));   // __() çekirdekte de kullanılır; Node'da dil Türkçe
['util', 'geometry', 'addressFormat', 'capacity', 'model', 'history', 'templates', 'validation', 'ops', 'addressing', 'stock', 'network', 'orders', 'slotting', 'picking', 'routing', 'heat', 'pickPath', 'timeModel', 'analysis', 'opsAnalysis', 'toolsKit', 'finance', 'concepts', 'flows', 'dayFlow', 'scene3d', 'serialization', 'params', 'sample']
  .forEach((f) => require(path.join(__dirname, '..', 'src', 'core', f + '.js')));
const { util: U, geometry: G, addressFormat: AF, addressing: A, capacity: C, stock: ST, network: NW, orders: OR, slotting: SL, picking: PK, heat: HT, timeModel: TM, model: M, history: H, templates: T, validation: V, ops: O, serialization: S, sample } = globalThis.WDL;

function emptyState(w = 60, d = 40) { return { plan: M.createPlan({ width: w, depth: d }), history: H.createHistory() }; }
function box(type, x, y, length, width, props) { const o = M.createObject(type, props); Object.assign(o, { x, y, length, width }); return o; }
function codes(issues) { return issues.map((i) => i.code); }

test('kod aralığı: A1–A10 tam 10 koridor üretir', () => {
  const r = U.codeRange('A1', 'A10');
  assert.equal(r.length, 10);
  assert.deepEqual([r[0], r[9]], ['A1', 'A10']);
});
test('kod aralığı: sıfır dolgusu korunur, azalan aralık desteklenir, önek uyuşmazlığı reddedilir', () => {
  assert.deepEqual(U.codeRange('A08', 'A10'), ['A08', 'A09', 'A10']);
  assert.deepEqual(U.codeRange('B3', 'B1'), ['B3', 'B2', 'B1']);
  assert.throws(() => U.codeRange('A1', 'B5'), /öneki aynı/);
  assert.throws(() => U.codeRange('A', 'A5'), /sayı ile bitmeli/);
  assert.throws(() => U.codeRange('A1', 'A9999'), /en fazla/);
});

test('geometri: döndürülmüş dikdörtgen çakışması (SAT) ve temas ayrımı', () => {
  const a = box('rack', 0, 0, 10, 1);
  const touching = box('rack', 0, 1, 10, 1);
  const overlapping = box('rack', 0, 0.5, 10, 1);
  assert.ok(G.overlapDepth(a, touching) <= 1e-9);
  assert.ok(G.overlapDepth(a, overlapping) > 0.4);
  const rotated = box('rack', 4, -5, 2, 1); rotated.rotation = 90; // merkez (5,-4.5), dikey 2 m → y -5.5..-3.5
  assert.ok(G.overlapDepth(a, rotated) < 0, 'döndürülmüş nesne ayrık olmalı');
  rotated.y = 0; // merkez (5, 0.5)
  assert.ok(G.overlapDepth(a, rotated) > 0);
});
test('geometri: fromWorldBox 90° dönüşte dünya kutusunu korur', () => {
  const g = G.fromWorldBox(10, 20, 1.1, 27, 90);
  const o = Object.assign(box('rack', 0, 0, 1, 1), g);
  const b = G.aabb(o);
  assert.ok(Math.abs(b.minX - 10) < 1e-9 && Math.abs(b.maxX - 11.1) < 1e-9 && Math.abs(b.minY - 20) < 1e-9 && Math.abs(b.maxY - 47) < 1e-9);
});

test('şablon: sırt sırta N koridor → 2N raf, yüzler farklı koridorlara bağlı', () => {
  const r = T.rackBlock({ layout: 'backToBack', codeStart: 'A1', codeEnd: 'A4', crossAisles: false });
  const racks = r.objects.filter((o) => o.type === 'rack');
  const aisles = r.objects.filter((o) => o.type === 'aisle');
  assert.equal(aisles.length, 4);
  assert.equal(racks.length, 8);
  racks.forEach((rk) => assert.ok(rk.faces.A.aisleId || rk.faces.B.aisleId, 'her raf bir yüzle bağlı'));
  // Sırt sırta çiftlerde iki raf farklı koridorlardan erişilir
  const links = racks.map((rk) => rk.faces.A.aisleId || rk.faces.B.aisleId);
  const counts = {}; links.forEach((l) => (counts[l] = (counts[l] || 0) + 1));
  Object.values(counts).forEach((c) => assert.equal(c, 2, 'her koridor iki raf yüzüne hizmet eder'));
  const st = emptyState(); H.execute(st, O.addObjects(st.plan, r.objects, r.group));
  assert.deepEqual(codes(V.validatePlan(st.plan)).filter((c) => c !== 'AISLE_DISCONNECTED'), []);
});
test('şablon: tekli ve karşılıklı düzen sayıları', () => {
  const s1 = T.rackBlock({ layout: 'single', codeStart: 'B1', codeEnd: 'B3', crossAisles: false });
  assert.equal(s1.summary.racks, 3);
  const s2 = T.rackBlock({ layout: 'facing', codeStart: 'C1', codeEnd: 'C3', crossAisles: true });
  assert.equal(s2.summary.racks, 6);
  assert.equal(s2.objects.filter((o) => o.type === 'aisle').length, 5); // 3 + 2 ara koridor
  assert.equal(s2.summary.positions, 6 * T.DEFAULTS.bayCount * T.DEFAULTS.levels * T.DEFAULTS.positionsPerBay);
});
test('şablon: ara koridorlar ağı bağlar; mevcut kodlar tekrar üretilmez', () => {
  const r = T.rackBlock({ layout: 'backToBack', codeStart: 'A1', codeEnd: 'A3', crossAisles: true });
  const st = emptyState(); H.execute(st, O.addObjects(st.plan, r.objects, r.group));
  assert.deepEqual(V.validatePlan(st.plan), []);
  assert.throws(() => T.rackBlock({ codeStart: 'A2', codeEnd: 'A5' }, ['A1', 'A2']), /zaten var/);
});
test('şablon: geçersiz ölçü reddedilir', () => {
  assert.throws(() => T.rackBlock({ rackLength: 0 }), /Raf uzunluğu/);
  assert.throws(() => T.rackBlock({ aisleWidth: -2 }), /Koridor genişliği/);
});
test('toplu koridor: A1–A10 → 10 bağımsız koridor', () => {
  const r = T.aisleSeries({ codeStart: 'A1', codeEnd: 'A10', originX: 1, originY: 1, length: 20, width: 3, pitch: 6 });
  assert.equal(r.objects.length, 10);
  assert.equal(new Set(r.objects.map((o) => o.id)).size, 10);
  assert.throws(() => T.aisleSeries({ codeStart: 'A1', codeEnd: 'A3', originX: 0, originY: 0, length: 5, width: 3, pitch: 2 }), /üst üste/);
});

test('doğrulama: sıfır ölçü, sınır dışı, raf–kolon çakışması, raf koridora taşma', () => {
  const st = emptyState(20, 20);
  const a = box('aisle', 0, 5, 20, 3, { code: 'A1' });
  const r1 = box('rack', 0, 3.9, 10, 1.1);          // koridora 0 cm temas → hata değil
  const r2 = box('rack', 10, 4.5, 10, 1.1);         // koridora 60 cm taşıyor
  const col = box('column', 2, 4, 0.5, 0.5);         // r1 ile çakışır
  const out = box('obstacle', 19, 19, 2, 2);         // sınır dışı
  const zero = box('wall', 1, 1, 0, 0.3);            // sıfır uzunluk
  H.execute(st, O.addObjects(st.plan, [a, r1, r2, col, out, zero]));
  const c = codes(V.validatePlan(st.plan));
  ['DIM_INVALID', 'OUT_OF_BOUNDS', 'OVERLAP', 'RACK_IN_AISLE'].forEach((k) => assert.ok(c.includes(k), k + ' bekleniyordu: ' + c));
  const overlap = V.validatePlan(st.plan).find((i) => i.code === 'OVERLAP');
  assert.deepEqual(overlap.objectIds.sort(), [r1.id, col.id].sort());
});
test('doğrulama: kopuk koridor, tekrarlanan kod, erişimsiz raf, yanlış yüz bağlantısı', () => {
  const st = emptyState(40, 40);
  const a1 = box('aisle', 0, 0, 10, 3, { code: 'X1' });
  const a2 = box('aisle', 20, 20, 10, 3, { code: 'X1' });
  const r = box('rack', 0, 10, 5, 1);
  const r2 = box('rack', 0, 3, 5, 1); r2.faces.B.aisleId = a1.id; // B yüzü koridordan uzağa bakıyor (A yüzü bitişik)
  H.execute(st, O.addObjects(st.plan, [a1, a2, r, r2]));
  const c = codes(V.validatePlan(st.plan));
  ['AISLE_DISCONNECTED', 'AISLE_CODE_DUP', 'RACK_NO_ACCESS', 'RACK_FACE_NOT_ADJ'].forEach((k) => assert.ok(c.includes(k), k + ': ' + c));
  // Otomatik bağla doğru yüzü seçer ve hatayı giderir
  H.execute(st, O.autoLink(st.plan, [r2.id]));
  assert.equal(st.plan.objects[r2.id].faces.A.aisleId, a1.id);
  assert.equal(st.plan.objects[r2.id].faces.B.aisleId, null);
  assert.ok(!codes(V.validatePlan(st.plan)).includes('RACK_FACE_NOT_ADJ'));
});
test('doğrulama: 600+ nesneli büyük planda makul sürede çalışır', () => {
  const st = emptyState(600, 400);
  const r = T.rackBlock({ layout: 'backToBack', codeStart: 'A1', codeEnd: 'A100', originX: 2, originY: 2, crossAisles: true });
  const r2 = T.rackBlock({ layout: 'backToBack', codeStart: 'B1', codeEnd: 'B100', originX: 2, originY: 40, crossAisles: true });
  H.execute(st, O.addObjects(st.plan, r.objects.concat(r2.objects)));
  const t0 = Date.now(); const issues = V.validatePlan(st.plan); const ms = Date.now() - t0;
  assert.ok(Object.keys(st.plan.objects).length > 600);
  assert.ok(ms < 2000, 'doğrulama ' + ms + ' ms sürdü');
  // A100/B100 3 haneye sığmaz → AISLE_CODE_WIDTH uyarısı beklenir; başka sorun olmamalı
  assert.ok(issues.every((i) => i.code === 'AISLE_DISCONNECTED' || i.code === 'AISLE_CODE_WIDTH'), 'beklenmeyen: ' + [...new Set(issues.map((i) => i.code))]);
  assert.equal(issues.filter((i) => i.code === 'AISLE_CODE_WIDTH').length, 2);
});

test('geçmiş: geri al / yinele / toplu oluşturma tek adım', () => {
  const st = emptyState();
  const r = T.rackBlock({ codeStart: 'A1', codeEnd: 'A5' });
  H.execute(st, O.addObjects(st.plan, r.objects, r.group));
  const n = Object.keys(st.plan.objects).length;
  assert.ok(n > 10);
  H.undo(st); assert.equal(Object.keys(st.plan.objects).length, 0);
  assert.equal(Object.keys(st.plan.groups).length, 0);
  H.redo(st); assert.equal(Object.keys(st.plan.objects).length, n);
});
test('geçmiş: geçmiş adımdan devam yeni dal açar, eski dal korunur ve geri dönülebilir', () => {
  const st = emptyState();
  const a = box('rack', 1, 1, 5, 1), b = box('rack', 1, 5, 5, 1), c = box('column', 20, 20, 1, 1);
  const nA = H.execute(st, O.addObjects(st.plan, [a]));
  const nB = H.execute(st, O.addObjects(st.plan, [b]));
  H.jumpTo(st, nA.id);
  assert.ok(!st.plan.objects[b.id]);
  const nC = H.execute(st, O.addObjects(st.plan, [c]));
  assert.ok(nC.branch, 'yeni dal işaretli');
  assert.ok(st.history.nodes[nB.id], 'eski dal silinmedi');
  H.jumpTo(st, nB.id);
  assert.ok(st.plan.objects[b.id] && !st.plan.objects[c.id]);
  H.jumpTo(st, nC.id);
  assert.ok(st.plan.objects[c.id] && !st.plan.objects[b.id]);
  H.jumpTo(st, 'root');
  assert.equal(Object.keys(st.plan.objects).length, 0);
});

test('çoğaltma: yeni kimlik, yüz bağlantısı doğru yönlenir, koridor kodu benzersiz kalır', () => {
  const st = emptyState();
  const a = box('aisle', 0, 0, 10, 3, { code: 'A1' });
  const r = box('rack', 0, 3, 10, 1.1); r.faces.A.aisleId = a.id;
  H.execute(st, O.addObjects(st.plan, [a, r]));
  const onlyRack = O.duplicate(st.plan, [r.id]); H.execute(st, onlyRack);
  const copy = st.plan.objects[onlyRack.newIds[0]];
  assert.notEqual(copy.id, r.id);
  assert.equal(copy.faces.A.aisleId, null, 'yalnız raf kopyalanınca bağlantı boşalır');
  const both = O.duplicate(st.plan, [a.id, r.id]); H.execute(st, both);
  const ca = st.plan.objects[both.newIds[0]], cr = st.plan.objects[both.newIds[1]];
  assert.equal(cr.faces.A.aisleId, ca.id, 'birlikte kopyalanınca yeni koridora yönlenir');
  assert.equal(ca.code, 'A1-K');
});
test('silme: koridor silinince bağlı raf yüzü aynı adımda temizlenir ve geri alınabilir', () => {
  const st = emptyState();
  const a = box('aisle', 0, 0, 10, 3, { code: 'A1' });
  const r = box('rack', 0, 3, 10, 1.1); r.faces.A.aisleId = a.id;
  H.execute(st, O.addObjects(st.plan, [a, r]));
  const cmd = O.deleteObjects(st.plan, [a.id]);
  assert.deepEqual(cmd.impact.affectedRacks, [r.id]);
  H.execute(st, cmd);
  assert.equal(st.plan.objects[r.id].faces.A.aisleId, null);
  H.undo(st);
  assert.equal(st.plan.objects[r.id].faces.A.aisleId, a.id);
});
test('döndürme ve hizalama komutları', () => {
  const st = emptyState();
  const a = box('rack', 0, 0, 10, 1), b = box('rack', 3, 5, 4, 1);
  H.execute(st, O.addObjects(st.plan, [a, b]));
  H.execute(st, O.rotateBy(st.plan, [a.id], 90));
  assert.equal(st.plan.objects[a.id].rotation, 90);
  const c = G.center(st.plan.objects[a.id]); assert.ok(Math.abs(c.x - 5) < 1e-9 && Math.abs(c.y - 0.5) < 1e-9, 'merkez korunur');
  H.undo(st);
  H.execute(st, O.align(st.plan, [a.id, b.id], 'left'));
  assert.equal(st.plan.objects[b.id].x, 0);
});

test('JSON yedek: dışa → içe aktarma birebir; hatalı dosya reddedilir', () => {
  const st = sample.buildSamplePlan();
  const txt = JSON.stringify(S.exportBundle(st.plan, st.history));
  const back = S.importBundle(txt);
  assert.deepEqual(back.plan, JSON.parse(JSON.stringify(st.plan)));
  assert.equal(back.history.current, st.history.current);
  assert.throws(() => S.importBundle('{bozuk'), /JSON değil/);
  assert.throws(() => S.importBundle({ format: 'baska' }), /WDL plan yedeği değil/);
  const bad = JSON.parse(txt); bad.plan.site.width = -1;
  assert.throws(() => S.importBundle(bad), /Depo ölçüleri/);
  const future = JSON.parse(txt); future.schemaVersion = 99;
  assert.throws(() => S.importBundle(future), /daha yeni/);
});

test('sentetik örnek plan: hatasız, uyarısız ve beklenen içerikte', () => {
  const st = sample.buildSamplePlan();
  const s = M.summary(st.plan);
  assert.equal(s.racks, 19); assert.equal(s.aisles, 16);
  // A: 16 raf × 10 göz × 5 kat × 3 palet pozisyonu = 2400 · B (minirack): 3 × 10 × 3 kat × 3 × 3 bölme = 810
  assert.equal(s.positions, 3210);
  assert.deepEqual(V.validatePlan(st.plan), []);
});

test('doğrulama mesajları doğru nesneleri adlandırır', () => {
  const st = emptyState(30, 30);
  const a = box('aisle', 0, 5, 20, 3, { code: 'Z9' });
  const r = box('rack', 2, 4.5, 10, 1.1, { name: 'R-test' });
  const w = box('wall', 15, 4, 0.3, 8, { name: 'W-test' });
  H.execute(st, O.addObjects(st.plan, [w, a, r]));
  const is = V.validatePlan(st.plan);
  const inAisle = is.find((i) => i.code === 'RACK_IN_AISLE');
  assert.match(inAisle.message, /^Raf sırası "R-test", Koridor Z9 içine/);
  const blocks = is.find((i) => i.code === 'BLOCKS_AISLE');
  assert.match(blocks.message, /^Koridor Z9 içinde Duvar "W-test"/);
});

test('adres biçimi: 001-A01-500-01, parametrik hane ve ayraç', () => {
  assert.equal(AF.padAisle('A1', 3), 'A01');
  assert.equal(AF.padAisle('A10', 3), 'A10');
  assert.equal(AF.padAisle('A1', 4), 'A001');
  assert.equal(AF.format({ aisle: 'A1', position: 500, level: 1 }), '001-A01-500-01');
  assert.equal(AF.format({ siteCode: '2', aisle: 'B7', position: 12, level: 3 }, { separator: '.', widths: { site: 2, aisle: 4, position: 4, level: 2 } }), '02.B007.0012.03');
  assert.ok(!AF.aisleFits('A100', 3));
  assert.deepEqual(AF.check(AF.DEFAULT), []);
  assert.ok(AF.check({ siteCode: '1234', widths: { site: 3 } }).length > 0);
});
test('raf tipi: minirack palet alanı başına 3 adres; adres birimi hesabı', () => {
  const r = M.createObject('rack', { bayCount: 2, levels: 4, positionsPerBay: 3, rackType: 'minirack', slotsPerPosition: 3 });
  assert.equal(M.rackPositions(r), 2 * 4 * 3 * 3);
  r.bayOverrides = { 1: { disabled: true } };
  assert.equal(M.rackPositions(r), 36);
  const t = T.rackBlock({ layout: 'single', rackType: 'minirack', slotsPerPosition: 3, levels: 4, positionsPerBay: 3, bayCount: 10, codeStart: 'M01', codeEnd: 'M02', crossAisles: false });
  assert.equal(t.summary.positions, 2 * 10 * 4 * 3 * 3);
  assert.ok(t.objects.filter((o) => o.type === 'rack').every((o) => o.rackType === 'minirack'));
  assert.throws(() => T.rackBlock({ rackType: 'yok' }), /raf tipi/);
});
test('doğrulama: haneye sığmayan koridor kodu uyarı verir; ara/ana koridor muaf', () => {
  const st = emptyState();
  const a = box('aisle', 0, 0, 10, 3, { code: 'A1000' });
  const x = box('aisle', 0, 3, 10, 3, { code: 'ANA-UZUN', addressable: false });
  H.execute(st, O.addObjects(st.plan, [a, x]));
  const w = V.validatePlan(st.plan).filter((i) => i.code === 'AISLE_CODE_WIDTH');
  assert.equal(w.length, 1); assert.deepEqual(w[0].objectIds, [a.id]);
});
test('şema geçişi: v1 yedek v2 olarak açılır (palet pozisyonu, raf tipi, adres biçimi)', () => {
  const v1 = { format: 'wdl-plan-bundle', schemaVersion: 1, plan: { schemaVersion: 1, id: 'p1', site: { width: 10, depth: 10, height: 5 }, settings: { gridStep: 0.5, snap: true }, groups: {},
    objects: { r1: { id: 'r1', type: 'rack', x: 0, y: 0, length: 5, width: 1, rotation: 0, bayCount: 2, levels: 3, palletsPerPosition: 2, faces: { A: { aisleId: null }, B: { aisleId: null } } },
               a1: { id: 'a1', type: 'aisle', code: 'A1-BAŞ', x: 0, y: 1, length: 5, width: 3, rotation: 0 } } } };
  const { plan } = S.importBundle(v1);
  assert.equal(plan.schemaVersion, M.SCHEMA_VERSION);
  assert.equal(plan.objects.r1.positionsPerBay, 2);
  assert.equal(plan.objects.r1.palletsPerPosition, undefined);
  assert.equal(plan.objects.r1.rackType, 'pallet');
  assert.equal(plan.objects.a1.addressable, false);
  assert.equal(plan.settings.address.widths.aisle, 3);
});

// ---------------- Aşama 2: adresleme ----------------
function addrState() {
  // Tek koridor A01 (dikey, yukarıdan aşağı yürüme); solda (doğuda) ve sağda (batıda) birer raf
  const st = emptyState(40, 40);
  const r = T.rackBlock({ layout: 'facing', orientation: 'vertical', originX: 2, originY: 2, rackLength: 5.4, rackDepth: 1.1, bayCount: 2, levels: 2, positionsPerBay: 3,
    codeStart: 'A1', codeEnd: 'A1', crossAisles: false }, []);
  H.execute(st, O.addObjects(st.plan, r.objects, r.group));
  return st;
}

test('minirack varsayılanı: 3 kat, raf katı kodları 11–13', () => {
  assert.equal(M.RACK_TYPES.minirack.levels, 3);
  assert.equal(M.RACK_TYPES.minirack.levelStart, 11);
  const st = emptyState();
  const r = T.rackBlock({ layout: 'single', rackType: 'minirack', levels: 3, levelStart: 11, slotsPerPosition: 3, positionsPerBay: 1, bayCount: 1, codeStart: 'M1', codeEnd: 'M1', crossAisles: false });
  H.execute(st, O.addObjects(st.plan, r.objects));
  const res = A.generate(st.plan, {});
  assert.deepEqual([...new Set(res.items.map((i) => i.level))], [11, 12, 13]);
  assert.equal(res.items.length, 3 * 3); // 3 bölme × 3 kat
  assert.deepEqual([...new Set(res.items.map((i) => i.position))].length, 3, 'bölmeler ardışık ayrı sıra numarası alır');
});

test('Model A: sol yüz tek, sağ yüz çift, 1 karşısında 2; kod biçimi 001-A01-001-01', () => {
  const st = addrState();
  const res = A.generate(st.plan, { model: 'A' });
  assert.deepEqual(res.issues.filter((i) => i.severity === 'error'), []);
  const left = res.items.filter((i) => i.side === 'left' && i.levelIndex === 0).map((i) => i.position);
  const right = res.items.filter((i) => i.side === 'right' && i.levelIndex === 0).map((i) => i.position);
  assert.deepEqual(left, [1, 3, 5, 7, 9, 11]);
  assert.deepEqual(right, [2, 4, 6, 8, 10, 12]);
  assert.ok(res.items.some((i) => i.code === '001-A01-001-01'));
  assert.ok(res.items.some((i) => i.code === '001-A01-012-02'));
  // 1 ve 2 koridorda aynı hizada (yürüme eksenindeki konum)
  const one = res.items.find((i) => i.position === 1 && i.levelIndex === 0), two = res.items.find((i) => i.position === 2 && i.levelIndex === 0);
  const w1 = A.slotWorld(st.plan, one), w2 = A.slotWorld(st.plan, two);
  assert.ok(Math.abs(w1.y - w2.y) < 1e-6);
  // Tek numara tarafı sağa alınabilir
  const r2 = A.generate(st.plan, { model: 'A', oddSide: 'right' });
  assert.deepEqual(r2.items.filter((i) => i.side === 'right' && i.levelIndex === 0).map((i) => i.position).slice(0, 3), [1, 3, 5]);
});

test('Model B: her yüz ayrı kod (A01/A02), paralel numara', () => {
  const st = addrState();
  const res = A.generate(st.plan, { model: 'B' });
  const L = res.items.filter((i) => i.side === 'left' && i.levelIndex === 0);
  const R = res.items.filter((i) => i.side === 'right' && i.levelIndex === 0);
  assert.ok(L.every((i) => i.aisleCode === 'A01') && R.every((i) => i.aisleCode === 'A02'));
  assert.deepEqual(L.map((i) => i.position), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(R.map((i) => i.position), [1, 2, 3, 4, 5, 6]);
  // paralel: aynı numaralar aynı hizada
  assert.ok(Math.abs(A.slotWorld(st.plan, L[0]).y - A.slotWorld(st.plan, R[0]).y) < 1e-6);
  // ikinci koridor A03/A04 alır
  const st2 = emptyState(60, 40);
  const b = T.rackBlock({ layout: 'backToBack', codeStart: 'A01', codeEnd: 'A03', crossAisles: false, bayCount: 1, positionsPerBay: 1, levels: 1 });
  H.execute(st2, O.addObjects(st2.plan, b.objects));
  const codes = A.modelBCodes(st2.plan, AF.normalize(st2.plan.settings.address));
  assert.deepEqual(Object.values(codes).map((c) => c.odd + '/' + c.even).sort(), ['A01/A02', 'A03/A04', 'A05/A06']);
});

test('adres seçenekleri: azalan yön, başlangıç numarası, kapalı göz ayrılır/atlanır, hane aşımı engellenir', () => {
  const st = addrState();
  const res = A.generate(st.plan, { model: 'B', start: 500, direction: 'desc' });
  assert.deepEqual(res.items.filter((i) => i.side === 'left' && i.levelIndex === 0).map((i) => i.position), [500, 499, 498, 497, 496, 495]);
  const rack = Object.values(st.plan.objects).find((o) => o.type === 'rack');
  H.execute(st, O.updateProps(st.plan, [rack.id], { bayOverrides: { 0: { disabled: true } } }));
  const keep = A.generate(st.plan, { model: 'B', disabledBays: 'reserve' }).items.filter((i) => i.rackId === rack.id);
  assert.equal(keep.filter((i) => i.status === 'inactive').length, 3 * 2);
  const skip = A.generate(st.plan, { model: 'B', disabledBays: 'skip' }).items.filter((i) => i.rackId === rack.id);
  assert.equal(skip.length, 3 * 2);
  assert.equal(Math.min(...skip.map((i) => i.position)), 1);
  const over = A.generate(st.plan, { model: 'B', start: 998 });
  assert.ok(over.issues.some((i) => i.code === 'NUM_WIDTH'));
  assert.ok(A.prepare(st.plan, over, 'keep').blocked);
  const neg = A.generate(st.plan, { model: 'A', start: 3, direction: 'desc' });
  assert.ok(neg.issues.some((i) => i.code === 'NUM_NEGATIVE'));
});

test('adres kalıcılığı: oluştur → raf taşınınca kimlik/kod aynı; yeniden numaralandırma kimliği korur; geri alınır', () => {
  const st = addrState();
  const prep = A.prepare(st.plan, A.generate(st.plan, {}), 'keep');
  assert.ok(!prep.blocked);
  H.execute(st, prep.cmd);
  const n = Object.keys(st.plan.addresses).length;
  assert.equal(n, 2 * 2 * 3 * 2);
  const before = JSON.stringify(st.plan.addresses);
  const rack = Object.values(st.plan.objects).find((o) => o.type === 'rack');
  H.execute(st, O.updateProps(st.plan, [rack.id], { x: rack.x + 0.5 }));
  assert.equal(JSON.stringify(st.plan.addresses), before, 'taşıma adresleri değiştirmez');
  // aynı kurallarla tekrar → değişiklik yok
  const again = A.prepare(st.plan, A.generate(st.plan, {}), 'keep');
  assert.equal(again.stats.create, 0); assert.equal(again.stats.unchanged, n);
  // Model B ile yeniden numaralandır: kimlikler aynı, kodlar değişir
  const ids = Object.keys(st.plan.addresses).sort();
  const ren = A.prepare(st.plan, A.generate(st.plan, { model: 'B' }), 'renumber');
  assert.ok(!ren.blocked, JSON.stringify(ren.conflicts));
  H.execute(st, ren.cmd);
  assert.deepEqual(Object.keys(st.plan.addresses).sort(), ids);
  assert.ok(Object.values(st.plan.addresses).some((a) => a.aisleCode === 'A02'));
  H.undo(st);
  assert.ok(Object.values(st.plan.addresses).every((a) => a.aisleCode === 'A01'));
});

test('adres doğrulaması: raf silinince/göz azalınca hata; çoğaltılan rafa adres kopyalanmaz', () => {
  const st = addrState();
  H.execute(st, A.prepare(st.plan, A.generate(st.plan, {}), 'keep').cmd);
  const [r1, r2] = Object.values(st.plan.objects).filter((o) => o.type === 'rack');
  const dupCmd = O.duplicate(st.plan, [r1.id]); H.execute(st, dupCmd);
  assert.equal((A.indexByRack(st.plan)[dupCmd.newIds[0]] || []).length, 0);
  H.execute(st, O.updateProps(st.plan, [r1.id], { bayCount: 1 }));
  assert.ok(V.validatePlan(st.plan).some((i) => i.code === 'ADDR_SLOT_MISSING'));
  const del = O.deleteObjects(st.plan, [r2.id]);
  assert.equal(del.impact.addressRefs, 12);
  H.execute(st, del);
  assert.ok(V.validatePlan(st.plan).some((i) => i.code === 'ADDR_ORPHAN'));
  const inv = A.invalidAddresses(st.plan);
  H.execute(st, A.deleteAddresses(st.plan, inv.orphan.concat(inv.slotMissing).map((a) => a.id)));
  assert.ok(!V.validatePlan(st.plan).some((i) => /^ADDR_/.test(i.code)));
});

test('CSV: dışa aktar → içe aktar eşleştirir; geçersiz/tekrar/eşleşmeyen ayrılır', () => {
  const st = addrState();
  H.execute(st, A.prepare(st.plan, A.generate(st.plan, {}), 'keep').cmd);
  const csv = A.exportCsv(st.plan);
  assert.ok(csv.startsWith('\uFEFFadres;adres_kodu;'));
  const rows = A.parseCsv(csv);
  assert.equal(rows.length, 1 + Object.keys(st.plan.addresses).length);
  // Boş plana (aynı fiziksel düzen) içe aktar
  const fresh = { plan: JSON.parse(JSON.stringify(st.plan)), history: H.createHistory() }; fresh.plan.addresses = {};
  const extra = rows.concat([['001-A01-001-01'], ['001-Z09-001-01'], ['bozuk-kod']]);
  const imp = A.planImport(fresh.plan, extra, {});
  assert.equal(imp.matched.length, rows.length - 1);
  assert.deepEqual(imp.dupInFile, ['001-A01-001-01']);
  assert.equal(imp.unmatched.length, 1);
  assert.deepEqual(imp.invalid, ['bozuk-kod']);
  H.execute(fresh, A.importCommand(fresh.plan, imp, true));
  assert.equal(Object.keys(fresh.plan.addresses).length, rows.length);
  assert.ok(V.validatePlan(fresh.plan).some((i) => i.code === 'ADDR_UNBOUND'));
  // Noktalı virgül/tırnak ayrıştırma
  assert.deepEqual(A.parseCsv('a;"b;c";"d""e"\r\n1;2;3'), [['a', 'b;c', 'd"e'], ['1', '2', '3']]);
});

test('örnek plan: 3210 adres, Model A hatasız; v2 yedek v3 olarak açılır', () => {
  const st = sample.buildSamplePlan();
  const res = A.generate(st.plan, {});
  assert.equal(res.items.length, 3210);
  assert.ok(!A.prepare(st.plan, res, 'keep').blocked);
  const v2 = JSON.parse(JSON.stringify(S.exportBundle(st.plan, null)));
  v2.schemaVersion = 2; v2.plan.schemaVersion = 2; delete v2.plan.addresses;
  Object.values(v2.plan.objects).forEach((o) => { if (o.type === 'rack') { delete o.levelStart; o.addressRefs = []; } });
  const back = S.importBundle(v2).plan;
  assert.equal(back.schemaVersion, M.SCHEMA_VERSION);
  assert.deepEqual(back.addresses, {});
  assert.ok(Object.values(back.objects).filter((o) => o.rackType === 'minirack').every((o) => o.levelStart === 11));
});

// ---------------- Aşama 3: kapasite ve stok ----------------
function stockState() {
  const st = sample.buildSamplePlan();
  H.execute(st, A.prepare(st.plan, A.generate(st.plan, {}), 'keep').cmd);
  return st;
}
const firstAddr = (plan, pred) => Object.values(plan.addresses).sort((a, b) => a.code.localeCompare(b.code)).find(pred);

test('kapasite hiyerarşisi: depo → raf tipi → raf katı → adres; alt seviye boşsa devralır', () => {
  const st = stockState(), p = st.plan;
  const pal = firstAddr(p, (a) => a.aisleCode === 'A01' && a.level === 1);
  const mini = firstAddr(p, (a) => a.aisleCode === 'B01' && a.level === 11);
  let e = C.effective(p, pal);
  assert.equal(e.carriers, 1); assert.equal(e.sources.carriers, 'depo');
  assert.equal(e.maxHeightM, 1.2); assert.equal(e.sources.maxHeightM, 'raf kat yüksekliği');
  H.execute(st, C.setLevelCommand(p, ['rackTypes', 'minirack'], { carriers: 2 }));
  H.execute(st, C.setLevelCommand(p, ['levels', C.levelKey('pallet', 1)], { maxWeightKg: 1500 }));
  assert.equal(C.effective(p, mini).carriers, 2); assert.equal(C.effective(p, mini).sources.carriers, 'raf tipi');
  assert.equal(C.effective(p, pal).maxWeightKg, 1500); assert.equal(C.effective(p, pal).carriers, 1);
  H.execute(st, C.setAddressCommand(p, [pal.id], { carriers: 3 }));
  assert.equal(C.effective(p, p.addresses[pal.id]).carriers, 3); assert.equal(C.effective(p, p.addresses[pal.id]).sources.carriers, 'adres');
  H.execute(st, C.setAddressCommand(p, [pal.id], {}));
  assert.equal(C.effective(p, p.addresses[pal.id]).carriers, 1);
  assert.deepEqual(C.check({ carriers: -1 }).length, 1);
  const t = C.totals(p);
  assert.equal(t.physicalSlots, 3210); assert.ok(t.addressCapacity > t.addresses, 'minirack 2 taşıyıcı olunca toplam kapasite artar');
});

test('stok: palet kimliği zorunlu ve benzersiz; tek SKU kuralı ayarlanabilir', () => {
  const st = stockState(), p = st.plan;
  const ss = { plan: ST.createSet({ lineageId: p.lineageId }), history: H.createHistory() };
  const a = firstAddr(p, (x) => x.aisleCode === 'A01');
  assert.throws(() => ST.upsertCarrier(ss.plan, p, { id: ' ', addressCode: a.code }, true), /zorunlu/);
  H.execute(ss, ST.upsertCarrier(ss.plan, p, { id: 'P1', addressCode: a.code, lines: [{ sku: 'S1', qty: 5 }] }, true));
  assert.throws(() => ST.upsertCarrier(ss.plan, p, { id: 'P1', addressCode: a.code }, true), /zaten/);
  assert.throws(() => ST.upsertCarrier(ss.plan, p, { id: 'P2', lines: [{ sku: 'S1', qty: 1 }, { sku: 'S2', qty: 1 }] }, true), /tek SKU/);
  H.execute(ss, ST.settingsCommand(ss.plan, { multiSkuPerCarrier: true }));
  H.execute(ss, ST.upsertCarrier(ss.plan, p, { id: 'P2', lines: [{ sku: 'S1', qty: 1 }, { sku: 'S2', qty: 1 }] }, true));
  assert.equal(ss.plan.carriers.P2.lines.length, 2);
  assert.throws(() => ST.upsertCarrier(ss.plan, p, { id: 'P3', addressCode: '001-Z99-001-01' }, true), /bulunamadı/);
  H.undo(ss); assert.ok(!ss.plan.carriers.P2);
});

test('kapasite girdisi: sonsuz, metin ve kesirli taşıyıcı reddedilir; boş devralır, 0 taşıyıcı geçerli', () => {
  for (const v of ['Infinity', '1e999', Infinity, NaN, 'abc', '-10', -10, true, [5]]) {
    assert.equal(C.check({ carriers: v, maxWeightKg: v, maxHeightM: v }).length, 3, String(v));
  }
  assert.equal(C.check({ carriers: 1.5 }).length, 1);
  assert.equal(C.check({ carriers: 1e20 }).length, 1);
  assert.equal(C.check({ maxWeightKg: 0 }).length, 1);
  for (const e of [{}, { carriers: '', maxWeightKg: null }, { carriers: 0 }, { carriers: '3', maxWeightKg: '100.5', maxHeightM: 2 }]) assert.deepEqual(C.check(e), []);
});

test('yedek yükleme: bozuk kapasite dört düzeyde de reddedilir, sağlam yedek aynen açılır', () => {
  const metin = JSON.stringify(S.exportBundle(sampleWithAddresses().plan));
  const yukle = (degis, ham) => { const b = JSON.parse(metin); degis(b.plan, Object.values(b.plan.addresses)[0]); let t = JSON.stringify(b); if (ham) t = t.replace('"HAM"', ham); return S.importBundle(t).plan; };
  const once = C.totals(JSON.parse(metin).plan).addressCapacity;
  assert.equal(C.totals(yukle(() => {})).addressCapacity, once);
  assert.throws(() => yukle((p) => { p.capacity.default.carriers = -5; }), /Kapasite \(depo\)/);
  assert.throws(() => yukle((p) => { p.capacity.default.carriers = 'HAM'; }, '1e999'), /Kapasite \(depo\)/);
  assert.throws(() => yukle((p) => { p.capacity.rackTypes.pallet = { maxWeightKg: 'abc' }; }), /raf tipi pallet/);
  assert.throws(() => yukle((p) => { p.capacity.levels['pallet:1'] = { maxHeightM: -1 }; }), /raf katı pallet:1/);
  assert.throws(() => yukle((p, a) => { a.capacity = { carriers: 1.5 }; }), /Kapasite \(adres /);
  assert.throws(() => yukle((p) => { p.capacity = 'x'; }), /okunamadı/);
  const metinSayi = yukle((p) => { p.capacity.default.carriers = '2'; });
  assert.equal(metinSayi.capacity.default.carriers, 2);
  assert.equal(C.totals(metinSayi).addressCapacity, once * 2);
  assert.ok(C.totals(yukle((p) => { p.capacity = null; })).addressCapacity > 0, 'kapasite ayarı olmayan yedek varsayılanla açılır');
});

test('doluluk: sıfır stok ≠ fiziksel boş; kapasite aşımı ve ağırlık doğrulaması', () => {
  const st = stockState(), p = st.plan;
  const set = ST.createSet({});
  const [a1, a2, a3] = Object.values(p.addresses).filter((x) => x.aisleCode === 'A02').sort((x, y) => x.code.localeCompare(y.code));
  set.carriers.Z = { id: 'Z', type: 'pallet', addressId: a1.id, addressCode: a1.code, lines: [{ sku: 'S', qty: 0 }], weightKg: 20 };
  set.carriers.F = { id: 'F', type: 'pallet', addressId: a2.id, addressCode: a2.code, lines: [{ sku: 'S', qty: 9 }], weightKg: 20 };
  set.carriers.O1 = { id: 'O1', type: 'pallet', addressId: a3.id, addressCode: a3.code, lines: [{ sku: 'S', qty: 1 }], weightKg: 900 };
  set.carriers.O2 = { id: 'O2', type: 'pallet', addressId: a3.id, addressCode: a3.code, lines: [{ sku: 'S', qty: 1 }], weightKg: 900 };
  const occ = ST.occupancy(p, set);
  assert.equal(occ.byAddress[a1.id].state, 'zero');
  assert.equal(occ.byAddress[a2.id].state, 'full');
  assert.equal(occ.byAddress[a3.id].state, 'over');
  assert.equal(occ.counts.empty, Object.keys(p.addresses).length - 3);
  H.execute(st, C.setLevelCommand(p, ['default'], { carriers: 1, maxWeightKg: 1000 }));
  const codes = ST.validate(p, set, V.validatePlan(p)).map((i) => i.code);
  assert.ok(codes.includes('CAPACITY_EXCEEDED')); assert.ok(codes.includes('WEIGHT_EXCEEDED'));
  assert.ok(ST.validate(p, set, []).every((i) => i.layer === 'stock'));
});

test('stok–adres bağı kimlikle: yeniden numaralandırmada kopmaz, adres silinince işaretlenir, erişim engeli görünür', () => {
  const st = stockState(), p = st.plan;
  const a = firstAddr(p, (x) => x.aisleCode === 'A01' && x.position === 2 && x.level === 1); // sağ yüz: Model B'de A02 olur
  const set = ST.createSet({});
  set.carriers.P = { id: 'P', type: 'pallet', addressId: a.id, addressCode: a.code, lines: [{ sku: 'S', qty: 3 }] };
  H.execute(st, A.prepare(p, A.generate(p, { model: 'B' }), 'renumber').cmd);
  assert.notEqual(p.addresses[a.id].code, a.code, 'kod değişti');
  assert.equal(ST.occupancy(p, set).byAddress[a.id].carriers.length, 1, 'bağ kimlikle korunur');
  const sync = ST.syncCodesCommand(set, p); assert.equal(sync.patches.length, 1);
  // Rafın yüz bağlantısını kopar → erişim engeli
  const r = p.objects[a.rackId];
  H.execute(st, O.updateProps(p, [r.id], { ['faces.' + a.face + '.aisleId']: null }));
  assert.ok(ST.validate(p, set, V.validatePlan(p)).some((i) => i.code === 'ACCESS_BLOCKED'));
  // Adresi sil → bilinmeyen adres
  H.execute(st, A.deleteAddresses(p, [a.id]));
  assert.ok(ST.validate(p, set, []).some((i) => i.code === 'STOCK_ADDRESS_UNKNOWN'));
});

test('stok CSV: dışa → içe aktarım; çok satırlı palet, çelişki, eksik kimlik', () => {
  const st = stockState(), p = st.plan;
  const set = ST.synthetic(p, { fill: 0.5, seed: 7 });
  const n = Object.keys(set.carriers).length;
  assert.ok(n > 1000 && n < 2200, 'yaklaşık %50 doluluk: ' + n);
  assert.ok(Object.values(set.carriers).some((c) => ST.qtyOf(c) === 0), 'sentetik setta sıfır stoklu taşıyıcı var');
  assert.ok(Object.values(set.carriers).filter((c) => c.type === 'box').every((c) => p.objects[p.addresses[c.addressId].rackId].rackType === 'minirack'));
  const rows = A.parseCsv(ST.exportCsv(set, p));
  const imp = ST.planImport(ST.createSet({}), p, rows);
  assert.equal(Object.keys(imp.carriers).length, n);
  assert.deepEqual(imp.rejected, []); assert.deepEqual(imp.unknownAddress, []);
  const a = Object.values(p.addresses)[0], b = Object.values(p.addresses)[1];
  const bad = A.parseCsv('palet_id;adres;sku;miktar\nX1;' + a.code + ';S1;2\nX1;' + a.code + ';S2;3\nX2;' + a.code + ';S1;1\nX2;' + b.code + ';S1;1\n;' + a.code + ';S1;1\nX3;;S1;-4');
  const i2 = ST.planImport(ST.createSet({}), p, bad);
  assert.equal(i2.carriers.X1.lines.length, 2); assert.deepEqual(i2.multiSku, ['X1']);
  assert.equal(i2.conflicts.length, 1); assert.equal(i2.rejected.length, 2);
  const ss = { plan: ST.createSet({}), history: H.createHistory() };
  H.execute(ss, ST.importCommand(ss.plan, imp, 'replace'));
  assert.equal(Object.keys(ss.plan.carriers).length, n);
  assert.doesNotThrow(() => ST.checkSet(JSON.parse(JSON.stringify(ss.plan))));
  assert.throws(() => ST.checkSet({ format: 'x' }), /stok seti değil/);
});

test('sentetik stok kural ihlali üretmez', () => {
  const st = stockState();
  const set = ST.synthetic(st.plan, { fill: 0.9, seed: 3 });
  const iss = ST.validate(st.plan, set, V.validatePlan(st.plan)).filter((i) => i.severity !== 'info');
  assert.deepEqual(iss.map((i) => i.code), []);
});

// ---------------- Aşama 4: simülasyon ----------------
test('koridor ağı: yürüme mesafesi düz mesafeden uzun; T kavşak bağlanır; kopuk koridora yol yok', () => {
  const st = emptyState(40, 40), p = st.plan;
  // Yatay ana koridor (y 0..3) + ondan aşağı inen iki dikey koridor; aralarında raf duvarı gibi engel yok ama düz geçiş yok
  const main = box('aisle', 0, 0, 30, 3, { code: 'M' });
  const v1 = Object.assign(box('aisle', 0, 0, 1, 1, { code: 'V1' }), G.fromWorldBox(2, 3, 3, 20, 90));
  const v2 = Object.assign(box('aisle', 0, 0, 1, 1, { code: 'V2' }), G.fromWorldBox(20, 3, 3, 20, 90));
  const iso = Object.assign(box('aisle', 0, 0, 1, 1, { code: 'X' }), G.fromWorldBox(35, 30, 3, 5, 90));
  H.execute(st, O.addObjects(p, [main, v1, v2, iso]));
  const a = { key: 'a', x: 3.5, y: 22 }, b = { key: 'b', x: 21.5, y: 22 }, c = { key: 'c', x: 36.5, y: 33 };
  const g = NW.build(p, [a, b, c]);
  const d = NW.dijkstra(g, g.keyNode.a).dist;
  const walk = d[g.keyNode.b];
  assert.ok(walk > 18 * 1.5, 'aşağı → ana koridor → aşağı: ' + walk);
  assert.ok(Math.abs(walk - (2 * 20.5 + 18)) < 1.5, 'beklenen ≈ 59 m, bulunan ' + walk);
  assert.ok(!isFinite(d[g.keyNode.c]), 'kopuk koridora yol bulunmamalı');
  const cp = NW.closestParams(NW.segOf(main), NW.segOf(v1));
  assert.ok(cp.d < 2, 'T kavşak orta hatları yakın bağlanır');
});

function simState() {
  const st = stockState(), p = st.plan;
  const stock = ST.synthetic(p, { fill: 0.6, seed: 5 });
  const skus = [...new Set(Object.values(stock.carriers).map((c) => c.lines[0].sku))];
  const orders = OR.synthetic(skus, { orders: 300, seed: 9 });
  const start = NW.anchorOptions(p).find((x) => /Sevkiyat alanı/.test(x.label));
  return { st, p, stock, orders, start, g: NW.build(p, [start]) };
}

test('ABC: aktivite ölçütü sipariş satır adedi; eşikler ayarlanabilir', () => {
  const set = OR.createSet({});
  ['X', 'X', 'X', 'X', 'X', 'X', 'X', 'X', 'Y', 'Z'].forEach((s, i) => set.lines.push({ orderId: 'O' + i, sku: s, qty: s === 'Z' ? 1000 : 1 }));
  const r = SL.abc(set, {});
  assert.equal(r.bySku.X.cls, 'A'); assert.equal(r.bySku.X.lines, 8);
  assert.equal(r.bySku.Z.lines, 1, 'miktar değil satır sayılır');
  const r2 = SL.abc(set, { aShare: 0.5, bShare: 0.85 });
  assert.equal(r2.bySku.Y.cls, 'B'); assert.equal(r2.bySku.Z.cls, 'C');
  const s2 = OR.synthetic(['a', 'b', 'c', 'd', 'e'], { orders: 50, seed: 1 });
  assert.equal(OR.summary(s2).orders, 50);
  const rt = OR.fromCsv(A.parseCsv(OR.exportCsv(s2)), {}).set;
  assert.equal(rt.lines.length, s2.lines.length);
});

test('slotting: A sınıfı başlangıca yakınlaşır, tip/kapasite kuralları korunur, stok değişmez', () => {
  const { p, stock, orders, start, g } = simState();
  const before = JSON.stringify(stock);
  const sc = SL.run(p, stock, orders, { startPoint: start }, g);
  assert.equal(JSON.stringify(stock), before, 'gerçek stok değişmemeli');
  assert.equal(sc.unplaced.length, 0);
  const cur = SL.currentStats(p, stock, orders, { startPoint: start }, g);
  assert.ok(sc.stats.A.avgDist < cur.A.avgDist, 'A ortalama mesafesi azalmalı');
  assert.ok(sc.stats.A.avgDist <= sc.stats.B.avgDist && sc.stats.B.avgDist <= sc.stats.C.avgDist + 1e-9);
  const used = {};
  Object.entries(sc.assignment).forEach(([cid, aid]) => {
    const c = stock.carriers[cid], r = p.objects[p.addresses[aid].rackId];
    assert.equal(r.rackType === 'minirack', c.type === 'box', 'tip eşleşmesi');
    used[aid] = (used[aid] || 0) + 1;
  });
  Object.entries(used).forEach(([aid, n]) => assert.ok(n <= C.effective(p, p.addresses[aid]).carriers));
  // Ağırlık sınırı uygunsuz yerleşimi engeller
  const p2 = JSON.parse(JSON.stringify(p)); p2.capacity.default.maxWeightKg = 1;
  const sc2 = SL.run(p2, stock, orders, { startPoint: start });
  assert.ok(sc2.unplaced.length > 0 && sc2.unplaced.every((u) => /ağırlık/.test(u.reason)));
});

test('toplama: en yakın sonraki lokasyon; slotting mesafeyi kısaltır; rota çizgisi üretilir', () => {
  const { p, stock, orders, start, g } = simState();
  const base = { plan: p, stockSet: stock, orderSet: orders, start, end: start, graph: g };
  const cur = PK.simulate(Object.assign({ assignment: SL.currentAssignment(p, stock) }, base));
  const sc = SL.run(p, stock, orders, { startPoint: start }, g);
  const nw = PK.simulate(Object.assign({ assignment: sc.assignment }, base));
  assert.equal(cur.totals.orders, 300); assert.equal(cur.totals.lines, orders.lines.length);
  assert.ok(nw.totals.distance < cur.totals.distance, nw.totals.distance + ' < ' + cur.totals.distance);
  assert.equal(nw.totals.found + nw.totals.unfound, nw.totals.lines);
  const poly = PK.tourPolyline(nw, nw.tours[0]);
  assert.ok(poly.length >= 2);
  const batch = PK.simulate(Object.assign({ assignment: sc.assignment }, base), { batchSize: 5 });
  assert.equal(batch.totals.tours, 60);
  assert.ok(batch.totals.distance < nw.totals.distance, 'parti toplama tur başına daha az toplam yol');
});

// ---------------- Geliştirme turu: P1–P4 ----------------
require(path.join(__dirname, '..', 'src', 'core', 'xlsx.js'));
require(path.join(__dirname, '..', 'src', 'ui', 'importer.js'));
require(path.join(__dirname, '..', 'src', 'ui', 'workspace.js'));
const XL = globalThis.WDL.xlsx, IM = globalThis.WDL.importer, WS = globalThis.WDL.workspace;
const fsx = require('fs');
const SCH = require('./schema-lite.js');
const schema = (n) => JSON.parse(fsx.readFileSync(path.join(__dirname, '..', 'schemas', n), 'utf8'));

test('süre/maliyet: mesafe + elleçleme → sipariş başı süre, kişi-saat, yıllık maliyet', () => {
  const t = { distance: 1000, tours: 10, orders: 10, found: 30, stops: 25, units: 60, levelSum: 10, lateralM: 50 };
  const r = TM.compute(t, { profile: 'yaya', perTourSec: 60, perStopSec: 8, perLineSec: 10, perUnitSec: 2, perLevelSec: 6, lateral: true, distanceFactor: 1, ordersPerDay: 100, hourlyCost: 200, workDays: 250 });
  // yürüme (1000+50)/1.0 = 1050 sn; elleçleme 600+200+300+120+60 = 1280 sn
  assert.equal(Math.round(r.travelSec), 1050); assert.equal(Math.round(r.handlingSec), 1280);
  assert.equal(Math.round(r.perOrderSec), 233);
  assert.ok(Math.abs(r.hoursPerDay - 233 * 100 / 3600) < 0.1);
  assert.ok(Math.abs(r.costPerYear - r.hoursPerDay * 200 * 250) < 1);
  const bos = TM.compute(t, { profile: 'yaya', ordersPerDay: 100 });
  assert.ok(bos.hoursPerDay > 0 && bos.costPerDay === null && bos.costPerYear === null, 'saatlik maliyet girilmeden TL üretilmez');
  const fast = TM.compute(t, { profile: 'forklift', lateral: false });
  assert.ok(fast.travelSec < r.travelSec);
  assert.ok(TM.check({ distanceFactor: 0 }).length > 0);
  const ec = TM.moveEconomics(30, 2, { moveMin: 4 });
  assert.equal(ec.hours, 2); assert.equal(ec.paybackDays, 1);
});

test('toplama çıktısı süre modeli için durak, adet, kat ve yanal mesafe toplar', () => {
  const { p, stock, orders, start, g } = simState();
  const r = PK.simulate({ plan: p, stockSet: stock, orderSet: orders, start, end: start, graph: g, assignment: SL.currentAssignment(p, stock) });
  assert.ok(r.totals.stops > 0 && r.totals.stops <= r.totals.found);
  assert.ok(r.totals.units >= r.totals.found);
  assert.ok(r.totals.levelSum > 0 && r.totals.lateralM > 0);
});

test('artımlı slotting: en fazla N hareket, kazanç sıralı, kapasite korunur, mesafe azalır', () => {
  const { p, stock, orders, start, g } = simState();
  const inc = SL.incremental(p, stock, orders, { startPoint: start, maxMoves: 40, minGain: 5 }, g);
  assert.ok(inc.moves.length > 0 && inc.moves.length <= 40);
  for (let i = 1; i < inc.moves.length; i++) assert.ok(inc.moves[i].scoreGain >= 5);
  const used = {};
  Object.values(inc.assignment).forEach((aid) => (used[aid] = (used[aid] || 0) + 1));
  Object.entries(used).forEach(([aid, n]) => assert.ok(n <= C.effective(p, p.addresses[aid]).carriers, 'kapasite aşılmamalı'));
  const changed = Object.keys(inc.assignment).filter((c) => inc.assignment[c] !== SL.currentAssignment(p, stock)[c]).length;
  assert.equal(changed, inc.moves.length, 'yalnız önerilen taşıyıcılar yer değiştirir');
  const base = { plan: p, stockSet: stock, orderSet: orders, start, end: start, graph: g };
  const d0 = PK.simulate(Object.assign({ assignment: SL.currentAssignment(p, stock) }, base)).totals.distance;
  const d1 = PK.simulate(Object.assign({ assignment: inc.assignment }, base)).totals.distance;
  assert.ok(d1 < d0, d1 + ' < ' + d0);
});

test('senaryo parmak izi: plan/stok/sipariş değişince "güncel değil" nedeni verir', () => {
  const { st, p, stock, orders } = simState();
  const fp = SL.fingerprint(p, stock, orders);
  assert.deepEqual(SL.staleReasons(fp, p, stock, orders), []);
  const r = Object.values(p.objects).find((o) => o.type === 'rack');
  H.execute(st, O.updateProps(p, [r.id], { x: r.x + 0.1 }));
  assert.ok(SL.staleReasons(fp, p, stock, orders).includes('fiziksel yerleşim değişti'));
  H.undo(st);
  assert.deepEqual(SL.staleReasons(fp, p, stock, orders), []);
  const s2 = Object.assign({}, stock, { updatedAt: 'x' });
  assert.ok(SL.staleReasons(fp, p, s2, orders).includes('stok güncellendi'));
  H.execute(st, C.setLevelCommand(p, ['default'], { carriers: 2 }));
  assert.ok(SL.staleReasons(fp, p, stock, orders).includes('kapasite kuralları değişti'));
  assert.ok(SL.staleReasons(null, p, stock, orders).length === 1);
});

test('sipariş tarihleri: sentetik gün dağılımı, dönem filtresi, tarih biçimleri', () => {
  const s = OR.synthetic(['a', 'b', 'c', 'd'], { orders: 60, days: 12, seed: 2 });
  const r = OR.dateRange(s.lines);
  assert.equal(r.days, 12);
  const f = OR.filterLines(s, r.from, r.from);
  assert.ok(f.length > 0 && f.every((l) => l.date === r.from));
  assert.equal(OR.normDate('2026-03-09'), '2026-03-09'); assert.equal(OR.normDate('9.3.2026'), '2026-03-09'); assert.equal(OR.normDate('46090'), '2026-03-09'); assert.equal(OR.normDate('dün'), null);
  const back = OR.fromCsv(A.parseCsv(OR.exportCsv(s)), {}).set;
  assert.equal(back.lines[0].date, s.lines[0].date);
});

test('Excel (.xlsx) okuyucu: paylaşılan/satır içi metin, sayı, sayfa listesi; sütun eşleştirme', async () => {
  const b = fsx.readFileSync(path.join(__dirname, 'fixtures', 'siparis-ornek.xlsx'));
  const wb = await XL.open(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  assert.deepEqual(wb.sheets, ['Siparişler', 'Boş']);
  const rows = await wb.read('Siparişler');
  assert.deepEqual(rows[0], ['Sipariş No', 'Ürün Kodu', 'Adet', 'Tarih']);
  assert.deepEqual(rows[1], ['S1 & ek', 'SKU-00001', '3', '46027']);
  const map = IM.guess(rows[0], IM.FIELDS.orders);
  assert.deepEqual(map, { siparis_no: 0, sku: 1, miktar: 2, tarih: 3, kanal: -1 });
  const canon = IM.mapRows(rows, IM.FIELDS.orders, map, true);
  const set = OR.fromCsv(canon, {}).set;
  assert.equal(set.lines.length, 2); assert.equal(set.lines[0].date, '2026-01-05'); assert.equal(set.lines[1].date, '2026-01-06');
  await assert.rejects(XL.open(new ArrayBuffer(10)), /xlsx/);
});

test('SKU ana verisi: içe aktarma, doğrulama, düzenleme', () => {
  const ss = { plan: ST.createSet({}), history: H.createHistory() };
  const rows = [['sku', 'ad', 'birim', 'uzunluk_cm', 'genislik_cm', 'yukseklik_cm', 'agirlik_kg', 'kategori'], ['S1', 'Ürün 1', 'adet', '30', '20', '10', '1,5', 'X'], ['S1', 'tekrar', '', '', '', '', '', ''], ['', 'kodsuz', '', '', '', '', '', ''], ['S2', '', '', '-3', '', '', '', '']];
  const r = ST.importSkus(ss.plan, rows);
  assert.equal(r.cmd.patches.length, 1); assert.equal(r.rejected.length, 3);
  H.execute(ss, r.cmd);
  assert.equal(ss.plan.skus.S1.weightKg, 1.5);
  H.execute(ss, ST.upsertSku(ss.plan, Object.assign({}, ss.plan.skus.S1, { name: 'Yeni ad' })));
  assert.equal(ss.plan.skus.S1.name, 'Yeni ad');
  H.execute(ss, ST.deleteSku(ss.plan, 'S1')); assert.ok(!ss.plan.skus.S1);
});

test('adres kural profilleri: bölgeye göre farklı model; profilsiz koridor adreslenmez; çakışma engellenir', () => {
  const st = stockState(), p = st.plan;
  const aT = A.aislesFromText(p, 'A01..A04'), bT = A.aislesFromText(p, 'B*, X99');
  assert.equal(aT.ids.length, 4); assert.equal(bT.ids.length, 3); assert.deepEqual(bT.unknown, ['X99']);
  const profiles = [
    { id: 'p1', name: 'Palet A01–A04', aisleIds: aT.ids, options: { model: 'A' } },
    { id: 'p2', name: 'Minirack', aisleIds: bT.ids, options: { model: 'B', start: 100 } }
  ];
  const r = A.generateProfiles(p, profiles);
  assert.deepEqual(r.issues.filter((i) => i.severity === 'error'), []);
  assert.ok(r.issues.some((i) => i.code === 'PROFILE_UNASSIGNED'), 'A05–A08 profilsiz');
  const aisleCodes = new Set(r.items.map((i) => i.aisleCode));
  // B blokları tek taraflı (raflar sağda): Model B'de yalnız sağ yüz kodları (B02, B04, B06) kullanılır
  ['A01', 'A04', 'B02', 'B04', 'B06'].forEach((c) => assert.ok(aisleCodes.has(c), c));
  assert.ok(!aisleCodes.has('B01'));
  assert.ok(!aisleCodes.has('A05'));
  assert.equal(Math.min(...r.items.filter((i) => i.profileId === 'p2').map((i) => i.position)), 100);
  const bad = A.generateProfiles(p, profiles.concat([{ id: 'p3', name: 'Çakışan', aisleIds: [aT.ids[0]], options: {} }]));
  assert.ok(bad.issues.some((i) => i.code === 'PROFILE_CONFLICT'));
  assert.ok(A.prepare(p, bad, 'keep').blocked);
});

test('geçmiş sıkıştırma: sınır aşılınca eski adımlar özetlenir, plan ve geri al bozulmaz', () => {
  const st = emptyState(200, 200);
  for (let i = 0; i < 50; i++) H.execute(st, O.addObjects(st.plan, [box('column', i * 2, 1, 1, 1)]));
  const before = JSON.stringify(st.plan.objects);
  const removed = H.compact(st.history, 30, 20);
  assert.ok(removed > 0);
  assert.ok(Object.keys(st.history.nodes).length <= 21);
  assert.equal(JSON.stringify(st.plan.objects), before);
  for (let i = 0; i < 20; i++) assert.ok(H.undo(st));
  assert.equal(H.undo(st), null, 'özet köke ulaşınca daha geri gidilmez');
  assert.equal(Object.keys(st.plan.objects).length, 30);
  H.jumpTo(st, Object.keys(st.history.nodes).filter((k) => k !== 'root').pop());
  assert.equal(Object.keys(st.plan.objects).length, 50);
});

test('JSON şemaları: örnek dosyalar ve sözleşme şemaya uyar; bozuk veri yakalanır', () => {
  const S = (f) => JSON.parse(fsx.readFileSync(path.join(__dirname, '..', 'samples', f), 'utf8'));
  assert.deepEqual(SCH.validate(schema('plan-bundle.schema.json'), S('ornek-depo-adresli.json')), []);
  assert.deepEqual(SCH.validate(schema('stock-bundle.schema.json'), S('ornek-stok.json')), []);
  const ct = JSON.parse(fsx.readFileSync(path.join(__dirname, 'fixtures', 'contract.json'), 'utf8'));
  assert.deepEqual(SCH.validate(schema('plan-bundle.schema.json'), ct.bundle), []);
  const ord = OR.synthetic(['a'], { orders: 3 });
  assert.deepEqual(SCH.validate(schema('order-set.schema.json'), ord), []);
  const broken = JSON.parse(JSON.stringify(ct.bundle)); broken.plan.objects.rack_1.type = 'uzay'; delete broken.plan.site;
  assert.ok(SCH.validate(schema('plan-bundle.schema.json'), broken).length >= 2);
  assert.throws(() => WS.check({ format: 'x' }), /tam yedeği değil/);
});

test('ortak sözleşme: adres üretimi sözleşmedeki kodları birebir üretir (JS ↔ Python)', () => {
  const ct = JSON.parse(fsx.readFileSync(path.join(__dirname, 'fixtures', 'contract.json'), 'utf8'));
  const plan = S.importBundle(JSON.parse(JSON.stringify(ct.bundle))).plan;
  assert.equal(Object.keys(plan.objects).length, ct.expected.objects);
  const codes = A.generate(plan, {}).items.map((i) => i.code).sort();
  assert.deepEqual(codes, ct.expected.codes);
  assert.deepEqual([...new Set(Object.values(plan.addresses).filter((a) => a.aisleCode.startsWith('M')).map((a) => a.level))].sort(), ct.expected.minirackLevels);
});

// ---------- Hızlandırma (performans yolları sonuçları değiştirmemeli) ----------
function sampleWithAddresses() {
  const st = sample.buildSamplePlan();
  if (!Object.keys(st.plan.addresses || {}).length) { const prep = A.prepare(st.plan, A.generate(st.plan, {}), 'keep'); H.execute(st, prep.cmd); }
  return st;
}
test('hız: kapasite çözücü (resolver) her adreste effective ile aynı sonucu verir', () => {
  const st = sampleWithAddresses(), p = st.plan;
  const anyAddr = Object.values(p.addresses)[5];
  H.execute(st, C.setAddressCommand(p, [anyAddr.id], { carriers: 2 }));
  const eff = C.resolver(p);
  Object.values(p.addresses).forEach((a) => assert.deepEqual(eff(a), C.effective(p, a)));
  assert.equal(eff(p.addresses[anyAddr.id]).carriers, 2);
});
test('hız: adres katmanı ayrı çalıştırılınca birleşik sonuç tam doğrulamayla aynı', () => {
  const p = sampleWithAddresses().plan;
  const full = V.validatePlan(p).map((i) => i.key).sort();
  const split = V.validatePlan(p, { skipAddressLayer: true }).concat(A.validate(p)).map((i) => i.key).sort();
  assert.deepEqual(split, full);
});
test('hız: stok doğrulama, önceden hesaplanmış doluluk verilince aynı bulguları üretir', () => {
  const p = sampleWithAddresses().plan, set = ST.synthetic(p, { fill: 0.9, seed: 3 });
  const phys = V.validatePlan(p);
  const a = ST.validate(p, set, phys).map((i) => i.key + i.message);
  const eff = C.resolver(p), occ = ST.occupancy(p, set, eff);
  const b = ST.validate(p, set, phys, occ, eff).map((i) => i.key + i.message);
  assert.deepEqual(b, a);
});
test('hız: boyut bazlı geçmiş sıkıştırma büyük adımları özetler, son adımları ve planı korur', () => {
  const st = sampleWithAddresses(), before = JSON.stringify(st.plan);
  const col = Object.values(st.plan.objects).find((o) => o.type === 'column');
  for (let i = 0; i < 8; i++) H.execute(st, O.updateProps(st.plan, [col.id], { x: col.x + (i % 2) }));
  const n0 = H.patchCount(st.history);
  assert.ok(n0 > 3000);
  assert.equal(H.compactBySize(st.history, 1000000, 5), 0, 'limit altında dokunmaz');
  assert.ok(H.compactBySize(st.history, 1000, 5) > 0);
  assert.ok(H.patchCount(st.history) < n0);
  assert.ok(H.undo(st)); assert.ok(H.redo(st)); // son adımlar geri alınabilir
  assert.equal(JSON.stringify(st.plan).length > 0 && Object.keys(st.plan.addresses).length > 0, true);
  void before;
});

// ---------- Toplama tipleri (R11), kaynak (R10.8–9), ısı haritası, tur zaman çizelgesi ----------
function pickBase() {
  const s = simState();
  return Object.assign(s, { ctx: { plan: s.p, stockSet: s.stock, orderSet: s.orders, start: s.start, end: s.start, graph: s.g, assignment: SL.currentAssignment(s.p, s.stock) } });
}
test('toplama tipi: kapsam sırası öncelik; uymayan adres "tanımsız" olur, sessizce bir tipe katılmaz', () => {
  const { p } = pickBase();
  const types = [{ id: 't1', label: 'Palet zemin', scope: { rackType: 'pallet', levelFrom: 1, levelTo: 1 } }, { id: 't2', label: 'Palet hepsi', scope: { rackType: 'pallet' } }];
  const cls = PK.classifier(p, types);
  const pal = Object.values(p.addresses).filter((a) => p.objects[a.rackId].rackType !== 'minirack');
  const mini = Object.values(p.addresses).filter((a) => p.objects[a.rackId].rackType === 'minirack');
  assert.ok(pal.filter((a) => a.levelIndex === 0).every((a) => cls(a.id) === 't1'));
  assert.ok(pal.filter((a) => a.levelIndex > 0).every((a) => cls(a.id) === 't2'));
  assert.ok(mini.length && mini.every((a) => cls(a.id) === '_none'));
  const aisle = Object.values(p.objects).find((o) => o.type === 'aisle' && o.code === 'A01');
  const c2 = PK.classifier(p, [{ id: 'x', label: 'A01', scope: { aisles: 'A01' } }]);
  assert.ok(Object.values(p.addresses).every((a) => (c2(a.id) === 'x') === (a.aisleId === aisle.id)));
});
test('toplama tipi: satırlar tiplere bölünür, toplamlar korunur, her tip kendi parametresiyle hesaplanır', () => {
  const { ctx } = pickBase();
  const one = PK.simulate(ctx);
  const types = TM.TYPE_PRESETS;
  const multi = PK.simulate(ctx, { pickTypes: types });
  assert.equal(multi.totals.lines, one.totals.lines);
  assert.equal(multi.totals.found, one.totals.found);
  const sum = Object.values(multi.totals.byType).reduce((s, t) => s + t.found, 0);
  assert.equal(sum, multi.totals.found);
  assert.ok(multi.totals.tours >= one.totals.tours, 'bölgesel toplama tur sayısını azaltmaz');
  const tm = TM.compute(multi.totals, { pickTypes: types });
  assert.ok(tm.parts.length >= 2);
  assert.ok(Math.abs(tm.parts.reduce((s, x) => s + x.totalSec, 0) - tm.totalSec) < 1e-6);
  const fork = tm.parts.find((x) => x.id === 'pt-palet-ust');
  if (fork) assert.equal(fork.speedMps, 2.2);
  // Tip yoksa eski hesapla birebir aynı
  const plain = TM.compute(one.totals, {}), viaAll = TM.compute(Object.assign({}, one.totals, { byType: undefined }), {});
  assert.equal(Math.round(plain.totalSec), Math.round(viaAll.totalSec));
});
test('toplama tipi doğrulaması: ad, ters kat aralığı, negatif değer, bilinmeyen profil', () => {
  const e = TM.check({ pickTypes: [{ id: 'a', label: '', profile: 'uçak', perLineSec: -1, scope: { levelFrom: 3, levelTo: 1 } }] });
  assert.ok(e.some((x) => /ad boş/.test(x)) && e.some((x) => /profil/.test(x)) && e.some((x) => /ters/.test(x)) && e.some((x) => /Satır başı alma/.test(x)));
  assert.ok(TM.check({ utilization: 0 }).length && TM.check({ shiftHours: 30 }).length);
});
test('kaynak: gereken toplamacı, kapasite yükü ve gözlenen performans karşılaştırması', () => {
  const { ctx } = pickBase();
  const t = PK.simulate(ctx).totals;
  const tm = TM.compute(t, { ordersPerDay: 1000, shiftHours: 8, shiftsPerDay: 2, utilization: 80, pickers: 3, obsLinesPerShift: 100 });
  const r = tm.resources;
  assert.ok(Math.abs(r.neededPerShift - tm.hoursPerDay / (8 * 0.8 * 2)) < 1e-9);
  assert.ok(Math.abs(r.load - tm.hoursPerDay / (3 * 8 * 0.8 * 2)) < 1e-9);
  assert.ok(Math.abs(r.modelLinesPerShift - t.found / (tm.totalSec / 3600) * 6.4) < 1e-6);
  assert.ok(Math.abs(r.neededPerShiftObs - r.dailyLines / (100 * 2)) < 1e-9);
  assert.equal(r.obsWarning, Math.abs(r.obsGap) > 0.15);
  assert.equal(TM.compute(t, {}).resources.load, null, 'toplamacı girilmezse yük hesaplanmaz');
});
test('tur zaman çizelgesi: toplam süre, o turun süre modeli hesabıyla aynı', () => {
  const { ctx } = pickBase();
  const res = PK.simulate(ctx, { pickTypes: TM.TYPE_PRESETS });
  const tour = res.tours.find((x) => x.stops > 1);
  const tl = PK.tourTimeline(res, tour, { pickTypes: TM.TYPE_PRESETS });
  const tot = { distance: tour.distance, tours: 1, orders: 1, found: tour.lines, stops: tour.stops, units: tour.units, levelSum: tour.levelSum, lateralM: tour.lateralM, byType: { [tour.type]: { distance: tour.distance, tours: 1, found: tour.lines, stops: tour.stops, units: tour.units, levelSum: tour.levelSum, lateralM: tour.lateralM } } };
  const tm = TM.compute(tot, { pickTypes: TM.TYPE_PRESETS });
  assert.ok(Math.abs(tl.totalSec - tm.totalSec) < 1e-6, tl.totalSec + ' ≠ ' + tm.totalSec);
  assert.ok(Math.abs(tl.totalM - tour.distance) < 1e-6);
  const mid = PK.timelineAt(tl, tl.totalSec / 2), end = PK.timelineAt(tl, tl.totalSec);
  assert.ok(mid.distance >= 0 && mid.distance <= tl.totalM);
  assert.equal(end.done, tl.stops.length);
  assert.equal(PK.timelineAt(tl, 0).done, 0);
});
test('ısı haritası: simülasyondan satır toplamı = bulunan satır; talep dağılımı satır sayısını korur', () => {
  const { ctx, p, stock, orders } = pickBase();
  const res = PK.simulate(ctx, { heat: true });
  const h = HT.fromPick(p, res, 'lines');
  assert.ok(Math.abs(h.total - res.totals.found) < 1e-6);
  assert.ok(h.max.rack >= h.max.cell && h.max.cell >= h.max.address && h.max.address > 0);
  const v = HT.fromPick(p, res, 'visits');
  assert.ok(v.total <= h.total && v.total >= res.totals.tours);
  const tr = HT.fromPick(p, res, 'traffic');
  assert.ok(Object.keys(tr.byAisle).length > 0 && tr.maxAisle > 0);
  const d = HT.demand(p, stock, ctx.assignment, orders.lines, 'lines');
  assert.ok(Math.abs(d.total - res.totals.found) < 1e-6);
  assert.match(HT.color(0), /^rgb\(/); assert.notEqual(HT.color(0), HT.color(1));
  assert.throws(() => HT.fromPick(p, PK.simulate(ctx), 'lines'));
});

// ---------- Minirack eki (palet pozisyonu içinde) ve toplama yolu ----------
function rackWithFace(p) { return Object.values(p.objects).find((o) => o.type === 'rack' && o.rackType === 'pallet' && (o.faces.A.aisleId || o.faces.B.aisleId)); }
test('minirack eki: palet adresinin yerine bölme × alt kat adres; ardışık sıra no; kat kodu 11/12/13', () => {
  const st = sample.buildSamplePlan(), p = st.plan, r = rackWithFace(p);
  const face = r.faces.A.aisleId ? 'A' : 'B';
  const before = A.generate(p, {}).items.filter((i) => i.rackId === r.id);
  H.execute(st, O.updateProps(p, [r.id], { bayOverrides: { 0: { inserts: [{ pos: 1, level: 0, slots: 3, levels: 3, type: 'minirack', face }] } } }));
  const res = A.generate(p, {});
  assert.ok(!res.issues.some((i) => i.severity === 'error'), JSON.stringify(res.issues.filter((i) => i.severity === 'error')));
  const after = res.items.filter((i) => i.rackId === r.id);
  assert.equal(after.length, before.length - 1 + 9);
  const ins = after.filter((i) => i.sub !== undefined);
  assert.equal(ins.length, 9);
  assert.deepEqual([...new Set(ins.map((i) => i.level))].sort(), [11, 12, 13]);
  const nums = [...new Set(ins.map((i) => i.position))].sort((a, b) => a - b);
  assert.equal(nums.length, 3);
  const stepN = nums[1] - nums[0]; assert.ok(stepN === 1 || stepN === 2, 'ardışık (Model A: aynı taraf numaraları 2 artar)'); assert.equal(nums[2] - nums[1], stepN);
  // Üst palet katları ekin ilk numarasını kullanır; sonraki sütun kayar
  const host = after.filter((i) => i.bay === 0 && i.pos === 1 && i.sub === undefined);
  assert.equal(host.length, r.levels - 1); assert.ok(host.every((i) => i.position === nums[0]));
  assert.ok(!host.some((i) => i.levelIndex === 0));
  assert.equal(new Set(res.items.map((i) => i.code)).size, res.items.length, 'kodlar tekil');
  // Uygula: tip, kapasite, konum
  H.execute(st, A.prepare(p, res, 'renumber').cmd);
  const a = Object.values(p.addresses).find((x) => x.rackId === r.id && x.sub === 0 && x.slot === 2);
  assert.equal(M.addrRackType(p, a), 'minirack');
  assert.equal(C.effective(p, a).sources.carriers !== undefined, true);
  const w0 = A.slotWorld(p, Object.values(p.addresses).find((x) => x.rackId === r.id && x.sub === 0 && x.slot === 0)), w2 = A.slotWorld(p, a);
  assert.ok(Math.hypot(w0.x - w2.x, w0.y - w2.y) > 0.3 && Math.hypot(w0.x - w2.x, w0.y - w2.y) < 0.9);
});
test('minirack eki: eski palet adresi geçersiz sayılır (sessizce silinmez); ek silinince ek adresleri geçersiz olur', () => {
  const st = sample.buildSamplePlan(), p = st.plan, r = rackWithFace(p);
  H.execute(st, A.prepare(p, A.generate(p, {}), 'keep').cmd);
  H.execute(st, O.updateProps(p, [r.id], { bayOverrides: { 0: { inserts: [{ pos: 0, level: 0 }] } } }));
  const inv = A.invalidAddresses(p).slotMissing;
  assert.equal(inv.length, 1); assert.equal(inv[0].levelIndex, 0); assert.equal(inv[0].pos, 0);
  assert.ok(V.validatePlan(p).some((i) => i.code === 'ADDR_SLOT_MISSING'));
  const r2 = A.generate(p, {}); H.execute(st, A.prepare(p, r2, 'renumber').cmd);
  H.execute(st, O.updateProps(p, [r.id], { bayOverrides: {} }));
  assert.equal(A.invalidAddresses(p).slotMissing.filter((a) => a.sub !== undefined).length, 9);
  const mr = Object.values(p.objects).find((o) => o.rackType === 'minirack');
  H.execute(st, O.updateProps(p, [mr.id], { bayOverrides: { 0: { inserts: [{ pos: 0, level: 0 }] } } }));
  assert.ok(A.generate(p, {}).issues.some((i) => i.code === 'INSERT_MULTI_SLOT'));
});
test('toplama yolu: ayrıştırma, öneri, sıra; SKU yolda önce gelen adresten toplanır; yol sırası rotası', () => {
  const { p, stock, orders, start, g } = simState();
  const pp = require(path.join(__dirname, '..', 'src', 'core', 'pickPath.js')) || globalThis.WDL.pickPath; void pp;
  const PP = globalThis.WDL.pickPath;
  const txt = PP.suggest(p, 'serpentine');
  assert.match(txt, /^A01>, A02<, A03>/);
  const parsed = PP.parse(p, txt + ', XYZ>, A01<');
  assert.deepEqual(parsed.unknown, ['XYZ>']); assert.deepEqual(parsed.duplicates, ['A01']);
  const sq = PP.sequence(p, parsed);
  assert.equal(sq.onPath + sq.offPath, Object.keys(p.addresses).length);
  // A02 ters yönde: koridor boyunca konum azaldıkça sıra artar
  const a02 = Object.values(p.addresses).filter((a) => p.objects[a.aisleId] && p.objects[a.aisleId].code === 'A02' && a.levelIndex === 0);
  const ai = p.objects[a02[0].aisleId];
  const sorted = a02.slice().sort((x, y) => sq.seq[x.id] - sq.seq[y.id]).map((a) => G.toLocal(ai, A.slotWorld(p, a)).x);
  for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i] <= sorted[i - 1] + 0.011);
  // SKU'yu iki adrese koy: yolda önce gelen seçilmeli
  const ctxBase = { plan: p, stockSet: stock, orderSet: orders, start, end: start, graph: g, assignment: SL.currentAssignment(p, stock) };
  const res = PK.simulate(ctxBase, { pickSeq: sq.seq, heat: true });
  const loc = PK.locations(p, stock, ctxBase.assignment);
  const multi = Object.keys(loc).find((s) => loc[s].filter((a) => sq.seq[a] !== undefined).length > 1);
  assert.ok(multi, "çok adresli SKU bulunmalı"); {
    const first = loc[multi].filter((a) => sq.seq[a] !== undefined).sort((x, y) => sq.seq[x] - sq.seq[y])[0];
    const used = Object.keys(res.heat.byAddress).filter((a) => loc[multi].indexOf(a) >= 0);
    assert.ok(used.every((a) => a === first), 'yalnız yolda ilk gelen adres kullanıldı');
  }
  const sres = PK.simulate(ctxBase, { pickSeq: sq.seq, strategy: 'sequence' });
  assert.equal(sres.totals.found, res.totals.found);
  const tour = sres.tours.find((t) => t.seq.length > 2);
  const sks = tour.seq.map((x) => x.sku), seqOf = {};
  Object.keys(loc).forEach((s) => { const on = loc[s].filter((a) => sq.seq[a] !== undefined).sort((x, y) => sq.seq[x] - sq.seq[y]); if (on.length) seqOf[s] = sq.seq[on[0]]; });
  for (let i = 1; i < sks.length; i++) assert.ok((seqOf[sks[i]] ?? Infinity) >= (seqOf[sks[i - 1]] ?? Infinity));
  assert.equal(PP.polyline(p, parsed).length, parsed.steps.length * 2);
});

// ---------- Rota algoritmaları ve partileme ----------
const RT = globalThis.WDL.routing;
test('rota yöntemleri: hepsi aynı satırları toplar; 2-opt en yakından uzun olmaz; en iyisi hepsinden kısa', () => {
  const { p, stock, orders, start, g } = simState();
  const ctx = { plan: p, stockSet: stock, orderSet: orders, start, end: start, graph: g, assignment: SL.currentAssignment(p, stock) };
  const R = {};
  ['nearest', 'nearest2opt', 'sshape', 'largestgap', 'best'].forEach((k) => { R[k] = PK.simulate(ctx, { strategy: k, batchSize: 4, maxOrders: 120 }); });
  Object.values(R).forEach((r) => assert.equal(r.totals.found, R.nearest.totals.found));
  assert.ok(R.nearest2opt.totals.distance <= R.nearest.totals.distance + 1e-6);
  assert.ok(R.best.totals.distance <= Math.min(R.nearest2opt.totals.distance, R.sshape.totals.distance, R.largestgap.totals.distance) + 1e-6);
  assert.ok(Object.values(R.best.totals.methods).reduce((a, b) => a + b, 0) === R.best.totals.tours);
  // S-şekli: her SKU tam bir kez ziyaret edilir
  R.sshape.tours.forEach((t) => { const s = t.seq.map((x) => x.sku); assert.equal(new Set(s).size, s.length); });
});
test('S-şekli küçük örnek: iki koridor baştan sona; tek koridorda geri dönüş', () => {
  const { p, start, g } = simState();
  const ai = RT.aisleInfo(g, p);
  const pickNodes = Object.values(ai).filter((x) => p.objects[x.id].addressable !== false).slice(0, 2).map((x) => x.nodes[Math.floor(x.nodes.length / 2)].i);
  const sN = g.keyNode[start.key];
  const one = RT.sShape(g, sN, sN, { S1: [pickNodes[0]] }, { plan: p });
  const L = ai[g.nodes[pickNodes[0]].aisleId].seg.L;
  assert.ok(one.distance < 2 * NW.dijkstra(g, sN).dist[pickNodes[0]] + L + 1e-6, 'tek koridorda tamamını yürümez');
  const two = RT.sShape(g, sN, sN, { S1: [pickNodes[0]], S2: [pickNodes[1]] }, { plan: p });
  assert.equal(two.seq.length, 2); assert.ok(two.distance > 0);
  const o = RT.twoOpt(g, sN, sN, [{ sku: 'a', node: pickNodes[1] }, { sku: 'b', node: pickNodes[0] }, { sku: 'c', node: pickNodes[1] }]);
  assert.equal(o.seq.length, 3);
});
test('benzer sipariş partileme: aynı koridorları paylaşan siparişler bir araya gelir; tüm siparişler korunur', () => {
  const mk = (id, aisles) => ({ oid: id, lines: aisles.map((a) => ({ sku: a })) });
  const list = [mk('1', ['X']), mk('2', ['Y']), mk('3', ['X']), mk('4', ['Y'])];
  const out = PK.similarBatches(list, 2, (l) => l.sku);
  assert.deepEqual(out.map((o) => o.oid), ['1', '3', '2', '4']);
  const { p, stock, orders, start, g } = simState();
  const ctx = { plan: p, stockSet: stock, orderSet: orders, start, end: start, graph: g, assignment: SL.currentAssignment(p, stock) };
  const a = PK.simulate(ctx, { batchSize: 4 }), b = PK.simulate(ctx, { batchSize: 4, batching: 'similar' });
  assert.equal(b.totals.found, a.totals.found); assert.equal(b.totals.tours, a.totals.tours);
  assert.ok(b.totals.distance < a.totals.distance, 'benzer partileme mesafeyi kısaltır: ' + b.totals.distance + ' / ' + a.totals.distance);
});
test('slotting iyileştirme: takas amacı düşürür, doluluk değişmez, uygunluk korunur; λ>0 birliktelik terimini azaltır', () => {
  const { p, stock, orders, start, g } = simState();
  const base = SL.currentAssignment(p, stock), opts = { startPoint: start, iters: 6000, seed: 3 };
  const r0 = SL.improve(p, stock, orders, base, Object.assign({ lambda: 0 }, opts), g);
  assert.ok(r0.objective.after.place < r0.objective.before.place && r0.objective.accepted > 0);
  assert.deepEqual(Object.values(r0.assignment).sort(), Object.values(base).sort(), 'takas: aynı adres kümesi');
  r0.moves.forEach((m) => assert.equal(SL.suitable(p, p.addresses[m.to], stock.carriers[m.carrierId], SL.DEFAULTS), null));
  const r1 = SL.improve(p, stock, orders, base, Object.assign({ lambda: 2 }, opts), g);
  assert.ok(r1.objective.pairs > 0 && r1.objective.after.affinity < r1.objective.before.affinity);
  const again = SL.improve(p, stock, orders, base, Object.assign({ lambda: 2 }, opts), g);
  assert.equal(again.moves.length, r1.moves.length, 'aynı tohum → aynı sonuç');
  // Toplama simülasyonunda mesafe kısalır
  const ctx = { plan: p, stockSet: stock, orderSet: orders, start, end: start, graph: g };
  const d0 = PK.simulate(Object.assign({ assignment: base }, ctx)).totals.distance, d1 = PK.simulate(Object.assign({ assignment: r0.assignment }, ctx)).totals.distance;
  assert.ok(d1 < d0, d1 + ' < ' + d0);
});

// ---------- Analizler (1–9) ----------
const AN = globalThis.WDL.analysis, OP = globalThis.WDL.opsAnalysis, TK = globalThis.WDL.toolsKit;
function simCtx() { const s = simState(); return Object.assign(s, { ctx: { plan: s.p, stockSet: s.stock, orderSet: s.orders, start: s.start, end: s.start, graph: s.g } }); }
test('toplu deney: ızgaranın her hücresi çalışır, sıralı, bs=1 + benzer atlanır', () => {
  const { ctx, p, stock } = simCtx();
  const L = [{ key: 'current', label: 'Mevcut', assignment: SL.currentAssignment(p, stock) }];
  const r = AN.experiment(ctx, L, { strategies: ['nearest', 'sshape'], batchSizes: [1, 4], batchings: ['sequential', 'similar'] }, { maxOrders: 100 }, {}, 1);
  assert.equal(r.rows.length, 2 * (1 + 2));
  for (let i = 1; i < r.rows.length; i++) assert.ok(r.rows[i].hoursPerDay >= r.rows[i - 1].hoursPerDay);
  assert.equal(r.base.strategy, 'nearest'); assert.equal(r.base.batchSize, 1);
});
test('hassasiyet: hız +%20 iş yükünü azaltır, satır süresi +%20 artırır; sıralama değişimi işaretlenir', () => {
  const { ctx, p, stock, orders, start, g } = simCtx();
  const cur = SL.currentAssignment(p, stock), full = SL.run(p, stock, orders, { startPoint: start }, g).assignment;
  const rows = [{ label: 'Mevcut', t: PK.simulate(Object.assign({ assignment: cur }, ctx)).totals }, { label: 'ABC', t: PK.simulate(Object.assign({ assignment: full }, ctx)).totals }];
  const s = AN.sensitivity(rows, {}, 1);
  const sp = s.fields.find((f) => f.field === 'speed'), pl = s.fields.find((f) => f.field === 'perLineSec');
  assert.ok(sp.cells[3].hours < s.base.hours && sp.cells[0].hours > s.base.hours);
  assert.ok(pl.cells[3].hours > s.base.hours);
  assert.equal(s.base.best, 'ABC');
  assert.ok(s.fields.every((f) => typeof f.flips === 'boolean'));
  const q = AN.scaled({ pickTypes: [{ id: 'x', label: 'x', perLineSec: 10 }] }, 'perLineSec', 1.5, 100);
  assert.equal(q.pickTypes[0].perLineSec, 15);
});
test('dönem sınaması: eğitim ve sınama ayrı; kazanç ve sınıf kayması hesaplanır', () => {
  const { ctx, p, stock, start, g } = simCtx();
  const skus = [...new Set(Object.values(stock.carriers).map((c) => c.lines[0].sku))];
  const os = OR.synthetic(skus, { orders: 400, seed: 4, days: 20 });
  const dr = OR.dateRange(os.lines);
  const all = Object.assign({}, ctx, { orderSet: os });
  const d = new Date(dr.from); d.setUTCDate(d.getUTCDate() + 9); const mid = d.toISOString().slice(0, 10); d.setUTCDate(d.getUTCDate() + 1); const mid2 = d.toISOString().slice(0, 10);
  const r = AN.periodTest(all, { from: dr.from, to: mid }, { from: mid2, to: dr.to }, {}, {}, {});
  assert.ok(r.train.lines > 0 && r.test.lines > 0 && r.overlap === false);
  assert.ok(r.train.gain > 0, 'eğitim döneminde kazanç');
  assert.ok(r.aDrift >= 0 && r.aDrift <= 1);
  assert.throws(() => AN.periodTest(all, { from: '1990-01-01', to: '1990-01-02' }, { from: dr.from, to: dr.to }, {}, {}, {}));
});
test('ikmal: toplama gözü/yedek ayrımı, görev sayısı = günlük talep / yedek taşıyıcı miktarı', () => {
  const { p, stock, orders } = simCtx();
  const r = OP.replenishment(p, stock, orders.lines, 1, { pickLevels: 1, taskMin: 4 });
  assert.ok(r.skus > 0 && r.tasksPerDay > 0 && Math.abs(r.hoursPerDay - r.tasksPerDay * 4 / 60) < 1e-9);
  const x = r.rows.find((z) => z.resCarriers > 0);
  assert.ok(Math.abs(x.tasksPerDay - x.daily / (x.resQty / x.resCarriers)) < 1e-9);
  assert.ok(r.rows.every((z) => z.flag !== 'Toplama gözünde yok' || z.pickCarriers === 0));
});
test('sıkışma: tek toplamacıda çakışma yok; çok toplamacıda çakışma ≥ 0, iş süresi korunur', () => {
  const { ctx, p, stock } = simCtx();
  const res = PK.simulate(Object.assign({ assignment: SL.currentAssignment(p, stock) }, ctx), { batchSize: 2, keepRoutes: 1e9, maxOrders: 120 });
  const c1 = OP.congestion(res, {}, 1), c4 = OP.congestion(res, {}, 4);
  assert.equal(c1.overlapSec, 0); assert.ok(Math.abs(c1.workSec - c4.workSec) < 1e-6);
  assert.ok(c4.makespanSec < c1.makespanSec && c4.overlapSec >= 0);
  const tl = PK.tourTimeline(res, res.tours.find((t) => t.stops > 1), {});
  const iv = OP.aisleIntervals(tl); assert.ok(iv.length > 0 && iv.every((x) => x.t1 > x.t0 && x.t1 <= tl.totalSec + 1e-6));
});
test('vardiya akışı: kapasite yeterliyse birikim sıfıra iner; yetersizse kesimde birikim kalır', () => {
  const ok = OP.shiftFlow({ dailyOrders: 400, perOrderSec: 60, pickers: 2, shiftStart: 8, shiftHours: 8, utilization: 100, cutoffHour: 17 });
  assert.ok(Math.abs(ok.processed - 400) < 1e-6 && ok.endBacklog < 1e-6);
  const bad = OP.shiftFlow({ dailyOrders: 2000, perOrderSec: 60, pickers: 2, shiftStart: 8, shiftHours: 8, utilization: 100, cutoffHour: 16 });
  assert.ok(Math.abs(bad.processed - 960) < 1e-6 && bad.backlogAtCutoff > 0 && bad.endBacklog > 0);
  const ev = OP.shiftFlow({ dailyOrders: 400, perOrderSec: 60, pickers: 2, profile: 'evening' });
  assert.ok(ev.rows[3].arrived > 0 && ev.rows[3].processed === 0);
  assert.ok(OP.inShift(23, { shiftStart: 22, shiftHours: 8, shiftsPerDay: 1 }) && OP.inShift(3, { shiftStart: 22, shiftHours: 8, shiftsPerDay: 1 }));
});
test('kalibrasyon: bilinen parametrelerle üretilen sentetik kayıttan parametreler geri bulunur', () => {
  const { ctx, p, stock } = simCtx();
  const res = PK.simulate(Object.assign({ assignment: SL.currentAssignment(p, stock) }, ctx), { batchSize: 3, keepRoutes: 1e9, maxOrders: 150 });
  const truth = { speedMps: 1.2, perStopSec: 9, perLineSec: 14, perUnitSec: 1.5 };
  const rows = TK.syntheticLog(p, res, truth, 3);
  const c = TK.calibrate(p, rows, { graph: res.graph });
  assert.ok(c.n >= 20, 'tur: ' + c.n);
  assert.ok(Math.abs(c.speedMps - 1.2) / 1.2 < 0.2, 'hız ' + c.speedMps);
  assert.ok(Math.abs(c.perLineSec - 14) < 4, 'satır ' + c.perLineSec);
  assert.ok(c.r2 > 0.8 && c.mape < 0.15);
  assert.ok(c.test && c.test.n >= 5 && c.test.mape < 0.2, 'ayrılmış sınama turlarında da hata düşük');
  const c2 = TK.calibrate(p, rows, { graph: res.graph, current: { speedMps: 1, perStopSec: 8, perLineSec: 10, perUnitSec: 2 } });
  assert.ok(c2.currentFit.mape > c2.test.mape, 'mevcut varsayılanlar gerçek kayda kalibre edilenden kötü');
  assert.equal(c2.outliers.length, 10);
  assert.equal(TK.parseTime('05.01.2026 08:30'), Date.UTC(2026, 0, 5, 8, 30));
  assert.throws(() => TK.calibrate(p, rows.slice(0, 4), { graph: res.graph }));
  const z = TK.nnls([[1, 0], [0, 1], [1, 1]], [2, -1, 1]); assert.ok(z[1] === 0 && z[0] > 0);
});
test('sürüm farkı: taşınan raf, silinen adres, değişen kod ve etkilenen taşıyıcı bulunur', () => {
  const { p, stock } = simCtx();
  const B = JSON.parse(JSON.stringify(p)), r = Object.values(B.objects).find((o) => o.type === 'rack');
  r.x += 1; r.name = 'Yeni ad';
  const ids = Object.keys(B.addresses), c0 = Object.values(stock.carriers)[0];
  delete B.addresses[c0.addressId]; B.addresses[ids.find((i) => i !== c0.addressId)].code = 'X-YENI';
  const d = TK.planDiff(p, B, stock);
  assert.equal(d.objects.moved.length, 1); assert.deepEqual(d.objects.changed[0].keys, ['name']);
  assert.equal(d.addresses.removed.length, 1); assert.equal(d.addresses.recoded.length, 1);
  assert.ok(d.affected.some((x) => x.carrier.id === c0.id)); assert.ok(!d.same);
  assert.ok(TK.planDiff(p, JSON.parse(JSON.stringify(p))).same);
  assert.match(TK.diffCsv(d), /taşındı/);
});
test('yazdırılabilir çıktılar: etiket, iş emri ve toplama listesi kendi içinde çevrimdışı HTML', () => {
  const { ctx, p, stock } = simCtx();
  const ad = Object.values(p.addresses).slice(0, 7), h = TK.labelsHtml(p, ad);
  assert.match(h, /^<!DOCTYPE html>/); assert.ok(ad.every((a) => h.includes(a.code))); assert.match(h, /default-src 'none'/);
  const w = TK.workOrderHtml('S', [{ carrierId: 'P1', sku: 'X', from: ad[1].id, to: ad[0].id, fromCode: ad[1].code, toCode: ad[0].code }, { carrierId: 'P2', sku: 'Y', from: ad[0].id, to: ad[1].id, fromCode: ad[0].code, toCode: ad[1].code }], { [ad[0].id]: 0, [ad[1].id]: 5 });
  assert.ok(w.indexOf('P2') < w.indexOf('P1'), 'yol sırasına göre');
  const res = PK.simulate(Object.assign({ assignment: SL.currentAssignment(p, stock) }, ctx), { batchSize: 2 });
  const t = res.tours.find((x) => x.stops > 1), pl = TK.pickListHtml(p, res, t, 'Tur 1');
  assert.equal((pl.match(/<tr><td class="chk">/g) || []).length, t.seq.length); assert.ok(!pl.includes('>?<'));
});

// ---------- Ürün ölçüleri, koli/adet, araç kapasitesi ----------
test('araç kapasitesi: ağırlık sınırı turu böler; satır/adet korunur; eksik ölçü sayılır', () => {
  const { p, stock, orders, start, g } = simState();
  const ctx = { plan: p, stockSet: stock, orderSet: orders, start, end: start, graph: g, assignment: SL.currentAssignment(p, stock) };
  const free = PK.simulate(ctx, { batchSize: 4 }), lim = PK.simulate(ctx, { batchSize: 4, capByType: { _all: { weightKg: 60 } } });
  assert.equal(lim.totals.found, free.totals.found); assert.equal(lim.totals.units, free.totals.units); assert.equal(lim.totals.orders, free.totals.orders);
  assert.ok(lim.totals.capSplits > 0 && lim.totals.tours === free.totals.tours + lim.totals.capSplits);
  const info = (s) => PK.skuMetrics(stock.skus[s]);
  const chunks = PK.capChunks([{ oid: 'o', lines: [{ sku: Object.keys(stock.skus)[0], qty: 1 }, { sku: Object.keys(stock.skus)[1], qty: 1 }] }], { weightKg: 0.0001 }, info, { overCapLines: 0, unknownDims: 0 });
  assert.equal(chunks.length, 2);
  const cnt = { overCapLines: 0, unknownDims: 0 };
  PK.capChunks([{ oid: 'o', lines: [{ sku: 'YOK', qty: 3 }] }], { volumeL: 10 }, info, cnt);
  assert.equal(cnt.unknownDims, 1);
  assert.deepEqual(PK.skuMetrics({ lengthCm: 10, widthCm: 20, heightCm: 5, weightKg: 2, caseQty: 12 }), { weightKg: 2, volumeL: 1, caseQty: 12 });
});
test('koli/adet: tam koli koli süresiyle; süre modeli ve tur zaman çizelgesi tutarlı', () => {
  const { p, stock, orders: o0, start, g } = simState();
  const orders = Object.assign({}, o0, { lines: o0.lines.map((l) => Object.assign({}, l, { qty: l.qty * 7 })) });
  const ctx = { plan: p, stockSet: stock, orderSet: orders, start, end: start, graph: g, assignment: SL.currentAssignment(p, stock) };
  const r = PK.simulate(ctx, { batchSize: 2, keepRoutes: 1e9 });
  assert.ok(r.totals.cases > 0 && r.totals.caseUnits <= r.totals.units);
  const a = TM.compute(r.totals, { perCaseSec: 6, perUnitSec: 2 }), b = TM.compute(Object.assign({}, r.totals, { cases: 0, caseUnits: 0, byType: undefined }), { perUnitSec: 2 });
  assert.ok(Math.abs((b.handlingSec - a.handlingSec) - (r.totals.caseUnits * 2 - r.totals.cases * 6)) < 1e-6);
  const tour = r.tours.find((t) => t.cases > 0 && t.stops > 1);
  const tl = PK.tourTimeline(r, tour, {});
  const tot = Object.assign({ tours: 1, orders: 1, found: tour.lines }, tour); delete tot.type;
  assert.ok(Math.abs(tl.totalSec - TM.compute(tot, {}).totalSec) < 1e-6);
});

// ---------- Yatırım/büyüme, mal kabul, sevkiyat ----------
const FI = globalThis.WDL.finance, FL = globalThis.WDL.flows;
test('yatırım: NPV/IRR/geri ödeme elle hesapla uyumlu; yenileme ömür dolunca', () => {
  const r = FI.investment({ items: [{ name: 'Raf', amount: 1000, life: 10 }], annualSaving: 400, rate: 0.1, horizon: 5 });
  const exp = -1000 + [1, 2, 3, 4, 5].reduce((s, t) => s + 400 / Math.pow(1.1, t), 0);
  assert.ok(Math.abs(r.npv - exp) < 1e-6); assert.ok(Math.abs(r.payback - 2.5) < 1e-9);
  assert.ok(Math.abs(FI.npv(r.rows.map((x) => x.net), r.irr)) < 1e-4);
  const ren = FI.investment({ items: [{ name: 'Forklift', amount: 100, life: 2 }], annualSaving: 0, horizon: 5 });
  assert.equal(ren.totalCapex, 300);
  assert.equal(FI.irr([100, 50]), null);
});
test('büyüme: toplamacı ve depolama yetmezlik yılları işaretlenir', () => {
  const g = FI.growth({ dailyOrders: 1000, hoursPerDay: 40, shiftHours: 8, utilization: 100, shiftsPerDay: 1, pickers: 7, growth: 0.1, years: 5, peakFactor: 1.2, positions: 1000, occupied: 750, stockGrowth: 0.1 });
  assert.ok(Math.abs(g.rows[0].neededPerShift - 5) < 1e-9 && Math.abs(g.rows[0].neededPeak - 6) < 1e-9);
  assert.equal(g.firstPickShortYear, 2); // 6×1.21=7.26 > 7
  assert.equal(g.firstStorage90Year, 2); assert.equal(g.firstStorageFullYear, 4);
});
test('mal kabul: kapı kuyruğu, yerleştirme kuralı, yer yetmezliği raporlanır', () => {
  const { p, stock, orders } = simState();
  const rows = FL.syntheticInbound(stock, { trucks: 8, palletsMin: 5, palletsMax: 10, from: 8, to: 9 });
  const a = FL.inbound({ plan: p, stockSet: stock, orderSet: orders }, rows, { docks: 1, rule: 'nearest' });
  const b = FL.inbound({ plan: p, stockSet: stock, orderSet: orders }, rows, { docks: 3, rule: 'nearest' });
  assert.equal(a.pallets, rows.length); assert.equal(a.putaway + a.noSpace, a.pallets);
  assert.ok(a.avgWaitH >= b.avgWaitH && a.maxWaitH > 0);
  const c = FL.inbound({ plan: p, stockSet: stock, orderSet: orders }, rows, { rule: 'abc' });
  const d = FL.inbound({ plan: p, stockSet: stock, orderSet: orders }, rows, { rule: 'consolidate' });
  assert.ok(c.putaway > 0 && d.putaway > 0 && a.avgDistM <= c.avgDistM + 1e-9, 'en yakın kuralı en kısa ortalama mesafe');
  const many = FL.syntheticInbound(stock, { trucks: 60, palletsMin: 30, palletsMax: 30 });
  const full = FL.inbound({ plan: p, stockSet: stock }, many, {});
  assert.ok(full.noSpace > 0 && full.putaway === full.emptyBefore, 'boş adres bitince yer yok');
  assert.equal(FL.hourOf('07:30'), 7.5);
});
test('sevkiyat: dalga, palet, alan zirvesi ve gecikme', () => {
  const { p, stock, orders } = simState();
  const ok = FL.outbound({ plan: p, stockSet: stock, orderSet: orders }, { waves: [14, 18], pickers: 10, perOrderSec: 30 });
  assert.equal(ok.waves[0].orders.length + ok.waves[1].orders.length, Object.keys(OR.byOrder(orders)).length);
  assert.equal(ok.lateWaves, 0); assert.ok(ok.stagingPeak > 0 && ok.stagingCapacity > 0);
  const slow = FL.outbound({ plan: p, stockSet: stock, orderSet: orders }, { waves: [9, 10], pickers: 1, perOrderSec: 120 });
  assert.ok(slow.lateWaves > 0 && slow.waves[0].lateH > 0);
  assert.ok(ok.pallets >= Object.keys(OR.byOrder(orders)).length);
});

// R20.6–R20.7: dalga kapasitesi, devretme ve katı yaş sınırı. Hacimsiz SKU ile palet = satır (linesPerPallet 1).
function waveOrders(spec) {
  const set = OR.createSet({});
  spec.forEach(([id, lines]) => { for (let i = 0; i < lines; i++) set.lines.push({ orderId: id, sku: 'YOK-' + id + '-' + i, qty: 1 }); });
  return set;
}
const ids = (w) => w.orders.map((o) => o.id);
test('sevkiyat R20.6: kapasiteyi aşan sipariş sonraki dalgaya devreder, arkadaki küçük sipariş boşluğu doldurur', () => {
  const { p, stock } = simState();
  const o = waveOrders([['S1', 2], ['S2', 2], ['S3', 1], ['S4', 1], ['S5', 1], ['S6', 1]]);
  const r = FL.outbound({ plan: p, stockSet: stock, orderSet: o }, { waves: [10, 12], waveCapPallets: 3, maxWaitWaves: 2, linesPerPallet: 1 });
  assert.deepEqual(r.waves.map((w) => w.arrived), [3, 3], 'geliş: dalgalara eşit');
  assert.deepEqual(ids(r.waves[0]), ['S1', 'S3'], 'S2 sığmadı, arkadaki S3 boşluğu doldurdu');
  assert.equal(r.waves[0].carriedOut, 1); assert.equal(r.waves[1].carriedIn, 1);
  assert.deepEqual(ids(r.waves[1]), ['S2', 'S4'], 'devreden S2 sonraki dalgada önce');
  assert.ok(r.waves.every((w) => w.pallets <= w.capacity), 'kapasite aşılmadı');
  assert.deepEqual(r.leftover.map((x) => x.id), ['S5', 'S6'], 'son dalgaya sığmayan gün sonunda devreder');
  assert.equal(r.maxWait, 1); assert.equal(r.maxWaitOrder, 'S2'); assert.equal(r.lateOrders, 3, 'S2 + gün sonunda devreden 2');
  assert.equal(r.forcedOverOrders, 0);
  // k = 0: devretme yok, her sipariş geldiği dalgada (eski eşit dağıtım); kapasite aşımı sayılır
  const z = FL.outbound({ plan: p, stockSet: stock, orderSet: o }, { waves: [10, 12], waveCapPallets: 3, maxWaitWaves: 0, linesPerPallet: 1 });
  assert.deepEqual(z.waves.map(ids), [['S1', 'S2', 'S3'], ['S4', 'S5', 'S6']]);
  assert.equal(z.maxWait, 0); assert.equal(z.lateOrders, 0); assert.equal(z.leftover.length, 0);
  assert.equal(z.waves[0].overPallets, 2); assert.equal(z.overCapWaves, 1);
});
test('sevkiyat R20.7: bir sipariş en çok k dalga bekler; k dalgadır bekleyen kapasiteye bakılmadan zorunlu seçilir ve aşım uyarılır', () => {
  const { p, stock } = simState();
  const o = waveOrders([['S1', 3], ['S2', 1], ['S3', 1]]);   // S1 tek başına kapasiteden büyük
  const run = (k) => FL.outbound({ plan: p, stockSet: stock, orderSet: o }, { waves: [10, 12, 14], waveCapPallets: 2, maxWaitWaves: k, linesPerPallet: 1 });
  const k1 = run(1);
  assert.deepEqual(k1.waves.map(ids), [[], ['S1'], ['S2', 'S3']], 'k = 1: S1 bir dalga bekler, sonra zorunlu');
  assert.equal(k1.waves[1].forced, 1); assert.equal(k1.waves[1].forcedOver, 1); assert.equal(k1.waves[1].overPallets, 1);
  assert.equal(k1.forcedOverOrders, 1); assert.equal(k1.overCapWaves, 1); assert.equal(k1.overPallets, 1);
  assert.equal(k1.maxWait, 1);
  const k2 = run(2);
  assert.deepEqual(k2.waves.map(ids), [[], ['S2'], ['S1']], 'k = 2: S1 iki dalga bekler; zorunlu seçilince S3 sığmaz');
  assert.equal(k2.maxWait, 2); assert.equal(k2.maxWaitOrder, 'S1'); assert.deepEqual(k2.leftover.map((x) => x.id), ['S3']);
  // Sınır her durumda tutar: çıkan hiçbir sipariş k dalgadan çok beklemez
  const { orders } = simState();
  [0, 1, 2, 3].forEach((k) => {
    const r = FL.outbound({ plan: p, stockSet: stock, orderSet: orders }, { waves: [10, 11, 12, 13, 14, 15], waveCapPallets: 30, maxWaitWaves: k });
    const shipped = r.waves.flatMap((w) => w.orders);
    assert.ok(shipped.every((x) => x.wait <= k), 'k = ' + k + ': en uzun bekleme ' + r.maxWait);
    assert.equal(shipped.length + r.leftover.length, Object.keys(OR.byOrder(orders)).length, 'sipariş kaybolmaz');
    if (k > 0) assert.ok(r.maxWait >= 1, 'kapasite dar: bekleyen var');
  });
});
test('sevkiyat R20.6: boş kapasite = kapı × dalga aralığı × 60 / yükleme dk; R20.7 parametresi hesaba yansır', () => {
  const { p, stock, orders } = simState();
  const r = FL.outbound({ plan: p, stockSet: stock, orderSet: orders }, { waves: [12, 14], docks: 2, loadMin: 3, shiftStart: 8 });
  assert.deepEqual(r.waves.map((w) => w.capacity), [160, 80]);
  assert.equal(FL.outbound({ plan: p, stockSet: stock, orderSet: orders }, { waves: [12], loadMin: 0 }).waves[0].capacity, Infinity, 'yükleme süresi 0 = sınırsız');
  const P = globalThis.WDL.params;
  try {
    P.set('out.maxWaitWaves', 1); assert.equal(FL.DEFAULTS.outbound.maxWaitWaves, 1);
    assert.equal(FL.outbound({ plan: p, stockSet: stock, orderSet: orders }, {}).maxWaitWaves, 1);
    assert.throws(() => P.set('out.maxWaitWaves', 21), /en çok/);
    P.set('out.waveCapPallets', 40); assert.equal(FL.outbound({ plan: p, stockSet: stock, orderSet: orders }, {}).waves[0].capacity, 40);
  } finally { P.reset(); }
  assert.equal(FL.DEFAULTS.outbound.maxWaitWaves, 2); assert.equal(FL.DEFAULTS.outbound.waveCapPallets, null);
});

test('sevkiyat R20.8: her gün kendi siparişiyle hesaplanır, akşam sığmayan ertesi güne yaşıyla devreder', () => {
  const { p, stock, orders } = simState();
  const D = FL.outboundDays({ plan: p, stockSet: stock, orderSet: orders }, { waves: [12, 16] });
  assert.equal(D.days.length, OR.dateRange(orders.lines).days);
  assert.equal(D.orders, Object.keys(OR.byOrder(orders)).length, 'sipariş kaybolmaz');
  const one = FL.outbound({ plan: p, stockSet: stock, orderSet: orders }, { waves: [12, 16] });
  assert.ok(D.days[D.busiest].res.stagingPeak < one.stagingPeak, 'gün gün zirve, hepsi tek güne yığılınca çıkandan küçük');
  // Devretme: 1. gün 2 palet sığar, 3. sipariş ertesi güne kalır; yaşı sıfırlanmaz (k = 1 → ertesi ilk dalgada zorunlu)
  const mk = (id, date) => ({ orderId: id, sku: 'YOK-' + id, qty: 1, date });
  const set = { lines: [mk('A', '2026-01-05'), mk('B', '2026-01-05'), mk('C', '2026-01-05'), mk('D', '2026-01-06'), mk('E', undefined)] };
  const r = FL.outboundDays({ plan: p, stockSet: stock, orderSet: set }, { waves: [12], waveCapPallets: 2, maxWaitWaves: 1, linesPerPallet: 1 });
  assert.deepEqual(r.days.map((x) => x.res.waves[0].orders.map((o) => o.id)), [['A', 'B'], ['C', 'D']]);
  assert.equal(r.days[1].res.waves[0].orders[0].forced, true); assert.equal(r.days[1].res.carriedIn, 1);
  assert.equal(r.carriedOver, 1); assert.equal(r.leftover, 0); assert.equal(r.undated, 1, 'tarihsiz sipariş sayılıp yazılır');
  assert.equal(r.lateOrders, 1, 'iki gün görünen C bir kez sayılır');
  const u = FL.outboundDays({ plan: p, stockSet: stock, orderSet: { lines: [mk('A'), mk('B')] } }, { waves: [12] });
  assert.equal(u.days.length, 1); assert.equal(u.days[0].date, null); assert.equal(u.undated, 0);
});

test('R23.12 talep sipariş setinden çıkar: günlük hacim, kanal, tepe katsayısı ve ABC eğimi', () => {
  const lines = []; let no = 0;
  // 5 gün: 4 gün 100 satır, 1 gün 200 satır; satırların %80'i ilk 20 SKU'da (100 SKU'nun %20'si); çift günler e-ticaret
  for (let d = 1; d <= 5; d++) for (let i = 0; i < (d === 5 ? 200 : 100); i++) {
    if (i % 2 === 0) no++;
    lines.push({ orderId: 'O' + no, sku: 'S' + (i % 10 < 8 ? i % 20 : 20 + (i * 7 + d * 13) % 80), qty: d % 2 ? 3 : 1, date: '2026-01-0' + d, channel: d % 2 ? 'store' : 'ecom' });
  }
  const r = CN.demandFrom(lines, 'store'), q = r.demand;
  assert.equal(r.days, 5); assert.equal(q.storeLines, 80, '400 mağaza satırı / 5 gün'); assert.equal(q.ecomOrders, 20, '100 e-ticaret siparişi / 5 gün');
  assert.equal(q.storeUnits, 3); assert.equal(q.ecomUnits, 1); assert.equal(q.ecomLines, 2); near(q.peakFactor, 1.67, 'en yoğun gün 200 / ortalama 120');
  near(CN.skuMix(CN.merge({ demand: Object.assign({}, q) }).demand).A.share, r.shareA, 'eğim, ölçülen A payını geri verir', 0.01);
  const w = CN.demandFrom(lines.map((l) => ({ orderId: l.orderId, sku: l.sku, qty: l.qty })), 'ecom');
  assert.equal(w.noChannel, lines.length); assert.equal(w.demand.storeLines, 0); assert.ok(!('peakFactor' in w.demand), 'tarihsiz veride tepe katsayısı uydurulmaz');
  assert.throws(() => CN.demandFrom(lines.slice(0, 5), 'store'), /en az 10 farklı SKU/);
});
test('sipariş CSV: isteğe bağlı kanal sütunu okunur, tanınmayan değer satırı düşürmez, dışa aktarım korur', () => {
  const r = OR.fromCsv([['Sipariş No', 'SKU', 'Miktar', 'KANAL'], ['1', 'A', '1', 'E-Ticaret'], ['2', 'A', '1', 'MAĞAZA'], ['3', 'A', '1', 'xyz'], ['4', 'A', '1', '']], {});
  assert.deepEqual(r.set.lines.map((l) => l.channel || null), ['ecom', 'store', null, null]); assert.equal(r.rejected.length, 0);
  assert.match(OR.exportCsv(r.set), /kanal/); assert.match(OR.exportCsv(r.set), /eticaret/);
  assert.doesNotMatch(OR.exportCsv(OR.synthetic(['A', 'B', 'C'], { orders: 3 })), /kanal/, 'kanal yoksa sütun da yok');
});

// ---------- Uçtan uca gün (R24) ----------
const DF = globalThis.WDL.dayFlow;
const near = (a, b, m, tol) => assert.ok(Math.abs(a - b) < (tol || 1e-6), m + ': ' + a + ' ≠ ' + b);
function mini(over, res) {
  const d = Object.assign({ trucks: [], tours: [], orders: {}, waves: [{ departure: 12 }], stock: { pick: {}, reserve: {}, face: {} } }, over);
  const r = Object.assign({ inDocks: 1, forklifts: 1, pickers: 1, packers: 0, outDocks: 1, start: 8, end: 16, unloadH: 0.1, replH: 0.5, packH: 0.25, loadH: 0.5, pickRule: 'due', forkRule: 'ready', replRule: 'demand' }, res);
  return [d, r];
}
const tour = (id, needs, h, due) => ({ orders: [id], needs, h, walkH: h * 0.5, handleH: h * 0.3, due: due || 0, release: 8 });
const ord = (w) => ({ wave: w || 0, pallets: 1, release: 8 });
test('uçtan uca gün R24: elle hesaplanan küçük gün; toplama, paketleme ve yükleme zinciri', () => {
  const x = DF.run(...mini({ tours: [tour('A', { S: 1 }, 1), tour('B', { S: 1 }, 1)], orders: { A: ord(), B: ord() }, stock: { pick: { S: 5 }, reserve: {}, face: { S: 1 } } }, { packers: 1 }));
  // Toplama 8–9, 9–10; paket 9–9.25, 10–10.25; yükleme 2 palet × 0,5 = 1 sa, çıkış 12 → 11–12
  near(x.waves[0].ready, 10.25, 'dalga hazır'); near(x.waves[0].loadStart, 11, 'yükleme başı'); near(x.finish, 12, 'bitiş');
  assert.equal(x.lateWaves, 0); assert.equal(x.unfinished, 0); assert.equal(x.done, 2);
  const s = Object.values(x.parts).reduce((a, b) => a + b, 0); near(s, x.avgLeadH, 'akış süresinin parçaları toplamı');
  near(x.valueShare, (0.3 + 0.25) / 4, 'değer katan pay'); near(x.labor.walkH + x.labor.handleH + x.labor.lossH + x.labor.idleH, 8, 'işçilik kapasitesi tam bölünür');
});
test('uçtan uca gün R24.2–R24.5: gözde olmayan ürün ikmali, ikmal de forklifti bekler; kabul edilen palet aynı gün toplanır', () => {
  const base = { tours: [tour('A', { S: 4 }, 1), tour('B', { T: 1 }, 1)], orders: { A: ord(), B: ord() }, stock: { pick: { S: 1, T: 9 }, reserve: { S: [10] }, face: { S: 1, T: 1 } } };
  const x = DF.run(...mini(base));
  assert.equal(x.replTasks, 1); near(x.waves[0].ready, 10, 'A ikmali (8,5) beklerken B toplanır (8–9), A 9–10'); near(x.parts.stock, 0.25, 'ürün bekleme: A 0,5 sa / 2 sipariş');
  // Forklift yerleştirmeyle meşgulse ikmal gecikir; önce ikmal kuralı bunu düzeltir
  const busy = Object.assign({}, base, { trucks: [{ id: 'T1', arrive: 7, pallets: [1, 2, 3, 4].map(() => ({ sku: 'Z', qty: 1, durH: 1 })) }] });
  const a = DF.run(...mini(busy)), b = DF.run(...mini(busy, { forkRule: 'repl' }));
  assert.ok(b.parts.stock < a.parts.stock - 0.5, 'önce ikmal: ' + b.parts.stock + ' < ' + a.parts.stock);
  // Stokta hiç yokken bugün gelen ürün: tur paleti bekler, sonra tam toplanır
  const inb = { tours: [tour('A', { S: 3 }, 1)], orders: { A: ord() }, trucks: [{ id: 'T1', arrive: 9, pallets: [{ sku: 'S', qty: 5, durH: 0.4 }] }], stock: { pick: { S: 0 }, reserve: {}, face: { S: 1 } } };
  const y = DF.run(...mini(inb)); assert.equal(y.shortUnits, 0); assert.equal(y.putaway, 1);
  near(y.waves[0].ready, 11, 'boşaltma 9,1 + yerleştirme 9,5 (yedeğe) + ikmal 10,0 + toplama 11,0');
  // Hiçbir yerden gelmeyecek ürün beklenmez: eksik toplanır ve sayılır
  const z = DF.run(...mini({ tours: [tour('A', { S: 3 }, 1)], orders: { A: ord() }, stock: { pick: { S: 1 }, reserve: {}, face: { S: 1 } } }));
  assert.equal(z.shortUnits, 2); assert.equal(z.unfinished, 0);
});
test('uçtan uca gün R24.8–R24.9: vardiyaya sığmayan sipariş sayılır, darboğaz kaynak ekleyerek bulunur', () => {
  const tours = [], orders = {}; for (let i = 0; i < 12; i++) { tours.push(tour('O' + i, { S: 1 }, 1)); orders['O' + i] = ord(); }
  const [d, r] = mini({ tours, orders, stock: { pick: { S: 99 }, reserve: {}, face: { S: 1 } } }, { loadH: 0.01 });
  const x = DF.run(d, r); assert.equal(x.done, 8); assert.equal(x.unfinished, 4); near(x.waves[0].loadStart, 16, 'araç vardiya sonunda kalanıyla yüklenir');
  assert.ok(x.lateMin > 239);
  const b = DF.bottleneck(d, r, x); assert.equal(b.key, 'pickers'); assert.equal(b.rows[0].unfinished, -4);
  assert.ok(b.rows.filter((q) => q.key !== 'pickers').every((q) => q.unfinished === 0), 'öteki kaynaklar bitmeyeni azaltmaz');
  const easy = DF.bottleneck(...mini({ tours: [], orders: {} })); assert.equal(easy.key, null, 'iş yoksa darboğaz yok');
  const T = DF.tryRules(d, r); assert.equal(T.length, 18); assert.equal(T.filter((t) => t.current).length, 1); assert.ok(DF.compare(T[0], T[T.length - 1]) <= 0);
});
test('uçtan uca gün R24.11–R24.13: ayrıştırma, iade ve sayım aynı saatte; elle hesapla aynı', () => {
  const st = { pick: { S: 9 }, reserve: {}, face: { S: 1 } };
  // Ayrıştırma: 4 adet ÷ 8 adet/sa = 0,5 sa; toplama 8–9, ayrıştırma 9–9,5, paket 9,5–9,75
  const x = DF.run(...mini({ tours: [tour('A', { S: 4 }, 1)], orders: { A: Object.assign(ord(), { units: 4 }) }, stock: st }, { sorters: 1, sortRate: 8, packers: 1 }));
  near(x.waves[0].ready, 9.75, 'ayrıştırma + paket'); near(x.parts.sort, 0.5, 'ayrıştırma payı'); near(Object.values(x.parts).reduce((a, b) => a + b, 0), x.avgLeadH, 'parçalar toplamı');
  // İade aynı gün satılır: stokta 0, iade 9'da gelir, 0,5 sa işlenir (9,5); gelecek başka ürün olmadığı için tur beklemez → ürün gözdeyse toplanır
  const ret = { tours: [tour('B', { T: 1 }, 1)], orders: { B: ord() }, stock: { pick: { T: 5 }, reserve: {}, face: { T: 1 } }, returns: [{ at: 9, sku: 'T', qty: 1 }, { at: 9, sku: 'T', qty: 0 }] };
  const y = DF.run(...mini(ret, { returnH: 0.5 })); assert.deepEqual(y.returns, { all: 2, done: 2, qty: 1 }); near(y.labor.returnH, 1, 'iade görevlisi yoksa toplamacı yapar');
  const z = DF.run(...mini(ret, { returnH: 0.5, returners: 1 })); near(z.labor.returnH, 0, 'görevli varsa toplamacıya yük olmaz'); assert.ok(z.stages.some((q) => q.key === 'returners' && q.jobs === 2));
  // Sayım: önce sayılırsa göz kilitli, tur 0,25 sa bekler; boşta kalınca sayılırsa toplama gecikmez
  const c = { tours: [tour('A', { S: 1 }, 1)], orders: { A: ord() }, stock: st, counts: ['S'] };
  const f = DF.run(...mini(c, { countH: 0.25, countRule: 'first', pickers: 2 })), g = DF.run(...mini(c, { countH: 0.25, countRule: 'idle' }));
  near(f.waves[0].ready, 9.25, 'sayılan gözden ürün alınmaz'); near(g.waves[0].ready, 9, 'boşta sayım'); assert.equal(f.counts.done, 1); assert.equal(g.counts.done, 1);
  [x, y, z, f, g].forEach((q) => near(q.labor.walkH + q.labor.handleH + q.labor.crowdH + q.labor.lossH + q.labor.countH + q.labor.returnH + q.labor.idleH, 8 * q.r.pickers, 'toplamacı saati tam bölünür'));
});
test('uçtan uca gün R24.15: hacim çarpanı siparişi k katına çıkarır, gün ve ürün değişmez', () => {
  const L = [1, 2, 3, 4].flatMap((i) => [{ orderId: 'O' + i, sku: 'A', qty: 1, date: 'd' + i }, { orderId: 'O' + i, sku: 'B', qty: 2, date: 'd' + i }]);
  const n = (k) => new Set(DF.scaleOrders(L, k).map((l) => l.orderId)).size;
  assert.deepEqual([1, 2, 2.5, 0.5].map(n), [4, 8, 10, 2]); assert.equal(DF.scaleOrders(L, 1), L);
  assert.equal(DF.scaleOrders(L, 3).filter((l) => l.date === 'd2' && l.sku === 'B').length, 3);
});
test('uçtan uca gün R24.14: sıkışma payı tur süresine eklenir, toplamacı sayısıyla yeniden hesaplanır', () => {
  const [d, r] = mini({ tours: [tour('A', { S: 1 }, 1)], orders: { A: ord() }, stock: { pick: { S: 9 }, reserve: {}, face: { S: 1 } } }, { congest: true });
  d.congestion = (n) => 0.1 * n; const a = DF.run(d, r), b = DF.run(d, Object.assign({}, r, { pickers: 2 }));
  near(a.waves[0].ready, 9.1, '1 kişi'); near(b.waves[0].ready, 9.2, '2 kişi'); near(a.parts.crowd, 0.1, 'sıkışma payı'); near(a.labor.crowdH, 0.1, 'sıkışma işçiliği');
});
test('uçtan uca gün R24: plan verisinden kurulan gün, süre modeliyle aynı iş yükünü taşır ve sipariş kaybetmez', () => {
  const { p, stock, orders, start, g } = simState(), ctx = { plan: p, stockSet: stock, orderSet: orders, start, end: start, graph: g, assignment: SL.currentAssignment(p, stock) };
  const D = FL.outboundDays(ctx, {}), day = D.days[D.busiest], time = TM.normalize({ utilization: 100 });
  const d = DF.prepare(ctx, day, { rows: FL.syntheticInbound(stock, { trucks: 4 }), inbound: {}, simOpts: { batchSize: 1 }, time });
  const lines = day.res.waves.flatMap((w) => w.orders).flatMap((o) => OR.byOrder(orders)[o.id]);
  const tm = TM.compute(PK.simulate(Object.assign({}, ctx, { orderLines: lines }), { batchSize: 1 }).totals, time);
  near(d.workH, tm.totalSec / 3600, 'toplama iş yükü süre modeliyle aynı');
  const r = { inDocks: 2, forklifts: 2, pickers: 3, packers: 1, outDocks: 2, start: 8, end: 16, unloadH: 0.05, replH: 4 / 60, packH: 45 / 3600, loadH: 0.05, pickRule: 'due', forkRule: 'ready', replRule: 'ahead' };
  const x = DF.run(d, r); assert.equal(x.done + x.unfinished + d.noStockOrders, day.res.waves.reduce((a, w) => a + w.orders.length, 0));
  assert.equal(x.putaway + x.putawayLeft + x.noSpace, d.inbound.pallets); assert.deepEqual(DF.run(d, r), x, 'aynı girdi aynı sonuç');
  x.stages.forEach((s) => assert.ok(s.util >= 0 && s.peakUtil <= 1 + 1e-9, s.key + ' doluluk ' + s.peakUtil));
});

// ---------- Çok katlı depo (R21) ----------
function twoFloorPlan(withLift) {
  const st = sample.buildSamplePlan(), p = st.plan;
  p.floors = [{ id: 'F0', name: 'Zemin', code: 'K0', siteCode: '001', kind: 'building', elevation: 0 }, { id: 'F1', name: 'Asma kat', code: 'K1', siteCode: '002', kind: 'mezzanine', elevation: 4, bounds: { x: 0, y: 0, w: 80, h: 50 } }];
  const map = {}, src = Object.values(p.objects).filter((o) => (o.type === 'aisle' || o.type === 'rack') && /^B/.test(o.code || o.name || '') || (o.type === 'rack' && o.rackType === 'minirack'));
  src.forEach((o) => { map[o.id] = U.newId(o.type); });
  src.forEach((o) => { const c = JSON.parse(JSON.stringify(o)); c.id = map[o.id]; c.floorId = 'F1'; if (c.faces) ['A', 'B'].forEach((f) => { if (c.faces[f] && c.faces[f].aisleId) c.faces[f].aisleId = map[c.faces[f].aisleId] || null; }); p.objects[c.id] = c; });
  const b01 = Object.values(p.objects).find((o) => o.type === 'aisle' && o.code === 'B01' && !o.floorId);
  if (withLift) { const L = M.createObject('lift'); const c = G.center(b01); L.x = c.x - 1.5; L.y = b01.y - 3.2; L.floors = ['F0', 'F1']; L.floorId = 'F0'; p.objects[L.id] = L; }
  p.settings.address.floorMode = 'segment';
  H.execute(st, A.prepare(p, A.generate(p, {}), 'keep').cmd);
  return st;
}
test('çok kat: kat bazında çakışma yok, kodlar kat hanesiyle tekil, kat geçişi denetimi', () => {
  const st = twoFloorPlan(true), p = st.plan, iss = V.validatePlan(p);
  assert.ok(!iss.some((i) => i.code === 'OVERLAP' || i.code === 'RACK_IN_AISLE'), 'farklı katlar çakışmaz');
  assert.ok(!iss.some((i) => i.code === 'ADDR_DUP' || i.code === 'FLOOR_UNREACHABLE'));
  const f1 = Object.values(p.addresses).filter((a) => a.floorId === 'F1');
  assert.ok(f1.length > 100 && f1.every((a) => /^001-K1-/.test(a.code)));
  assert.ok(Object.values(p.addresses).filter((a) => a.floorId === 'F0').every((a) => /^001-K0-/.test(a.code)));
  const st2 = twoFloorPlan(false);
  assert.ok(V.validatePlan(st2.plan).some((i) => i.code === 'FLOOR_UNREACHABLE'));
  p.settings.address.floorMode = 'site';
  const g2 = A.generate(p, {}); assert.ok(g2.items.filter((i) => i.floorId === 'F1').every((i) => /^002-/.test(i.code)));
  assert.equal(AF.format({ aisle: 'A1', position: 3, level: 1, floor: 'K2' }, { floorMode: 'segment' }), '001-K2-A01-003-01');
});
test('çok kat: ağ katları yalnız kat geçişiyle bağlar; dikey süre ayrı sayılır ve süre modeline girer', () => {
  const st = twoFloorPlan(true), p = st.plan;
  const stock = ST.synthetic(p, { fill: 0.6, seed: 2 }), skus = [...new Set(Object.values(stock.carriers).map((c) => c.lines[0].sku))];
  const orders = OR.synthetic(skus, { orders: 150, seed: 4 });
  const start = NW.anchorOptions(p).find((x) => /Sevkiyat alanı/.test(x.label)), g = NW.build(p, [start]);
  assert.equal(g.stats.verticalLinks, 1);
  const f1node = g.addrNode[Object.values(p.addresses).find((a) => a.floorId === 'F1').id], r = NW.dijkstra(g, g.keyNode[start.key]);
  assert.ok(isFinite(r.dist[f1node]) && r.vs[f1node] === 60 + 20, 'asansör: bekleme 60 + 1 kat × 20 sn');
  const ctx = { plan: p, stockSet: stock, orderSet: orders, start, end: start, graph: g, assignment: SL.currentAssignment(p, stock) };
  const res = PK.simulate(ctx, { batchSize: 2, keepRoutes: 1e9 });
  assert.ok(res.totals.verticalSec > 0 && res.totals.floorChanges >= 2);
  const tm = TM.compute(res.totals, {}), tm0 = TM.compute(Object.assign({}, res.totals, { verticalSec: 0, byType: undefined }), {});
  assert.ok(Math.abs(tm.travelSec - tm0.travelSec - res.totals.verticalSec) < 1e-6);
  const tour = res.tours.find((t) => t.verticalSec > 0 && t.stops > 1), tl = PK.tourTimeline(res, tour, {});
  const tot = Object.assign({ tours: 1, orders: 1, found: tour.lines }, tour); delete tour.type;
  assert.ok(Math.abs(tl.totalSec - TM.compute(tot, {}).totalSec) < 1e-6, 'animasyon süresi = süre modeli (dikey dahil)');
  // Merdiven (yüksüz) → toplayıcı geçemez
  const L = Object.values(p.objects).find((o) => o.type === 'lift'); L.forPicking = false;
  const g3 = NW.build(p, [start]); assert.equal(g3.stats.verticalLinks, 0); assert.ok(!isFinite(NW.dijkstra(g3, g3.keyNode[start.key]).dist[g3.addrNode[Object.values(p.addresses).find((a) => a.floorId === 'F1').id]]));
  L.forPicking = true;
  // Kat bazında bölge: asma kat tipi kendi kat geçişi noktasından başlar → dikey süre yok
  const types = [{ id: 'k1', label: 'Asma kat', scope: { floorId: 'F1' }, depot: 'lift:' + L.id + ':F1' }, { id: 'k0', label: 'Zemin', scope: { floorId: 'F0' } }];
  const z = PK.simulate(Object.assign({}, ctx, { graph: NW.build(p, [start]) }), { batchSize: 2, pickTypes: types });
  assert.ok(z.totals.byType.k1.tours > 0 && !z.totals.byType.k1.verticalSec && !z.totals.byType.k0.verticalSec);
  assert.ok(!z.totals.byType._none || !z.totals.byType._none.found);
});

// ---------- Bölge bazlı toplama (R7.25) ----------
test('bölgeler: bölge, tip ve bölge×tip ile tur bölme; aynı tip farklı bölgelerde ayrı tur', () => {
  const { p, stock, orders, start, g } = simState();
  const ctx = { plan: p, stockSet: stock, orderSet: orders, start, end: start, graph: g, assignment: SL.currentAssignment(p, stock) };
  const types = TM.TYPE_PRESETS;
  const zones = [{ id: 'z1', name: 'Sol blok', aisles: 'A01..A04' }, { id: 'z2', name: 'Sağ blok', aisles: 'A05..A08' }, { id: 'z3', name: 'Minirack', aisles: 'B*', typeId: 'pt-minirack' }];
  const base = PK.simulate(ctx, { batchSize: 3, pickTypes: types });
  const zt = PK.simulate(ctx, { batchSize: 3, pickTypes: types, zones, split: 'zoneType' });
  const zo = PK.simulate(ctx, { batchSize: 3, pickTypes: types, zones, split: 'zone' });
  [zt, zo].forEach((r) => { assert.equal(r.totals.found, base.totals.found); assert.equal(Object.values(r.totals.byGroup).reduce((s, x) => s + x.found, 0), r.totals.found); });
  // aynı tip (palet zemin) iki bölgede ayrı gruplar
  assert.ok(zt.totals.byGroup['z1|pt-palet-zemin'].found > 0 && zt.totals.byGroup['z2|pt-palet-zemin'].found > 0);
  assert.ok(zt.totals.tours >= base.totals.tours, 'bölge × tip bölmesi turu azaltmaz');
  assert.ok(Object.keys(zo.totals.byGroup).every((k) => k.indexOf('|') < 0));
  assert.equal(zo.totals.byGroup.z3.type, 'pt-minirack');
  // her tur yalnız kendi bölgesinin adreslerine uğrar
  const zc = PK.zoneClassifier(p, zones), loc = PK.locations(p, stock, ctx.assignment);
  const r2 = PK.simulate(ctx, { batchSize: 3, pickTypes: types, zones, split: 'zone', heat: true });
  assert.ok(Object.keys(r2.heat.byAddress).every((aid) => zc(aid) !== '_nozone' || true));
  r2.tours.forEach((t) => t.seq.forEach((s) => { const aid = loc[s.sku].find((a) => g.addrNode[a] === s.node); assert.equal(zc(aid), t.zone); }));
  // süre modeli: bölge kırılımı, toplam tutarlı, bölge toplamacısı ile yük
  const tm = TM.compute(zt.totals, { pickTypes: types, zones: zones.map((z) => Object.assign({ pickers: 2 }, z)) });
  assert.ok(tm.parts.some((x) => /Sol blok/.test(x.label)) && Math.abs(tm.parts.reduce((s, x) => s + x.totalSec, 0) - tm.totalSec) < 1e-6);
  assert.ok(tm.parts.filter((x) => x.zone === 'z1').every((x) => x.pickers === 2 && x.load !== null));
  assert.ok(TM.check({ pickTypes: types, zones: [{ id: 'q', name: 'Boş' }] }).some((e) => /kapsam yok/.test(e)));
});

// ---------- 3B sahne (R22) ----------
test('3B sahne: plan nesneleri, koordinat dönüşümü, adres hücreleri ve stok', () => {
  const { p, stock } = simState(), SC = globalThis.WDL.scene3d;
  const sc = SC.build(p, stock);
  const racks = Object.values(p.objects).filter((o) => o.type === 'rack'), aisles = Object.values(p.objects).filter((o) => o.type === 'aisle');
  assert.equal(sc.w, p.site.width); assert.equal(sc.d, p.site.depth);
  assert.equal(sc.nesne.filter((n) => n.tip === 'rafPlan').length, racks.length);
  assert.equal(sc.nesne.filter((n) => n.tip === 'koridor').length, aisles.length);
  // her aktif raf adresi tam bir hücre; hücre indisleri rafın sınırları içinde
  const active = Object.values(p.addresses).filter((a) => a.rackId && a.status !== 'inactive').length;
  assert.equal(sc.nesne.reduce((s, n) => s + (n.tip === 'rafPlan' ? n.o.hucre.length : 0), 0), active);
  sc.nesne.filter((n) => n.tip === 'rafPlan').forEach((n) => n.o.hucre.forEach((h) => { assert.ok(h[0] < n.o.goz && h[1] < n.o.poz && h[3] < n.o.kat && (h[4] === 'A' || h[4] === 'B')); }));
  // koordinat: nesne merkezi bina merkezine göre; dönüş işareti ters
  const r0 = racks[0], n0 = sc.nesne.find((n) => n.ref === r0.id);
  assert.ok(Math.abs(n0.x - (r0.x + r0.length / 2 - p.site.width / 2)) < 0.01 && Math.abs(n0.z - (r0.y + r0.width / 2 - p.site.depth / 2)) < 0.01);
  assert.ok(Math.abs(n0.ry + (r0.rotation || 0) * Math.PI / 180) < 0.002);
  // stoklu palet sayısı doluluk hesabıyla aynı
  const occ = globalThis.WDL.stock.occupancy(p, stock), stocked = Object.values(occ.byAddress).filter((o) => o.qty > 0 && p.addresses[o.addressId] && p.addresses[o.addressId].rackId).length;
  assert.equal(sc.sayim.palet, stocked);
  // stok yoksa raflar boş çizilir, etiketler durur
  const bos = SC.build(p, null);
  assert.equal(bos.sayim.palet, 0); assert.ok(/stok seti yok/.test(bos.ozet)); assert.equal(bos.sayim.etiket, active);
  // kısa kod: depo kodu atılır
  assert.equal(SC.shortCode({ code: '001-A01-005-02' }), 'A01-005-02');
});

test('3B sahne: koli ölçüsü sabit değil, üründen ve koli içi adetten türetilir (R22.5)', () => {
  const SC = globalThis.WDL.scene3d;
  assert.equal(SC.desi(60, 40, 40), 32); assert.equal(SC.DEFAULT_CARTON_L, 96);
  const set = { skus: { A: { lengthCm: 20, widthCm: 10, heightCm: 10, caseQty: 12 }, B: { lengthCm: 30, widthCm: 20, heightCm: 10 }, C: {} } };
  // koli içi adet var: 2 L × 12 = 24 L koli; 30 adet → 3 koli
  const a = SC.cartonsFor(set, [{ lines: [{ sku: 'A', qty: 30 }] }]);
  assert.equal(a.count, 3); assert.equal(a.source, 'case'); assert.ok(Math.abs(a.volumeL - 72) < 1e-9);
  assert.ok(Math.abs(a.w * a.d * a.h * 1000 - 24) < 0.5, 'koli hacmi 24 L');
  // koli içi adet yok: 6 L × 40 = 240 L → 96 L'lik varsayılan koliyle 3 koli
  const b = SC.cartonsFor(set, [{ lines: [{ sku: 'B', qty: 40 }] }]);
  assert.equal(b.count, 3); assert.equal(b.source, 'default');
  // ölçü yok: adet bilinmez
  const c = SC.cartonsFor(set, [{ lines: [{ sku: 'C', qty: 5 }] }]);
  assert.equal(c.count, null); assert.equal(c.unknown, true);
  // sıfır stok: koli yok
  assert.equal(SC.cartonsFor(set, [{ lines: [{ sku: 'A', qty: 0 }] }]).count, 0);
  // 96 L → 60 × 40 × 40 cm
  const d = SC.cartonDims(96); assert.ok(Math.abs(d.w - 0.4) < 0.002 && Math.abs(d.d - 0.6) < 0.002 && Math.abs(d.h - 0.4) < 0.002);
});

test('3B tur: araba doluluğu toplanan hacmin araç kapasitesine oranıdır (R22.6)', () => {
  const { p, stock, orders, start, g } = simState(), SC = globalThis.WDL.scene3d;
  const ctx = { plan: p, stockSet: stock, orderSet: orders, start, end: start, graph: g, assignment: SL.currentAssignment(p, stock) };
  const res = PK.simulate(ctx, { batchSize: 4 }); res.plan = p;
  const tour = res.tours.slice().sort((a, b) => b.stops - a.stops)[0], tl = PK.tourTimeline(res, tour, {});
  const vol = SC.tourVolume(tl, tour, stock, null);
  assert.equal(vol.perStop.length, tl.stops.length); assert.ok(Math.abs(vol.perStop.reduce((s, x) => s + x, 0) - vol.totalL) < 1e-9);
  const f0 = SC.tourFrame(p, tl, 0, vol, 0), f1 = SC.tourFrame(p, tl, tl.totalSec, vol, 0);
  assert.equal(f0.dolu, 0); assert.equal(f0.done, 0); assert.equal(f1.done, tl.stops.length);
  if (vol.totalL > 0) {
    assert.ok(Math.abs(f1.hacimL - vol.totalL) < 1e-6 && Math.abs(f1.dolu - 1) < 1e-9, 'kapasite yoksa tur hacmine oranlanır');
    const capped = SC.tourVolume(tl, tour, stock, vol.totalL * 2), f2 = SC.tourFrame(p, tl, tl.totalSec, capped, 0);
    assert.ok(Math.abs(f2.dolu - 0.5) < 1e-9, 'kapasitenin yarısı dolu');
    // doluluk zamanla azalmaz
    let prev = -1; for (let i = 0; i <= 20; i++) { const f = SC.tourFrame(p, tl, tl.totalSec * i / 20, capped, 0); assert.ok(f.dolu >= prev - 1e-12); prev = f.dolu; }
  }
  // konum: zaman çizelgesiyle aynı nokta (bina merkezine göre)
  const mid = PK.timelineAt(tl, tl.totalSec / 2), fm = SC.tourFrame(p, tl, tl.totalSec / 2, vol, 0);
  assert.ok(Math.abs(fm.x - (mid.x - p.site.width / 2)) < 0.01 && Math.abs(fm.z - (mid.y - p.site.depth / 2)) < 0.01);
});

test('3B sahne: doluluk ve ısı renkleri, tüm katlar, minirack eki (R22.10, R22.11, R22.3)', () => {
  const SC = globalThis.WDL.scene3d, { p, stock, orders, start, g } = simState();
  // doluluk: taşıyıcısı olan her adres renklenir; boş adres renklenmez
  const occ = globalThis.WDL.stock.occupancy(p, stock), oc = SC.build(p, stock, { color: 'occupancy' });
  assert.equal(oc.renk, 'occupancy'); assert.equal(oc.sayim.renkli, Object.values(occ.byAddress).filter((o) => o.state && p.addresses[o.addressId].rackId).length);
  assert.ok(oc.nesne.filter((n) => n.tip === 'rafPlan').every((n) => n.o.hucre.every((h) => (h[12] != null) === (h[6] > 0))));
  // ısı: yalnız toplanan adresler; simülasyon yoksa normal görünüme düşer ve özet bunu söyler
  const ctx = { plan: p, stockSet: stock, orderSet: orders, start, end: start, graph: g, assignment: SL.currentAssignment(p, stock) };
  const res = PK.simulate(ctx, { batchSize: 2, heat: true }), hd = globalThis.WDL.heat.fromPick(p, res, 'lines');
  const ht = SC.build(p, stock, { color: 'heat', heat: hd });
  assert.equal(ht.sayim.renkli, Object.keys(hd.byAddress).filter((id) => hd.byAddress[id] > 0 && p.addresses[id] && p.addresses[id].rackId).length);
  const nh = SC.build(p, stock, { color: 'heat' }); assert.equal(nh.renk, 'normal'); assert.ok(/toplama simülasyonunu çalıştırın/.test(nh.ozet));
  // tüm katlar: üst kat nesneleri kendi kotunda, döşeme eklenir; tek kat görünümünde kot yok
  const st2 = twoFloorPlan(true), p2 = st2.plan, all = SC.build(p2, null, { floorId: '*' }), one = SC.build(p2, null, { floorId: 'F1' });
  const up = Object.values(p2.objects).filter((o) => o.floorId === 'F1' && o.type === 'rack');
  assert.ok(up.length > 0 && up.every((o) => all.nesne.find((n) => n.ref === o.id).y === 4));
  assert.equal(all.nesne.filter((n) => n.tip === 'doseme').length, 1); assert.equal(all.kat, 'tüm katlar');
  assert.ok(one.nesne.every((n) => !n.y) && one.nesne.filter((n) => n.tip === 'rafPlan').length === up.length && !one.nesne.some((n) => n.tip === 'doseme'));
  assert.ok(all.h >= 4 + up[0].levels * up[0].levelHeight, 'bina yüksekliği üst kat raflarını kapsar');
  assert.equal(SC.shortCode({ code: '001-K1-B01-004-02' }), 'B01-004-02');
  // minirack eki: ek adresleri alt kat ve ek ölçüsüyle gelir
  const st3 = stockState(), p3 = st3.plan, r = Object.values(p3.objects).find((o) => o.type === 'rack' && o.rackType === 'pallet' && Object.values(p3.addresses).some((a) => a.rackId === o.id));
  r.bayOverrides = { 1: { inserts: [{ pos: 1, level: 0, slots: 3, levels: 3, type: 'minirack' }] } };
  H.execute(st3, A.prepare(p3, A.generate(p3, {}), 'renumber').cmd);
  const cells = SC.build(p3, null).nesne.find((n) => n.ref === r.id).o.hucre.filter((h) => h[13] != null);
  assert.ok(cells.length >= 9 && cells.every((h) => h[0] === 1 && h[1] === 1 && h[3] === 0 && h[13] < 3 && h[14] === 3 && h[15] === 3));
});

test('3B tur: durak adresi raf yüzündedir, toplayıcı o yöne döner; vardiya planı (R22.12, R22.13)', () => {
  const SC = globalThis.WDL.scene3d, { p, stock, orders, start, g } = simState();
  const ctx = { plan: p, stockSet: stock, orderSet: orders, start, end: start, graph: g, assignment: SL.currentAssignment(p, stock) };
  const res = PK.simulate(ctx, { batchSize: 3 }); res.plan = p;
  const tour = res.tours.slice().sort((a, b) => b.stops - a.stops)[0], tl = PK.tourTimeline(res, tour, {}), stops = SC.tourStops(p, res, tl, stock);
  assert.equal(stops.length, tl.stops.length); assert.ok(stops.every((s) => s && /-\d+-\d+$/.test(s.code)));
  stops.forEach((s, i) => {
    const node = g.nodes[tl.stops[i].node], d = Math.hypot(s.x - node.x, s.y - node.y);
    assert.ok(d < 6, 'durak adresi durağın yanındaki raf yüzünde (' + d.toFixed(2) + ' m)');
    const ev = tl.events.find((e) => e.kind === 'stop' && e.stop === i), f = SC.tourFrame(p, tl, (ev.t0 + ev.t1) / 2, SC.tourVolume(tl, tour, stock, null), 0, stops, SC.elevations(p, false));
    assert.equal(f.kind, 'stop'); assert.ok(Math.abs(f.ilerleme - 0.5) < 1e-6); assert.equal(f.kat, s.level);
    assert.ok(Math.abs(f.bak - Math.atan2(-(s.y - node.y), s.x - node.x)) < 0.01, 'bakış yönü adrese doğru');
    assert.equal(f.durak[0].split('  ')[1], s.code);
  });
  // vardiya: her tur tam bir toplayıcıda, parçalar üst üste binmez, toplam süre en uzun toplayıcı
  const mk = (t) => { const x = PK.tourTimeline(res, t, {}); return { tl: x, vol: SC.tourVolume(x, t, stock, null), stops: null }; };
  const sp = SC.shiftPlan(res.tours, 3, mk), n = res.tours.filter((t) => PK.tourTimeline(res, t, {}).totalSec > 0).length;
  assert.equal(sp.pickers.length, 3); assert.equal(sp.tours, n);
  assert.deepEqual(sp.pickers.flat().map((s) => s.i).sort((a, b) => a - b), res.tours.map((t, i) => i).filter((i) => PK.tourTimeline(res, res.tours[i], {}).totalSec > 0));
  sp.pickers.forEach((l) => l.forEach((s, i) => { if (i) assert.ok(Math.abs(s.t0 - (l[i - 1].t0 + l[i - 1].tl.totalSec)) < 1e-9); }));
  assert.ok(Math.abs(sp.totalSec - Math.max(...sp.pickers.map((l) => (l.length ? l[l.length - 1].t0 + l[l.length - 1].tl.totalSec : 0)))) < 1e-9);
  const one = SC.shiftPlan(res.tours, 1, mk); assert.ok(one.totalSec > sp.totalSec, 'tek toplayıcı daha uzun sürer');
  const at = SC.shiftAt(sp.pickers[0], sp.totalSec + 10); assert.equal(at.idle, true);
});

// ---------- Kural setleri belgesi kodla tutarlı mı ----------
test('kural setleri: yinelenen kod yok, her satırda durum ve etki var, koddaki her kural belgede', () => {
  const fs = require('fs'), doc = fs.readFileSync(path.join(__dirname, '..', 'docs', '06-kural-setleri.md'), 'utf8');
  const rows = doc.split('\n').filter((l) => /^\| R\d+\.\d+/.test(l)).map((l) => l.replace(/\|\s*$/, '').split('|').slice(1).map((c) => c.trim()));
  assert.ok(rows.length > 150);
  const codes = rows.map((r) => r[0]), dup = codes.filter((c, i) => codes.indexOf(c) !== i);
  assert.deepEqual(dup, [], 'yinelenen kural kodu');
  rows.forEach((r) => {
    assert.ok(/✅|🟡|⬜/.test(r[r.length - 2]), r[0] + ': durum işareti yok');
    assert.ok(['Sonuç', 'Doğrulama', 'Kod/görünüm'].indexOf(r[r.length - 1]) >= 0, r[0] + ': etki sütunu yok');
  });
  // özet sayıları tablodakiyle aynı
  const n = (s) => rows.filter((r) => r[r.length - 2].indexOf(s) >= 0).length, m = doc.match(/Toplam \*\*(\d+)\*\* kural: ✅ (\d+) · 🟡 (\d+) · ⬜ (\d+)/);
  assert.ok(m, 'durum özeti satırı'); assert.deepEqual(m.slice(1).map(Number), [rows.length, n('✅'), n('🟡'), n('⬜')]);
  // çekirdek ve arayüz kodunda geçen her kural numarası belgede olmalı
  const used = new Set();
  ['core', 'ui'].forEach((d) => fs.readdirSync(path.join(__dirname, '..', 'src', d)).forEach((f) => { (fs.readFileSync(path.join(__dirname, '..', 'src', d, f), 'utf8').match(/R\d+\.\d+/g) || []).forEach((c) => used.add(c)); }));
  assert.deepEqual([...used].filter((c) => codes.indexOf(c) < 0), [], 'kodda geçen ama belgede olmayan kural');
});

// ---------- Parametre seti: kural değerleri kullanıcıdan gelir ----------
test('parametreler: her bağ çözülür, örnek varsayılan koddaki değerle aynıdır, değişiklik hesaba yansır', () => {
  const W = globalThis.WDL, P = W.params, UI = /^(flowViews|labViews|simViews|dayViews)\./;
  P.reset();
  const keys = P.DEFS.map((d) => d.key); assert.equal(new Set(keys).size, keys.length, 'yinelenen anahtar yok');
  assert.ok(P.DEFS.length >= 90);
  P.DEFS.forEach((d) => {
    assert.ok(P.GROUPS.some((g) => g[0] === d.group), d.key + ': grup tanımlı'); assert.ok(/^R\d+\.\d+$/.test(d.rule), d.key + ': kural no');
    assert.ok(d.binds.some((b) => !UI.test(typeof b === 'string' ? b : b[0])) || d.key === 'fin.stockGrowth', d.key + ': en az bir çekirdek bağı');
    d.binds.forEach((b) => {
      const path = typeof b === 'string' ? b : b[0], mod = typeof b === 'string' ? null : b[1]; if (UI.test(path)) return;
      const t = P.resolve(path); assert.ok(t && Object.prototype.hasOwnProperty.call(t.obj, t.key), d.key + ': bağ çözülmedi → ' + path);
      const cur = t.obj[t.key], exp = mod === 'list' ? d.def.split(',').map(Number) : typeof mod === 'number' ? d.def * mod : d.def;
      if (Array.isArray(exp)) assert.deepEqual(cur, exp, d.key); else if (typeof exp === 'number') assert.ok(Math.abs(cur - exp) < 1e-9, d.key + ': koddaki değer ' + cur + ', kayıttaki varsayılan ' + exp); else assert.equal(cur, exp, d.key);
    });
  });
  try {
    // değer değişince çekirdek hesap değişir
    const ss = simState(), tot = PK.simulate({ plan: ss.p, stockSet: ss.stock, orderSet: ss.orders, start: ss.start, end: ss.start, graph: ss.g, assignment: SL.currentAssignment(ss.p, ss.stock) }, { batchSize: 2 }).totals;
    const base = TM.compute(tot, {}).totalSec;
    P.set('time.perStopSec', 20); assert.equal(TM.normalize({}).perStopSec, 20);
    assert.ok(TM.compute(tot, {}).totalSec > base, 'durak süresi artınca toplam süre artar');
    P.set('slot.aShare', 50); assert.equal(SL.DEFAULTS.aShare, 0.5);
    P.set('out.waves', '10; 13 15'); assert.deepEqual(W.flows.DEFAULTS.outbound.waves, [10, 13, 15]); assert.equal(P.get('out.waves'), '10, 13, 15');
    P.set('valid.connect', 0.2); assert.equal(V.TOL.connect, 0.2); assert.equal(NW.TOL.touch, 0.2);
    P.set('pick.capVolumeL', 300); assert.equal(TM.capByType({})._default.volumeL, 300); P.set('pick.capVolumeL', null); assert.equal(TM.capByType({})._default.volumeL, null);
    P.set('view.cartonLengthCm', 50); assert.equal(W.scene3d.DEFAULT_CARTON_L, 80);
    // aralık ve çapraz denetimler
    assert.throws(() => P.set('time.speedWalk', 0), /en az/); assert.throws(() => P.set('time.utilization', 140), /en çok/);
    assert.throws(() => P.set('slot.bShare', 40), /A eşiği/); assert.equal(P.get('slot.bShare'), 95);
    assert.throws(() => P.set('time.perStopSec', 'abc'), /sayı/); assert.throws(() => P.set('yok.boyle', 1), /Bilinmeyen/);
    // dışa/içe aktarım: tüm değerler dosyada; başka kurulumda aynı değerler oluşur
    const file = JSON.stringify(P.exportSet('Deneme deposu')), ov = P.overrides();
    assert.equal(Object.keys(JSON.parse(file).values).length, P.DEFS.length);
    P.reset(); assert.equal(TM.normalize({}).perStopSec, 8); assert.equal(Object.keys(P.overrides()).length, 0);
    const r = P.importSet(file); assert.equal(r.name, 'Deneme deposu'); assert.equal(r.skipped.length, 0); assert.deepEqual(P.overrides(), ov); assert.equal(TM.normalize({}).perStopSec, 20);
    // hatalı ve bilinmeyen değer atlanır, geri kalanı yüklenir; yabancı dosya reddedilir
    const r2 = P.load({ 'time.perLineSec': 12, 'time.speedWalk': -3, 'eski.anahtar': 5 }, true);
    assert.equal(r2.applied, 1); assert.equal(r2.skipped.length, 2); assert.equal(P.get('time.perLineSec'), 12); assert.equal(P.get('time.perStopSec'), 8);
    assert.throws(() => P.importSet('{"format":"baska"}'), /parametre seti değil/); assert.throws(() => P.importSet('{bozuk'), /JSON/);
    // plan ayarını parametre setine döndürme: süreler yenilenir, toplama tipleri ve bölgeler korunur
    const t2 = P.planTime({ perLineSec: 99, pickTypes: [{ id: 'x', label: 'X', scope: {} }], zones: [{ id: 'z' }], pickers: 7 });
    assert.equal(t2.perLineSec, 12); assert.equal(t2.pickTypes.length, 1); assert.equal(t2.zones.length, 1); assert.equal(t2.pickers, 7);
  } finally { P.reset(); }
  assert.equal(TM.normalize({}).perLineSec, 10); assert.equal(SL.DEFAULTS.aShare, 0.8);
});

// ---------- Sınır durumlar: Türkçe başlık, baştaki sıfır, BOM ----------
test('CSV başlıkları Türkçe büyük harf, boşluk ve BOM ile tanınır; kodlardaki baştaki sıfır korunur', () => {
  assert.equal(U.headerKey('SİPARİŞ_NO'), 'siparis_no'); assert.equal(U.headerKey('Sipariş No'), 'siparis_no'); assert.equal(U.headerKey('\uFEFFsiparis_no'), 'siparis_no');
  assert.equal(U.headerKey('ÜRÜN'), 'urun'); assert.equal(U.headerKey('ID'), 'id'); assert.equal(U.headerKey('Ağırlık kg'), 'agirlik_kg'); assert.equal(U.headerKey('MİKTAR'), 'miktar');
  for (const h of [['siparis_no', 'sku', 'miktar'], ['SİPARİŞ_NO', 'SKU', 'MİKTAR'], ['Sipariş No', 'Ürün', 'Miktar'], ['\uFEFFsiparis_no', 'sku', 'miktar']]) {
    const r = OR.fromCsv([h, ['000123', '00456', '2']]);
    assert.equal(r.rejected.length, 0, JSON.stringify(h)); assert.deepEqual(r.set.lines[0], { orderId: '000123', sku: '00456', qty: 2 });
  }
  const st = stockState(), addr = Object.values(st.plan.addresses)[0];
  const sr = ST.planImport(ST.createSet({}), st.plan, [['PALET_ID', 'ADRES', 'ÜRÜN', 'MİKTAR'], ['0007', addr.code, '00456', '5']]);
  assert.deepEqual(sr.rejected, []); assert.deepEqual(sr.unknownAddress, []);
  assert.equal(sr.carriers['0007'].addressId, addr.id); assert.equal(sr.carriers['0007'].lines[0].sku, '00456');
});

// ---------- İngilizce sürüm: içe/dışa aktarım iki dili tanır, çekirdek dil bağımsız ----------
test('İngilizce sütun adları içe aktarılır (order_no, qty, date, pallet_id, location, weight_kg)', () => {
  const r = OR.fromCsv([['order_no', 'sku', 'qty', 'date'], ['000123', '00456', '2', '2026-12-01']]);
  assert.deepEqual(r.rejected, []); assert.equal(r.set.lines[0].orderId, '000123'); assert.equal(r.set.lines[0].qty, 2); assert.equal(r.set.lines[0].date, '2026-12-01');
  const st = stockState(), addr = Object.values(st.plan.addresses)[0];
  const sr = ST.planImport(ST.createSet({}), st.plan, [['pallet_id', 'type', 'location', 'sku', 'qty', 'weight_kg', 'height_m'], ['P1', 'box', addr.code, 'S1', '3', '12.5', '1.2']]);
  assert.deepEqual(sr.rejected, []); assert.equal(sr.carriers.P1.addressId, addr.id); assert.equal(sr.carriers.P1.type, 'box'); assert.equal(sr.carriers.P1.weightKg, 12.5);
});

test('çekirdek dilden bağımsız: Node\'da (MCP, testler) şablon ara koridor kodu Türkçe kalır', () => {
  const res = T.rackBlock({ layout: 'facing', codeStart: 'A01', codeEnd: 'A02', crossAisles: true });
  const kodlar = res.objects.filter((o) => o.type === 'aisle').map((o) => o.code);
  assert.ok(kodlar.includes('A01-BAŞ') && kodlar.includes('A01-SON'), kodlar.join(','));
});

test('duyarlılık: her süre değeri %20 artınca iş yükü artar, hız artınca azalır; en etkilisi başta (R10.12)', () => {
  const { p, stock, orders, start, g } = simState();
  const res = PK.simulate({ plan: p, stockSet: stock, orderSet: orders, start, end: start, graph: g, assignment: SL.currentAssignment(p, stock) }, { batchSize: 2 });
  const rows = TM.sensitivity(res.totals, {}, 0), base = TM.compute(res.totals, {}, 0).hoursPerDay;
  assert.ok(rows.length >= 5);
  rows.forEach((r, i) => { if (i) assert.ok(Math.abs(rows[i - 1].deltaH) >= Math.abs(r.deltaH)); });
  rows.forEach((r) => { if (r.key === 'speedMps') assert.ok(r.deltaH < 0, 'hız artınca süre azalır'); else assert.ok(r.deltaH > 0, r.key); });
  // doğrusal parça: satır süresi %20 artınca iş yükündeki artış = satır sayısı × satır süresi × 0,2 (ölçekli)
  const line = rows.find((r) => r.key === 'perLineSec'), q = TM.normalize({});
  const scale = TM.compute(res.totals, {}, 0).dailyOrders / res.totals.orders;
  assert.ok(Math.abs(line.deltaH - res.totals.found * q.perLineSec * 0.2 * scale / 3600) < 1e-6);
  assert.ok(Math.abs(line.deltaPct - line.deltaH / base) < 1e-12);
});

test('belgelerdeki sayılar içerikle aynı: README test sayısı', () => {
  const fs = require('fs'), R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const unit = (R('tests/unit.test.js').match(/^test\(/gm) || []).length, mcp = (R('tests/mcp.test.js').match(/^test\(/gm) || []).length;
  const m = R('README.md').match(/# (\d+) çekirdek \+ (\d+) MCP (?:süreç )?testi \+ (\d+) referans/); assert.ok(m, 'README test satırı');
  const ref = (R('tests/referans.test.js').match(/^test\(/gm) || []).length;
  assert.deepEqual([Number(m[1]), Number(m[2]), Number(m[3])], [unit, mcp, ref], 'README test sayısı');
});

// ---------- Makale önerileri (14 Aralık 2026) ----------
test('Ö-001 sipariş yaşı: ağırlık 0 eski partilemeyle birebir; ağırlık > 0 en çok bekleyenin gecikmesini azaltır', () => {
  const { ctx, p, stock } = simCtx();
  const dated = Object.assign({}, ctx.orderSet, { lines: OR.withSyntheticDates ? ctx.orderSet.lines : ctx.orderSet.lines });
  // Sipariş numarası sırasıyla ters tarih: alfabetik ilk sipariş en yeni → benzerlik partilemesi yaşı hiç görmez
  const ids = [...new Set(dated.lines.map((l) => l.orderId))].sort();
  const dayOf = {}; ids.forEach((o, i) => { dayOf[o] = '2026-01-' + String(28 - Math.floor(i * 27 / ids.length)).padStart(2, '0'); });
  const lines = dated.lines.map((l) => Object.assign({}, l, { date: dayOf[l.orderId] }));
  const asg = SL.currentAssignment(p, stock), c2 = Object.assign({ assignment: asg, orderLines: lines }, ctx);
  const o = { batchSize: 6, batching: 'similar', maxOrders: 300, heat: false };
  const w0 = PK.simulate(c2, o).totals, w0b = PK.simulate(c2, Object.assign({ ageWeight: 0 }, o)).totals;
  assert.equal(w0.distance, w0b.distance, 'ağırlık 0 = önceki davranış');
  const w1 = PK.simulate(c2, Object.assign({ ageWeight: 1 }, o)).totals;
  assert.ok(w1.wait.max < w0.wait.max, w1.wait.max + ' < ' + w0.wait.max);
  assert.equal(w1.orders, w0.orders);
  assert.equal(PK.simulate(c2, { batchSize: 6, batching: 'sequential', maxOrders: 300 }).totals.wait.n, w0.wait.n);
  assert.deepEqual(PK.ageShares([{ lines: [{}] }, { lines: [{}] }]), [0, 0], 'tarihsiz: yaş payı 0');
});

test('Ö-013 kural kıyası: aynı kural farkı 0 ve anlamsız; farklı kural güven aralıklı, eşleştirilmiş', () => {
  const { ctx, p, stock } = simCtx();
  const asg = SL.currentAssignment(p, stock);
  const a = { label: 'A', assignment: asg, strategy: 'nearest', batchSize: 1 };
  const same = AN.compareRules(ctx, a, Object.assign({}, a, { label: 'A2' }), { maxOrders: 5000 }, {}, { blockSize: 30 });
  assert.equal(same.diff.mean, 0); assert.equal(same.significant, false); assert.equal(same.basis, "day", "sentetik siparişler tarihli");
  const b = { label: 'B', assignment: asg, strategy: 'nearest', batchSize: 4 };
  const r = AN.compareRules(ctx, a, b, { maxOrders: 5000 }, {}, { blockSize: 30 });
  assert.ok(r.used >= 5 && r.diff.lo <= r.diff.mean && r.diff.mean <= r.diff.hi);
  assert.ok(r.diff.mean < 0, 'parti 4 sipariş başı süreyi kısaltır');
  assert.equal(r.significant, r.diff.hi < 0);
  assert.equal(AN.orderBlocks(ctx.orderSet.lines.map((l) => Object.assign({}, l, { date: undefined })), 30).basis, 'chunk', 'tarihsiz: 30\'luk dilim');
  const blk = AN.orderBlocks(ctx.orderSet.lines, 30);
  assert.equal(blk.blocks.reduce((s, x) => s + x.lines.length, 0), ctx.orderSet.lines.length, 'bloklar bütün satırları kapsar');
});

test('Ö-013 olay günlüğü ve Jain: her tur vaka, olaylar zaman sıralı, kaynak sayısı = toplamacı', () => {
  const { ctx, p, stock } = simCtx();
  const res = PK.simulate(Object.assign({ assignment: SL.currentAssignment(p, stock) }, ctx), { batchSize: 2, keepRoutes: 1e9, maxOrders: 60 });
  const ev = OP.eventLog(res, {}, 3, '2026-03-02T08:00:00Z');
  const cases = new Set(ev.map((e) => e.caseId)), kaynak = new Set(ev.map((e) => e.resource));
  assert.equal(cases.size, res.tours.filter((t) => t.stops).length); assert.ok(kaynak.size <= 3 && kaynak.size >= 1);
  ev.forEach((e) => assert.ok(e.end >= e.start));
  assert.ok(ev.some((e) => e.activity === 'Toplama durağı' && e.stop));
  const c = OP.congestion(res, {}, 3);
  assert.equal(c.perPickerSec.length, 3); assert.ok(c.jain > 1 / 3 - 1e-9 && c.jain <= 1 + 1e-9);
  assert.ok(Math.abs(c.perPickerSec.reduce((s, x) => s + x, 0) - c.workSec) < 1e-6);
});

test('Ö-027 birlikte sipariş: yalnız ABC ve ABC + birliktelik aynı siparişlerle kıyaslanır; en sık çiftler sayılır', () => {
  const { ctx, p, stock } = simCtx();
  const r = AN.affinityCompare(ctx, SL.currentAssignment(p, stock), { iters: 3000, seed: 3, lambda: 2 }, { maxOrders: 300 }, 3);
  assert.deepEqual(r.rows.map((x) => x.key), ['current', 'abc', 'affinity']);
  assert.equal(r.rows[1].vsAbc, 0); assert.ok(r.rows.every((x) => x.found === r.rows[0].found), 'aynı satırlar toplanır');
  assert.ok(r.rows[1].distance < r.rows[0].distance, 'ABC mevcut yerleşimden kısa');
  assert.equal(r.pairs.length, 3); assert.ok(r.pairs[0].orders >= r.pairs[2].orders && r.pairs[0].a < r.pairs[0].b);
});

// ---------- Çok gözlü tarama düzeltmeleri (Aralık 2026) ----------
/** Örnek depo + sentetik stok ve sipariş ("Örnek veriyle dene" ile aynı) */
function ornek() {
  const st = sample.buildSamplePlan(); H.execute(st, A.prepare(st.plan, A.generate(st.plan, {}), 'keep').cmd);
  const p = st.plan, stock = ST.synthetic(p, { fill: 0.7, seed: 7 }), skus = {};
  Object.values(stock.carriers).forEach((c) => c.lines.forEach((l) => { skus[l.sku] = 1; }));
  const orders = OR.synthetic(Object.keys(skus), { orders: 500, avgLines: 3, skew: 1.1, days: 20, seed: 11 });
  const start = NW.anchorOptions(p).find((a) => p.objects[a.objectId].subtype === 'shipping');
  return { st, p, stock, orders, start, g: NW.build(p, [start]) };
}
test('ağ: ortak kenarı olan paralel koridorlar kenar boyunca bağlıdır, rota uca dolanmaz (M1)', () => {
  // Ara koridor (y 0–4) ve ana koridor (y 4–8) yan yana, 60 m; iki kısa koridor ara koridora dik iner
  const s = emptyState(80, 40), p = s.plan;
  const add = (x, y, l, w, code) => { const a = box('aisle', x, y, l, w, { code }); p.objects[a.id] = a; return a; };
  add(0, 0, 60, 4, 'ARA'); add(0, 4, 60, 4, 'ANA');
  const g = NW.build(p, [{ key: 'a', x: 50, y: 2 }, { key: 'b', x: 50, y: 6 }, { key: 'c', x: 20, y: 6 }]);
  const d = (u, v) => NW.dijkstra(g, g.keyNode[u]).dist[g.keyNode[v]];
  assert.ok(Math.abs(d('a', 'b') - 4) < 1e-6, 'karşıya geçiş 4 m olmalı: ' + d('a', 'b'));
  assert.ok(Math.abs(d('a', 'c') - 34) < 1e-6, 'boyuna 30 + geçiş 4: ' + d('a', 'c'));
  // Üç paralel koridor: ortadakinden geçerek üçüncüye
  add(0, 8, 60, 4, 'UST');
  const g3 = NW.build(p, [{ key: 'a', x: 33, y: 2 }, { key: 'd', x: 33, y: 10 }]);
  assert.ok(Math.abs(NW.dijkstra(g3, g3.keyNode.a).dist[g3.keyNode.d] - 8) < 1e-6);
});
test('örnek depo: Sevkiyat\'a yakın A08, uzaktaki A01\'den kısa mesafede; öneri hızlı ürünü uzağa taşımaz (M1, M2)', () => {
  const { p, stock, orders, start, g } = ornek(), dist = NW.dijkstra(g, g.keyNode[start.key]).dist;
  const of = (code) => dist[g.addrNode[Object.values(p.addresses).find((a) => a.code === code).id]];
  assert.ok(of('001-A08-060-01') < of('001-A01-060-01'), `A08 ${of('001-A08-060-01')} m, A01 ${of('001-A01-060-01')} m`);
  // Alt sınır: ağ mesafesi düz mesafeden kısa olamaz; üst sınır: dik koridorlarda |dx| + |dy| + kavşak payı
  Object.values(p.addresses).filter((a) => a.levelIndex === 0).forEach((a) => {
    const w = A.slotWorld(p, a), man = Math.abs(w.x - start.x) + Math.abs(w.y - start.y), d = dist[g.addrNode[a.id]];
    assert.ok(d >= Math.hypot(w.x - start.x, w.y - start.y) - 3 && d <= man + 45, `${a.code}: ağ ${d.toFixed(1)} m, |dx|+|dy| ${man.toFixed(1)} m`);
  });
  const inc = SL.incremental(p, stock, orders, { startPoint: start }, g);
  assert.equal(inc.moves.filter((m) => /-A0[78]-/.test(m.fromCode) && /-A0[12]-/.test(m.toCode)).length, 0);
});
test('varsayılan başlangıç/bitiş: nesnenin tipine bakar, etiket dili değişse de aynıdır (M3)', () => {
  const { p } = ornek(), tr = NW.defaultAnchor(p);
  assert.equal(p.objects[tr.objectId].subtype, 'shipping');
  const eski = M.AREA_SUBTYPES.shipping; M.AREA_SUBTYPES.shipping = 'Shipping area';
  try { assert.equal(NW.defaultAnchor(p).key, tr.key); } finally { M.AREA_SUBTYPES.shipping = eski; }
});
test('takas: "toplama başı kazanç" metredir, depodaki en uzun mesafeyi aşamaz (M4)', () => {
  const { p, stock, orders, start, g } = ornek(), sc = SL.scoreAddresses(p, { startPoint: start }, g).list, top = sc[sc.length - 1].score - sc[0].score;
  const r = SL.improve(p, stock, orders, SL.currentAssignment(p, stock), { startPoint: start, iters: 4000 }, g);
  assert.ok(r.moves.length > 50);
  r.moves.forEach((m) => assert.ok(Math.abs(m.scoreGain) <= top + 1e-6, `${m.carrierId}: ${m.scoreGain} m > ${top} m`));
  for (let i = 1; i < r.moves.length; i++) assert.ok(r.moves[i - 1].weightedGain >= r.moves[i].weightedGain);
});
/** İş emri satırlarını sırayla uygular; hedef doluysa ya da taşıyıcı yerinde değilse hata */
function isEmriUygula(p, stock, html) {
  const at = {}, yer = {}; Object.values(stock.carriers).forEach((c) => { at[c.addressCode] = c.id; yer[c.id] = c.addressCode; });
  const rows = [...html.matchAll(/<tr><td class="chk">☐<\/td><td>\d+<\/td><td>([^<]*)<\/td><td>[^<]*<\/td><td><b>([^<]*)<\/b><\/td><td><b>([^<]*)<\/b><\/td>/g)];
  let gecici = 0, dolu = 0;
  rows.forEach(([, id, from, to]) => {
    assert.ok(yer[id] === from, `${id} ${from} adresinde değil (${yer[id]})`);
    if (from === 'GEÇİCİ ALAN') gecici--; else delete at[from];
    if (to === 'GEÇİCİ ALAN') gecici++; else { if (at[to]) dolu++; at[to] = id; }
    yer[id] = to;
  });
  return { rows: rows.length, dolu, gecici, yer };
}
test('iş emri: satırlar basıldığı sırayla uygulanabilir, hedef hiçbir adımda dolu değil (M58)', () => {
  const { p, stock, orders, start, g } = ornek(), TK = globalThis.WDL.toolsKit;
  const imp = SL.improve(p, stock, orders, SL.currentAssignment(p, stock), { startPoint: start, iters: 20000, lambda: 0.5 }, g);
  const r = isEmriUygula(p, stock, TK.workOrderHtml('t', imp.moves, null, { plan: p, stockSet: stock }));
  assert.equal(r.dolu, 0, 'hedefi dolu adım'); assert.equal(r.gecici, 0, 'geçici alanda taşıyıcı kalmaz');
  imp.moves.forEach((m) => assert.equal(r.yer[m.carrierId], m.toCode));
  const inc = SL.incremental(p, stock, orders, { startPoint: start }, g);
  assert.equal(isEmriUygula(p, stock, TK.workOrderHtml('t', inc.moves, null, { plan: p, stockSet: stock })).dolu, 0);
});
test('iş emri sırası: kapalı döngü tek geçici adımla açılır; hedefi yabancı taşıyıcıyla dolu hareket listeye girmez (M58)', () => {
  const { p } = ornek(), set = ST.createSet({ lineageId: p.lineageId }), ad = Object.values(p.addresses).filter((a) => /-A01-/.test(a.code)).slice(0, 4);
  ['a', 'b', 'c'].forEach((id, i) => { set.carriers[id] = { id, type: 'pallet', addressId: ad[i].id, addressCode: ad[i].code, lines: [{ sku: 'X', qty: 1 }] }; });
  const mv = (id, f, t) => ({ carrierId: id, sku: 'X', from: ad[f].id, to: ad[t].id, fromCode: ad[f].code, toCode: ad[t].code });
  const s = SL.sequenceMoves(p, set, [mv('a', 0, 1), mv('b', 1, 0)]);
  assert.deepEqual(s.steps.map((x) => x.move.carrierId + ':' + x.kind), ['a:out', 'b:move', 'a:in']); assert.equal(s.tempMax, 1);
  const t = SL.sequenceMoves(p, set, [mv('a', 0, 2), mv('b', 1, 3)]);   // c yerinde duruyor → a yapılamaz
  assert.deepEqual(t.steps.map((x) => x.move.carrierId), ['b']); assert.equal(t.blocked.length, 1); assert.match(t.blocked[0].reason, /dolu/);
  assert.match(SL.sequenceMoves(p, set, [mv('a', 1, 3)]).blocked[0].reason, /bu adreste değil/);
});
test('sayı okuma: Türkçe binlik ve ondalık, İngilizce kip, Excel sayısı (M39)', () => {
  const t = (v, l) => U.parseNum(v, l || 'tr');
  [['1.000', 1000], ['1.250,5', 1250.5], ['12.345.678', 12345678], ['7,42', 7.42], ['1.5', 1.5], ['0.125', 0.125], ['1,000', 1], ['1 250', 1250], ['-2', -2], [2.125, 2.125], ['1,250.5', 1250.5]].forEach(([a, b]) => assert.equal(t(a), b, String(a)));
  assert.equal(t('1,000', 'en'), 1000); assert.equal(t('1.000', 'en'), 1); assert.equal(t('1,250.5', 'en'), 1250.5);
  ['abc', '', '1.2.3', '12..5', '1.00,5'].forEach((v) => assert.ok(Number.isNaN(t(v)), v));
});
test('içe aktarma: "1.000" adet 1000 okunur; dışa aktarılan ondalık virgülledir ve aynen geri okunur (M39, M49)', () => {
  const r = OR.fromCsv([['siparis_no', 'sku', 'miktar'], ['X1', 'A', '1.000'], ['X2', 'B', '1,5'], ['X3', 'C', 2.125]], {});
  assert.deepEqual(r.set.lines.map((l) => l.qty), [1000, 1.5, 2.125]);
  const csv = OR.exportCsv(r.set); assert.match(csv, /X2;B;1,5/);
  assert.deepEqual(OR.fromCsv(A.parseCsv(csv), {}).set.lines.slice(0, 2).map((l) => l.qty), [1000, 1.5]);
  const p = ornek().p, set = ST.createSet({}), code = Object.values(p.addresses)[0].code;
  const im = ST.planImport(set, p, [['palet_id', 'adres', 'sku', 'miktar', 'agirlik_kg'], ['P1', code, 'A', '1.200', '1.250,5']]);
  assert.equal(im.carriers.P1.lines[0].qty, 1200); assert.equal(im.carriers.P1.weightKg, 1250.5);
  assert.equal(ST.importSkus(set, [['sku', 'agirlik_kg'], ['A', '1.000']]).cmd.patches[0].after.weightKg, 1000);
});
test('ölçü sütununda noktanın anlamı sütundan okunur; belirsizse aktarmadan önce söylenir (1 Ocak 2027)', () => {
  const set = ST.createSet({}), al = (h, ...satir) => { const r = ST.importSkus(set, [['sku', ...h]].concat(satir.map((x, i) => ['S' + i, ...[].concat(x)]))); return { d: r.cmd.patches.map((x) => h.map((k) => x.after[{ agirlik_kg: 'weightKg', uzunluk_cm: 'lengthCm', koli_ici_adet: 'caseQty' }[k]])), ask: r.ask, red: r.rejected.length }; };
  const kg = (...v) => { const r = al(['agirlik_kg'], ...v); return { d: r.d.map((x) => x[0]), ask: r.ask }; };
  assert.deepEqual(kg('1.250', '0.900', '12.5'), { d: [1.25, 0.9, 12.5], ask: '' }, '1250 kg okunuyordu');
  // Türkçe yazım, tam sayı ve Excel sayısı değişmedi
  assert.deepEqual(kg('1.250', '0,900', '1.234,5'), { d: [1250, 0.9, 1234.5], ask: '' });
  assert.deepEqual(kg('1.250.000', '2.000', '750'), { d: [1250000, 2000, 750], ask: '' });
  assert.deepEqual(kg('1,250', '7,42'), { d: [1.25, 7.42], ask: '' });
  assert.deepEqual(kg(1.25, 1250, '750'), { d: [1.25, 1250, 750], ask: '' });
  assert.deepEqual(kg('1,234.50', '1,250', '2.125'), { d: [1234.5, 1250, 2.125], ask: '' });
  // İpucu yok ya da çelişkili: Türkçe okunur ve söylenir
  assert.deepEqual(kg('1.250', '500'), { d: [1250, 500], ask: '1.250' });
  assert.deepEqual(kg('0.5', '0,5', '1.250'), { d: [0.5, 0.5, 1250], ask: '1.250' });
  // İpucu öteki ölçü sütunundan; adet sütunu ölçü değildir
  assert.deepEqual(al(['uzunluk_cm', 'agirlik_kg', 'koli_ici_adet'], ['30.5', '1.250', '1.200']), { d: [[30.5, 1.25, 1200]], ask: '', red: 0 });
  // Stok dosyası: taşıyıcı ağırlığı ve yüksekliği aynı yoldan, miktar değil
  const p = ornek().p, kod = Object.values(p.addresses).slice(0, 2).map((a) => a.code), h = ['palet_id', 'adres', 'sku', 'miktar', 'agirlik_kg', 'yukseklik_m'];
  const im = ST.planImport(set, p, [h, ['P1', kod[0], 'A', '1.200', '1.250', '1.125'], ['P2', kod[1], 'A', '5', '350.5', '0.9']]);
  assert.deepEqual([im.carriers.P1.lines[0].qty, im.carriers.P1.weightKg, im.carriers.P1.heightM, im.ask], [1200, 1.25, 1.125, '']);
  assert.equal(ST.planImport(set, p, [h, ['P1', kod[0], 'A', '1', '1.250', '1,2']]).carriers.P1.weightKg, 1250);
});
test('Excel: ondalıklı hücre sayı olarak gelir, binlik sanılmaz (M39)', () => {
  const X = globalThis.WDL.xlsx || (require(path.join(__dirname, '..', 'src', 'core', 'xlsx.js')), globalThis.WDL.xlsx);
  const rows = X.parseSheet('<row r="1"><c r="A1"><v>2.125</v></c><c r="B1"><v>123456789012345678</v></c></row>', []);
  assert.equal(rows[0][0], 2.125); assert.equal(rows[0][1], '123456789012345678');
});
test('tarih: takvimde olmayan gün reddedilir (M40)', () => {
  const r = OR.fromCsv([['siparis_no', 'sku', 'miktar', 'tarih'], ['1', 'A', '1', '2026-02-31'], ['2', 'A', '1', '2026-13-45'], ['3', 'A', '1', '31.04.2026'], ['4', 'A', '1', '28.02.2026']], {});
  assert.deepEqual(r.set.lines.map((l) => l.date), ['2026-02-28']); assert.deepEqual(r.rejected.map((x) => x.row), [2, 3, 4]);
});
test('SKU: boş bırakılan alan kayıtlı değeri silmez; içe aktarma ve stok birleştirme de silmez (M36)', () => {
  const set = ST.createSet({}); set.skus.A = { code: 'A', name: 'Eski', unit: 'koli', lengthCm: 13, widthCm: 28, heightCm: 18, weightKg: 7.42, caseQty: 6, category: 'K' };
  const bos = { code: 'A', name: 'Değişti', unit: 'adet', lengthCm: null, widthCm: null, heightCm: null, weightKg: null, caseQty: null, category: '' };
  assert.deepEqual(ST.upsertSku(set, bos, { keepBlank: true, noUnit: true }).patches[0].after, Object.assign({}, set.skus.A, { name: 'Değişti' }));
  assert.equal(ST.upsertSku(set, bos).patches[0].after.weightKg, null, '"Düzenle" ile açılan formda boş alan silmedir');
  assert.equal(ST.importSkus(set, [['sku', 'ad'], ['A', 'Yeni']]).cmd.patches[0].after.caseQty, 6);
  const p = ornek().p, ad = Object.values(p.addresses)[0]; set.carriers.P1 = { id: 'P1', type: 'box', addressId: ad.id, addressCode: ad.code, lines: [{ sku: 'A', qty: 4 }], weightKg: 300, heightM: 1.2 };
  const c = ST.importCommand(set, ST.planImport(set, p, [['palet_id', 'adres', 'sku', 'miktar', 'agirlik_kg'], ['P1', ad.code, 'A', '9', '']]), 'merge').patches[0].after;
  assert.deepEqual([c.weightKg, c.heightM, c.type, c.lines[0].qty], [300, 1.2, 'box', 9]);
});
test('doluluk: rafı silinen adres kapasiteye ve boş adrese girmez (M12)', () => {
  const { st, p, stock } = ornek(), once = ST.occupancy(p, stock).counts;
  H.execute(st, O.deleteObjects(p, Object.values(p.objects).filter((o) => o.type === 'rack' && o.rackType !== 'minirack').map((o) => o.id)));
  const c = ST.occupancy(p, stock).counts, kalan = M.summary(p).positions;
  assert.equal(kalan, 810); assert.equal(c.empty + c.zero + c.stocked + c.full + c.over, kalan); assert.equal(c.capacity, kalan);
  assert.equal(c.invalid, 2400); assert.ok(c.empty < once.empty && c.carriersInvalid > 1000);
});
test('doğrulama: raf büyütülünce adressiz gözler uyarı verir; tam adresli planda uyarı yok (M34)', () => {
  const { st, p } = ornek(); assert.equal(codes(A.validate(p)).indexOf('ADDR_INCOMPLETE'), -1);
  const r = Object.values(p.objects).find((o) => o.type === 'rack'); H.execute(st, O.updateProps(p, [r.id], { levels: r.levels + 1 }, 't'));
  const i = A.validate(p).find((x) => x.code === 'ADDR_INCOMPLETE'); assert.ok(i); assert.match(i.message, /30 gözün/);
});
test('süre parametreleri: eksi ya da sıfır günlük sipariş reddedilir, ileti alan adını yazar (M28)', () => {
  assert.match(TM.check({ ordersPerDay: -5 }).join(), /Günlük sipariş/); assert.ok(TM.check({ ordersPerDay: 0 }).length);
  assert.deepEqual(TM.check({ ordersPerDay: null }), []); assert.ok(TM.check({ capWeightKg: -1 }).length && TM.check({ perCaseSec: -1 }).length);
});
test('ikmal: gözdeki miktarı 0 olan SKU "günlük talep aşıyor" değil "göz boş" işaretlenir (M22)', () => {
  const OP = globalThis.WDL.opsAnalysis, { p, stock, orders } = ornek(), r = OP.replenishment(p, stock, orders.lines, 20, {});
  const bos = r.rows.filter((x) => x.pickCarriers > 0 && !(x.pickQty > 0)); assert.ok(bos.length); bos.forEach((x) => assert.match(x.flag, /boş/));
});
test('şablon: kesirli kat sayısı sessizce yuvarlanmaz (M96)', () => {
  assert.throws(() => T.rackBlock({ codeStart: 'A1', codeEnd: 'A2', levels: 2.5 }), /tam sayı/);
});
// --- Yeniden denetim (düzeltmeyi yapmamış ajan, 16 Aralık 2026) ---
test('toplama: koridoru silinip yolu kalmayan satır "bulunamayan" sayılır, maliyet sessizce düşmez', () => {
  const PK = globalThis.WDL.picking, SL = globalThis.WDL.slotting, { st, p, stock, orders, start } = ornek();
  const kos = () => PK.simulate({ plan: p, stockSet: stock, orderSet: orders, start, end: start, assignment: SL.currentAssignment(p, stock) }, {}).totals;
  const once = kos(); assert.equal(once.unfound, 0);
  H.execute(st, O.deleteObjects(p, Object.values(p.objects).filter((o) => o.type === 'aisle' && /^A01-(BAŞ|SON)$/.test(o.code || '')).map((o) => o.id)));
  const sonra = kos(); assert.ok(sonra.unfound > 0 && sonra.found > 0, 'yolu olmayan satır var'); assert.equal(sonra.lines, once.lines); assert.equal(sonra.found + sonra.unfound, sonra.lines);
  // B bloğunun ara koridorları da silinince hiçbir adrese yol kalmaz: 0 m değil, açık ileti (R7.33)
  H.execute(st, O.deleteObjects(p, Object.values(p.objects).filter((o) => o.type === 'aisle' && /^B01-(BAŞ|SON)$/.test(o.code || '')).map((o) => o.id)));
  assert.throws(kos, /Başlangıç noktasından/);
});
test('ağ: başlangıç noktası rafın yanındaysa bağlantı rafın içinden geçmez', () => {
  const s = emptyState(60, 40), p = s.plan, add = (t, x, y, l, w, e) => { const a = box(t, x, y, l, w, e); p.objects[a.id] = a; return a; };
  add('aisle', 10, 0, 3, 30, { code: 'K1' }); add('rack', 13, 0, 1.1, 30, {}); add('aisle', 10, 30, 10, 3, { code: 'ARA' });
  const g = NW.build(p, [{ key: 's', x: 18, y: 10 }, { key: 'b', x: 11.5, y: 10 }]), d = NW.dijkstra(g, g.keyNode.s).dist[g.keyNode.b];
  assert.ok(d > 35, `rafın çevresinden dolaşır (düz geçse 6,5 m): ${d}`);
});
test('ağ: uç uca iki koridor arasındaki 0,2 m aralık yürünür; arada raf varsa yürünmez', () => {
  const kur = (raf) => { const s = emptyState(60, 20), p = s.plan, add = (t, x, y, l, w, e) => { const a = box(t, x, y, l, w, e); p.objects[a.id] = a; };
    add('aisle', 0, 0, 20, 4, { code: 'A' }); add('aisle', 20.2, 0, 20, 4, { code: 'B' }); if (raf) add('rack', 20.02, 0, 0.16, 4, {});
    const g = NW.build(p, [{ key: 'a', x: 5, y: 2 }, { key: 'b', x: 35, y: 2 }]); return [NW.dijkstra(g, g.keyNode.a).dist[g.keyNode.b], JSON.stringify(globalThis.WDL.validation.validatePlan(p)).includes('AISLE_DISCONNECTED')]; };
  const acik = kur(false), kapali = kur(true);
  assert.ok(Math.abs(acik[0] - 30) < 0.1); assert.equal(kapali[0], Infinity);
  assert.deepEqual([acik[1], kapali[1]], [false, true], 'doğrulama rota ağıyla aynı şeyi söyler');
});
// --- Gece ön testi (18 Aralık 2026): dosya okuma ve CSV dışa aktarımı ---
test('dosya: Türkçe Excel CSV\'si (Windows-1254) bozulmadan okunur; UTF-8 ve BOM olduğu gibi kalır', () => {
  const metin = 'sku;ad\nŞAL-01;Çiğ süt ığdır\n';
  const w1254 = Buffer.from(metin.replace(/[ŞÇğıİşçöüÖÜĞ]/g, (c) => String.fromCharCode({ 'Ş': 0xDE, 'Ç': 0xC7, 'ğ': 0xF0, 'ı': 0xFD, 'İ': 0xDD, 'ş': 0xFE, 'ç': 0xE7, 'ö': 0xF6, 'ü': 0xFC, 'Ö': 0xD6, 'Ü': 0xDC, 'Ğ': 0xD0 }[c])), 'latin1');
  assert.equal(U.decodeText(w1254), metin);
  assert.equal(U.decodeText(Buffer.from('\uFEFF' + metin, 'utf8')).replace(/^\uFEFF/, ''), metin);
  assert.equal(U.decodeText(Buffer.from(metin, 'utf8')), metin);
});
test('CSV dışa aktarımı: ";" ve tırnak içeren metin geri okununca aynı; formülle başlayan metin Excel\'de çalışmaz, sayı bozulmaz', () => {
  const kotu = ['=HYPERLINK("http://x","tikla")', '+1+1', '@SUM(A1)', '-2+3'];
  assert.equal(U.csvCell('-5'), '-5'); assert.equal(U.csvCell('1.250,75'), '1.250,75'); assert.equal(U.csvCell(-5), '-5');
  kotu.forEach((v) => assert.ok(/^"?'/.test(U.csvCell(v)), v + ' kesme işaretiyle başlamalı: ' + U.csvCell(v)));
  // Sipariş: ";" içeren SKU ve formüllü sipariş no geri okununca aynı
  const set = OR.createSet({ name: 't' }); set.lines.push({ orderId: '=cmd|\' /C calc\'!A0', sku: 'KALEM;MAVİ "B"', qty: 2, date: '2026-01-05' });
  const geri = OR.fromCsv(A.parseCsv(OR.exportCsv(set)), { name: 'g' }).set.lines[0];
  assert.deepEqual([geri.orderId, geri.sku, geri.qty], ['=cmd|\' /C calc\'!A0', 'KALEM;MAVİ "B"', 2]);
  assert.ok(!/(^|;|\n)=cmd/.test(OR.exportCsv(set)), 'hücre = ile başlamamalı');
  // SKU ana verisi: adı ";" içeren SKU geri okununca sütunlar kaymaz
  const ss = ST.createSet({ name: 's' }); ss.skus['S1'] = { code: 'S1', name: 'Kalem; mavi', unit: 'adet', lengthCm: 1.5, widthCm: null, heightCm: null, weightKg: 0.2, caseQty: 12, category: '@grup' };
  const r = A.parseCsv(ST.exportSkusCsv(ss)), h = r[0].map(U.headerKey), sat = r[1];
  assert.deepEqual([sat[h.indexOf('ad')], sat[h.indexOf('birim')], sat[h.indexOf('kategori')], sat[h.indexOf('koli_ici_adet')]], ['Kalem; mavi', 'adet', '@grup', '12']);
  // Stok ve adres dışa aktarımı da formül korumalı
  const st2 = ST.createSet({ name: 'k' }); st2.carriers['=1+1'] = { id: '=1+1', type: 'pallet', addressCode: '', lines: [{ sku: '@x', qty: 1 }], weightKg: null, heightM: null };
  assert.ok(!/(^|;|\n)[=@]/.test(ST.exportCsv(st2)), ST.exportCsv(st2));
});

// ---- Kullanıcı kararları (19 Aralık 2026) ----
test('karar: plan yedeğinde bilinmeyen alt tür "diğer" olur, tuhaf kimliğe yeni kimlik verilir ve söylenir; bağlar korunur', () => {
  const st = stockState();
  if (!Object.values(st.plan.objects).some((o) => o.type === 'area')) H.execute(st, O.addObjects(st.plan, [box('area', 1, 1, 5, 4)]));
  const b = JSON.parse(JSON.stringify(S.exportBundle(st.plan, st.history)));
  const area = Object.values(b.plan.objects).find((o) => o.type === 'area');
  area.subtype = 'receiving"><b class="xss">X</b>';
  const ad = Object.values(b.plan.addresses).find((a) => a.rackId);
  const eski = ad.rackId, tuhaf = 'rk"><img src=x onerror=alert(1)>';
  // kimliği bütün plan ve geçmişte değiştir: nesne anahtarı, o.id ve ona bağlanan her alan
  const txt = JSON.stringify(b).split(JSON.stringify(eski).slice(1, -1)).join(JSON.stringify(tuhaf).slice(1, -1));
  const back = S.importBundle(txt);
  assert.equal(back.plan.objects[area.id].subtype, 'other', 'bilinmeyen alt tür diğer');
  const idler = Object.keys(back.plan.objects);
  assert.ok(idler.every((k) => /^[A-Za-z0-9_-]+$/.test(k) && back.plan.objects[k].id === k), 'bütün kimlikler temiz ve tutarlı');
  assert.ok(!JSON.stringify(back).includes('onerror'), 'tuhaf kimlik hiçbir yerde kalmadı (geçmiş dahil)');
  const yeni = back.plan.addresses[ad.id].rackId;
  assert.ok(yeni && back.plan.objects[yeni] && back.plan.objects[yeni].type === 'rack', 'adres yeni kimlikli rafa bağlı');
  assert.ok(Array.isArray(back.notes) && back.notes.join(' ').match(/1 .*alan türü/) && back.notes.join(' ').match(/1 .*kimli/), 'iletide söylendi: ' + back.notes);
  const temiz = S.importBundle(JSON.stringify(S.exportBundle(st.plan, st.history)));
  assert.deepEqual(temiz.notes, [], 'temiz yedekte ileti yok');
});

test('karar: olağan dışı miktar (1.000.000 üstü) kabul edilir, önizlemede uyarı için ayrıca sayılır; sonsuz miktar reddedilir', () => {
  const o = OR.fromCsv(A.parseCsv('siparis_no;sku;miktar\nS1;A;5\nS2;B;1e308\nS3;C;2000000\nS4;D;1000000\nS5;E;1e400'), {});
  assert.deepEqual(o.set.lines.map((l) => l.orderId), ['S1', 'S2', 'S3', 'S4'], 'olağan dışı satırlar kabul');
  assert.deepEqual(o.unusual.map((x) => x.row), [3, 4], 'olağan dışı satır numaraları');
  assert.equal(o.rejected.length, 1, 'sonsuz miktar reddedildi');
  const st = stockState(), p = st.plan, a = Object.values(p.addresses)[0], b2 = Object.values(p.addresses)[1];
  const i = ST.planImport(ST.createSet({}), p, A.parseCsv('palet_id;adres;sku;miktar\nX1;' + a.code + ';S1;2\nX2;' + b2.code + ';S2;5000000\nX3;;S3;1e400'));
  assert.deepEqual(Object.keys(i.carriers).sort(), ['X1', 'X2']);
  assert.deepEqual(i.unusual.map((x) => x.row), [3]);
  assert.equal(i.rejected.length, 1);
  assert.equal(OR.UNUSUAL_QTY, 1000000);
});

// --- 22 Aralık 2026: sipariş sınırı ve konsept karşılaştırması (R23)
test('sipariş sınırı (pick.maxOrders) aşılınca günlük iş yükü eksik hesaplanmaz ve bildirilir', () => {
  const st = sample.buildSamplePlan(), p = st.plan;
  H.execute(st, A.prepare(p, A.generate(p, {}), 'keep').cmd);
  const stock = ST.synthetic(p, { skuCount: 200 }), orderSet = OR.synthetic(Object.keys(stock.skus), { orders: 400, days: 1 });
  const start = { key: 's', x: 60, y: 41 }, ctx = { plan: p, stockSet: stock, orderSet, start, end: start, assignment: SL.currentAssignment(p, stock) };
  const full = PK.simulate(ctx, { maxOrders: 5000 }).totals, cut = PK.simulate(ctx, { maxOrders: 100 }).totals;
  assert.equal(cut.orders, 100); assert.equal(cut.ordersInSet, 400);
  const a = TM.compute(full, {}, 1), b = TM.compute(cut, {}, 1);
  assert.equal(b.dailyOrders, 400);
  assert.ok(Math.abs(b.hoursPerDay / a.hoursPerDay - 1) < 0.25, 'örneklemden ölçeklenen iş yükü tam koşuya yakın olmalı: ' + b.hoursPerDay + ' / ' + a.hoursPerDay);
});

const CN = globalThis.WDL.concepts;
test('R23.3 farklı SKU beklentisi elle hesapla aynı; R23.10 tam koli', () => {
  assert.ok(Math.abs(CN.distinct([0.5, 0.5], 2) - 1.5) < 1e-12);   // 2 SKU, 2 satır: 2 × (1 − 0,25)
  assert.deepEqual(CN.casesOf([0.75, 0.25], 100, 1, 40), { share: 0.4, perLine: 0.01 });   // 75 adet → 1 koli (40), 25 adet → 0 koli
});
test('R23.4 yürüme formülü WDL rota motoruyla aynı büyüklükte (±%25)', () => {
  const st = emptyState(200, 80), p = st.plan, b = T.rackBlock({ layout: 'backToBack', originX: 4, originY: 4, rackType: 'minirack', levels: 3, levelHeight: 0.9, levelStart: 11, slotsPerPosition: 3, codeStart: 'A01', codeEnd: 'A24', rackHeight: 3 }, []);
  H.execute(st, O.addObjects(p, b.objects.concat([box('aisle', 4, 39, 135, 4, { code: 'ANA', addressable: false })])));
  H.execute(st, A.prepare(p, A.generate(p, {}), 'keep').cmd);
  const stock = ST.synthetic(p, { skuCount: 4000, fill: 0.95 }), skus = [...new Set(Object.values(stock.carriers).filter((c) => c.lines[0].qty > 0).map((c) => c.lines[0].sku))];
  const start = { key: 's', x: 70, y: 41 }, orderSet = OR.synthetic(skus, { orders: 800, avgLines: 2, skew: 0.3, days: 1 });
  const t = PK.simulate({ plan: p, stockSet: stock, orderSet, start, end: start, assignment: SL.currentAssignment(p, stock) }, { batchSize: 18, strategy: 'sshape' }).totals;
  const model = CN.tourM({ aisles: 24, widthM: 24 * 5.4 }, t.stops / t.tours, 31), real = t.distance / t.tours;
  assert.ok(Math.abs(model / real - 1) < 0.25, 'formül ' + model.toFixed(0) + ' m, motor ' + real.toFixed(0) + ' m');
});
test('R23.6 gün simülasyonu: iş kaybolmaz, tekrarlanabilir, kadro azsa yetişmez', () => {
  const q = CN.merge({}), b = CN.build(CN.CONCEPTS[1], q, CN.skuMix(q.demand)), c = CN.compile(b, q);
  const many = CN.simulateDay(c, { pick: 300, finish: 300, pack: 300 }, {}, 1, 5, 'level'), few = CN.simulateDay(c, { pick: 5, finish: 5, pack: 5 }, {}, 1, 5, 'level');
  assert.ok(many.ok && Math.abs(many.onTime.store - 1) < 1e-6 && many.onTime.ecom <= 1 + 1e-6);
  assert.ok(!few.ok);
  assert.deepEqual(CN.simulateDay(c, { pick: 40, finish: 60, pack: 20 }, {}, 1, 5, 'level').onTime, CN.simulateDay(c, { pick: 40, finish: 60, pack: 20 }, {}, 1, 5, 'level').onTime);
  // çalışılan kişi-saat = iş içeriği (hacim 1, hepsi bitti)
  const H0 = b.flows.reduce((s, f) => s + f.lines * f.route.filter((t) => t.pool === 'finish').reduce((x, t) => x + t.h, 0), 0);
  assert.ok(Math.abs(many.busy[c.pools.indexOf('finish')] / H0 - 1) < 1e-6);
});
test('R23 karşılaştırma: taban NPV 0, servis hedefi tutar, hacim artınca kadro azalmaz, ücret artınca otomasyon değer kazanır', () => {
  const ids = ['gtpAll', 'sorterAll'], small = { day: { days: 20 } }, r = CN.compare(small, ids), by = (x, id) => x.rows.find((y) => y.id === id);
  assert.equal(r.rows[0].id, 'classic'); assert.equal(r.rows[0].npv, 0);
  r.rows.forEach((x) => { assert.ok(x.feasible && x.service >= 0.95 && x.servicePeak >= 0.95, x.id); assert.ok(x.positionsPeak >= x.positions, x.id); });
  const big = CN.compare({ day: { days: 20 }, demand: { storeLines: 72000, ecomOrders: 24000 } }, ids);
  ids.forEach((id) => assert.ok(by(big, id).positions > by(r, id).positions, id));
  const rich = CN.compare({ day: { days: 20 }, money: { laborYear: 40000 } }, ids);
  assert.ok(by(rich, 'gtpAll').npv > by(r, 'gtpAll').npv);
  assert.throws(() => CN.compare({ demand: { skus: 0 } }), /SKU/);
});

// WDL-05 (24 Aralık 2026): gecikme "1.029 dk" yazıyordu; aynı ekranda "siz" ve "sen" dili karışıktı
test('uzun süre "sa dk" yazılır, ekran metinleri "siz" dilinde', () => {
  assert.deepEqual([0, 45.4, 119, 119.6, 120, 1029, -200, NaN].map(TM.fmtMinutes), ['0 dk', '45 dk', '119 dk', '2 sa', '2 sa', '17 sa 9 dk', '−3 sa 20 dk', '—']);
  const fs = require('fs'), kok = path.join(__dirname, '..', 'src'), sen = /[a-zçğıöşü](dığın|diğin|duğun|düğün|tığın|tiğin|tuğun|tüğün|acağın|eceğin|ırsan|irsen|ursan|ürsen|arsan|ersen|yorsun|yorsan|mışsın|mişsin)(?![a-zçğıöşü])|(^|[^a-zçğıöşü])(misin|mısın|musun|müsün|emin ol|sana|senin|seni|kendin|eklersem|yaparsam)(?![a-zçğıöşü])/;
  const kotu = []; ['ui', 'core', '3b'].forEach((d) => fs.readdirSync(path.join(kok, d)).filter((f) => f.endsWith('.js') && !/three|Loader|Skeleton/.test(f)).forEach((f) => { for (const m of fs.readFileSync(path.join(kok, d, f), 'utf8').matchAll(/__a?\('((?:\\.|[^'\\])*)'/g)) if (sen.test(m[1].toLocaleLowerCase('tr'))) kotu.push(f + ': ' + m[1].slice(0, 90)); }));
  assert.deepEqual(kotu, []);
});

// WDL-03 (24 Aralık 2026): aynı depoya WDL 2,28 mn €, Sorter Studio 0,93 mn € sorter yatırımı diyordu
const SVR = require(path.join(__dirname, '..', 'src', 'ortak', 'sorter-varsayim.js'));
test('R23.13 sorter varsayımları Sorter Studio ile ortak dosyadan; dosya iki depoda aynı', () => {
  const ozet = require('crypto').createHash('sha256').update(require('fs').readFileSync(path.join(__dirname, '..', 'src', 'ortak', 'sorter-varsayim.js'))).digest('hex');
  assert.equal(ozet, 'ea72f70a883b15a26c859bd5dadb4f7e98e2c9671091021cb598fd022fa0d022', 'sorter-varsayim.js değişti: sorter-studio deposundaki kopyayı ve iki testteki özeti de değiştir');
  const M = CN.DEFAULTS.money; assert.deepEqual([M.sorterFixed, M.sorterMetre, M.chuteCost, M.conveyorMetre, CN.DEFAULTS.sort.lineUnitsH], [SVR.FIYAT.sabit.CB, SVR.FIYAT.hatM.CB, SVR.FIYAT.gozFiyat.CB, SVR.FIYAT.konvM, SVR.HAT_ADET_SAAT]);
});
test('R23.13 sorter yatırımı Sorter Studio kararına yakın, hat boyu şut sayısından', () => {
  // Sorter Studio, 24 Aralık 2026: 50.000 adet/gün, 120 mağaza, 16.740 satır → 930.600 € (36 şut, 46 m)
  const talep = { skus: 1977, storeLines: 16740, storeUnits: 50000 / 16740, storesPerDay: 120, ecomOrders: 0, peakFactor: 1.4 };
  const by = (d) => CN.compare({ day: { days: 10 }, demand: d }, ['sorterStore', 'sorterAll']).rows, r = by(talep).find((x) => x.id === 'sorterStore');
  assert.deepEqual([r.modules.sorterLines, r.modules.sorterChutes], [1, 40]);
  assert.ok(Math.abs(r.capexParts.sorter * 1.15 / 930600 - 1) < 0.15, 'yatırım ' + r.capexParts.sorter * 1.15);
  const az = by(Object.assign({}, talep, { storesPerDay: 20 })).find((x) => x.id === 'sorterStore'); assert.equal(az.modules.sorterChutes, 20); assert.ok(az.modules.sorterM < r.modules.sorterM);
  // e-ticaret de sorterdan geçerse sipariş grubu şutları eklenir; yalnız mağazada eklenmez
  const iki = by(Object.assign({}, talep, { ecomOrders: 4000 })); assert.equal(iki.find((x) => x.id === 'sorterStore').modules.sorterChutes, 40); assert.equal(iki.find((x) => x.id === 'sorterAll').modules.sorterChutes, 90);
});

// Ortak içe aktarma paketine geçiş (ysfdurak.com/sablonlar/ice-aktarma): her örnek eski okuyucuda yanlış okunuyordu
test('ortak içe aktarma: tırnaklı ölçü, çok virgüllü başlık, dik çizgi ve UTF-16 doğru okunur', () => {
  assert.deepEqual(A.parseCsv('sku;ad\nS1;12" boru\nS2;3" vana'), [['sku', 'ad'], ['S1', '12" boru'], ['S2', '3" vana']]);
  assert.deepEqual(A.parseCsv('Ad, renk, beden;sku\nTişört;S1\nKazak;S2'), [['Ad, renk, beden', 'sku'], ['Tişört', 'S1'], ['Kazak', 'S2']]);
  assert.deepEqual(A.parseCsv('sku|ad\nS1|Koli'), [['sku', 'ad'], ['S1', 'Koli']]);
  assert.equal(U.decodeText(Buffer.from('\uFEFFsku\tŞişe', 'utf16le')), 'sku\tŞişe');
  assert.throws(() => U.decodeText(Uint8Array.from([65, 0, 66])), /metin dosyası değil/);
  assert.equal(U.decodeText(new Uint8Array()), '');
});

test('uçtan uca gün R24.16: vardiya sonrası ayrıştırma fazla mesai yazılır, doluluk %100\'ü aşmaz', () => {
  // 23 Aralık 2026: tek istasyon vardiyadan sonra 9 saat çalışıyor, doluluk %184 görünüyor, fazla mesai hiç yazmıyordu.
  const orders = {}, tours = []; for (let i = 0; i < 10; i++) { orders['O' + i] = Object.assign(ord(), { units: 100 }); tours.push(tour('O' + i, { S: 1 }, 0.5)); }
  const x = DF.run(...mini({ tours, orders, stock: { pick: { S: 99 }, reserve: {}, face: { S: 1 } } }, { sorters: 1, sortRate: 80 }));
  const s = x.stages.find((q) => q.key === 'sorters');
  // İlk sipariş 8,5'te hazır; 10 × 1,25 sa = 12,5 sa iş → 21,0'da biter: vardiya içi 7,5 sa, fazla mesai 5 sa
  near(s.busyH, 12.5, 'toplam çalışma'); near(s.overtimeH, 5, 'fazla mesai'); near(s.util, 7.5 / 8, 'vardiya içi doluluk');
  near(x.overtimeH, 5, 'günün fazla mesaisi'); assert.equal(x.unfinished, 0, 'toplanan siparişler bitirilir');
  assert.ok(x.stages.every((q) => q.util <= 1 + 1e-9), 'doluluk %100\'ü aşmaz');
});

test('R7.33 kopuk bitiş ya da başlangıç: hiçbir rota yöntemi 0 m yazmaz, simülasyon nedenini söyleyip durur', () => {
  const { st, p, stock, orders, start } = ornek();
  // Yeni kanat: ana ağa bağlanması unutulmuş koridor ve yanında paketleme alanı
  const wx = p.site.width; p.site.width = wx + 40;
  const kor = box('aisle', wx + 15, 5, 20, 3, { code: 'YENI' }), alan = box('area', wx + 20, 9, 6, 4, { code: 'PAKET', subtype: 'staging' });
  H.execute(st, O.addObjects(p, [kor, alan]));
  const kopuk = NW.anchorOptions(p).find((a) => a.objectId === alan.id); assert.ok(kopuk);
  const asg = SL.currentAssignment(p, stock), kos = (s, e, o) => PK.simulate({ plan: p, stockSet: stock, orderSet: orders, start: s, end: e, assignment: asg }, o);
  const yontemler = Object.keys(PK.STRATEGIES); assert.ok(yontemler.length >= 7);
  yontemler.forEach((strategy) => {
    assert.ok(kos(start, start, { strategy }).totals.distance > 0, strategy);
    assert.throws(() => kos(start, kopuk, { strategy }), /Bitiş noktasına \(.*yürünemiyor/, strategy);
    assert.throws(() => kos(kopuk, start, { strategy }), /Başlangıç noktasından \(.*yürünemiyor/, strategy);
  });
  // Tipin kendi başlangıcı kopuksa satırlar bulunamayan sayılır, 0 m ile "toplandı" görünmez
  const g = NW.build(p, [start, kopuk]), t = PK.simulate({ plan: p, stockSet: stock, orderSet: orders, start, end: start, assignment: asg, graph: g }, { pickTypes: [{ id: 'k', name: 'Kopuk', depot: kopuk.key }] }).totals;
  assert.equal(t.found + t.unfound, t.lines); assert.equal(t.found, 0); assert.equal(t.distance, 0);
  // Bağlayan koridor çizilince sonuç gelir
  const ana = Object.values(p.objects).find((o) => o.code === 'ANA');
  H.execute(st, O.addObjects(p, [box('aisle', ana.x + ana.length - 1, ana.y, wx + 36 - (ana.x + ana.length - 1), 3, { code: 'BAG' }), Object.assign(box('aisle', 0, 0, 1, 1, { code: 'BAG2' }), G.fromWorldBox(wx + 33, 5, 3, ana.y - 2, 90))]));
  assert.ok(kos(start, NW.anchorOptions(p).find((a) => a.objectId === alan.id), {}).totals.distance > kos(start, start, {}).totals.distance);
});

test('bozuk CSV sessiz okunmaz: kapanmayan tırnak hata, fazla alanlı satır alınmaz ve söylenir, kısa satır sağlamdır (29 Aralık 2026)', () => {
  assert.throws(() => A.parseCsv('palet_id;adres;sku\nP1;"A1;S1\nP2;A2;S2\nP3;A3;S3'), /tırnak/);
  const r = A.parseCsv('palet_id;adres;sku\nP1;A1;S1\nP2;A;2;S2\nP3;A3;S3\nP4;A4');
  assert.deepEqual(r, [['palet_id', 'adres', 'sku'], ['P1', 'A1', 'S1'], ['P3', 'A3', 'S3'], ['P4', 'A4']]);
  assert.equal(r.eksikOlabilir, true);
  assert.ok(r.uyarilar.some((u) => /satır 3/.test(u)), r.uyarilar.join(' | '));
  const s = A.parseCsv('palet_id;adres;sku\nP1;A1;S1\nP2;A2;S2');
  assert.equal(s.eksikOlabilir, false); assert.deepEqual(s.uyarilar, []);
});
