/*
 * WDL — Şablonla toplu oluşturma
 *
 * Saf fonksiyonlar: parametre alır, oluşturulacak nesne listesini döndürür.
 * Hiçbir şeyi plana yazmaz; önizleme ve onay arayüz katmanındadır.
 *
 * Yerleşim tipleri ("istifleme" ekseni boyunca sıralama, R=raf, K=koridor, |=sırt boşluğu):
 *   single     : R K R K R K ...            her koridorun tek tarafında raf
 *   facing     : (R K R) ara (R K R) ...    karşılıklı raflar, bloklar arası serbest boşluk
 *   backToBack : R K R|R K R|R K R          sırt sırta raflar; iki raf farklı koridorlardan erişilir
 *
 * orientation: 'horizontal' → raflar X boyunca uzanır, Y boyunca istiflenir (dönüş 0°)
 *              'vertical'   → raflar Y boyunca uzanır, X boyunca istiflenir (dönüş 90°)
 */
(function (WDL) {
  'use strict';
  var U = WDL.util, G = WDL.geometry, M = WDL.model;

  var LIMIT_OBJECTS = 3000;

  var DEFAULTS = {
    layout: 'backToBack', orientation: 'vertical',
    originX: 2, originY: 2,
    rackLength: 27, rackDepth: 1.1, rackHeight: 6,
    bayCount: 10, levels: 4, levelHeight: 1.5,
    rackType: 'pallet', positionsPerBay: 3, slotsPerPosition: 1, levelStart: 1,
    aisleWidth: 3.2, flueGap: 0.2, unitGap: 1,
    codeStart: 'A01', codeEnd: 'A04',
    crossAisles: true, crossAisleWidth: 4,
    group: true
  };

  function num(v, name, min) {
    var n = Number(v);
    if (!isFinite(n)) throw new Error(__('{0} sayı olmalı.', [name]));
    if (min !== undefined && n < min) throw new Error(__('{0} en az {1} olmalı.', [name, min]));
    return n;
  }

  /** Tam sayı alanı: 2,5 kat sessizce 3'e yuvarlanmaz */
  function tam(v, ad, min) { var n = num(v, ad, min); if (n !== Math.round(n)) throw new Error(__('{0} tam sayı olmalı.', [ad])); return n; }
  function normalize(p) {
    var q = {};
    Object.keys(DEFAULTS).forEach(function (k) { q[k] = p && p[k] !== undefined && p[k] !== '' ? p[k] : DEFAULTS[k]; });
    q.originX = num(q.originX, __('Başlangıç X'));
    q.originY = num(q.originY, __('Başlangıç Y'));
    q.rackLength = num(q.rackLength, __('Raf uzunluğu'), 0.1);
    q.rackDepth = num(q.rackDepth, __('Raf derinliği'), 0.1);
    q.rackHeight = num(q.rackHeight, __('Raf yüksekliği'), 0.1);
    q.bayCount = tam(q.bayCount, __('Göz sayısı'), 1);
    q.levels = tam(q.levels, __('Kat sayısı'), 1);
    q.levelHeight = num(q.levelHeight, __('Kat yüksekliği'), 0.1);
    if (!M.RACK_TYPES[q.rackType]) throw new Error(__('Geçersiz raf tipi.'));
    q.positionsPerBay = tam(q.positionsPerBay, __('Gözdeki palet pozisyonu'), 1);
    q.slotsPerPosition = tam(q.slotsPerPosition, __('Palet alanı başına bölme'), 1);
    q.levelStart = tam(q.levelStart, __('İlk raf katı kodu'), 0);
    q.aisleWidth = num(q.aisleWidth, __('Koridor genişliği'), 0.1);
    q.flueGap = num(q.flueGap, __('Sırt boşluğu'), 0);
    q.unitGap = num(q.unitGap, __('Blok arası boşluk'), 0);
    q.crossAisleWidth = num(q.crossAisleWidth, __('Ara koridor genişliği'), 0.1);
    q.crossAisles = q.crossAisles === true || q.crossAisles === 'true' || q.crossAisles === 'on';
    q.group = q.group === true || q.group === 'true' || q.group === 'on';
    if (['single', 'facing', 'backToBack'].indexOf(q.layout) < 0) throw new Error(__('Geçersiz yerleşim tipi.'));
    if (['horizontal', 'vertical'].indexOf(q.orientation) < 0) throw new Error(__('Geçersiz yön.'));
    return q;
  }

  /** İstifleme ekseni boyunca dilim dizisi. */
  function sequence(q, n) {
    var seq = [];
    function rack(aisleIdx) { seq.push({ kind: 'rack', size: q.rackDepth, aisle: aisleIdx }); }
    function aisle(i) { seq.push({ kind: 'aisle', size: q.aisleWidth, aisle: i }); }
    function gap(s) { if (s > 0) seq.push({ kind: 'gap', size: s }); }
    for (var i = 0; i < n; i++) {
      if (q.layout === 'single') { rack(i); aisle(i); }
      else if (q.layout === 'facing') { rack(i); aisle(i); rack(i); if (i < n - 1) gap(q.unitGap); }
      else { // backToBack
        if (i === 0) rack(i);
        aisle(i); rack(i);
        if (i < n - 1) { gap(q.flueGap); rack(i + 1); }
      }
    }
    return seq;
  }

  /**
   * Raf bloğu üretir.
   * existingCodes: plandaki mevcut koridor kodları (tekrar engellemek için)
   * Dönüş: { objects[], group, summary, params }
   */
  function rackBlock(params, existingCodes) {
    var q = normalize(params);
    var codes = U.codeRange(q.codeStart, q.codeEnd, 200);
    var taken = {}; (existingCodes || []).forEach(function (c) { taken[String(c).toUpperCase()] = true; });
    var dup = codes.filter(function (c) { return taken[c.toUpperCase()]; });
    if (dup.length) throw new Error(__('Bu koridor kodları planda zaten var: {0}{1}', [dup.slice(0, 5).join(', '), dup.length > 5 ? '…' : '']));

    var vertical = q.orientation === 'vertical';
    var rotation = vertical ? 90 : 0;
    var seq = sequence(q, codes.length);
    var cw = q.crossAisles ? q.crossAisleWidth : 0;
    var along0 = 0;       // uzunluk ekseni başlangıcı (blok içinde)
    var stackTotal = seq.reduce(function (s, it) { return s + it.size; }, 0);
    var groupId = q.group ? U.newId('grp') : null;

    // blok-yerel (along, stack) kutusunu dünya kutusuna çevir
    function worldBox(a0, aLen, s0, sLen) {
      return vertical
        ? { x: q.originX + s0, y: q.originY + a0, w: sLen, h: aLen }
        : { x: q.originX + a0, y: q.originY + s0, w: aLen, h: sLen };
    }
    function place(type, box, rot, props) {
      var geo = G.fromWorldBox(box.x, box.y, box.w, box.h, rot);
      var o = M.createObject(type, props);
      o.x = U.round(geo.x, 4); o.y = U.round(geo.y, 4);
      o.length = U.round(geo.length, 4); o.width = U.round(geo.width, 4); o.rotation = geo.rotation;
      o.groupId = groupId;
      return o;
    }

    var objects = [], aisleObjs = [], racks = [];
    var s = 0;
    seq.forEach(function (it) {
      if (it.kind === 'aisle') {
        var a = place('aisle', worldBox(along0 + cw, q.rackLength, s, it.size), rotation, { code: codes[it.aisle], height: 0 });
        aisleObjs[it.aisle] = a; objects.push(a);
      } else if (it.kind === 'rack') {
        var r = place('rack', worldBox(along0 + cw, q.rackLength, s, it.size), rotation, {
          height: q.rackHeight, levels: q.levels, levelHeight: q.levelHeight, bayCount: q.bayCount,
          rackType: q.rackType, positionsPerBay: q.positionsPerBay, slotsPerPosition: q.slotsPerPosition, levelStart: q.levelStart
        });
        r._aisleIdx = it.aisle; racks.push(r); objects.push(r);
      }
      s += it.size;
    });

    // Raf erişim yüzlerini geometriye göre bağla
    racks.forEach(function (r) {
      var a = aisleObjs[r._aisleIdx];
      delete r._aisleIdx;
      if (!a) return;
      var side = G.sideToward(r, G.center(a));
      r.faces[side].aisleId = a.id;
    });
    // Raf adları: "A1 sol/sağ" gibi okunur ad
    racks.forEach(function (r) {
      ['A', 'B'].forEach(function (side) {
        var aid = r.faces[side].aisleId;
        if (aid) {
          var a = aisleObjs.filter(function (x) { return x.id === aid; })[0];
          r.name = __('{0} raf ({1})', [a.code, side === 'A' ? __('A yüzü') : __('B yüzü')]);
        }
      });
    });

    if (q.crossAisles) {
      // Ara koridor kodu ekleri arayüz diliyle üretilir (kod veridir; sonradan çevrilmez). Çekirdek DOM'suz da çalışır (Node, MCP).
      var en = typeof window !== 'undefined' && window.DIL === 'en';
      var c1 = q.codeStart + (en ? '-START' : '-BAŞ'), c2 = q.codeStart + (en ? '-END' : '-SON');
      [c1, c2].forEach(function (c) { if (taken[c.toUpperCase()]) throw new Error(__('Ara koridor kodu zaten var: {0}', [c])); });
      objects.push(place('aisle', worldBox(along0, cw, 0, stackTotal), vertical ? 0 : 90, { code: c1, name: __('Ara koridor (baş)'), addressable: false }));
      objects.push(place('aisle', worldBox(along0 + cw + q.rackLength, cw, 0, stackTotal), vertical ? 0 : 90, { code: c2, name: __('Ara koridor (son)'), addressable: false }));
    }

    if (objects.length > LIMIT_OBJECTS) throw new Error(__('Tek işlemde en fazla {0} nesne oluşturulabilir.', [LIMIT_OBJECTS]));

    var layoutName = { single: __('Tekli'), facing: __('Karşılıklı'), backToBack: __('Sırt sırta') }[q.layout];
    var group = groupId ? {
      id: groupId, kind: 'rackBlock',
      name: __('{0} blok {1}–{2}', [layoutName, codes[0], codes[codes.length - 1]]),
      params: q, createdAt: new Date().toISOString()
    } : null;

    var bays = racks.length * q.bayCount;
    return {
      objects: objects, group: group, params: q,
      summary: {
        racks: racks.length, aisles: codes.length, crossAisles: q.crossAisles ? 2 : 0,
        bays: bays, positions: bays * q.levels * q.positionsPerBay * q.slotsPerPosition,
        extent: G.unionBox(objects)
      }
    };
  }

  /** Yalnızca koridor dizisi üretir (A1–A10 → 10 koridor). */
  function aisleSeries(params, existingCodes) {
    var p = params || {};
    var codes = U.codeRange(p.codeStart, p.codeEnd, 300);
    var taken = {}; (existingCodes || []).forEach(function (c) { taken[String(c).toUpperCase()] = true; });
    var dup = codes.filter(function (c) { return taken[c.toUpperCase()]; });
    if (dup.length) throw new Error(__('Bu koridor kodları planda zaten var: {0}', [dup.slice(0, 5).join(', ')]));
    var ox = num(p.originX, __('Başlangıç X')), oy = num(p.originY, __('Başlangıç Y'));
    var len = num(p.length, __('Koridor uzunluğu'), 0.1), w = num(p.width, __('Koridor genişliği'), 0.1);
    var pitch = num(p.pitch, __('Koridorlar arası mesafe (eksen)'), 0.1);
    if (pitch < w) throw new Error(__('Eksenler arası mesafe koridor genişliğinden küçük olamaz (koridorlar üst üste biner).'));
    var vertical = p.orientation !== 'horizontal';
    var objects = codes.map(function (code, i) {
      var box = vertical ? { x: ox + i * pitch, y: oy, w: w, h: len } : { x: ox, y: oy + i * pitch, w: len, h: w };
      var geo = G.fromWorldBox(box.x, box.y, box.w, box.h, vertical ? 90 : 0);
      var o = M.createObject('aisle', { code: code });
      o.x = U.round(geo.x, 4); o.y = U.round(geo.y, 4); o.length = geo.length; o.width = geo.width; o.rotation = geo.rotation;
      return o;
    });
    return { objects: objects, summary: { aisles: objects.length, extent: G.unionBox(objects) } };
  }

  WDL.templates = { DEFAULTS: DEFAULTS, rackBlock: rackBlock, aisleSeries: aisleSeries, normalize: normalize };
})(globalThis.WDL = globalThis.WDL || {});
