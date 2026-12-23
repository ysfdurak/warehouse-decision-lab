/*
 * WDL — Sentetik örnek depo planı
 * Gerçek şirket verisi İÇERMEZ. Ölçüler yalnızca deneme amaçlıdır.
 *
 * 80 m × 50 m, iç yükseklik 10 m
 *  - Blok A: sırt sırta palet rafı, A01–A08, dikey, ara koridorlu (göz başı 3 palet pozisyonu)
 *  - Blok B: tekli minirack, B01–B03 (palet alanı başına 3 adres, 3 kat: 11/12/13); ilk rafı Blok A'nın son rafıyla sırt sırta (farklı koridorlardan erişim)
 *  - Ana koridor (ANA), mal kabul ve sevkiyat alanları, kapılar, kolonlar, şarj istasyonu engeli
 */
(function (WDL) {
  'use strict';
  var M = WDL.model, T = WDL.templates, O = WDL.ops, H = WDL.history;

  function box(type, x, y, length, width, props) {
    var o = M.createObject(type, props);
    o.x = x; o.y = y; o.length = length; o.width = width;
    return o;
  }

  function buildSamplePlan() {
    var plan = M.createPlan({ name: __('Örnek Depo (sentetik)'), width: 80, depth: 50, height: 10 });
    var state = { plan: plan, history: H.createHistory() };

    var shell = [
      box('wall', 0, 0, 80, 0.3, { name: __('Kuzey duvar') }),
      box('wall', 0, 49.7, 80, 0.3, { name: __('Güney duvar') }),
      box('wall', 0, 0, 0.3, 50, { name: __('Batı duvar') }),
      box('wall', 79.7, 0, 0.3, 50, { name: __('Doğu duvar') }),
      box('door', 10, 49.6, 4, 0.4, { name: __('Mal kabul kapısı 1') }),
      box('door', 18, 49.6, 4, 0.4, { name: __('Mal kabul kapısı 2') }),
      box('door', 58, 49.6, 4, 0.4, { name: __('Sevkiyat kapısı 1') }),
      box('door', 66, 49.6, 4, 0.4, { name: __('Sevkiyat kapısı 2') }),
      box('column', 0.3, 12, 0.6, 0.6, { name: 'K1' }),
      box('column', 0.3, 24, 0.6, 0.6, { name: 'K2' }),
      box('column', 0.3, 36, 0.6, 0.6, { name: 'K3' }),
      box('column', 79.1, 12, 0.6, 0.6, { name: 'K4' }),
      box('column', 79.1, 24, 0.6, 0.6, { name: 'K5' }),
      box('column', 79.1, 36, 0.6, 0.6, { name: 'K6' })
    ];
    H.execute(state, O.addObjects(plan, shell, null, __('Bina kabuğu: duvar, kapı, kolon')));

    function codes() { return Object.values(plan.objects).filter(function (o) { return o.type === 'aisle'; }).map(function (o) { return o.code; }); }

    var a = T.rackBlock({ layout: 'backToBack', orientation: 'vertical', originX: 4, originY: 4, rackLength: 27, rackDepth: 1.1, rackHeight: 6,
      bayCount: 10, levels: 5, levelHeight: 1.2, aisleWidth: 3.2, flueGap: 0.2, positionsPerBay: 3, codeStart: 'A01', codeEnd: 'A08', crossAisles: true, crossAisleWidth: 4 }, codes());
    H.execute(state, O.addObjects(plan, a.objects, a.group, __('Şablon: {0}', [a.group.name])));

    // Blok B minirack: palet alanı başına 3 bölme (adres), 3 kat (raf katı kodları 11, 12, 13)
    var b = T.rackBlock({ layout: 'single', orientation: 'vertical', originX: 48.8, originY: 4, rackLength: 27, rackDepth: 1.1, rackHeight: 3,
      bayCount: 10, levels: 3, levelHeight: 0.9, rackType: 'minirack', positionsPerBay: 3, slotsPerPosition: 3, levelStart: 11,
      aisleWidth: 3.2, codeStart: 'B01', codeEnd: 'B03', crossAisles: true, crossAisleWidth: 4 }, codes());
    H.execute(state, O.addObjects(plan, b.objects, b.group, __('Şablon: {0}', [b.group.name])));

    var ops = [
      box('aisle', 4, 39, 72, 4, { code: __('ANA'), name: __('Ana yürüyüş/forklift koridoru'), entry: 'both', addressable: false }),
      box('area', 4, 43.5, 26, 6, { subtype: 'receiving', name: __('Mal kabul') }),
      box('area', 50, 43.5, 26, 6, { subtype: 'shipping', name: __('Sevkiyat') }),
      box('area', 66, 4, 10, 16, { subtype: 'staging', name: __('Ara stok') }),
      box('obstacle', 66, 25, 4, 3, { name: __('Şarj istasyonu') })
    ];
    H.execute(state, O.addObjects(plan, ops, null, __('Operasyon alanları ve ana koridor')));
    // Örnek plan "temiz" bir başlangıç olarak sunulur; adımlar yine de geçmişte görünür.
    return state;
  }

  WDL.sample = { buildSamplePlan: buildSamplePlan };
})(globalThis.WDL = globalThis.WDL || {});
