/*
 * WDL — Toplama yolu (R7.14–R7.16)
 *
 * Toplama yolu, toplayıcının depoda izlediği sabit sıradır: koridorlar sırayla ve her biri bir yönde
 * yürünür. Her adrese bir "yol sırası" verilir: (koridorun yoldaki sırası, koridor boyunca konum, kat, bölme).
 *
 * Yazım (metin): "A01>, A02<, A03>"  — '>' koridorun başlangıç ucundan (●) bitişine, '<' tersine.
 *   Yön işareti yoksa '>' kabul edilir. Aralık ve joker de kullanılabilir: "A01..A08" (yön verilen işaretle).
 *
 * Kurallar:
 *  R7.14 SKU birden çok adreste (ör. minirack ve palet zemini) ise, toplama yolunda ÖNCE gelen adresten
 *        toplanır (tek lokasyon). Yolda olmayan adresler yalnız yolda adres yoksa kullanılır ve raporlanır.
 *  R7.15 Aynı koridor boyunca iki yüz birlikte toplanır (iki yüz konuma göre karışık sıralanır).
 *  R7.16 Yol sırası rota yöntemi olarak da seçilebilir ("toplama yolu sırası"): duraklar yol sırasıyla
 *        ziyaret edilir, aralar koridor ağında en kısa yoldur.
 */
(function (WDL) {
  'use strict';
  var G = WDL.geometry;

  function natural(a, b) { return String(a).localeCompare(String(b), 'tr', { numeric: true }); }

  /** Metni koridor adımlarına çevir. Dönüş: { steps:[{aisleId, code, dir}], unknown:[], duplicates:[] } */
  function parse(plan, text) {
    var steps = [], unknown = [], dups = [], seen = {};
    String(text || '').split(/[,;\n]+/).map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (tok) {
      var dir = 1, t = tok;
      if (/[<>]$/.test(t)) { dir = t.slice(-1) === '<' ? -1 : 1; t = t.slice(0, -1).trim(); }
      var r = WDL.addressing.aislesFromText(plan, t);
      if (!r.ids.length) { unknown.push(tok); return; }
      r.ids.map(function (id) { return plan.objects[id]; }).sort(function (a, b) { return natural(a.code, b.code); }).forEach(function (a) {
        if (seen[a.id]) { dups.push(a.code); return; }
        seen[a.id] = 1; steps.push({ aisleId: a.id, code: a.code, dir: dir });
      });
    });
    return { steps: steps, unknown: unknown, duplicates: dups };
  }

  /** Adreslenebilir koridorlardan otomatik yol: 'serpentine' (S: yön değişir) veya 'oneway' (hep aynı yön) */
  function suggest(plan, kind, filterText) {
    var aisles = Object.values(plan.objects).filter(function (o) { return o.type === 'aisle' && o.addressable !== false && o.length > 0; });
    if (filterText && String(filterText).trim()) { var keep = {}; WDL.addressing.aislesFromText(plan, filterText).ids.forEach(function (id) { keep[id] = 1; }); aisles = aisles.filter(function (a) { return keep[a.id]; }); }
    aisles.sort(function (a, b) { return natural(a.code, b.code); });
    return aisles.map(function (a, i) { return a.code + (kind === 'oneway' || i % 2 === 0 ? '>' : '<'); }).join(', ');
  }

  /**
   * Adres → yol sırası (0'dan artan tam sayı). Yolda olmayan adresler sonuçta yoktur.
   * Dönüş: { seq: {addressId: n}, onPath, offPath, steps }
   */
  function sequence(plan, parsed) {
    var steps = parsed.steps || parsed, idx = {};
    steps.forEach(function (s, i) { idx[s.aisleId] = i; });
    var rows = [], off = 0;
    Object.values(plan.addresses || {}).forEach(function (a) {
      var i = idx[a.aisleId];
      if (i === undefined || !a.rackId) { off++; return; }
      var w = WDL.addressing.slotWorld(plan, a), ai = plan.objects[a.aisleId]; if (!w || !ai) { off++; return; }
      var along = G.toLocal(ai, w).x * steps[i].dir;
      rows.push({ id: a.id, i: i, along: Math.round(along * 100) / 100, lv: a.levelIndex || 0, sub: a.sub || 0, slot: a.slot || 0, face: a.face });
    });
    rows.sort(function (x, y) { return x.i - y.i || x.along - y.along || x.lv - y.lv || x.sub - y.sub || x.slot - y.slot || (x.face < y.face ? -1 : x.face > y.face ? 1 : 0); });
    var seq = {}; rows.forEach(function (r, n) { seq[r.id] = n; });
    return { seq: seq, onPath: rows.length, offPath: off, steps: steps };
  }

  /** Planda çizim için yol çizgisi: her koridorun orta hattı, verilen yönde, ardışık bağlanır. */
  function polyline(plan, parsed) {
    var pts = [];
    (parsed.steps || parsed).forEach(function (s) {
      var a = plan.objects[s.aisleId]; if (!a) return;
      var p0 = G.toWorld(a, { x: -a.length / 2 * s.dir, y: 0 }), p1 = G.toWorld(a, { x: a.length / 2 * s.dir, y: 0 });
      pts.push(p0, p1);
    });
    return pts;
  }

  WDL.pickPath = { parse: parse, suggest: suggest, sequence: sequence, polyline: polyline };
})(globalThis.WDL = globalThis.WDL || {});
