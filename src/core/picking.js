/*
 * WDL — Toplama simülasyonu (Aşama 4)
 *
 * KURAL SETİ (R7, bkz. docs/06-kural-setleri.md):
 *  (Numaralar docs/06 ile aynıdır; 2026-12-07'de eşitlendi.)
 *  R7.4 Rota yöntemi: varsayılan en yakın sonraki lokasyon (§13.3). Diğer yöntemler `STRATEGIES` içinde (R7.16–R7.20).
 *  R7.1 Mesafe = koridor ağı üzerindeki en kısa yürüme mesafesi (§13.5).
 *  R7.6 Başlangıç ve bitiş noktası ayarlanabilir (kapı/alan) (§13.4).
 *  R7.7 Bir SKU birden çok adreste ise o an en yakın olan adres ziyaret edilir (GEÇİCİ).
 *  R7.8 Sıfır stoklu taşıyıcının adresi toplama lokasyonu sayılmaz (GEÇİCİ).
 *  R7.9 Toplama turu = parti büyüklüğü kadar sipariş (varsayılan 1 = sipariş bazlı toplama) (GEÇİCİ).
 *  R7.29 Lokasyonu bulunmayan satır "bulunamadı" sayılır, mesafeye katılmaz.
 *  R7.33 Başlangıçtan ürünlere ya da son duraktan bitişe yol yoksa simülasyon sonuç vermez, nedenini söyler (0 m yazılmaz).
 *  R7.12 Toplama tipleri (R12): her adres, kapsamı uyan İLK toplama tipine aittir (liste sırası = öncelik).
 *       Toplama yolu tanımlıysa (R7.14, pickPath.js) SKU yolda önce gelen adresinden toplanır.
 *       Kapsam: raf tipi, raf katı sırası aralığı (1 = zemin), koridor listesi. Boş kapsam = her adres.
 *       Bir SKU birden çok tipte bulunuyorsa, satır listede önce gelen tipe atanır ve yalnız o tipin
 *       adreslerinden toplanır (GEÇİCİ). Hiçbir tipe uymayan adresler "tanımsız" tipte, genel
 *       parametrelerle hesaplanır ve uyarı verilir — sessizce bir tipe katılmaz.
 *  R7.13 Her toplama tipi kendi turlarını oluşturur (bölgesel toplama): sipariş, tipine göre alt turlara
 *       bölünür; parti büyüklüğü tipe özel olabilir.
 */
