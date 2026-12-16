/*
 * WDL — ABC sınıflandırma ve adresleme (slotting) simülasyonu (Aşama 4)
 *
 * KURAL SETİ (bkz. docs/06-kural-setleri.md, R5–R6):
 *  R5.1 Aktivite ölçütü = SKU'nun SİPARİŞ SATIR ADEDİ (§12.2) — kararlaştırıldı.
 *  R5.2 Sınıf eşikleri: kümülatif satır payı A ≤ %80, B ≤ %95, kalanı C (GEÇİCİ, ayarlanabilir).
 *  R5.3 Siparişte hiç geçmeyen SKU → "-" (hareketsiz), en sona yerleşir (GEÇİCİ).
 *  R6.1 Adres skoru = başlangıç noktasından yürüme mesafesi + kat cezası × raf katı sırası (GEÇİCİ: ceza 2 m/kat).
 *  (Numaralar docs/06 ile aynıdır; 2026-12-07'de eşitlendi.)
 *  R6.3 Uygunluk: taşıyıcı tipi raf tipine uymalı (palet → palet rafı, kutu → minirack) (GEÇİCİ).
 *  R6.4 Uygunluk: adres kapasitesi (taşıyıcı adedi), ağırlık ve yükseklik sınırı aşılmaz (§12.3).
 *  R6.17 Pasif adres, erişilemeyen adres (koridor ağına bağlı değil) kullanılmaz.
 *  R6.6 Yerleştirme açgözlü: en aktif SKU'nun taşıyıcıları en iyi skorlu uygun adreslere; (R6.5) uygun adres
 *       kalmazsa taşıyıcı "yerleştirilemedi" olarak raporlanır — uygunsuz adrese yerleştirilmez (§12.4).
 *  R6.7 Sonuç gerçek stok kayıtlarını DEĞİŞTİRMEZ; ayrı senaryo olarak saklanır (§12.7–8).
 */
