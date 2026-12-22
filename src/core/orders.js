/*
 * WDL — Sipariş seti (Aşama 4)
 * OrderSet { format: "wdl-order-set", schemaVersion: 1, id, name, lineageId, createdAt, lines: [{ orderId, sku, qty, date? }] }
 * date: 'YYYY-MM-DD' (isteğe bağlı) — dönem filtresi ve günlük ortalama için (P2.7)
 * Sipariş verisi de plandan ve stoktan bağımsız saklanır. Testlerde yalnızca sentetik sipariş kullanılır.
 */
(function (WDL) {
  'use strict';
  var U = WDL.util;

  function createSet(opts) {
    opts = opts || {};
    return { format: 'wdl-order-set', schemaVersion: 1, id: U.newId('ord'), name: opts.name || __('Sipariş seti'), lineageId: opts.lineageId || null, createdAt: new Date().toISOString(), lines: [] };
  }

  /** Siparişlere göre gruplu görünüm: { orderId: [lines] } */
  function byOrder(set) {
    var m = {};
    set.lines.forEach(function (l) { (m[l.orderId] = m[l.orderId] || []).push(l); });
    return m;
  }

  function summary(set) {
    var o = byOrder(set), skus = {};
    set.lines.forEach(function (l) { skus[l.sku] = 1; });
    var n = Object.keys(o).length;
    return { orders: n, lines: set.lines.length, skus: Object.keys(skus).length, linesPerOrder: n ? set.lines.length / n : 0 };
  }

  /**
   * Sentetik sipariş üretimi: SKU seçimi Pareto benzeri (sıra^-skew) — az sayıda SKU siparişlerin çoğunu oluşturur.
   * skuPool: SKU listesi (genelde stok setindeki SKU'lar). Tohumlu → tekrarlanabilir.
   */
  function synthetic(skuPool, opts) {
    opts = opts || {};
    var n = opts.orders || 500, avgLines = opts.avgLines || 3, skew = opts.skew === undefined ? 1.1 : opts.skew, seed = opts.seed || 11;
    var days = opts.days === undefined ? 20 : opts.days, base = opts.startDate ? new Date(opts.startDate + 'T00:00:00Z') : new Date(Date.UTC(2026, 0, 5));
    var workDates = [];
    for (var dd = 0; workDates.length < Math.max(1, days); dd++) { var dt = new Date(base.getTime() + dd * 86400000), wd = dt.getUTCDay(); if (wd !== 0) workDates.push(dt.toISOString().slice(0, 10)); }
    function rnd() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }
    var pool = skuPool.slice();
    // Karıştır (popülerlik SKU koduna bağlı olmasın)
    for (var i = pool.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
    var w = pool.map(function (_, i) { return Math.pow(i + 1, -skew); }), total = w.reduce(function (a, b) { return a + b; }, 0), cum = [], acc = 0;
    w.forEach(function (x) { acc += x / total; cum.push(acc); });
    function pick() { var r = rnd(), lo = 0, hi = cum.length - 1; while (lo < hi) { var m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; } return pool[lo]; }
    var set = createSet({ name: opts.name || __('Sentetik siparişler'), lineageId: opts.lineageId });
    for (var o = 1; o <= n; o++) {
      var k = Math.max(1, Math.round(-Math.log(1 - rnd()) * avgLines)), used = {}, date = days ? workDates[Math.floor((o - 1) * workDates.length / n)] : undefined;
      for (var q = 0; q < k && q < pool.length; q++) {
        var s = pick(), tries = 0; while (used[s] && tries++ < 10) s = pick();
        if (used[s]) continue; used[s] = 1;
        var line = { orderId: 'S' + String(o).padStart(6, '0'), sku: s, qty: 1 + Math.floor(rnd() * 5) };
        if (date) line.date = date;
        set.lines.push(line);
      }
    }
    return set;
  }

  function exportCsv(set) {
    var k = set.lines.some(function (l) { return l.channel; });
    return U.csvText([['siparis_no', 'sku', 'miktar', 'tarih'].concat(k ? ['kanal'] : [])].concat(set.lines.map(function (l) { return [l.orderId, l.sku, l.qty, l.date || ''].concat(k ? [l.channel === 'ecom' ? 'eticaret' : l.channel === 'store' ? 'magaza' : ''] : []); })));
  }

  /** Satır başına olağan dışı miktar (karar 19 Aralık 2026): toptan depoda gerçek olabilir, sınır kuruma göre değişir; reddedilmez, uyarılır. */
  var UNUSUAL_QTY = 1000000;
  function fromCsv(rows, opts) {
    var res = { set: createSet(opts), rejected: [], unusual: [] };
    if (!rows.length) return res;
    var h = rows[0].map(WDL.util.headerKey);
    function col(names) { for (var i = 0; i < h.length; i++) if (names.indexOf(h[i]) >= 0) return i; return -1; }
    var co = col(['siparis_no', 'siparis', 'order', 'order_id', 'order_no']), cs = col(['sku', 'urun', 'item']), cq = col(['miktar', 'qty', 'adet', 'quantity']), cd = col(['tarih', 'date', 'siparis_tarihi', 'order_date']), ck = col(['kanal', 'channel', 'satis_kanali', 'sales_channel']);
    if (co < 0 || cs < 0) { res.rejected.push({ row: 1, reason: __('Başlıkta siparis_no ve sku sütunları olmalı') }); return res; }
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i], o = String(r[co] || '').trim(), s = String(r[cs] || '').trim(), hasQ = cq >= 0 && String(r[cq] === undefined || r[cq] === null ? '' : r[cq]).trim() !== '', q = hasQ ? U.parseNum(r[cq]) : 1;
      if (!o || !s) { res.rejected.push({ row: i + 1, reason: __('sipariş no veya SKU boş') }); continue; }
      if (!(q > 0) || !isFinite(q)) { res.rejected.push({ row: i + 1, reason: __('miktar geçersiz: {0}', [r[cq]]) }); continue; }
      if (q > UNUSUAL_QTY) res.unusual.push({ row: i + 1, qty: q });   // karar 19 Aralık 2026: kabul edilir, önizlemede uyarılır
      var line = { orderId: o, sku: s, qty: q };
      if (cd >= 0 && String(r[cd] || '').trim()) {
        var dv = normDate(r[cd]);
        if (!dv) { res.rejected.push({ row: i + 1, reason: __('tarih okunamadı: {0}', [r[cd]]) }); continue; }
        line.date = dv;
      }
      if (ck >= 0) { var ch = channelOf(r[ck]); if (ch) line.channel = ch; }
      res.set.lines.push(line);
    }
    return res;
  }

  /** Satış kanalı (isteğe bağlı): 'ecom' | 'store' | null. Tanınmayan değer satırı reddettirmez; kanal boş kalır. */
  function channelOf(v) {
    var t = String(v === undefined || v === null ? '' : v).trim().toLocaleLowerCase('tr').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/\u0307/g, '');
    if (!t) return null;
    if (/^(e[- ]?(tic|com)|web|online|internet|site|app|mobil)/.test(t)) return 'ecom';
    return /^(mag|store|shop|bayi|sube|şube|retail|perakende)/.test(t) ? 'store' : null;
  }

  /** 'YYYY-MM-DD', 'GG.AA.YYYY', 'GG/AA/YYYY' veya Excel seri günü → 'YYYY-MM-DD' */
  function normDate(v) {
    var t = String(v).trim(), m, d = null;
    if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t))) d = m[1] + '-' + m[2] + '-' + m[3];
    else if ((m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(t))) d = m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
    if (d) return U.isDate(d) ? d : null;   // takvimde olmayan gün (31 Şubat, 13. ay) reddedilir
    if (/^\d{5}(\.\d+)?$/.test(t)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 86400000).toISOString().slice(0, 10);
    return null;
  }

  /** Dönem filtresi (from/to dahil; boşsa sınırsız). Tarihi olmayan satırlar filtre varken dışarıda kalır. */
  function filterLines(set, from, to) {
    if (!from && !to) return set.lines;
    return set.lines.filter(function (l) { return l.date && (!from || l.date >= from) && (!to || l.date <= to); });
  }
  function dateRange(lines) {
    var d = {}; lines.forEach(function (l) { if (l.date) d[l.date] = 1; });
    var k = Object.keys(d).sort();
    return { days: k.length, from: k[0] || null, to: k[k.length - 1] || null };
  }

  function checkSet(s) {
    if (!s || s.format !== 'wdl-order-set' || !Array.isArray(s.lines)) throw new Error(__('Bu dosya bir WDL sipariş seti değil.'));
    return s;
  }

  WDL.orders = { channelOf: channelOf, normDate: normDate, filterLines: filterLines, dateRange: dateRange, createSet: createSet, byOrder: byOrder, summary: summary, synthetic: synthetic, exportCsv: exportCsv, fromCsv: fromCsv, checkSet: checkSet, UNUSUAL_QTY: UNUSUAL_QTY };
})(globalThis.WDL = globalThis.WDL || {});