(function (WDL) {
  'use strict';
  var N = WDL.network, O = WDL.orders, SL = WDL.slotting, ST = WDL.stock;

  var DEFAULTS = { batchSize: 1, strategy: 'nearest', keepRoutes: 40, maxOrders: 5000, similarWindow: 400, ageWeight: 0 };

  /** SKU → adres listesi (assignment: carrierId → addressId). Sıfır stok toplama lokasyonu sayılmaz (R7.8). */
  function locations(plan, stockSet, assignment) {
    var loc = {};
    Object.keys(assignment).forEach(function (cid) {
      var c = stockSet.carriers[cid]; if (!c || ST.qtyOf(c) <= 0) return;
      var a = plan.addresses[assignment[cid]]; if (!a) return;
      (c.lines || []).forEach(function (l) { if (l.qty > 0) { var arr = loc[l.sku] = loc[l.sku] || []; if (arr.indexOf(a.id) < 0) arr.push(a.id); } });
    });
    return loc;
  }

  /** skuNodes: { sku: [düğüm, ...] } — her SKU'nun toplanabilir adres düğümleri */
  function nearestTour(g, startNode, endNode, skuNodes) {
    var cur = startNode, total = 0, seq = [];
    var remaining = Object.keys(skuNodes);
    while (remaining.length) {
      var d = N.dijkstra(g, cur).dist, best = null;
      remaining.forEach(function (s) { skuNodes[s].forEach(function (n) { if (isFinite(d[n]) && (!best || d[n] < best.d)) best = { s: s, n: n, d: d[n] }; }); });
      if (!best) break;
      total += best.d; seq.push({ sku: best.s, node: best.n });
      cur = best.n;
      // Aynı düğümde bulunan diğer SKU'lar da alınır
      remaining = remaining.filter(function (s) { if (s === best.s) return false; if (skuNodes[s].indexOf(best.n) >= 0) { seq.push({ sku: s, node: best.n }); return false; } return true; });
    }
    var back = N.dijkstra(g, cur).dist[endNode];
    total += back;   // yol yoksa sonsuz kalır, 0 yazılmaz (R7.33)
    return { distance: total, seq: seq, last: cur, unreachableEnd: !isFinite(back) };
  }

  /** R7.16: duraklar toplama yolu sırasıyla; aralar koridor ağında en kısa yol. Yolda olmayanlar sona. */
  function sequenceTour(g, startNode, endNode, skuNodes, aux) {
    var seqOf = (aux && aux.skuSeq) || {}, cur = startNode, total = 0, seq = [];
    var skus = Object.keys(skuNodes).sort(function (a, b) { var x = seqOf[a], y = seqOf[b]; x = x === undefined ? Infinity : x; y = y === undefined ? Infinity : y; return x - y || (a < b ? -1 : 1); });
    skus.forEach(function (s) {
      var d = N.dijkstra(g, cur).dist, best = null;
      skuNodes[s].forEach(function (n) { if (isFinite(d[n]) && (!best || d[n] < best.d)) best = { n: n, d: d[n] }; });
      if (!best) return;
      total += best.d; seq.push({ sku: s, node: best.n }); cur = best.n;
    });
    var back = N.dijkstra(g, cur).dist[endNode];
    total += back;   // yol yoksa sonsuz kalır, 0 yazılmaz (R7.33)
    return { distance: total, seq: seq, last: cur, unreachableEnd: !isFinite(back) };
  }

  var STRATEGIES = {
    nearest: { label: __('En yakın sonraki lokasyon'), fn: nearestTour },
    sequence: { label: __('Toplama yolu sırası (tanımlı yol)'), fn: sequenceTour, needsPath: true }
  };

  /** Adres → toplama tipi kimliği. types boşsa her adres '_all'. Uymayan → '_none'. */
  function classifier(plan, types) {
    if (!types || !types.length) return function () { return '_all'; };
    var aisleSets = types.map(function (t) {
      var txt = t.scope && t.scope.aisles; if (!txt || !String(txt).trim()) return null;
      var m = {}; WDL.addressing.aislesFromText(plan, txt).ids.forEach(function (id) { m[id] = 1; }); return m;
    });
    var cache = {};
    return function (aid) {
      if (cache[aid]) return cache[aid];
      var a = plan.addresses[aid], r = a && plan.objects[a.rackId], lv = (a && a.levelIndex || 0) + 1, out = '_none';
      for (var i = 0; i < types.length; i++) {
        var sc = types[i].scope || {};
        if (sc.rackType && (!r || WDL.model.addrRackType(plan, a) !== sc.rackType)) continue;
        if (sc.floorId && (!r || WDL.model.floorOf(plan, r) !== sc.floorId)) continue;
        if (sc.levelFrom && lv < sc.levelFrom) continue;
        if (sc.levelTo && lv > sc.levelTo) continue;
        if (aisleSets[i] && !(a && aisleSets[i][a.aisleId])) continue;
        out = types[i].id; break;
      }
      return (cache[aid] = out);
    };
  }

  /**
   * R7.22 Benzer sipariş partileme: kalan ilk sipariş tohum; partiye, koridor kümesi partinin koridor
   * kümesine en çok benzeyen (Jaccard) sipariş eklenir. Arama, sıradaki 400 siparişle sınırlı (performans).
   * Dönen liste, ardışık bs'lik dilimler parti olacak şekilde yeniden sıralanmış siparişlerdir.
   * R7.30 Sipariş yaşı ağırlığı (ageWeight, 0–1; Grosz ve Schnaars 2026): benzerlik partilemesi koridoru
   * kimseyle paylaşmayan siparişi sona iter, bekleyen eski sipariş birikir. ageWeight > 0 iken tohum en eski
   * kalan siparişdir ve aday puanı = Jaccard + ageWeight × yaş payı (en eski = 1, en yeni = 0). Sipariş tarihi
   * (date) yoksa yaş payı herkeste 0'dır; ageWeight = 0 eski davranışın birebir aynısıdır.
   */
  function similarBatches(list, bs, aisleOf, ageWeight) {
    var sets = list.map(function (o) { var s = {}; o.lines.forEach(function (l) { var a = aisleOf(l); if (a) s[a] = 1; }); return s; });
    var w = Number(ageWeight) || 0, age = ageShares(list);
    var left = list.map(function (o, i) { return i; }), out = [];
    if (w > 0) left.sort(function (a, b) { return age[b] - age[a] || a - b; });   // en eski önce (kararlı)
    while (left.length) {
      var seed = left.shift(), batch = [seed], uni = Object.assign({}, sets[seed]);
      while (batch.length < bs && left.length) {
        var bi = -1, bv = -1, lim = Math.min(left.length, DEFAULTS.similarWindow);
        for (var k = 0; k < lim; k++) {
          var s = sets[left[k]], inter = 0, n = Object.keys(uni).length;
          Object.keys(s).forEach(function (a) { if (uni[a]) inter++; else n++; });
          var j = (n ? inter / n : 0) + w * age[left[k]]; if (j > bv) { bv = j; bi = k; }
        }
        var pick = left.splice(bi, 1)[0]; batch.push(pick); Object.assign(uni, sets[pick]);
      }
      batch.forEach(function (i) { out.push(list[i]); });
    }
    return out;
  }

  /** Sipariş yaş payı: en eski tarihli 1, en yeni 0; tarihsiz ya da tek tarihli listede hepsi 0. */
  function ageShares(list) {
    var ds = list.map(function (o) { var d = null; o.lines.forEach(function (l) { if (l.date && (!d || l.date < d)) d = l.date; }); return d; });
    var t = ds.filter(Boolean).map(function (d) { return Date.parse(d + 'T00:00:00Z'); });
    if (t.length < 2) return ds.map(function () { return 0; });
    var lo = Math.min.apply(null, t), hi = Math.max.apply(null, t);
    return ds.map(function (d) { return !d || hi === lo ? 0 : (hi - Date.parse(d + 'T00:00:00Z')) / (hi - lo); });
  }

  /** R7.30 Geliş sırası anahtarı (FIFO): siparişin en erken satır tarihi, sonra sipariş no. Tarihsiz sipariş en sona.
   *  Sevkiyattaki katı yaş sınırı (R20.7) aynı anahtarı kullanır; iki kuralın "yaş"ı aynı sıradan ölçülür. */
  function fifoKey(o) { var d = '9999-99-99'; o.lines.forEach(function (l) { if (l.date && l.date < d) d = l.date; }); return d + '|' + o.oid; }

  /**
   * R7.30 Bekleme: partileme sırası, siparişlerin geliş sırasına (tarih, sonra sipariş no) göre kaç parti geride
   * kaldığını ölçer. wait = sipariş partisinin sırası − ilk gelen ilk çıkar (FIFO) sırasındaki partisi (> 0 ise geç).
   * En çok geride kalan sipariş, benzerlik partilemesinin "unutulan sipariş" riskidir.
   */
  function waitStats(list, ordered, bs) {
    var key = fifoKey;
    var fifo = list.slice().sort(function (a, b) { var x = key(a), y = key(b); return x < y ? -1 : x > y ? 1 : 0; }), rank = {};
    fifo.forEach(function (o, i) { rank[o.oid] = Math.floor(i / bs); });
    var max = 0, sum = 0, late = 0, worst = null;
    ordered.forEach(function (o, i) { var w = Math.floor(i / bs) - rank[o.oid]; if (w > 0) { sum += w; late++; } if (w > max) { max = w; worst = o.oid; } });
    return { max: max, sum: sum, late: late, n: ordered.length, worst: worst, batches: Math.ceil(ordered.length / bs) };
  }

  /**
   * R7.24 Ürün ölçüleri: birim ağırlık (kg), birim hacim (L = boy×en×yükseklik cm / 1000), koli içi adet.
   * Eksik ölçü → hacim/ağırlık bilinmiyor (null); kapasite hesabında 0 sayılır ve sayısı raporlanır.
   */
  function skuMetrics(m) {
    m = m || {};
    var L = Number(m.lengthCm), W = Number(m.widthCm), H = Number(m.heightCm), w = Number(m.weightKg);
    return { weightKg: w > 0 ? w : null, volumeL: L > 0 && W > 0 && H > 0 ? L * W * H / 1000 : null, caseQty: Number(m.caseQty) > 1 ? Math.round(Number(m.caseQty)) : 0 };
  }

  /** R7.23: siparişler sırayla araca yüklenir; sınır aşılırsa yeni tur. Tek satır sınırı aşarsa tek başına tur + uyarı. */
  function capChunks(batch, cap, info, totals) {
    if (!cap || (!(cap.weightKg > 0) && !(cap.volumeL > 0))) return [batch];
    var out = [], cur = [], w = 0, v = 0;
    function load(l) { var m = info(l.sku), q = Number(l.qty) || 0; if (m.weightKg === null && cap.weightKg > 0 || m.volumeL === null && cap.volumeL > 0) totals.unknownDims++; return { w: (m.weightKg || 0) * q, v: (m.volumeL || 0) * q }; }
    function over(a, b) { return (cap.weightKg > 0 && a > cap.weightKg + 1e-9) || (cap.volumeL > 0 && b > cap.volumeL + 1e-9); }
    batch.forEach(function (o) {
      var part = { oid: o.oid, lines: [] };
      o.lines.forEach(function (l) {
        var x = load(l);
        if (over(x.w, x.v)) { totals.overCapLines++; if (part.lines.length || cur.length) { if (part.lines.length) cur.push(part); out.push(cur); cur = []; w = v = 0; part = { oid: o.oid, lines: [] }; } out.push([{ oid: o.oid, lines: [l] }]); return; }
        if (over(w + x.w, v + x.v) && (cur.length || part.lines.length)) { if (part.lines.length) cur.push(part); out.push(cur); cur = []; w = v = 0; part = { oid: o.oid, lines: [] }; }
        part.lines.push(l); w += x.w; v += x.v;
      });
      if (part.lines.length) cur.push(part);
    });
    if (cur.length) out.push(cur);
    return out.length ? out : [batch];
  }

  /** Adres → bölge kimliği. Bölge kapsamı: koridor listesi ("A01..A04, B*") ve/veya depo katı. Uymayan → '_nozone'. */
  function zoneClassifier(plan, zones) {
    if (!zones || !zones.length) return function () { return '_all'; };
    var sets = zones.map(function (z) { if (!z.aisles || !String(z.aisles).trim()) return null; var m = {}; WDL.addressing.aislesFromText(plan, z.aisles).ids.forEach(function (id) { m[id] = 1; }); return m; });
    var cache = {};
    return function (aid) {
      if (cache[aid]) return cache[aid];
      var a = plan.addresses[aid], r = a && plan.objects[a.rackId], out = '_nozone';
      for (var i = 0; i < zones.length; i++) {
        if (zones[i].floorId && (!r || WDL.model.floorOf(plan, r) !== zones[i].floorId)) continue;
        if (sets[i] && !(a && sets[i][a.aisleId])) continue;
        if (!sets[i] && !zones[i].floorId) continue; // kapsamsız bölge hiçbir adresi almaz
        out = zones[i].id; break;
      }
      return (cache[aid] = out);
    };
  }

  function emptyTotals() { return { distance: 0, tours: 0, orders: 0, lines: 0, found: 0, unfound: 0, units: 0, stops: 0, levelSum: 0, lateralM: 0 }; }

  /**
   * Simülasyonu çalıştır.
   * ctx: { plan, stockSet, assignment, orderSet, start: {key,x,y}, end: {key,x,y}, graph? }
   * opts: { batchSize, strategy, keepRoutes, maxOrders, pickTypes: [...], heat: true (adres/koridor istatistiği) }
   */
  function simulate(ctx, opts) {
    opts = Object.assign({}, DEFAULTS, opts || {});
    var plan = ctx.plan;
    var g = ctx.graph || N.build(plan, [ctx.start, ctx.end].filter(Boolean));
    var sN = g.keyNode[ctx.start.key], eN = g.keyNode[(ctx.end || ctx.start).key];
    var loc = locations(plan, ctx.stockSet, ctx.assignment);
    var orders = O.byOrder(ctx.orderLines ? { lines: ctx.orderLines } : ctx.orderSet), allIds = Object.keys(orders).sort(), ids = allIds.slice(0, opts.maxOrders);
    var types = (opts.pickTypes || []).filter(function (t) { return t && t.id; });
    var typeOf = classifier(plan, types);
    var typeIds = types.length ? types.map(function (t) { return t.id; }).concat(['_none']) : ['_all'];
    var batchOf = {}; types.forEach(function (t) { batchOf[t.id] = Math.max(1, Number(t.batchSize) || opts.batchSize); });
    // R7.25 Bölgeler: bölgeler toplama tiplerinden bağımsızdır; aynı tip birden çok bölgede olabilir
    var zones = (opts.zones || []).filter(function (z) { return z && z.id; }), split = zones.length ? (opts.split || 'zoneType') : 'type';
    var zoneOf = zoneClassifier(plan, zones), zoneIds = zones.length ? zones.map(function (z) { return z.id; }).concat(['_nozone']) : ['_all'];
    var zoneDef = {}; zones.forEach(function (z) { zoneDef[z.id] = z; });
    var tours = [], totals = Object.assign(emptyTotals(), { unfoundSkus: {}, byType: {}, byGroup: {}, methods: {}, split: split, wait: { n: 0, late: 0, sum: 0, max: 0, worst: null, group: null, batches: 0 } });
    typeIds.forEach(function (id) { totals.byType[id] = emptyTotals(); });
    // SKU → tip → düğümler (R7.12: listede ilk gelen tip)
    var skuType = {}, skuZone = {}, skuNodesByType = {}, nodeLevel = {}, nodeAddr = {}, skuSeq = {}, pseq = opts.pickSeq || null;
    totals.offPathSkus = 0;
    // Adres bir koridora bağlı olsa da başlangıçtan oraya yol olmayabilir (koridor silinmiş). O satır toplanamaz:
    // "bulunamayan" sayılır; yoksa tur durağı sessizce düşer, maliyet azalmış gibi görünür.
    var sources = [sN].concat(types.concat(zones).map(function (x) { return x.depot ? g.keyNode[x.depot] : undefined; })).filter(function (n) { return n !== undefined; }).map(function (n) { return N.dijkstra(g, n).dist; });
    function reachable(n) { return n !== undefined && (!sources.length || sources.some(function (d) { return isFinite(d[n]); })); }
    // R7.33: ağ var ama hiçbir adrese yol yok → sorun ürün kodunda değil, başlangıç noktasında
    var linked = Object.keys(g.addrNode);
    if (ids.length && linked.length && !linked.some(function (aid) { return reachable(g.addrNode[aid]); })) throw new Error(__('Başlangıç noktasından ({0}) hiçbir raf adresine yürünemiyor; mesafe, süre ve maliyet hesaplanmadı. Planda bu noktayı ana koridor ağına bağlayan koridoru çizin ya da başka başlangıç seçin.', [ctx.start.label || ctx.start.key]));
    Object.keys(loc).forEach(function (sku) {
      var by = {}, cand = loc[sku].filter(function (aid) { return reachable(g.addrNode[aid]); });
      // R7.14: toplama yolu tanımlıysa SKU, yolda ilk gelen adresinden toplanır (tek lokasyon)
      if (pseq && cand.length) {
        var on = cand.filter(function (aid) { return pseq[aid] !== undefined; }).sort(function (x, y) { return pseq[x] - pseq[y]; });
        if (on.length) { cand = [on[0]]; skuSeq[sku] = pseq[on[0]]; } else totals.offPathSkus++;
      }
      cand.forEach(function (aid) { var t = typeOf(aid); (by[t] = by[t] || []).push(aid); });
      var pick = typeIds.filter(function (t) { return by[t]; })[0]; if (!pick) return;
      skuType[sku] = pick;
      // Bölge: tipin adreslerinden, bölge listesinde önce gelen bölgedeki adresler (R7.25)
      var bz = {}; by[pick].forEach(function (aid) { var z = zoneOf(aid); (bz[z] = bz[z] || []).push(aid); });
      var zp = zoneIds.filter(function (z) { return bz[z]; })[0]; skuZone[sku] = zp;
      var nodes = [];
      bz[zp].forEach(function (aid) {
        var n = g.addrNode[aid], a = plan.addresses[aid], k = sku + '@' + n;
        if (nodes.indexOf(n) < 0) nodes.push(n);
        if (nodeLevel[k] === undefined || (a.levelIndex || 0) < nodeLevel[k]) { nodeLevel[k] = a.levelIndex || 0; nodeAddr[k] = aid; }
      });
      skuNodesByType[sku] = nodes;
    });
    function aisleWidth(n) { var ai = g.nodes[n].aisleId, o = ai && plan.objects[ai]; return o ? o.width : 0; }
    var strat = STRATEGIES[opts.strategy] || STRATEGIES.nearest;
    // Sipariş → grup (tip / bölge / bölge×tip) → satırlar
    function gkey(sku) { return split === 'type' ? skuType[sku] : split === 'zone' ? skuZone[sku] : skuZone[sku] + '|' + skuType[sku]; }
    var groupKeys = split === 'type' ? typeIds : split === 'zone' ? zoneIds : [].concat.apply([], zoneIds.map(function (z) { return typeIds.map(function (t) { return z + '|' + t; }); }));
    var perType = {}; groupKeys.forEach(function (t) { perType[t] = []; });
    ids.forEach(function (oid) {
      var byT = {};
      orders[oid].forEach(function (l) {
        totals.lines++;
        if (!skuType[l.sku]) { totals.unfound++; totals.unfoundSkus[l.sku] = 1; return; }
        var k = gkey(l.sku); (byT[k] = byT[k] || []).push(l);
      });
      Object.keys(byT).forEach(function (t) { perType[t].push({ oid: oid, lines: byT[t] }); });
    });
    totals.orders = ids.length; totals.ordersInSet = allIds.length;   // sınır (pick.maxOrders) aşıldıysa süre modeli günlük hacmi setin tamamından alır, ekran uyarır
    var heat = opts.heat ? { byAddress: {}, aisleM: {} } : null, curS = sN, curE = eN;
    totals.capSplits = 0; totals.overCapLines = 0; totals.unknownDims = 0;
    var skuMaster = (ctx.stockSet && ctx.stockSet.skus) || {}, infoCache = {};
    function skuInfo(sku) { return infoCache[sku] || (infoCache[sku] = WDL.picking.skuMetrics(skuMaster[sku])); }
    groupKeys.forEach(function (gk) {
      var list = perType[gk]; if (!list.length) return;
      var zid = split === 'type' ? '_all' : gk.split('|')[0], zd = zoneDef[zid] || null;
      var tid = split === 'type' ? gk : split === 'zone' ? (zd && zd.typeId) || (types.length ? '_none' : '_all') : gk.split('|')[1];
      if (!totals.byType[tid]) totals.byType[tid] = emptyTotals();
      var T = totals.byType[tid], bs = (split === 'zone' ? zd && Number(zd.batchSize) : batchOf[tid]) || (zd && Number(zd.batchSize)) || opts.batchSize;
      var GR = totals.byGroup[gk] = Object.assign(emptyTotals(), { zone: zid, zoneName: zd ? zd.name : zid === '_nozone' ? __('Bölge dışı') : __('Tüm depo'), type: tid, pickers: zd && zd.pickers ? Number(zd.pickers) : null });
      var arrived = list;
      if (opts.batching === 'similar' && bs > 1) list = similarBatches(list, bs, function (l) { var n = (skuNodesByType[l.sku] || [])[0]; return n === undefined ? null : g.nodes[n].aisleId; }, opts.ageWeight);
      var ws = waitStats(arrived, list, bs), W = totals.wait;
      W.n += ws.n; W.late += ws.late; W.sum += ws.sum; W.batches += ws.batches; if (ws.max > W.max) { W.max = ws.max; W.worst = ws.worst; W.group = gk; }
      var cap = (opts.capByType || {})[tid] || (opts.capByType || {})._default || null;
      // R21.8 Tipe özel başlangıç/bitiş (ör. katın konveyör/asansör noktası): bölgesel kat toplaması
      var tdef = types.filter(function (x) { return x.id === tid; })[0], dkey = (zd && zd.depot) || (tdef && tdef.depot), dk = dkey ? g.keyNode[dkey] : undefined;
      if (dkey && dk === undefined) totals.badDepot = (totals.badDepot || 0) + 1;
      curS = dk !== undefined ? dk : sN; curE = dk !== undefined ? dk : eN;
      for (var i = 0; i < list.length; i += bs) {
        var whole = list.slice(i, i + bs);
        T.orders += whole.length; GR.orders += whole.length;
        // R7.23 Araç kapasitesi: parti, ağırlık/hacim sınırına göre birden çok tura bölünür
        capChunks(whole, cap, skuInfo, totals).forEach(function (batch, ci) { if (ci > 0) totals.capSplits++; runBatch(batch, tid, T, GR, zid); });
      }
    });
    function runBatch(batch, tid, T, GR, zid) {
        var skuNodes = {}, lines = 0, qtyBySku = {}, linesBySku = {}, casesBySku = {}, caseUnitsBySku = {};
        // Tipin/bölgenin kendi başlangıcından ulaşılamayan satır da bulunamayandır (R7.29); yoksa durağı sessizce düşer
        var from = N.dijkstra(g, curS).dist;
        batch.forEach(function (b) { b.lines.forEach(function (l) {
          if (!skuNodesByType[l.sku].some(function (n) { return isFinite(from[n]); })) { totals.unfound++; totals.unfoundSkus[l.sku] = 1; return; }
          var q = Number(l.qty) || 0, cq = skuInfo(l.sku).caseQty;
          lines++; qtyBySku[l.sku] = (qtyBySku[l.sku] || 0) + q; linesBySku[l.sku] = (linesBySku[l.sku] || 0) + 1;
          if (cq > 1) { var cs = Math.floor(q / cq); casesBySku[l.sku] = (casesBySku[l.sku] || 0) + cs; caseUnitsBySku[l.sku] = (caseUnitsBySku[l.sku] || 0) + cs * cq; }
          skuNodes[l.sku] = skuNodesByType[l.sku];
        }); });
        if (!lines) return;
        var t = strat.fn(g, curS, curE, skuNodes, { skuSeq: skuSeq, plan: plan });
        if (!isFinite(t.distance)) throw new Error(__('Bitiş noktasına ({0}) toplama koridorlarından yürünemiyor; mesafe, süre ve maliyet hesaplanmadı. Planda bu noktayı ana koridor ağına bağlayan koridoru çizin ya da başka bitiş seçin.', [(ctx.end || ctx.start).label || (ctx.end || ctx.start).key]));
        // R21.7 Dikey geçiş: ziyaret sırası boyunca asansör/rampa süresi ayrıca; mesafe yalnız yatay metre
        var vsum = 0, fch = 0;
        if (g.stats.verticalLinks) {
          var cv = curS; t.seq.map(function (x) { return x.node; }).concat([curE]).forEach(function (n) {
            var r = N.dijkstra(g, cv); vsum += r.vs[n] || 0;
            if (r.vs[n]) { var pth = N.path(g, cv, n) || []; for (var q = 1; q < pth.length; q++) if (g.nodes[pth[q]].f !== g.nodes[pth[q - 1]].f) fch++; }
            cv = n;
          });
          t.distance -= vsum * (g.veq || 1);
        }
        if (t.method) totals.methods[t.method] = (totals.methods[t.method] || 0) + 1;
        var stopNodes = {}, units = 0, levelSum = 0, lateral = 0, cases = 0, caseUnits = 0;
        t.seq.forEach(function (st) {
          stopNodes[st.node] = 1;
          units += qtyBySku[st.sku] || 0; cases += casesBySku[st.sku] || 0; caseUnits += caseUnitsBySku[st.sku] || 0;
          st.level = nodeLevel[st.sku + '@' + st.node] || 0;
          levelSum += st.level * (linesBySku[st.sku] || 1);
          if (heat) {
            var aid = nodeAddr[st.sku + '@' + st.node], h = heat.byAddress[aid] = heat.byAddress[aid] || { lines: 0, visits: 0, units: 0, _t: -1 };
            h.lines += linesBySku[st.sku] || 1; h.units += qtyBySku[st.sku] || 0;
            if (h._t !== totals.tours) { h.visits++; h._t = totals.tours; }
          }
        });
        var stops = Object.keys(stopNodes).length;
        Object.keys(stopNodes).forEach(function (n) { lateral += aisleWidth(+n); });
        [totals, T, GR].forEach(function (x) { x.verticalSec = (x.verticalSec || 0) + vsum; x.floorChanges = (x.floorChanges || 0) + fch; x.distance += t.distance; x.tours++; x.lines += x === T || x === GR ? lines : 0; x.found += lines; x.units += units; x.stops += stops; x.levelSum += levelSum; x.lateralM += lateral; x.cases = (x.cases || 0) + cases; x.caseUnits = (x.caseUnits || 0) + caseUnits; });
        var tour = { type: tid, orders: batch.map(function (b) { return b.oid; }), distance: t.distance, stops: stops, seq: t.seq, lines: lines, unfound: 0, units: units, levelSum: levelSum, lateralM: lateral, linesBySku: linesBySku, qtyBySku: qtyBySku, casesBySku: casesBySku, caseUnitsBySku: caseUnitsBySku, cases: cases, caseUnits: caseUnits, method: t.method, zone: zid, verticalSec: vsum, floorChanges: fch, startNode: curS, endNode: curE };
        if (heat) addTraffic(heat.aisleM, g, sN, eN, t.seq);
        if (tours.length < opts.keepRoutes) tours.push(tour);
    }
    if (heat) Object.values(heat.byAddress).forEach(function (h) { delete h._t; });
    if (totals.byType._none && !totals.byType._none.tours && types.length) delete totals.byType._none;
    totals.avgPerOrder = totals.orders ? totals.distance / totals.orders : 0;
    totals.avgPerLine = totals.found ? totals.distance / totals.found : 0;
    totals.unfoundSkuCount = Object.keys(totals.unfoundSkus).length; delete totals.unfoundSkus;
    totals.wait.avg = totals.wait.n ? totals.wait.sum / totals.wait.n : 0;
    // R7.31 Bölge boşalma dengesi: bölgelerin yürüme yükü en az / en çok (1 = dengeli). Tek bölgede tanımsız.
    var zd2 = Object.keys(totals.byGroup).map(function (k) { return totals.byGroup[k]; }).filter(function (x) { return x.tours > 0 && x.zone !== '_all'; });
    totals.zoneBalance = zd2.length >= 2 ? (function () { var v = zd2.map(function (x) { return x.distance; }); var mx = Math.max.apply(null, v); return mx > 0 ? Math.min.apply(null, v) / mx : 1; })() : null;
    return { totals: totals, tours: tours, graph: g, startNode: sN, endNode: eN, params: opts, heat: heat, pickTypes: types, plan: plan, stockSet: ctx.stockSet, assignment: ctx.assignment };
  }

  /** Koridor trafiği: turun düğüm yolu üzerinde, aynı koridordaki ardışık düğümler arası mesafe (m). */
  function addTraffic(acc, g, sN, eN, seq) {
    var cur = sN;
    seq.concat([{ node: eN }]).forEach(function (st) {
      var p = N.path(g, cur, st.node);
      if (p) for (var i = 1; i < p.length; i++) {
        var a = g.nodes[p[i - 1]], b = g.nodes[p[i]];
        if (a.aisleId && a.aisleId === b.aisleId) acc[a.aisleId] = (acc[a.aisleId] || 0) + Math.hypot(a.x - b.x, a.y - b.y);
      }
      cur = st.node;
    });
  }

  /** Turun çizim için düğüm yolu (koordinat listesi). */
  function tourPolyline(res, tour, withStops) {
    var g = res.graph, pts = [], cur = tour.startNode !== undefined ? tour.startNode : res.startNode, stopIdx = [];
    tour.seq.concat([{ node: tour.endNode !== undefined ? tour.endNode : res.endNode, end: true }]).forEach(function (st) {
      var p = N.path(g, cur, st.node);
      if (p) p.forEach(function (n, i) { if (i === 0 && pts.length) return; pts.push({ x: g.nodes[n].x, y: g.nodes[n].y, a: g.nodes[n].aisleId || null, f: g.nodes[n].f }); });
      if (!pts.length) pts.push({ x: g.nodes[st.node].x, y: g.nodes[st.node].y, a: g.nodes[st.node].aisleId || null });
      if (!st.end) stopIdx.push({ idx: pts.length - 1, sku: st.sku, node: st.node });
      cur = st.node;
    });
    return withStops ? { points: pts, stops: stopIdx } : pts;
  }

  /**
   * Tur zaman çizelgesi (animasyon için): yürüme hızıyla ilerleme + durakta bekleme.
   * Aynı düğümde art arda alınan SKU'lar tek durak sayılır. Süreler timeModel parametrelerinden (tipe özel).
   */
  function tourTimeline(res, tour, timeParams) {
    var pl = tourPolyline(res, tour, true), P = WDL.timeModel.forType(timeParams, tour.type);
    var cum = [0]; for (var i = 1; i < pl.points.length; i++) cum.push(cum[i - 1] + Math.hypot(pl.points[i].x - pl.points[i - 1].x, pl.points[i].y - pl.points[i - 1].y));
    var stops = [], last = null, g = res.graph, seqBy = {};
    tour.seq.forEach(function (x) { seqBy[x.sku + '@' + x.node] = x; });
    pl.stops.forEach(function (s) {
      var lines = (tour.linesBySku && tour.linesBySku[s.sku]) || 1, units = (tour.qtyBySku && tour.qtyBySku[s.sku]) || 0, lv = ((seqBy[s.sku + '@' + s.node] || {}).level || 0) * lines;
      var cs = (tour.casesBySku && tour.casesBySku[s.sku]) || 0, cu = (tour.caseUnitsBySku && tour.caseUnitsBySku[s.sku]) || 0;
      if (last && last.node === s.node) { last.lines += lines; last.units += units; last.cases += cs; last.caseUnits += cu; last.levelSum += lv; last.skus.push(s.sku); return; }
      last = { idx: s.idx, node: s.node, skus: [s.sku], lines: lines, units: units, cases: cs, caseUnits: cu, levelSum: lv }; stops.push(last);
    });
    // Süre modeliyle aynı bileşenler: mesafe katsayısı, yanal yürüme, durak/satır/adet/kat süreleri
    var speed = P.speedMps, k = P.distanceFactor || 1, t = P.perTourSec, events = [{ kind: 'start', t0: 0, t1: t, d: 0 }], d = 0;
    var vprev = tour.startNode !== undefined ? tour.startNode : res.startNode;
    function vsec(n) { if (!g.stats || !g.stats.verticalLinks) return 0; var r = N.dijkstra(g, vprev).vs[n] || 0; vprev = n; return r; }
    function aw(n) { var ai = g.nodes[n].aisleId, o = ai && res.graph && ctxPlan(res).objects[ai]; return o ? o.width : 0; }
    stops.forEach(function (st, i) {
      var dd = cum[st.idx] - d, wt = dd * k / speed + vsec(st.node); events.push({ kind: 'walk', t0: t, t1: t + wt, d0: d, d1: cum[st.idx] }); t += wt; d = cum[st.idx];
      var dwell = P.perStopSec + st.lines * P.perLineSec + (st.units - st.caseUnits) * P.perUnitSec + st.cases * P.perCaseSec + st.levelSum * P.perLevelSec + (P.lateral ? aw(st.node) / speed : 0);
      st.dwellSec = dwell; events.push({ kind: 'stop', stop: i, t0: t, t1: t + dwell, d: d }); t += dwell;
    });
    var total = cum[cum.length - 1], wt2 = (total - d) * k / speed + vsec(tour.endNode !== undefined ? tour.endNode : res.endNode);
    events.push({ kind: 'walk', t0: t, t1: t + wt2, d0: d, d1: total }); t += wt2;
    return { points: pl.points, cum: cum, stops: stops, events: events, totalSec: t, totalM: total, speed: speed };
  }

  function ctxPlan(res) { return res.plan || (WDL.store && WDL.store.plan) || { objects: {} }; }

  /** Zaman çizelgesinde t saniyedeki konum ve durum */
  function timelineAt(tl, t) {
    var ev = tl.events.filter(function (e) { return t >= e.t0 && t < e.t1; })[0] || (t <= 0 ? tl.events[0] : tl.events[tl.events.length - 1]);
    var d = ev.kind === 'walk' ? ev.d0 + (ev.d1 - ev.d0) * (ev.t1 > ev.t0 ? (t - ev.t0) / (ev.t1 - ev.t0) : 1) : ev.d;
    var i = 1; while (i < tl.cum.length - 1 && tl.cum[i] < d) i++;
    var a = tl.points[i - 1] || tl.points[0], b = tl.points[i] || a, seg = (tl.cum[i] - tl.cum[i - 1]) || 1, f = Math.max(0, Math.min(1, (d - tl.cum[i - 1]) / seg));
    var done = tl.stops.filter(function (s, k) { return ev.kind === 'stop' ? k < ev.stop : tl.cum[s.idx] <= d - 1e-9 && tl.events.some(function (e) { return e.kind === 'stop' && e.stop === k && e.t1 <= t; }); }).length;
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, distance: d, kind: ev.kind, stop: ev.kind === 'stop' ? ev.stop : null, done: done };
  }

  WDL.picking = { ageShares: ageShares, waitStats: waitStats, fifoKey: fifoKey, zoneClassifier: zoneClassifier, skuMetrics: skuMetrics, capChunks: capChunks, similarBatches: similarBatches, DEFAULTS: DEFAULTS, STRATEGIES: STRATEGIES, locations: locations, simulate: simulate, tourPolyline: tourPolyline, tourTimeline: tourTimeline, timelineAt: timelineAt, classifier: classifier };
})(globalThis.WDL = globalThis.WDL || {});
