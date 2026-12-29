/*
 * WDL — Rota yöntemleri (Algoritmalar, R7.17–R7.21, R7.32)
 *
 * Hepsi aynı arayüzü kullanır: fn(g, startNode, endNode, skuNodes, aux) → { distance, seq:[{sku,node}] }
 * Mesafe her zaman koridor ağında en kısa yoldur (Dijkstra); yöntemler yalnız ZİYARET SIRASINI belirler.
 *
 *  R7.17 S-şekli: toplama olan her koridor baştan sona yürünür; tek sayıda koridor varsa sonuncusunda
 *        en derin noktaya gidilip geri dönülür.
 *  R7.32 Esnek S: koridorlar yine sırayla gezilir ama tur yakın ya da uzak koridordan başlayabilir, koridora iki uçtan
 *        girilebilir; ayar açıksa son ürün alınıp girilen uçtan dönülebilir (kapalıysa R7.17 gibi yalnız son koridorda). Bu seçeneklerin en kısası bulunur.
 *  R7.18 En büyük boşluk: ilk ve son koridor tamamen yürünür; aradaki koridorlarda iki toplama (veya uç)
 *        arasındaki en büyük boşluk geçilmez — arka kısım arka ara koridordan, ön kısım ön ara koridordan alınır.
 *  R7.19 2-opt: en yakın komşu sırası, iki kenarı değiştirerek kısalmadıkça iyileştirilir.
 *  R7.20 En iyisini seç: her tur için en yakın+2-opt, S-şekli ve en büyük boşluk denenir, en kısası seçilir.
 *  R7.21 Paralel olmayan koridordaki (ör. ara koridor) duraklar S-şekli / en büyük boşlukta başta, en yakın
 *        komşu sırasıyla alınır (GEÇİCİ).
 *  Birden çok lokasyonlu SKU: S-şekli ve en büyük boşlukta başlangıca en yakın lokasyon seçilir (GEÇİCİ);
 *  toplama yolu tanımlıysa zaten tek lokasyon gelir (R7.14).
 */
