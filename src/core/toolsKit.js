/*
 * WDL — Kalibrasyon, sürüm farkı, yazdırılabilir çıktılar (Öneriler 7–9)
 *
 *  K1 Kalibrasyon sihirbazı (R16): gerçek toplama kaydı (kullanıcı, zaman, adres, adet, [tur]) turlara ayrılır
 *     (tur no yoksa: aynı kullanıcıda iki satır arası > boşluk eşiği → yeni tur). Her tur için
 *     gözlenen süre = son satır zamanı − ilk satır zamanı; açıklayıcılar ilk durak SONRASI için hesaplanır:
 *     koridor ağında yürünen mesafe, durak geçişi, satır, adet. Negatif olmayan en küçük kareler ile
 *     1/hız, durak, satır, adet süreleri bulunur. Sonuç ÖNERİDİR; kullanıcı "uygula" demeden parametre değişmez.
 *     Veri cihazda kalır.
 *  K2 Sürüm farkı: iki plan sürümü arasında nesne (eklenen/silinen/taşınan/özelliği değişen) ve adres
 *     (eklenen/silinen/kodu değişen/durumu değişen) farkları; seçili stok setinde etkilenen taşıyıcılar.
 *  K3 Yazdırılabilir çıktılar: adres etiket listesi, hareket iş emri, toplama listesi (ziyaret sırasıyla).
 *     Barkod basılmaz: okuyucu uyumluluğu gerçek okuyucuyla sınanmadan eklenmeyecek (açık konu).
 */
