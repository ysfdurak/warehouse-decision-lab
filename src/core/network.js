/*
 * WDL — Yürünebilir koridor ağı (Aşama 4)
 *
 * Rota hesapları çizimdeki düz mesafeyle değil, koridor ağı üzerinden yapılır (§7.12, §13.1–2).
 *
 * Kurulum:
 *  1. Her koridorun orta hattı (uzunluk ekseni) bir doğru parçasıdır.
 *  2. Birbirine değen/kesişen koridor çiftlerinde orta hatlar arasındaki en yakın noktalar bulunur
 *     ve bir bağlantı kenarıyla birleştirilir (T, L ve + kavşaklar tek yöntemle çözülür).
 *  3. Her adresin erişim noktası: adres yuvasının, bağlı olduğu koridorun orta hattına izdüşümü.
 *  4. Başlangıç/bitiş noktaları (kapı, alan, serbest nokta) en yakın koridor orta hattına bağlanır. Aradan raf geçiyorsa o
 *     bağlantı kullanılmaz; rafın içinden geçmeyen en kısa bağlantı (koridor ucu ya da başka koridor) seçilir.
 *     Yan yana (paralel) ve ortak kenarı olan iki koridor tek geniş koridor gibidir: ortak kenar boyunca her
 *     duraktan karşıya geçilir. Tek bağlantı konursa rota koridorun ucuna kadar dolanır (Aralık 2026 düzeltmesi).
 *  5. Aynı orta hat üzerindeki ardışık noktalar mesafeleri kadar ağırlıklı kenarlarla bağlanır.
 * Varsayım (GEÇİCİ): koridor içinde yanal yürüme (orta hattan raf yüzüne) mesafeye eklenmez; tek yön kısıtı yoktur.
 */