(function (WDL) {
  'use strict';
  var C = WDL.capacity, N = WDL.network, ST = WDL.stock, U = WDL.util, AD = WDL.addressing, O = WDL.orders;

  var DEFAULTS = { aShare: 0.8, bShare: 0.95, levelPenalty: 2, typeMatch: true, startKey: null };
  /** Artımlı slotting ve takas iyileştirmesi varsayılanları (parametre: params.js) */
  var INC_DEFAULTS = { maxMoves: 50, minGain: 5 }, IMPROVE_DEFAULTS = { lambda: 0.5, iters: 20000, seed: 7, maxPairs: 60000, maxSkusPerOrder: 30 };

  function abc(orderSet, opts) {
    opts = Object.assign({}, DEFAULTS, opts || {});
    var lines = {}, qty = {}, total = 0;
    orderSet.lines.forEach(function (l) { lines[l.sku] = (lines[l.sku] || 0) + 1; qty[l.sku] = (qty[l.sku] || 0) + l.qty; total++; });
    var skus = Object.keys(lines).sort(function (a, b) { return lines[b] - lines[a] || a.localeCompare(b); });
    var acc = 0, by = {}, sum = { A: { skus: 0, lines: 0 }, B: { skus: 0, lines: 0 }, C: { skus: 0, lines: 0 } };
    skus.forEach(function (s, i) {
      var before = acc / (total || 1);
      acc += lines[s];
      var cls = before < opts.aShare ? 'A' : before < opts.bShare ? 'B' : 'C';
      by[s] = { sku: s, lines: lines[s], qty: qty[s], rank: i + 1, cls: cls };
      sum[cls].skus++; sum[cls].lines += lines[s];
    });
    return { bySku: by, summary: sum, totalLines: total };
  }

  function primarySku(c) {
    var best = null;
    (c.lines || []).forEach(function (l) { if (!best || l.qty > best.qty) best = l; });
    return best ? best.sku : null;
  }

  function suitable(plan, a, c, opts) {
    var r = plan.objects[a.rackId]; if (!r) return __('raf yok');
    if (opts.typeMatch) {
      var need = c.type === 'box' ? 'minirack' : 'pallet';
      if (WDL.model.addrRackType(plan, a) !== need) return __('taşıyıcı tipi raf tipine uymuyor');
    }
    var cap = C.effective(plan, a);
    if (cap.maxWeightKg && Number(c.weightKg) > cap.maxWeightKg) return __('ağırlık sınırı');
    if (cap.maxHeightM && Number(c.heightM) > cap.maxHeightM) return __('yükseklik sınırı');
    return null;
  }

  /** Adres skorları (küçük = iyi). graph verilmezse kurulur. */
  function scoreAddresses(plan, opts, graph) {
    opts = Object.assign({}, DEFAULTS, opts || {});
    var g = graph || N.build(plan, opts.startPoint ? [opts.startPoint] : []);
    var src = opts.startPoint ? g.keyNode[opts.startPoint.key] : null;
    var dist = src !== null && src !== undefined ? N.dijkstra(g, src).dist : null;
    var out = [], unreachable = 0;
    Object.values(plan.addresses).forEach(function (a) {
      if (a.status === 'inactive' || !a.rackId || !plan.objects[a.rackId]) return;
      var n = g.addrNode[a.id];
      var d = dist && n !== undefined ? dist[n] : (n !== undefined ? 0 : Infinity);
      if (!isFinite(d)) { unreachable++; return; }
      out.push({ addressId: a.id, dist: d, score: d + opts.levelPenalty * (a.levelIndex || 0) });
    });
    out.sort(function (x, y) { return x.score - y.score || (x.addressId < y.addressId ? -1 : 1); });
    return { list: out, unreachable: unreachable, graph: g };
  }

  /** Senaryo üret. Dönüş: { assignment{carrierId:addressId}, unplaced[], abc, stats, params } */
  function run(plan, stockSet, orderSet, opts, graph) {
    opts = Object.assign({}, DEFAULTS, opts || {});
    var A = abc(orderSet, opts), sc = scoreAddresses(plan, opts, graph);
    var rankOf = function (sku) { return A.bySku[sku] ? A.bySku[sku].rank : 1e9; };
    var carriers = Object.values(stockSet.carriers).slice().sort(function (a, b) {
      return rankOf(primarySku(a)) - rankOf(primarySku(b)) || (a.id < b.id ? -1 : 1);
    });
    var used = {}, assignment = {}, unplaced = [], scoreOf = {};
    sc.list.forEach(function (x) { scoreOf[x.addressId] = x; });
    // Performans: adres kapasitesi bir kez çözülür; adresler raf tipine göre ayrı listelerde, dolu baştakiler atlanır
    var capOf = {}, lists = {}, ptr = {}, eff = C.resolver(plan);
    sc.list.forEach(function (x) {
      var a = plan.addresses[x.addressId], r = plan.objects[a.rackId];
      capOf[a.id] = eff(a);
      var k = opts.typeMatch ? WDL.model.addrRackType(plan, a) : 'all'; void r;
      (lists[k] = lists[k] || []).push(a.id);
    });
    Object.keys(lists).forEach(function (k) { ptr[k] = 0; });
    carriers.forEach(function (c) {
      var k = opts.typeMatch ? (c.type === 'box' ? 'minirack' : 'pallet') : 'all', list = lists[k] || [];
      while (ptr[k] < list.length && (used[list[ptr[k]]] || 0) >= capOf[list[ptr[k]]].carriers) ptr[k]++;
      var reason = list.length ? __('uygun boş adres kalmadı') : __('uygun tipte adres yok');
      for (var i = ptr[k] || 0; i < list.length; i++) {
        var aid = list[i], cap = capOf[aid];
        if ((used[aid] || 0) >= cap.carriers) continue;
        if (cap.maxWeightKg && Number(c.weightKg) > cap.maxWeightKg) { reason = __('ağırlık sınırına uyan boş adres kalmadı'); continue; }
        if (cap.maxHeightM && Number(c.heightM) > cap.maxHeightM) { reason = __('yükseklik sınırına uyan boş adres kalmadı'); continue; }
        used[aid] = (used[aid] || 0) + 1; assignment[c.id] = aid; return;
      }
      unplaced.push({ carrierId: c.id, sku: primarySku(c), reason: reason });
    });
    return { assignment: assignment, unplaced: unplaced, abc: A, stats: placementStats(plan, stockSet, assignment, A, scoreOf), params: opts, unreachable: sc.unreachable };
  }

  /** Bir yerleşimin sınıf bazında ortalama adres skoru (mevcut stokla karşılaştırma için). */
  function placementStats(plan, stockSet, assignment, A, scoreOf) {
    var by = { A: { n: 0, dist: 0 }, B: { n: 0, dist: 0 }, C: { n: 0, dist: 0 }, '-': { n: 0, dist: 0 } };
    Object.keys(assignment).forEach(function (cid) {
      var c = stockSet.carriers[cid], s = scoreOf[assignment[cid]]; if (!c || !s) return;
      var info = A.bySku[primarySku(c)], cls = info ? info.cls : '-';
      by[cls].n++; by[cls].dist += s.dist;
    });
    Object.keys(by).forEach(function (k) { by[k].avgDist = by[k].n ? by[k].dist / by[k].n : null; });
    return by;
  }

  /** Mevcut stok yerleşimini "senaryo" biçimine çevir. */
  function currentAssignment(plan, stockSet) {
    var m = {};
    Object.values(stockSet.carriers).forEach(function (c) { var a = ST.resolve(plan, c); if (a) m[c.id] = a.id; });
    return m;
  }

  function currentStats(plan, stockSet, orderSet, opts, graph) {
    opts = Object.assign({}, DEFAULTS, opts || {});
    var A = abc(orderSet, opts), sc = scoreAddresses(plan, opts, graph), scoreOf = {};
    sc.list.forEach(function (x) { scoreOf[x.addressId] = x; });
    return placementStats(plan, stockSet, currentAssignment(plan, stockSet), A, scoreOf);
  }

  /**
   * ARTIMLI SLOTTING (P1.2) — tam yeniden yerleşim yerine "en çok kazandıran N hareket".
   * R6.10 Hareket yalnız BOŞ (kapasitesi dolmamış) uygun adrese yapılır; boşalan adres sonraki hareketlere açılır (GEÇİCİ).
   * R6.11 Kazanç = SKU satır sıklığı / SKU'nun taşıyıcı sayısı × (eski skor − yeni skor). En yüksek kazançlı hareket önce (GEÇİCİ).
   * R6.12 Skor farkı "asgari kazanç"tan (m) küçükse hareket önerilmez (GEÇİCİ: 5 m).
   */
  function incremental(plan, stockSet, orderSet, opts, graph) {
    opts = Object.assign({}, DEFAULTS, INC_DEFAULTS, opts || {});
    var A = abc(orderSet, opts), sc = scoreAddresses(plan, opts, graph), scoreOf = {};
    sc.list.forEach(function (x) { scoreOf[x.addressId] = x; });
    var assignment = currentAssignment(plan, stockSet), used = {}, capOf = {};
    Object.keys(assignment).forEach(function (cid) { used[assignment[cid]] = (used[assignment[cid]] || 0) + 1; });
    var lists = {}, eff = C.resolver(plan);
    sc.list.forEach(function (x) {
      var a = plan.addresses[x.addressId], r = plan.objects[a.rackId];
      capOf[a.id] = eff(a);
      var k = opts.typeMatch ? WDL.model.addrRackType(plan, a) : 'all'; void r;
      (lists[k] = lists[k] || []).push(a.id);
    });
    // Taşıyıcı başına toplama sıklığı
    var nBySku = {};
    Object.values(stockSet.carriers).forEach(function (c) { if (ST.qtyOf(c) > 0) { var s = primarySku(c); nBySku[s] = (nBySku[s] || 0) + 1; } });
    var cands = Object.values(stockSet.carriers).filter(function (c) {
      var s = primarySku(c); return ST.qtyOf(c) > 0 && A.bySku[s] && assignment[c.id] && scoreOf[assignment[c.id]];
    }).map(function (c) { var s = primarySku(c); return { c: c, sku: s, freq: A.bySku[s].lines / (nBySku[s] || 1), type: opts.typeMatch ? (c.type === 'box' ? 'minirack' : 'pallet') : 'all' }; });
    function bestFree(x) {
      var list = lists[x.type] || [];
      for (var i = 0; i < list.length; i++) {
        var aid = list[i], cap = capOf[aid];
        if ((used[aid] || 0) >= cap.carriers) continue;
        if (cap.maxWeightKg && Number(x.c.weightKg) > cap.maxWeightKg) continue;
        if (cap.maxHeightM && Number(x.c.heightM) > cap.maxHeightM) continue;
        return aid;
      }
      return null;
    }
    var moves = [];
    while (moves.length < opts.maxMoves) {
      var best = null;
      for (var j = 0; j < cands.length; j++) {
        var x = cands[j]; if (x.moved) continue;
        var to = bestFree(x); if (!to) continue;
        var from = assignment[x.c.id], d = scoreOf[from].score - scoreOf[to].score;
        if (d < opts.minGain) continue;
        var gain = x.freq * d;
        if (!best || gain > best.gain) best = { x: x, from: from, to: to, d: d, gain: gain };
      }
      if (!best) break;
      used[best.from]--; used[best.to] = (used[best.to] || 0) + 1;
      assignment[best.x.c.id] = best.to; best.x.moved = true;
      moves.push({ carrierId: best.x.c.id, sku: best.x.sku, cls: A.bySku[best.x.sku].cls, from: best.from, to: best.to, fromCode: plan.addresses[best.from].code, toCode: plan.addresses[best.to].code, scoreGain: best.d, weightedGain: best.gain });
    }
    return { assignment: assignment, moves: moves, unplaced: [], abc: A, stats: placementStats(plan, stockSet, assignment, A, scoreOf), params: opts, mode: 'incremental', unreachable: sc.unreachable };
  }

  /** Senaryonun hangi plan/stok/sipariş durumuyla üretildiğini özetleyen parmak izi (P1.3). */
  /**
   * TAKAS + BİRLİKTELİK İYİLEŞTİRMESİ (Algoritmalar, R6.13–R6.16)
   * R6.13 Başlangıç yerleşimi (mevcut veya bir senaryo) üzerinde iki taşıyıcının adresi değiştirilir (takas).
   *       Takas adres doluluğunu değiştirmez; her iki yönde ağırlık/yükseklik/tip uygunluğu aranır.
   * R6.14 Amaç = Σ sıklık × adres skoru  +  λ × Σ birliktelik(a,b) × mesafe(a,b)
   *       sıklık = SKU satır sayısı / taşıyıcı sayısı; birliktelik = iki SKU'nun aynı siparişte geçme sayısı;
   *       mesafe = iki SKU'nun en iyi adresleri arası düz mesafe (m, yaklaşık). λ = 0 → yalnız takas.
   * R6.15 Yalnız amacı düşüren takas kabul edilir (açgözlü); deneme sayısı sınırlı; tohumlu rastgele (tekrarlanabilir).
   * R6.16 Önerilerin yarısı hedefli: SKU'nun en sık birlikte geçtiği SKU'nun yakınındaki bir taşıyıcıyla takas.
   */
  function improve(plan, stockSet, orderSet, base, opts, graph) {
    opts = Object.assign({}, DEFAULTS, IMPROVE_DEFAULTS, opts || {});
    var A = abc(orderSet, opts), sc = scoreAddresses(plan, opts, graph), scoreOf = {};
    sc.list.forEach(function (x) { scoreOf[x.addressId] = x.score; });
    var asg = Object.assign({}, base), cids = Object.keys(asg).filter(function (c) { return stockSet.carriers[c] && scoreOf[asg[c]] !== undefined; });
    var skuOf = {}, nBy = {}, pos = {}, rnd = rng(opts.seed);
    cids.forEach(function (c) { var s = primarySku(stockSet.carriers[c]); skuOf[c] = s; nBy[s] = (nBy[s] || 0) + 1; });
    function freq(c) { var s = skuOf[c], i = A.bySku[s]; return i ? i.lines / nBy[s] : 0; }
    function xy(aid) { return pos[aid] || (pos[aid] = AD.slotWorld(plan, plan.addresses[aid]) || { x: 0, y: 0 }); }
    // Birliktelik (aynı siparişte geçen SKU çiftleri)
    var co = {}, pairs = 0;
    if (opts.lambda > 0) {
      var by = O.byOrder(orderSet);
      Object.keys(by).forEach(function (oid) {
        var u = Array.from(new Set(by[oid].map(function (l) { return l.sku; }).filter(function (k) { return nBy[k]; }))).slice(0, opts.maxSkusPerOrder);
        for (var i = 0; i < u.length; i++) for (var j = i + 1; j < u.length; j++) {
          if (pairs > opts.maxPairs) return;
          var a = u[i], b = u[j]; (co[a] = co[a] || {}); (co[b] = co[b] || {});
          if (!co[a][b]) pairs++;
          co[a][b] = (co[a][b] || 0) + 1; co[b][a] = (co[b][a] || 0) + 1;
        }
      });
    }
    var cOfSku = {}; cids.forEach(function (c) { (cOfSku[skuOf[c]] = cOfSku[skuOf[c]] || []).push(c); });
    function skuLoc(s) { var best = null; (cOfSku[s] || []).forEach(function (c) { if (!best || scoreOf[asg[c]] < scoreOf[asg[best]]) best = c; }); return best ? asg[best] : null; }
    function affOf(s) {
      if (!co[s]) return 0; var la = skuLoc(s); if (!la) return 0; var pa = xy(la), t = 0;
      Object.keys(co[s]).forEach(function (o) { var lb = skuLoc(o); if (!lb) return; var pb = xy(lb); t += co[s][o] * Math.hypot(pa.x - pb.x, pa.y - pb.y); });
      return t;
    }
    function total() {
      var t1 = 0, t2 = 0; cids.forEach(function (c) { t1 += freq(c) * scoreOf[asg[c]]; });
      if (opts.lambda > 0) Object.keys(co).forEach(function (s) { t2 += affOf(s); });
      return { place: t1, affinity: t2 / 2, total: t1 + opts.lambda * t2 / 2 };
    }
    // Hedefli öneri için kaba ızgara (3 m)
    var grid = {}; function cell(p) { return Math.floor(p.x / 3) + ',' + Math.floor(p.y / 3); }
    cids.forEach(function (c) { var k = cell(xy(asg[c])); (grid[k] = grid[k] || []).push(c); });
    var before = total(), accepted = 0, tried = 0;
    var topPartner = {}; Object.keys(co).forEach(function (s) { var bp = null; Object.keys(co[s]).forEach(function (o) { if (!bp || co[s][o] > co[s][bp]) bp = o; }); topPartner[s] = bp; });
    for (var it = 0; it < opts.iters && cids.length > 1; it++) {
      var c1 = cids[Math.floor(rnd() * cids.length)], c2 = null;
      if (opts.lambda > 0 && rnd() < 0.5 && topPartner[skuOf[c1]]) {
        var lp = skuLoc(topPartner[skuOf[c1]]); if (lp) { var near = grid[cell(xy(lp))] || []; if (near.length) c2 = near[Math.floor(rnd() * near.length)]; }
      }
      if (!c2) c2 = cids[Math.floor(rnd() * cids.length)];
      if (c1 === c2 || skuOf[c1] === skuOf[c2]) continue;
      var a1 = asg[c1], a2 = asg[c2];
      if (suitable(plan, plan.addresses[a2], stockSet.carriers[c1], opts) || suitable(plan, plan.addresses[a1], stockSet.carriers[c2], opts)) continue;
      tried++;
      var s1 = skuOf[c1], s2 = skuOf[c2];
      var old = freq(c1) * scoreOf[a1] + freq(c2) * scoreOf[a2], oldA = opts.lambda > 0 ? affOf(s1) + affOf(s2) : 0;
      asg[c1] = a2; asg[c2] = a1;
      var neu = freq(c1) * scoreOf[a2] + freq(c2) * scoreOf[a1], neuA = opts.lambda > 0 ? affOf(s1) + affOf(s2) : 0;
      if (neu + opts.lambda * neuA < old + opts.lambda * oldA - 1e-9) accepted++;
      else { asg[c1] = a1; asg[c2] = a2; }
    }
    var after = total(), moves = [];
    Object.keys(asg).forEach(function (c) {
      if (asg[c] === base[c]) return; var info = A.bySku[skuOf[c]];
      moves.push({ carrierId: c, from: base[c], to: asg[c], sku: skuOf[c], cls: info ? info.cls : '-', fromCode: plan.addresses[base[c]].code, toCode: plan.addresses[asg[c]].code, scoreGain: scoreOf[base[c]] - scoreOf[asg[c]], weightedGain: freq(c) * (scoreOf[base[c]] - scoreOf[asg[c]]) });
    });
    moves.sort(function (a, b) { return b.weightedGain - a.weightedGain; });   // scoreGain = toplama başı kazanç (m), weightedGain = sıklıkla ağırlıklı
    return { assignment: asg, moves: moves, unplaced: [], abc: A, stats: placementStats(plan, stockSet, asg, A, (function () { var m = {}; sc.list.forEach(function (x) { m[x.addressId] = x; }); return m; })()),
      params: opts, mode: 'improve', unreachable: sc.unreachable, objective: { before: before, after: after, accepted: accepted, tried: tried, pairs: pairs } };
  }

  /**
   * R6.19 Uygulanabilir hareket sırası: her adımda hedef adreste yer vardır. Verilen sıra korunur; hedefi dolu hareket,
   * hedef boşalınca hemen ardından yapılır. Kapalı döngüde (A→B, B→A) bir taşıyıcı geçici alana alınır ('out'), yeri açılınca
   * geri konur ('in'). Bugünkü stokta yapılamayan hareket sessizce sıraya girmez, 'blocked' listesine nedeniyle yazılır.
   * Dönüş: { steps: [{ move, kind: 'move'|'out'|'in' }], blocked: [{ move, reason }], tempSteps, tempMax }
   */
  function sequenceMoves(plan, stockSet, moves) {
    var eff = C.resolver(plan), cur = currentAssignment(plan, stockSet), occ = {}, blocked = [], byCode = null;
    Object.keys(cur).forEach(function (c) { occ[cur[c]] = (occ[cur[c]] || 0) + 1; });
    function idOf(id, code) { if (id) return id; if (!byCode) { byCode = {}; Object.values(plan.addresses).forEach(function (a) { byCode[a.code] = a.id; }); } return byCode[code]; }
    function cap(aid) { return eff(plan.addresses[aid]).carriers; }
    var live = moves.map(function (m) { return { move: m, id: m.carrierId, from: idOf(m.from, m.fromCode), to: idOf(m.to, m.toCode), done: false, temp: false }; }).filter(function (x) {
      var a = plan.addresses[x.to], why = !stockSet.carriers[x.id] ? __('taşıyıcı stokta yok') : cur[x.id] !== x.from ? __('taşıyıcı artık bu adreste değil') : !a || a.status === 'inactive' || !plan.objects[a.rackId] ? __('hedef adres kullanılamıyor') : null;
      if (why) blocked.push({ move: x.move, reason: why }); return !why;
    });
    // Son durumda kapasiteyi aşacak hareketler baştan ayrılır (biri ayrılınca onun adresi de boşalmaz → yeniden bakılır)
    for (var again = true; again;) {
      again = false; var fin = Object.assign({}, occ);
      live.forEach(function (x) { fin[x.from]--; fin[x.to] = (fin[x.to] || 0) + 1; });
      live = live.reverse().filter(function (x) { if (fin[x.to] <= cap(x.to)) return true; fin[x.to]--; again = true; blocked.push({ move: x.move, reason: __('hedef adres dolu') }); return false; }).reverse();
    }
    var wait = {}, steps = [], tempNow = 0, tempMax = 0;
    function next(aid) { var w = wait[aid]; if (!w || !w.length) return null; for (var i = 0; i < w.length; i++) if (w[i].temp) return w.splice(i, 1)[0]; return w.shift(); }
    function settle(x) {
      while (x) {
        if ((occ[x.to] || 0) >= cap(x.to)) { (wait[x.to] = wait[x.to] || []).push(x); return; }
        occ[x.to] = (occ[x.to] || 0) + 1; x.done = true; steps.push({ move: x.move, kind: x.temp ? 'in' : 'move' });
        if (x.temp) { tempNow--; return; }
        occ[x.from]--; x = next(x.from);
      }
    }
    live.forEach(settle);
    live.forEach(function (x) {
      if (x.done || x.temp) return;
      x.temp = true; steps.push({ move: x.move, kind: 'out' }); occ[x.from]--; tempMax = Math.max(tempMax, ++tempNow);
      settle(next(x.from));
    });
    return { steps: steps, blocked: blocked, tempSteps: steps.filter(function (s) { return s.kind !== 'move'; }).length, tempMax: tempMax };
  }

  function rng(seed) { var x = seed >>> 0 || 1; return function () { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }

  function hash(str) { var h = 2166136261; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  function fingerprint(plan, stockSet, orderSet) {
    var a = Object.values(plan.addresses || {}).map(function (x) { return x.id + x.code + x.rackId + x.bay + x.pos + x.slot + x.levelIndex + x.status; }).sort().join('|');
    var g = Object.values(plan.objects).filter(function (o) { return o.type === 'rack' || o.type === 'aisle' || o.type === 'door' || o.type === 'area'; })
      .map(function (o) { return o.id + [o.x, o.y, o.length, o.width, o.rotation, o.faces ? o.faces.A.aisleId + o.faces.B.aisleId : ''].join(','); }).sort().join('|');
    var cap = JSON.stringify(plan.capacity || {}) + Object.values(plan.addresses || {}).filter(function (x) { return x.capacity; }).map(function (x) { return x.id + JSON.stringify(x.capacity); }).join('');
    return {
      planId: plan.id, planVersion: plan.version, layout: hash(g), addresses: hash(a), capacity: hash(cap),
      stockSetId: stockSet ? stockSet.id : null, stockUpdatedAt: stockSet ? stockSet.updatedAt : null,
      orderSetId: orderSet ? orderSet.id : null, orderLines: orderSet ? orderSet.lines.length : 0
    };
  }
  /** Eskime nedenleri: [] → güncel */
  function staleReasons(fp, plan, stockSet, orderSet) {
    if (!fp) return [__('parmak izi yok (eski sürümde kaydedilmiş)')];
    var now = fingerprint(plan, stockSet, orderSet), out = [];
    if (fp.layout !== now.layout) out.push(__('fiziksel yerleşim değişti'));
    if (fp.addresses !== now.addresses) out.push(__('adresler değişti'));
    if (fp.capacity !== now.capacity) out.push(__('kapasite kuralları değişti'));
    if (fp.stockSetId !== now.stockSetId) out.push(__('farklı stok seti'));
    else if (fp.stockUpdatedAt !== now.stockUpdatedAt) out.push(__('stok güncellendi'));
    if (fp.orderSetId !== now.orderSetId || fp.orderLines !== now.orderLines) out.push(__('sipariş seti farklı'));
    return out;
  }

  WDL.slotting = { sequenceMoves: sequenceMoves, improve: improve, incremental: incremental, fingerprint: fingerprint, staleReasons: staleReasons, DEFAULTS: DEFAULTS, INC_DEFAULTS: INC_DEFAULTS, IMPROVE_DEFAULTS: IMPROVE_DEFAULTS, abc: abc, primarySku: primarySku, suitable: suitable, scoreAddresses: scoreAddresses, run: run, currentAssignment: currentAssignment, currentStats: currentStats };
})(globalThis.WDL = globalThis.WDL || {});