(function (WDL) {
  'use strict';
  var N = WDL.network, U = WDL.util;

  // ---------- K1 ----------
  /** Kalibrasyon varsayılanları (parametre: params.js): tur ayırma boşluğu, atılan tur süresi, en az tur, sınama payı, güven eşikleri */
  var CALIB = { gapMin: 10, maxTourMin: 240, minTours: 5, holdoutMin: 10, holdoutEvery: 3, good: 0.15, fair: 0.3, collinear: 0.97 };
  function parseTime(v) {
    if (v instanceof Date) return v.getTime();
    if (typeof v === 'number') return v > 1e11 ? v : Math.round((v - 25569) * 86400000); // Excel seri günü
    var s = String(v || '').trim(), m = s.match(/^(\d{1,2})[.\/](\d{1,2})[.\/](\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +(m[6] || 0));
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
    return NaN;
  }

  /** rows: [{user, time, address, qty, tour?}] → { tours:[{key, lines:[{t, addressId, qty}]}], badTime, badAddr } */
  function toursFromLog(plan, rows, gapMin) {
    var gap = (gapMin || 10) * 60000, byCode = {}, badTime = 0, badAddr = 0, groups = {};
    Object.values(plan.addresses).forEach(function (a) { byCode[a.code] = a.id; });
    rows.forEach(function (r) {
      var t = parseTime(r.time), aid = byCode[String(r.address || '').trim()];
      if (!isFinite(t)) { badTime++; return; } if (!aid) { badAddr++; return; }
      var k = String(r.user || '-') + (r.tour ? '#' + r.tour : '');
      (groups[k] = groups[k] || []).push({ t: t, addressId: aid, qty: U.parseNum(r.qty) || 0, tour: r.tour });
    });
    var tours = [];
    Object.keys(groups).forEach(function (k) {
      var arr = groups[k].sort(function (a, b) { return a.t - b.t; }), cur = null;
      arr.forEach(function (l) { if (!cur || (!l.tour && l.t - cur.lines[cur.lines.length - 1].t > gap)) { cur = { key: k + '/' + (tours.length + 1), lines: [] }; tours.push(cur); } cur.lines.push(l); });
    });
    return { tours: tours.filter(function (t) { return t.lines.length >= 2; }), single: tours.filter(function (t) { return t.lines.length < 2; }).length, badTime: badTime, badAddr: badAddr };
  }

  /** Negatif olmayan en küçük kareler (küçük boyut, etkin küme) */
  function nnls(X, y) {
    var p = X[0].length, active = []; for (var j = 0; j < p; j++) active.push(j);
    for (var guard = 0; guard < p + 1; guard++) {
      var b = solve(X, y, active), neg = active.filter(function (j, i) { return b[i] < 0; });
      if (!neg.length) { var out = new Array(p).fill(0); active.forEach(function (j, i) { out[j] = b[i]; }); return out; }
      active = active.filter(function (j) { return neg.indexOf(j) < 0; });
      if (!active.length) return new Array(p).fill(0);
    }
    return new Array(p).fill(0);
  }
  function solve(X, y, cols) {
    var k = cols.length, A = [], r = [];
    for (var i = 0; i < k; i++) { A.push(new Array(k).fill(0)); r.push(0); }
    X.forEach(function (row, n) { for (var i = 0; i < k; i++) { r[i] += row[cols[i]] * y[n]; for (var j = 0; j < k; j++) A[i][j] += row[cols[i]] * row[cols[j]]; } });
    for (var c = 0; c < k; c++) { // Gauss
      var piv = c; for (var q = c + 1; q < k; q++) if (Math.abs(A[q][c]) > Math.abs(A[piv][c])) piv = q;
      var t = A[c]; A[c] = A[piv]; A[piv] = t; var tr = r[c]; r[c] = r[piv]; r[piv] = tr;
      if (Math.abs(A[c][c]) < 1e-12) { A[c][c] = 1e-12; }
      for (var q2 = c + 1; q2 < k; q2++) { var f = A[q2][c] / A[c][c]; for (var j2 = c; j2 < k; j2++) A[q2][j2] -= f * A[c][j2]; r[q2] -= f * r[c]; }
    }
    var b = new Array(k).fill(0);
    for (var i2 = k - 1; i2 >= 0; i2--) { var s = r[i2]; for (var j3 = i2 + 1; j3 < k; j3++) s -= A[i2][j3] * b[j3]; b[i2] = s / A[i2][i2]; }
    return b;
  }

  function calibrate(plan, rows, opts) {
    opts = Object.assign({}, CALIB, opts || {});
    var T = toursFromLog(plan, rows, opts.gapMin), g = opts.graph || N.build(plan, []), X = [], y = [], used = [];
    T.tours.forEach(function (t) {
      var dur = (t.lines[t.lines.length - 1].t - t.lines[0].t) / 1000; if (!(dur > 0) || dur > opts.maxTourMin * 60) return;
      var dist = 0, stops = 0, units = 0, prev = g.addrNode[t.lines[0].addressId], ok = prev !== undefined;
      t.lines.slice(1).forEach(function (l) {
        var n = g.addrNode[l.addressId]; if (n === undefined) { ok = false; return; }
        if (n !== prev) { var d = N.dijkstra(g, prev).dist[n]; if (!isFinite(d)) { ok = false; return; } dist += d; stops++; }
        units += l.qty; prev = n;
      });
      if (!ok) return;
      X.push([dist, stops, t.lines.length - 1, units]); y.push(dur); used.push(t.key);
    });
    if (X.length < opts.minTours) throw new Error(__('Kalibrasyon için en az {0} kullanılabilir tur gerekli (bulunan: {1}).', [opts.minTours, X.length]));
    // R16.4 Doğrulama: turların ~%30'u (her 3. tur) modele girmez, yalnız sınamada kullanılır (en az 10 tur varsa)
    var trI = [], teI = [];
    X.forEach(function (r, i) { (X.length >= opts.holdoutMin && i % opts.holdoutEvery === opts.holdoutEvery - 1 ? teI : trI).push(i); });
    var b = nnls(trI.map(function (i) { return X[i]; }), trI.map(function (i) { return y[i]; }));
    function predict(r, c) { return r[0] * c[0] + r[1] * c[1] + r[2] * c[2] + r[3] * c[3]; }
    function fit(idx, c) {
      if (!idx.length) return null;
      var my = idx.reduce(function (a, i) { return a + y[i]; }, 0) / idx.length, ssr = 0, sst = 0, ape = 0;
      idx.forEach(function (i) { var e = y[i] - predict(X[i], c); ssr += e * e; sst += (y[i] - my) * (y[i] - my); ape += Math.abs(e) / y[i]; });
      return { r2: sst ? 1 - ssr / sst : 0, mape: ape / idx.length, n: idx.length };
    }
    var all = X.map(function (r, i) { return i; }), ftr = fit(trI, b), fte = fit(teI, b);
    // R16.6 Ayrıştırılabilirlik: durak ve satır sayısı turdan tura birlikte değişiyorsa (çoğu durakta tek satır) iki süre ayrı ayrı bulunamaz;
    // yalnız toplamları güvenilirdir. İlişki katsayısı eşiği aşarsa sonuç işaretlenir.
    function corr(a, c) { var n = trI.length, ma = 0, mc = 0, sab = 0, saa = 0, scc = 0; trI.forEach(function (i) { ma += X[i][a] / n; mc += X[i][c] / n; });
      trI.forEach(function (i) { var da = X[i][a] - ma, dc = X[i][c] - mc; sab += da * dc; saa += da * da; scc += dc * dc; }); return saa && scc ? sab / Math.sqrt(saa * scc) : 1; }
    var rStopLine = corr(1, 2), together = Math.abs(rStopLine) >= opts.collinear;
    var cur = opts.current ? [1 / opts.current.speedMps, opts.current.perStopSec, opts.current.perLineSec, opts.current.perUnitSec] : null;
    var resid = all.map(function (i) { var pr = predict(X[i], b); return { tour: used[i], observedSec: y[i], predictedSec: pr, err: (pr - y[i]) / y[i], test: teI.indexOf(i) >= 0 }; })
      .sort(function (a, c) { return Math.abs(c.err) - Math.abs(a.err); });
    return {
      speedMps: b[0] > 0 ? 1 / b[0] : null, perStopSec: b[1], perLineSec: b[2], perUnitSec: b[3], stopPlusLineSec: b[1] + b[2], stopLineCorr: rStopLine, stopLineTogether: together,
      r2: ftr.r2, mape: ftr.mape, test: fte, currentFit: cur ? fit(all, cur) : null, outliers: resid.slice(0, 10), outlierCount: resid.filter(function (r) { return Math.abs(r.err) > 0.5; }).length,
      n: X.length, tours: T.tours.length, single: T.single, badTime: T.badTime, badAddr: T.badAddr,
      note: __('Tur hazırlığı (perTourSec) ve ilk durak süresi kayıttan ayrıştırılamaz; değişmez. Yanal yürüme ve mesafe katsayısı ayrı ayarlanmalı.')
    };
  }

  /** Sentetik kayıt (sınama/eğitim için): simülasyon turlarından, bilinen parametreler + gürültü ile */
  function syntheticLog(plan, res, truth, seed) {
    var x = seed || 1; function rnd() { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; }
    var rows = [], t0 = Date.UTC(2026, 0, 5, 8, 0, 0), addrAt = {};
    Object.values(plan.addresses).forEach(function (a) { var n = res.graph.addrNode[a.id]; if (n !== undefined && !addrAt[n]) addrAt[n] = a; });
    res.tours.forEach(function (tour, ti) {
      var t = t0 + ti * 3600000, prev = null;
      tour.seq.forEach(function (st, i) {
        var a = addrAt[st.node]; if (!a) return;
        // Gerçek kayıt gibi: her sipariş satırı ayrı kayıt
        var lines = tour.linesBySku[st.sku] || 1, qty = Math.max(1, Math.round((tour.qtyBySku[st.sku] || lines) / lines));
        for (var k = 0; k < lines; k++) {
          if (prev !== null) {
            var d = st.node !== prev ? N.dijkstra(res.graph, prev).dist[st.node] : 0;
            t += 1000 * ((d / truth.speedMps) + (st.node !== prev ? truth.perStopSec : 0) + truth.perLineSec + qty * truth.perUnitSec) * (0.9 + 0.2 * rnd());
          }
          rows.push({ user: 'T' + (ti % 5 + 1), time: new Date(t).toISOString().slice(0, 19).replace('T', ' '), address: a.code, qty: qty, tour: 'R' + (ti + 1) });
          prev = st.node;
        }
        void i;
      });
    });
    return rows;
  }

  // ---------- K2 ----------
  var POS_TOL = 0.01, SKIP = { id: 1, updatedAt: 1 };
  function planDiff(A, B, stockSet) {
    var objs = { added: [], removed: [], moved: [], changed: [] }, adr = { added: [], removed: [], recoded: [], status: [] };
    Object.keys(B.objects).forEach(function (id) { if (!A.objects[id]) objs.added.push(B.objects[id]); });
    Object.keys(A.objects).forEach(function (id) {
      var a = A.objects[id], b = B.objects[id]; if (!b) { objs.removed.push(a); return; }
      if (Math.abs(a.x - b.x) > POS_TOL || Math.abs(a.y - b.y) > POS_TOL || (a.rotation || 0) !== (b.rotation || 0)) objs.moved.push({ a: a, b: b, dx: b.x - a.x, dy: b.y - a.y });
      var keys = Object.keys(Object.assign({}, a, b)).filter(function (k) { return !SKIP[k] && ['x', 'y', 'rotation'].indexOf(k) < 0 && JSON.stringify(a[k]) !== JSON.stringify(b[k]); });
      if (keys.length) objs.changed.push({ a: a, b: b, keys: keys });
    });
    var Ad = A.addresses || {}, Bd = B.addresses || {};
    Object.keys(Bd).forEach(function (id) { if (!Ad[id]) adr.added.push(Bd[id]); });
    Object.keys(Ad).forEach(function (id) {
      var a = Ad[id], b = Bd[id]; if (!b) { adr.removed.push(a); return; }
      if (a.code !== b.code) adr.recoded.push({ a: a, b: b });
      if (a.status !== b.status) adr.status.push({ a: a, b: b });
    });
    var affected = [];
    if (stockSet) {
      var rem = {}; adr.removed.forEach(function (a) { rem[a.id] = 1; });
      var rec = {}; adr.recoded.forEach(function (x) { rec[x.a.id] = x; });
      Object.values(stockSet.carriers).forEach(function (c) { if (rem[c.addressId]) affected.push({ carrier: c, reason: __('adres silindi') }); else if (rec[c.addressId]) affected.push({ carrier: c, reason: __('adres kodu {0} → {1}', [rec[c.addressId].a.code, rec[c.addressId].b.code]) }); });
    }
    return { objects: objs, addresses: adr, affected: affected, same: !objs.added.length && !objs.removed.length && !objs.moved.length && !objs.changed.length && !adr.added.length && !adr.removed.length && !adr.recoded.length && !adr.status.length };
  }

  function diffCsv(d) {
    var r = [['tur', 'kategori', 'kimlik', 'ad_kod', 'ayrinti']];
    function nm(o) { return o.code || o.name || o.type; }
    d.objects.added.forEach(function (o) { r.push(['nesne', 'eklendi', o.id, nm(o), o.type]); });
    d.objects.removed.forEach(function (o) { r.push(['nesne', 'silindi', o.id, nm(o), o.type]); });
    d.objects.moved.forEach(function (x) { r.push(['nesne', __('taşındı'), x.a.id, nm(x.b), 'dx=' + U.round(x.dx, 2) + ' dy=' + U.round(x.dy, 2)]); });
    d.objects.changed.forEach(function (x) { r.push(['nesne', __('değişti'), x.a.id, nm(x.b), x.keys.join(' ')]); });
    d.addresses.added.forEach(function (a) { r.push(['adres', 'eklendi', a.id, a.code, '']); });
    d.addresses.removed.forEach(function (a) { r.push(['adres', 'silindi', a.id, a.code, '']); });
    d.addresses.recoded.forEach(function (x) { r.push(['adres', __('kod değişti'), x.a.id, x.b.code, x.a.code + ' → ' + x.b.code]); });
    d.addresses.status.forEach(function (x) { r.push(['adres', 'durum', x.a.id, x.b.code, x.a.status + ' → ' + x.b.status]); });
    d.affected.forEach(function (x) { r.push(['stok', __('etkilenen taşıyıcı'), x.carrier.id, x.carrier.addressCode || '', x.reason]); });
    return '\uFEFF' + r.map(function (x) { return x.map(function (v) { return String(v).replace(/;/g, ','); }).join(';'); }).join('\r\n');
  }

  // ---------- K3 ----------
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function page(title, body, extraCss) {
    return '<!DOCTYPE html><html lang="' + (globalThis.DIL === 'en' ? 'en' : 'tr') + '"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><title>' + esc(title) + '</title><style>body{font:12px system-ui,Segoe UI,Arial,sans-serif;color:#111;margin:16px}h1{font-size:18px;margin:0 0 4px}.meta{color:#555;margin-bottom:12px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:4px 6px;text-align:left}th{background:#eee}.chk{width:24px}@media print{.noprint{display:none}body{margin:8mm}}' + (extraCss || '') + '</style></head><body><h1>' + esc(title) + '</h1><div class="meta">' + __('WDL · {0} · sentetik/yerel veri — cihaz dışına gönderilmedi', [esc(new Date().toLocaleString('tr-TR'))]) + '</div>' + body + '</body></html>';
  }

  /** Adres etiketleri: yalnız okunur kod (büyük) + koridor/sıra/kat; filtre = koridor metni ("A01..A03") */
  function labelsHtml(plan, addresses) {
    var body = '<div class="grid">' + addresses.map(function (a) {
      return '<div class="lbl"><div class="code">' + esc(a.code) + '</div><div class="sub">' + __('Koridor {0} · Sıra {1} · Kat {2}{3}', [esc(a.aisleCode), esc(a.position), esc(a.level), a.insertType ? (' ' + __('· minirack eki')) : '']) + '</div></div>';
    }).join('') + '</div><p class="noprint">' + __('Barkod yok: okuyucu uyumluluğu sınanmadan eklenmeyecek.') + '</p>';
    return page(__('Adres etiketleri ({0})', [addresses.length]), body, '.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6mm}.lbl{border:1.5px solid #000;border-radius:3mm;padding:4mm;break-inside:avoid}.code{font:700 22px ui-monospace,Consolas,monospace;letter-spacing:1px}.sub{color:#333;margin-top:2mm}');
  }

  /**
   * Hareket iş emri: moves [{carrierId, sku, from, to, fromCode, toCode}], sıra = eski adres koduna göre (yürüme sırasına yakın).
   * ctx = { plan, stockSet } verilirse sıra uygulanabilir yapılır (R6.19): hedef boşalmadan hareket yazılmaz, kapalı takas döngüsü
   * bir taşıyıcının geçici alana alınmasıyla açılır. Bugünkü stokla yapılamayan hareketler ayrı listelenir.
   */
  function workOrderHtml(name, moves, seq, ctx) {
    var list = moves.slice();
    if (seq) list.sort(function (a, b) { return (seq[a.from] === undefined ? 1e12 : seq[a.from]) - (seq[b.from] === undefined ? 1e12 : seq[b.from]); });
    else list.sort(function (a, b) { return String(a.fromCode).localeCompare(String(b.fromCode), 'tr', { numeric: true }); });
    var S = ctx ? WDL.slotting.sequenceMoves(ctx.plan, ctx.stockSet, list) : null, tmp = __('GEÇİCİ ALAN');
    if (S) list = S.steps.map(function (s) { return Object.assign({}, s.move, { fromCode: s.kind === 'in' ? tmp : s.move.fromCode, toCode: s.kind === 'out' ? tmp : s.move.toCode }); });
    var head = !S ? '' : '<p>' + __('Adımlar sırayla uygulanır; her adımda hedef adres boştur.') + (S.tempSteps ? ' ' + __('{0} adım geçici alan kullanır; geçici alanda aynı anda en çok {1} taşıyıcı durur.', [S.tempSteps, S.tempMax]) : '') + '</p>'
      + (S.blocked.length ? '<p><b>' + __('{0} hareket bugünkü stokla yapılamaz (listenin sonunda). Senaryoyu yeniden oluşturun.', [S.blocked.length]) + '</b></p>' : '');
    var body = head + '<table><tr><th class="chk">✓</th><th>#</th><th>' + __('Taşıyıcı') + '</th><th>SKU</th><th>' + __('Nereden') + '</th><th>' + __('Nereye') + '</th><th>' + __('İmza / not') + '</th></tr>' + list.map(function (m, i) {
      return '<tr><td class="chk">☐</td><td>' + (i + 1) + '</td><td>' + esc(m.carrierId) + '</td><td>' + esc(m.sku) + '</td><td><b>' + esc(m.fromCode) + '</b></td><td><b>' + esc(m.toCode) + '</b></td><td></td></tr>';
    }).join('') + '</table>' + (S && S.blocked.length ? '<h1 style="margin-top:16px">' + __('Yapılamayan hareketler') + '</h1><table><tr><th>' + __('Taşıyıcı') + '</th><th>' + __('Nereden') + '</th><th>' + __('Nereye') + '</th><th>' + __('Neden') + '</th></tr>' + S.blocked.map(function (b) {
      return '<tr><td>' + esc(b.move.carrierId) + '</td><td>' + esc(b.move.fromCode) + '</td><td>' + esc(b.move.toCode) + '</td><td>' + esc(b.reason) + '</td></tr>'; }).join('') + '</table>' : '');
    return page(__('Hareket iş emri — {0} ({1} hareket)', [name, moves.length - (S ? S.blocked.length : 0)]), body);
  }

  /** Toplama listesi: tur seq sırasıyla (aynı düğüm = aynı durak) */
  function pickListHtml(plan, res, tour, label) {
    var addrAt = {}, g = res.graph;
    Object.values(plan.addresses).forEach(function (a) { var n = g.addrNode[a.id]; if (n !== undefined) (addrAt[n] = addrAt[n] || []).push(a); });
    var loc = WDL.picking.locations(plan, res.stockSet || null, res.assignment || null);
    var stop = 0, prev = null, rows = tour.seq.map(function (st) {
      if (st.node !== prev) stop++; prev = st.node;
      var cand = (addrAt[st.node] || []).filter(function (a) { return !loc || !loc[st.sku] || loc[st.sku].indexOf(a.id) >= 0; });
      var a = cand.sort(function (x, y) { return (x.levelIndex || 0) - (y.levelIndex || 0); })[0];
      return '<tr><td class="chk">☐</td><td>' + stop + '</td><td><b>' + esc(a ? a.code : '?') + '</b></td><td>' + esc(st.sku) + '</td><td>' + esc(tour.qtyBySku ? tour.qtyBySku[st.sku] : '') + '</td><td>' + esc(tour.linesBySku ? tour.linesBySku[st.sku] : '') + '</td></tr>';
    }).join('');
    return page(__('Toplama listesi — {0}', [label]), '<p>' + __('Siparişler: {0} · {1} durak · {2} m', [esc(tour.orders.join(', ')), tour.stops, Math.round(tour.distance)]) + '</p><table><tr><th class="chk">✓</th><th>' + __('Durak') + '</th><th>' + __('Adres') + '</th><th>SKU</th><th>' + __('Adet') + '</th><th>' + __('Satır') + '</th></tr>' + rows + '</table>');
  }

  WDL.toolsKit = { CALIB: CALIB, parseTime: parseTime, toursFromLog: toursFromLog, nnls: nnls, calibrate: calibrate, syntheticLog: syntheticLog, planDiff: planDiff, diffCsv: diffCsv, labelsHtml: labelsHtml, workOrderHtml: workOrderHtml, pickListHtml: pickListHtml };
})(globalThis.WDL = globalThis.WDL || {});