(function (WDL) {
  'use strict';
  var G = WDL.geometry, V = WDL.validation, AD = WDL.addressing;

  var TOL = { touch: 0.05 };   // koridor bağlantı toleransı (parametre: params.js)
  var GAP = 0.5;   // m: uç uca gelen iki koridorun arasındaki bu kadar boşluk yürünür (iki blok arası 0,2 m'lik aralık gibi)

  /** p–q doğru parçası bu raflardan ya da duvarlardan birinin içinden geçiyor mu? (1 cm pay: kenara değmek geçmek değildir) */
  function crosses(list, p, q) {
    return list.some(function (o) {
      var a = G.toLocal(o, p), b = G.toLocal(o, q), hx = o.length / 2 - 0.01, hy = o.width / 2 - 0.01, t0 = 0, t1 = 1;
      if (hx <= 0 || hy <= 0 || (Math.abs(a.x) < hx && Math.abs(a.y) < hy)) return false;   // nokta rafın üstündeyse: yerleşim hatası, rota değil
      return [[a.x, b.x - a.x, hx], [a.y, b.y - a.y, hy]].every(function (e) {
        if (Math.abs(e[1]) < 1e-9) return Math.abs(e[0]) < e[2];
        var u = (-e[2] - e[0]) / e[1], v = (e[2] - e[0]) / e[1];
        t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
        return t0 < t1;
      });
    });
  }

  function segOf(a) {
    var hl = a.length / 2;
    var s = G.toWorld(a, { x: -hl, y: 0 }), e = G.toWorld(a, { x: hl, y: 0 });
    var L = Math.hypot(e.x - s.x, e.y - s.y) || 1e-9;
    return { s: s, e: e, L: L, d: { x: (e.x - s.x) / L, y: (e.y - s.y) / L } };
  }
  function at(seg, t) { return { x: seg.s.x + seg.d.x * t, y: seg.s.y + seg.d.y * t }; }
  function project(seg, p) { var t = (p.x - seg.s.x) * seg.d.x + (p.y - seg.s.y) * seg.d.y; return Math.max(0, Math.min(seg.L, t)); }

  /** İki doğru parçası arasındaki en yakın noktaların parametreleri (t1, t2). */
  function closestParams(a, b) {
    // Ayrık örnekleme yerine kapalı çözüm: uç noktaların izdüşümleri + kesişim
    var cands = [];
    cands.push([0, project(b, a.s)], [a.L, project(b, a.e)], [project(a, b.s), 0], [project(a, b.e), b.L]);
    var den = a.d.x * b.d.y - a.d.y * b.d.x;
    if (Math.abs(den) > 1e-9) {
      var dx = b.s.x - a.s.x, dy = b.s.y - a.s.y;
      var t = (dx * b.d.y - dy * b.d.x) / den, u = (dx * a.d.y - dy * a.d.x) / den;
      if (t >= 0 && t <= a.L && u >= 0 && u <= b.L) cands.push([t, u]);
    }
    var best = null;
    cands.forEach(function (c) {
      var p = at(a, c[0]), q = at(b, c[1]), d = Math.hypot(p.x - q.x, p.y - q.y);
      if (!best || d < best.d - 1e-9) best = { t1: c[0], t2: c[1], d: d };
    });
    return best;
  }

  /** Paralel iki koridorun ortak kenarı: a üzerinde [t0, t1] aralığı; paralel değilse ya da yalnız uç uca değiyorsa null */
  function sharedEdge(a, b) {
    if (Math.abs(a.d.x * b.d.y - a.d.y * b.d.x) > 0.01) return null;
    var p = (b.s.x - a.s.x) * a.d.x + (b.s.y - a.s.y) * a.d.y, q = (b.e.x - a.s.x) * a.d.x + (b.e.y - a.s.y) * a.d.y;
    var t0 = Math.max(0, Math.min(p, q)), t1 = Math.min(a.L, Math.max(p, q));
    return t1 - t0 > TOL.touch ? [t0, t1] : null;
  }

  /** Ortak kenar içindeki her durağı (adres, kavşak, kapı) karşı koridora dik bağlar. Üçüncü paralel koridora da ulaşsın
   *  diye yeni durak eklenmeyene kadar yinelenir; 1 cm içindeki duraklar yeniden kullanıldığı için sonludur. */
  function linkParallel(pairs, segs, pts, links) {
    var seen = {};
    function join(x, y) {
      var sx = segs[x], sy = segs[y], r = sharedEdge(sx, sy), near = {}, n = 0, k = x + '|' + y;
      seen[k] = seen[k] || new Set(); seen[y + '|' + x] = seen[y + '|' + x] || new Set();
      pts[y].forEach(function (q) { near[Math.round(q.t * 100)] = q; });
      pts[x].slice().forEach(function (p) {
        if (seen[k].has(p) || p.t < r[0] - 1e-9 || p.t > r[1] + 1e-9) return;
        var w = at(sx, p.t), t = project(sy, w), c = Math.round(t * 100), q = near[c] || near[c - 1] || near[c + 1], z;
        if (!q) { q = { t: t }; pts[y].push(q); near[c] = q; n++; }
        seen[k].add(p); seen[y + '|' + x].add(q);
        z = at(sy, q.t); links.push({ p1: p, p2: q, w: Math.hypot(w.x - z.x, w.y - z.y) });
      });
      return n;
    }
    for (var pass = 0, added = 1; added && pass < 20; pass++) {
      added = 0;
      pairs.forEach(function (c) { added += join(c[0], c[1]) + join(c[1], c[0]); });
    }
  }

  /**
   * Ağı kur. extra: [{ key, x, y }] — başlangıç/bitiş gibi serbest noktalar.
   * Dönüş: { nodes[], adj[], addrNode{addressId: nodeIdx}, keyNode{key: nodeIdx}, unreachableAddr[] , stats }
   */
  /** Birbirine değmeyen iki koridorun arası yürünür mü? Yalnız uç uca, en çok GAP boşluk ve arada raf/duvar yokken. */
  function gapWalkable(a, b, blocks) {
    if (G.overlapDepth(a, b) < -GAP) return false;
    var sa = segOf(a), sb = segOf(b), c = closestParams(sa, sb);
    return !sharedEdge(sa, sb) && !crosses(blocks, at(sa, c.t1), at(sb, c.t2));
  }

  /**
   * Koridor ağı. R21 (çok kat): koridorlar yalnız aynı kattaki koridorlarla birleşir; ek noktalar (p.floorId)
   * yalnız kendi katındaki koridora bağlanır. Kat geçişi (lift) her bağlı katta bir düğüm alır; forPicking ise
   * katlar arası kenar = bekleme + kat başı süre × kat farkı (saniye, e.v). Yol seçiminde 1 sn = veq metre (varsayılan 1).
   */
  function build(plan, extra, opts) {
    opts = opts || {};
    var M = WDL.model, fl = function (o) { return M.floorOf(plan, o); };
    var aisles = Object.values(plan.objects).filter(function (o) { return o.type === 'aisle' && o.length > 0 && o.width > 0; });
    var lifts = Object.values(plan.objects).filter(function (o) { return o.type === 'lift' && o.status !== 'inactive'; });
    extra = (extra || []).slice();
    lifts.forEach(function (L) { var c = G.center(L); (L.floors && L.floors.length ? L.floors : [fl(L)]).forEach(function (f) { extra.push({ key: 'lift:' + L.id + ':' + f, x: c.x, y: c.y, floorId: f }); }); });
    var segs = {}, pts = {};
    aisles.forEach(function (a) { segs[a.id] = segOf(a); pts[a.id] = [{ t: 0 }, { t: segs[a.id].L }]; });
    var links = []; // [{a, t1, b, t2, w}]
    var parallel = []; // ortak kenarı olan paralel koridor çiftleri (aşağıda, bütün duraklar eklendikten sonra bağlanır)
    var racksOf = {}, wallsOf = {};
    Object.values(plan.objects).forEach(function (o) { var f = fl(o), m = o.type === 'rack' ? racksOf : o.type === 'wall' ? wallsOf : null; if (m) (m[f] = m[f] || []).push(o); });
    var idx = new V.SpatialIndex(aisles);
    aisles.forEach(function (a) {
      idx.query(idx.boxes[a.id], Math.max(TOL.touch, GAP)).forEach(function (b) {
        if (a.id >= b.id || fl(a) !== fl(b)) return;
        var depth = G.overlapDepth(a, b), touching = depth >= -TOL.touch;
        if (touching && sharedEdge(segs[a.id], segs[b.id])) { parallel.push([a.id, b.id]); return; }
        var c = closestParams(segs[a.id], segs[b.id]);
        if (!touching && !gapWalkable(a, b, (racksOf[fl(a)] || []).concat(wallsOf[fl(a)] || []))) return;
        var r1 = { t: c.t1 }, r2 = { t: c.t2 };
        pts[a.id].push(r1); pts[b.id].push(r2);
        links.push({ p1: r1, p2: r2, w: c.d });
      });
    });
    var addrRef = {};
    Object.values(plan.addresses || {}).forEach(function (ad) {
      if (!ad.rackId || !ad.aisleId || !segs[ad.aisleId]) return;
      var w = AD.slotWorld(plan, ad); if (!w) return;
      var r = { t: project(segs[ad.aisleId], w) };
      pts[ad.aisleId].push(r); addrRef[ad.id] = r;
    });
    var keyRef = {};
    extra.forEach(function (p) {
      var best = null;
      aisles.forEach(function (a) {
        if (p.floorId && fl(a) !== p.floorId) return;
        var sg = segs[a.id], rk = racksOf[fl(a)] || [];
        [project(sg, p), 0, sg.L].forEach(function (t) {
          var q = at(sg, t), d = Math.hypot(q.x - p.x, q.y - p.y);
          if (best && best.open && d >= best.d) return;
          var open = !crosses(rk, p, q);
          if (!best || (open && !best.open) || (open === best.open && d < best.d)) best = { a: a.id, t: t, d: d, open: open };
        });
      });
      if (!best) return;
      var r = { t: best.t }; pts[best.a].push(r);
      keyRef[p.key] = { ref: r, connector: best.d, x: p.x, y: p.y, floorId: p.floorId || fl(plan.objects[best.a]) };
    });
    linkParallel(parallel, segs, pts, links);
    // Düğümlere dönüştür (aynı koridorda 1 cm içindeki noktalar birleşir)
    var nodes = [], adj = [];
    function addNode(x, y, aisleId, f) { nodes.push({ x: x, y: y, aisleId: aisleId, f: f }); adj.push([]); return nodes.length - 1; }
    function edge(u, v, w, vs) { if (u === v) return; adj[u].push({ to: v, w: w, v: vs || 0 }); adj[v].push({ to: u, w: w, v: vs || 0 }); }
    aisles.forEach(function (a) {
      var list = pts[a.id].sort(function (x, y) { return x.t - y.t; }), prev = null;
      list.forEach(function (r) {
        if (prev && r.t - prev.t < 0.01) { r.node = prev.node; return; }
        var p = at(segs[a.id], r.t); r.node = addNode(p.x, p.y, a.id, fl(a));
        if (prev) edge(prev.node, r.node, r.t - prev.t);
        prev = r;
      });
    });
    links.forEach(function (l) { edge(l.p1.node, l.p2.node, l.w); });
    var keyNode = {};
    Object.keys(keyRef).forEach(function (k) {
      var kr = keyRef[k], n = addNode(kr.x, kr.y, null, kr.floorId);
      edge(n, kr.ref.node, kr.connector); keyNode[k] = n;
    });
    var veq = opts.veq || 1, vlinks = 0;
    lifts.forEach(function (L) {
      if (L.forPicking === false) return;
      var fs = (L.floors || []).filter(function (f) { return keyNode['lift:' + L.id + ':' + f] !== undefined; });
      for (var i = 0; i < fs.length; i++) for (var j = i + 1; j < fs.length; j++) {
        var vs = (Number(L.waitSec) || 0) + (Number(L.travelSecPerFloor) || 0) * Math.abs(M.floorIndex(plan, fs[i]) - M.floorIndex(plan, fs[j]));
        edge(keyNode['lift:' + L.id + ':' + fs[i]], keyNode['lift:' + L.id + ':' + fs[j]], vs * veq, vs); vlinks++;
      }
    });
    var addrNode = {};
    Object.keys(addrRef).forEach(function (id) { addrNode[id] = addrRef[id].node; });
    return { nodes: nodes, adj: adj, addrNode: addrNode, keyNode: keyNode, cache: {}, veq: veq, stats: { aisles: aisles.length, nodes: nodes.length, links: links.length, lifts: lifts.length, verticalLinks: vlinks } };
  }

  // İkili yığın ile Dijkstra
  function dijkstra(g, src) {
    if (g.cache[src]) return g.cache[src];
    var n = g.nodes.length, dist = new Float64Array(n), prev = new Int32Array(n), vs = new Float64Array(n);
    for (var i = 0; i < n; i++) { dist[i] = Infinity; prev[i] = -1; }
    dist[src] = 0;
    var heap = [[0, src]];
    function push(x) { heap.push(x); var i = heap.length - 1; while (i > 0) { var p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; var t = heap[p]; heap[p] = heap[i]; heap[i] = t; i = p; } }
    function pop() {
      var top = heap[0], last = heap.pop();
      if (heap.length) { heap[0] = last; var i = 0; for (;;) { var l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; var t = heap[m]; heap[m] = heap[i]; heap[i] = t; i = m; } }
      return top;
    }
    while (heap.length) {
      var cur = pop(), d = cur[0], u = cur[1];
      if (d > dist[u]) continue;
      var e = g.adj[u];
      for (var k = 0; k < e.length; k++) { var nd = d + e[k].w; if (nd < dist[e[k].to]) { dist[e[k].to] = nd; prev[e[k].to] = u; vs[e[k].to] = vs[u] + (e[k].v || 0); push([nd, e[k].to]); } }
    }
    var res = { dist: dist, prev: prev, vs: vs };  // vs: en kısa yol boyunca dikey geçiş süresi (sn)
    g.cache[src] = res;
    return res;
  }

  function path(g, src, dst) {
    var r = dijkstra(g, src), out = [];
    if (!isFinite(r.dist[dst])) return null;
    for (var v = dst; v !== -1; v = r.prev[v]) { out.push(v); if (v === src) break; }
    return out.reverse();
  }

  /** Başlangıç/bitiş için kullanılabilir noktalar: kapılar, operasyon alanları. */
  function anchorOptions(plan) {
    return Object.values(plan.objects).filter(function (o) { return (o.type === 'door' || o.type === 'area') && o.length > 0; }).map(function (o) {
      var c = G.center(o);
      var fls = WDL.model.floorsOf(plan), f = WDL.model.floorOf(plan, o), fn = fls.length > 1 ? ' [' + (fls.filter(function (x) { return x.id === f; })[0] || {}).name + ']' : '';
      return { key: 'obj:' + o.id, objectId: o.id, floorId: f, x: c.x, y: c.y, labelSuffix: fn, label: (o.type === 'door' ? __('Kapı') : WDL.model.AREA_SUBTYPES[o.subtype] || __('Alan')) + (o.name ? ': ' + o.name : '') + fn };
    });
  }

  /** Varsayılan başlangıç/bitiş: sevkiyat alanı, yoksa ilk kapı/alan. Etikete değil nesnenin tipine bakar (etiket dile göre değişir). */
  function defaultAnchor(plan) {
    var an = anchorOptions(plan);
    return an.filter(function (a) { var o = plan.objects[a.objectId]; return o.type === 'area' && o.subtype === 'shipping'; })[0] || an[0] || null;
  }

  WDL.network = { defaultAnchor: defaultAnchor, TOL: TOL, build: build, dijkstra: dijkstra, path: path, anchorOptions: anchorOptions, closestParams: closestParams, segOf: segOf, GAP: GAP, gapWalkable: gapWalkable };
})(globalThis.WDL = globalThis.WDL || {});