(function (WDL) {
  'use strict';
  var N = WDL.network;

  function D(g, a, b) { var d = N.dijkstra(g, a).dist[b]; return isFinite(d) ? d : Infinity; }
  function pathLen(g, nodes) { var s = 0; for (var i = 1; i < nodes.length; i++) { var d = D(g, nodes[i - 1], nodes[i]); if (!isFinite(d)) return Infinity; s += d; } return s; }

  /** Koridor bilgisi: uç düğümler, düğümlerin koridor boyunca konumu, yön (önbellek g._ai) */
  function aisleInfo(g, plan) {
    if (g._ai) return g._ai;
    var info = {};
    g.nodes.forEach(function (n, i) {
      if (!n.aisleId) return; var a = plan.objects[n.aisleId]; if (!a) return;
      var x = info[n.aisleId] = info[n.aisleId] || { id: n.aisleId, seg: N.segOf(a), nodes: [] };
      var t = (n.x - x.seg.s.x) * x.seg.d.x + (n.y - x.seg.s.y) * x.seg.d.y;
      x.nodes.push({ i: i, t: t });
    });
    Object.values(info).forEach(function (x) { x.nodes.sort(function (p, q) { return p.t - q.t; }); x.s = x.nodes[0].i; x.e = x.nodes[x.nodes.length - 1].i; x.tOf = {}; x.nodes.forEach(function (n) { x.tOf[n.i] = n.t; }); });
    return (g._ai = info);
  }

  /** SKU başına tek düğüm: başlangıca en yakın */
  function fixNodes(g, sN, skuNodes) {
    var d = N.dijkstra(g, sN).dist, out = {};
    Object.keys(skuNodes).forEach(function (s) { var best = null; skuNodes[s].forEach(function (n) { if (isFinite(d[n]) && (best === null || d[n] < d[best])) best = n; }); if (best !== null) out[s] = best; });
    return out;
  }

  /** Durakları koridorlara ayır; referans yön = en çok durağı olan koridorun yönü */
  function layout(g, plan, sN, fixed) {
    var ai = aisleInfo(g, plan), by = {}, other = [];
    Object.keys(fixed).forEach(function (s) { var n = fixed[s], a = g.nodes[n].aisleId; if (a && ai[a]) (by[a] = by[a] || []).push({ sku: s, node: n }); else other.push({ sku: s, node: n }); });
    var ids = Object.keys(by); if (!ids.length) return { aisles: [], other: other };
    ids.sort(function (a, b) { return by[b].length - by[a].length; });
    var ref = ai[ids[0]].seg.d, nrm = { x: -ref.y, y: ref.x }, st = g.nodes[sN];
    var aisles = [];
    ids.forEach(function (id) {
      var x = ai[id], dot = x.seg.d.x * ref.x + x.seg.d.y * ref.y;
      if (Math.abs(dot) < 0.9) { other = other.concat(by[id]); return; }
      var flip = dot < 0, L = x.seg.L;
      var front = flip ? x.e : x.s, back = flip ? x.s : x.e;   // ön = referans yönde başlangıç ucu
      var picks = by[id].map(function (p) { var t = x.tOf[p.node]; return { sku: p.sku, node: p.node, u: flip ? L - t : t }; }).sort(function (p, q) { return p.u - q.u; });
      var c = { x: (x.seg.s.x + x.seg.e.x) / 2, y: (x.seg.s.y + x.seg.e.y) / 2 };
      aisles.push({ id: id, front: front, back: back, L: L, picks: picks, pos: c.x * nrm.x + c.y * nrm.y });
    });
    // Ön uç başlangıca yakın olsun: başlangıç referans yönde arkadaysa ön/arka değiştir
    if (aisles.length) {
      var f0 = g.nodes[aisles[0].front], b0 = g.nodes[aisles[0].back];
      if (Math.hypot(st.x - b0.x, st.y - b0.y) < Math.hypot(st.x - f0.x, st.y - f0.y)) aisles.forEach(function (a) { var t = a.front; a.front = a.back; a.back = t; a.picks = a.picks.map(function (p) { return Object.assign({}, p, { u: a.L - p.u }); }).reverse(); });
    }
    aisles.sort(function (a, b) { return a.pos - b.pos; });
    // Başlangıca yakın taraftan başla
    if (aisles.length > 1) { var sp = st.x * nrm.x + st.y * nrm.y; if (Math.abs(sp - aisles[aisles.length - 1].pos) < Math.abs(sp - aisles[0].pos)) aisles.reverse(); }
    return { aisles: aisles, other: other };
  }

  /** Bekleme noktası listesi (düğüm + o düğümde alınan SKU'lar) → sonuç */
  function finish(g, sN, eN, way) {
    var nodes = [sN], seq = [];
    way.forEach(function (w) { nodes.push(w.node); if (w.sku) seq.push({ sku: w.sku, node: w.node }); });
    nodes.push(eN);
    var dist = pathLen(g, nodes);   // yol yoksa sonsuz: "en iyisini seç" onu seçmez, simülasyon durur (R7.33)
    return { distance: dist, seq: seq, unreachableEnd: !isFinite(dist) };
  }

  function nearestOrder(g, from, items) {
    var out = [], rest = items.slice(), cur = from;
    while (rest.length) { var d = N.dijkstra(g, cur).dist, bi = 0; rest.forEach(function (p, i) { if (d[p.node] < d[rest[bi].node]) bi = i; }); var p = rest.splice(bi, 1)[0]; out.push(p); cur = p.node; }
    return out;
  }

  function sShape(g, sN, eN, skuNodes, aux) {
    var fixed = fixNodes(g, sN, skuNodes), Ly = layout(g, aux.plan, sN, fixed), way = nearestOrder(g, sN, Ly.other), atFront = true;
    Ly.aisles.forEach(function (a, i) {
      var last = i === Ly.aisles.length - 1;
      if (last && atFront) { // geri dönüşlü
        way.push({ node: a.front }); a.picks.forEach(function (p) { way.push(p); }); way.push({ node: a.front }); return;
      }
      var ps = atFront ? a.picks : a.picks.slice().reverse();
      way.push({ node: atFront ? a.front : a.back }); ps.forEach(function (p) { way.push(p); }); way.push({ node: atFront ? a.back : a.front });
      atFront = !atFront;
    });
    return finish(g, sN, eN, way);
  }

  /** R7.32 Esnek S: koridor sırası sabit (iki yönden biri), her koridorda giriş ve çıkış ucu seçilir; uç başına en kısa yol
   *  saklanarak bulunur. Dönüş kapalıysa S-şeklinde olduğu gibi yalnız son koridorda dönülür. */
  function flexS(g, sN, eN, skuNodes, aux) {
    var fixed = fixNodes(g, sN, skuNodes), Ly = layout(g, aux.plan, sN, fixed), bas = nearestOrder(g, sN, Ly.other), acik = !!DEFAULTS.flexReturn;
    var cikis = bas.length ? bas[bas.length - 1].node : sN, best = null;
    [Ly.aisles, Ly.aisles.slice().reverse()].forEach(function (A) {
      var uc = [{ node: cikis, d: 0, prev: null }];
      A.forEach(function (a, i) {
        var son = {}, donus = acik || i === A.length - 1;
        uc.forEach(function (u) {
          [[a.front, a.back, true], [a.back, a.front, false]].forEach(function (y) {
            var giris = u.d + D(g, u.node, y[0]), ps = y[2] ? a.picks : a.picks.slice().reverse(), derin = ps[ps.length - 1].node;
            [[y[1], D(g, y[0], y[1])]].concat(donus ? [[y[0], 2 * D(g, y[0], derin)]] : []).forEach(function (c) {
              var d = giris + c[1]; if (isFinite(d) && (!son[c[0]] || d < son[c[0]].d - 1e-9)) son[c[0]] = { node: c[0], d: d, prev: u, giris: y[0], ps: ps };
            });
          });
        });
        uc = Object.keys(son).map(function (k) { return son[k]; });
      });
      uc.forEach(function (u) { var d = u.d + D(g, u.node, eN); if (isFinite(d) && (!best || d < best.d - 1e-9)) best = { d: d, u: u }; });
    });
    if (!best) return sShape(g, sN, eN, skuNodes, aux);
    var adim = []; for (var u = best.u; u && u.prev; u = u.prev) adim.unshift(u);
    var way = bas.slice(); adim.forEach(function (x) { way.push({ node: x.giris }); x.ps.forEach(function (p) { way.push(p); }); way.push({ node: x.node }); });
    return finish(g, sN, eN, way);
  }

  function largestGap(g, sN, eN, skuNodes, aux) {
    var fixed = fixNodes(g, sN, skuNodes), Ly = layout(g, aux.plan, sN, fixed), A = Ly.aisles, way = nearestOrder(g, sN, Ly.other);
    if (A.length === 1) { way.push({ node: A[0].front }); A[0].picks.forEach(function (p) { way.push(p); }); way.push({ node: A[0].front }); return finish(g, sN, eN, way); }
    if (!A.length) return finish(g, sN, eN, way);
    var frontParts = [];
    A.forEach(function (a, i) {
      if (i === 0) { way.push({ node: a.front }); a.picks.forEach(function (p) { way.push(p); }); way.push({ node: a.back }); return; }
      if (i === A.length - 1) { way.push({ node: a.back }); a.picks.slice().reverse().forEach(function (p) { way.push(p); }); way.push({ node: a.front }); return; }
      var u = [0].concat(a.picks.map(function (p) { return p.u; })).concat([a.L]), gi = 0, gmax = -1;
      for (var k = 1; k < u.length; k++) if (u[k] - u[k - 1] > gmax) { gmax = u[k] - u[k - 1]; gi = k; }
      var fr = a.picks.slice(0, gi - 1), bk = a.picks.slice(gi - 1);  // gi-1 adet ön kısımda
      if (bk.length) { way.push({ node: a.back }); bk.slice().reverse().forEach(function (p) { way.push(p); }); way.push({ node: a.back }); }
      if (fr.length) frontParts.push({ a: a, picks: fr });
    });
    frontParts.reverse().forEach(function (f) { way.push({ node: f.a.front }); f.picks.forEach(function (p) { way.push(p); }); way.push({ node: f.a.front }); });
    return finish(g, sN, eN, way);
  }

  /** 2-opt: aynı düğümdeki SKU'lar grup olarak taşınır */
  var DEFAULTS = { twoOptIters: 50, flexReturn: 1 };   // parametre: params.js
  function twoOpt(g, sN, eN, seq, maxIter) {
    var groups = []; seq.forEach(function (s) { var l = groups[groups.length - 1]; if (l && l.node === s.node) l.skus.push(s.sku); else groups.push({ node: s.node, skus: [s.sku] }); });
    var nodes = [sN].concat(groups.map(function (x) { return x.node; })).concat([eN]), n = nodes.length, improved = true, it = 0;
    maxIter = maxIter || DEFAULTS.twoOptIters;
    while (improved && it++ < maxIter) {
      improved = false;
      for (var i = 1; i < n - 2; i++) for (var j = i + 1; j < n - 1; j++) {
        var dl = D(g, nodes[i - 1], nodes[j]) + D(g, nodes[i], nodes[j + 1]) - D(g, nodes[i - 1], nodes[i]) - D(g, nodes[j], nodes[j + 1]);
        if (dl < -1e-6) { var a = nodes.slice(i, j + 1).reverse(), ga = groups.slice(i - 1, j).reverse(); Array.prototype.splice.apply(nodes, [i, a.length].concat(a)); Array.prototype.splice.apply(groups, [i - 1, ga.length].concat(ga)); improved = true; }
      }
    }
    var out = []; groups.forEach(function (x) { x.skus.forEach(function (s) { out.push({ sku: s, node: x.node }); }); });
    return { distance: pathLen(g, nodes), seq: out };
  }

  function nearest2opt(g, sN, eN, skuNodes, aux) {
    var r = WDL.picking.STRATEGIES.nearest.fn(g, sN, eN, skuNodes, aux);
    if (r.seq.length < 3) return r;
    var o = twoOpt(g, sN, eN, r.seq);
    return o.distance < r.distance ? Object.assign(r, o) : r;
  }

  function best(g, sN, eN, skuNodes, aux) {
    var c = [['nearest2opt', nearest2opt], ['sshape', sShape], ['largestgap', largestGap]].map(function (x) { var r = x[1](g, sN, eN, skuNodes, aux); r.method = x[0]; return r; });
    c.sort(function (a, b) { return a.distance - b.distance; });
    return c[0];
  }

  function register() {
    var S = WDL.picking.STRATEGIES;
    S.nearest2opt = { label: __('En yakın + 2-opt iyileştirme'), fn: nearest2opt };
    S.sshape = { label: __('S-şekli (koridor boyu)'), fn: sShape };
    S.flexs = { label: __('Esnek S (iki uçtan giriş, geri dönüş)'), fn: flexS };
    S.largestgap = { label: __('En büyük boşluk'), fn: largestGap };
    S.best = { label: __('En iyisini seç (her tur için)'), fn: best, picksMethod: true };
  }

  WDL.routing = { DEFAULTS: DEFAULTS, aisleInfo: aisleInfo, layout: layout, sShape: sShape, flexS: flexS, largestGap: largestGap, twoOpt: twoOpt, nearest2opt: nearest2opt, best: best, register: register };
  if (WDL.picking) register();
})(globalThis.WDL = globalThis.WDL || {});
