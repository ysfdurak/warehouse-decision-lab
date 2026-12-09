/*
 * WDL — Geometri
 * Tüm ölçüler metredir. Ekran koordinat sistemi: X sağa, Y aşağı artar.
 *
 * Her fiziksel nesne döndürülmemiş haliyle bir dikdörtgendir:
 *   (x, y)  = döndürülmemiş dikdörtgenin sol-üst köşesi
 *   length  = yerel X ekseni boyunca uzunluk
 *   width   = yerel Y ekseni boyunca genişlik/derinlik
 *   rotation= merkez etrafında saat yönünde derece
 * Yerel çerçevede dikdörtgen [-L/2, L/2] × [-W/2, W/2] aralığıdır.
 * Raf yüzleri: A = yerel -Y kenarı, B = yerel +Y kenarı.
 */
(function (WDL) {
  'use strict';

  var D2R = Math.PI / 180;

  function center(o) { return { x: o.x + o.length / 2, y: o.y + o.width / 2 }; }

  function rot(v, deg) {
    var r = deg * D2R, c = Math.cos(r), s = Math.sin(r);
    return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
  }

  function toWorld(o, pl) {
    var c = center(o), r = rot(pl, o.rotation || 0);
    return { x: c.x + r.x, y: c.y + r.y };
  }

  function toLocal(o, p) {
    var c = center(o);
    return rot({ x: p.x - c.x, y: p.y - c.y }, -(o.rotation || 0));
  }

  function corners(o) {
    var hl = o.length / 2, hw = o.width / 2;
    return [
      toWorld(o, { x: -hl, y: -hw }), toWorld(o, { x: hl, y: -hw }),
      toWorld(o, { x: hl, y: hw }), toWorld(o, { x: -hl, y: hw })
    ];
  }

  function aabb(o) {
    var cs = corners(o);
    var b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    cs.forEach(function (p) {
      if (p.x < b.minX) b.minX = p.x; if (p.y < b.minY) b.minY = p.y;
      if (p.x > b.maxX) b.maxX = p.x; if (p.y > b.maxY) b.maxY = p.y;
    });
    return b;
  }

  function unionBox(list) {
    var b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    list.forEach(function (o) {
      var a = o.minX !== undefined ? o : aabb(o);
      b.minX = Math.min(b.minX, a.minX); b.minY = Math.min(b.minY, a.minY);
      b.maxX = Math.max(b.maxX, a.maxX); b.maxY = Math.max(b.maxY, a.maxY);
    });
    return b;
  }

  function boxesIntersect(a, b, tol) {
    tol = tol || 0;
    return a.minX < b.maxX + tol && b.minX < a.maxX + tol && a.minY < b.maxY + tol && b.minY < a.maxY + tol;
  }

  function project(pts, ax) {
    var mn = Infinity, mx = -Infinity;
    for (var i = 0; i < pts.length; i++) {
      var d = pts[i].x * ax.x + pts[i].y * ax.y;
      if (d < mn) mn = d; if (d > mx) mx = d;
    }
    return [mn, mx];
  }

  /**
   * Döndürülmüş iki dikdörtgenin (SAT) en küçük örtüşme derinliği.
   * > 0  : gerçek örtüşme (metre)
   * = 0  : kenar teması
   * < 0  : aralarında boşluk var (değerin mutlağı boşluk)
   */
  function overlapDepth(a, b) {
    var pa = corners(a), pb = corners(b);
    var axes = [rot({ x: 1, y: 0 }, a.rotation || 0), rot({ x: 0, y: 1 }, a.rotation || 0),
                rot({ x: 1, y: 0 }, b.rotation || 0), rot({ x: 0, y: 1 }, b.rotation || 0)];
    var minDepth = Infinity;
    for (var i = 0; i < axes.length; i++) {
      var r1 = project(pa, axes[i]), r2 = project(pb, axes[i]);
      var d = Math.min(r1[1], r2[1]) - Math.max(r1[0], r2[0]);
      if (d < minDepth) minDepth = d;
    }
    return minDepth;
  }

  function pointInObj(o, p, tol) {
    tol = tol || 0;
    var l = toLocal(o, p);
    return Math.abs(l.x) <= o.length / 2 + tol && Math.abs(l.y) <= o.width / 2 + tol;
  }

  /** Raf yüzü bilgisi: A (yerel -Y) veya B (yerel +Y). */
  function faceInfo(o, side) {
    var sgn = side === 'A' ? -1 : 1;
    var hw = o.width / 2, hl = o.length / 2;
    return {
      mid: toWorld(o, { x: 0, y: sgn * hw }),
      p1: toWorld(o, { x: -hl, y: sgn * hw }),
      p2: toWorld(o, { x: hl, y: sgn * hw }),
      normal: rot({ x: 0, y: sgn }, o.rotation || 0),
      /** Yüz boyunca t∈[0,1] noktası, yüzden `off` metre dışarıda */
      probe: function (t, off) { return toWorld(o, { x: -hl + t * o.length, y: sgn * (hw + off) }); }
    };
  }

  /** Verilen noktaya bakan raf yüzü (A/B). */
  function sideToward(o, p) {
    var l = toLocal(o, p);
    return l.y < 0 ? 'A' : 'B';
  }

  /** Döndürme 0/90/180/270 için dünya kutusundan nesne konumu üretir. */
  function fromWorldBox(bx, by, bw, bh, rotation) {
    rotation = rotation || 0;
    var quarter = Math.round(rotation / 90) % 2 !== 0;
    var length = quarter ? bh : bw, width = quarter ? bw : bh;
    var cx = bx + bw / 2, cy = by + bh / 2;
    return { x: cx - length / 2, y: cy - width / 2, length: length, width: width, rotation: rotation };
  }

  function snap(v, step) { return step > 0 ? Math.round(v / step) * step : v; }

  function normAngle(a) { a = a % 360; if (a < 0) a += 360; return Math.round(a * 1000) / 1000; }

  WDL.geometry = {
    center: center, rot: rot, toWorld: toWorld, toLocal: toLocal, corners: corners,
    aabb: aabb, unionBox: unionBox, boxesIntersect: boxesIntersect, overlapDepth: overlapDepth,
    pointInObj: pointInObj, faceInfo: faceInfo, sideToward: sideToward, fromWorldBox: fromWorldBox,
    snap: snap, normAngle: normAngle
  };
})(globalThis.WDL = globalThis.WDL || {});
