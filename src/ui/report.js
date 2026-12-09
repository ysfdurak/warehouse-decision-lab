/*
 * WDL — Karar raporu (P1.4)
 * Karşılaştırma sonucunu; plan görüntüsü, varsayımlar, senaryo güncellik durumu ve doğrulama özetiyle
 * tek bir bağımsız HTML dosyasına yazar. Tarayıcıda "Yazdır → PDF olarak kaydet" ile PDF'e çevrilir.
 * Rapor yalnızca bu cihaza indirilir; hiçbir yere gönderilmez.
 */
(function (WDL) {
  'use strict';
  var G = WDL.geometry, M = WDL.model, U = WDL.util, TM = WDL.timeModel, store = WDL.store;
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var FILL = { rack: ['#d6e4f3', '#3a6ea5'], aisle: ['#f6f1e1', '#c9b98a'], wall: ['#3d4552', '#2a3039'], column: ['#6b7380', '#3d4552'], door: ['#f5a524', '#b56f00'], obstacle: ['#fde2df', '#b42318'], area: ['#eef2f6', '#98a2b3'] };

  /** Planın statik SVG görüntüsü (rapor ve dışa aktarım için). */
  function planSvg(plan, opts) {
    opts = opts || {};
    var S = plan.site, pad = 2, ow = S.width + 2 * pad, oh = S.depth + 2 * pad, fs = Math.max(0.6, Math.min(S.width, S.depth) / 60);
    var order = { area: 0, aisle: 1, door: 2, obstacle: 3, rack: 4, column: 5, wall: 6 };
    var objs = Object.values(plan.objects).filter(function (o) { return o.length > 0 && o.width > 0; }).sort(function (a, b) { return order[a.type] - order[b.type]; });
    var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + (-pad) + ' ' + (-pad) + ' ' + ow + ' ' + oh + '" style="width:100%;background:#fff"><rect x="0" y="0" width="' + S.width + '" height="' + S.depth + '" fill="#fbfbfc" stroke="#8a94a3" stroke-width="' + fs * 0.15 + '"/>';
    objs.forEach(function (o) {
      var c = FILL[o.type] || FILL.area, pts = G.corners(o).map(function (p) { return U.round(p.x, 2) + ',' + U.round(p.y, 2); }).join(' ');
      var fill = c[0];
      if (opts.rackFill && o.type === 'rack') fill = opts.rackFill[o.id] || '#ffffff';
      else if (opts.occupancy && o.type === 'rack' && opts.occupancy[o.id]) { var r = opts.occupancy[o.id], t = r.cap ? Math.min(1, r.placed / r.cap) : 0; fill = 'rgb(' + Math.round(242 - 211 * t) + ',' + Math.round(244 - 149 * t) + ',' + Math.round(247 - 79 * t) + ')'; }
      s += '<polygon points="' + pts + '" fill="' + fill + '" stroke="' + c[1] + '" stroke-width="' + fs * 0.08 + '"/>';
    });
    objs.forEach(function (o) {
      if (o.type === 'aisle' && o.code && o.addressable !== false) { var ct = G.center(o); s += '<text x="' + U.round(ct.x, 2) + '" y="' + U.round(ct.y, 2) + '" font-size="' + fs + '" text-anchor="middle" dominant-baseline="central" font-family="Arial" font-weight="700" fill="#5c4a14">' + esc(o.code) + '</text>'; }
      if (o.type === 'area') { var ca = G.center(o); s += '<text x="' + U.round(ca.x, 2) + '" y="' + U.round(ca.y, 2) + '" font-size="' + fs * 0.9 + '" text-anchor="middle" dominant-baseline="central" font-family="Arial" fill="#475467">' + esc(o.name || M.AREA_SUBTYPES[o.subtype]) + '</text>'; }
    });
    if (opts.arrows && opts.arrows.length) {
      var aw = fs * 0.12;
      s += '<defs><marker id="arw" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#0b63ce"/></marker></defs>';
      opts.arrows.forEach(function (a) { s += '<line x1="' + U.round(a.x1, 2) + '" y1="' + U.round(a.y1, 2) + '" x2="' + U.round(a.x2, 2) + '" y2="' + U.round(a.y2, 2) + '" stroke="#0b63ce" stroke-width="' + aw + '" opacity="0.7" marker-end="url(#arw)"/>'; });
    }
    if (opts.route && opts.route.points.length > 1) s += '<polyline points="' + opts.route.points.map(function (p) { return U.round(p.x, 2) + ',' + U.round(p.y, 2); }).join(' ') + '" fill="none" stroke="#e0119d" stroke-width="' + fs * 0.25 + '"/>';
    return s + '</svg>';
  }

  function kv(rows) { return '<table class="kv">' + rows.map(function (r) { return '<tr><th>' + esc(r[0]) + '</th><td>' + r[1] + '</td></tr>'; }).join('') + '</table>'; }

  function build(compare, ctx) {
    var p = store.plan, t = compare.time, pr = t.profiles[t.profile], phys = WDL.validation.counts(store.physicalIssues());
    var stockIssues = store.issues.filter(function (i) { return i.layer === 'stock'; });
    var base = compare.rows[0], best = compare.rows.slice().sort(function (a, b) { return a.tm.totalSec - b.tm.totalSec; })[0];
    var saveH = base && best && base !== best ? base.tm.hoursPerDay - best.tm.hoursPerDay : 0;
    var css = 'body{font:13px/1.45 Arial,Helvetica,sans-serif;color:#1d2430;margin:24px;max-width:1000px}h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:22px 0 8px;border-bottom:1px solid #d9dee5;padding-bottom:4px}' +
      'table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #eceff3;padding:5px 6px;text-align:left;font-size:12px}table.kv th{width:38%;color:#5f6b7a;font-weight:600}.lead{color:#5f6b7a}' +
      '.box{border:1px solid #d9dee5;border-radius:8px;padding:10px 12px;background:#f8fafc}.warn{color:#b54708}.ok{color:#067647}.btn{padding:6px 12px;border:1px solid #1f5fa8;background:#1f5fa8;color:#fff;border-radius:6px;cursor:pointer}@media print{.noprint{display:none}body{margin:10mm}}';
    var h = '<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>WDL karar raporu — ' + esc(p.name) + '</title><style>' + css + '</style></head><body>' +
      '<div class="noprint" style="text-align:right"><button class="btn" id="yazdir" type="button">Yazdır / PDF olarak kaydet</button></div>' +
      '<h1>Karar raporu — ' + esc(p.name) + '</h1><p class="lead">' + new Date().toLocaleString('tr-TR') + ' · plan v' + p.version + ' (' + (p.status === 'approved' ? 'onaylı' : 'taslak') + ', ' + (p.kind === 'scenario' ? 'senaryo' : 'operasyonel') + ') · Warehouse Decision Lab ' + esc(WDL.serialization.APP_VERSION) + '</p>';
    h += '<h2>Özet</h2><div class="box">' + (best && base && best !== base
      ? 'En iyi sonuç: <b>' + esc(best.label) + '</b>. Mevcut yerleşime göre sipariş başı süre <b>' + TM.fmtDuration(base.tm.perOrderSec) + ' → ' + TM.fmtDuration(best.tm.perOrderSec) + '</b>, günlük iş yükü <b>' + U.round(saveH, 1) + ' kişi-saat</b> azalır (yıllık ≈ <b>' + Math.round(saveH * t.hourlyCost * t.workDays).toLocaleString('tr-TR') + ' TL</b>).' +
        (best.moves ? ' Gereken hareket: ' + best.moves + ' (' + U.round(TM.moveEconomics(best.moves, saveH, t).hours, 1) + ' kişi-saat).' : '')
      : 'Karşılaştırılan yerleşimler arasında mevcut yerleşimden daha iyi bir sonuç yok.') +
      '<br><span class="warn">Sonuçlar modeldir; aşağıdaki varsayımlar ve "geçici" kurallar onaylanmadan karar dayanağı olarak kullanılmamalıdır.</span></div>';
    h += '<h2>Karşılaştırma</h2>' + WDL.simViews.compareTable(compare).replace(/style="color:var\(--ok\)"/g, 'class="ok"').replace(/style="color:var\(--danger\)"/g, 'class="warn"').replace(/style="color:var\(--warn\)"/g, 'class="warn"');
    h += '<h2>Plan</h2>' + planSvg(p, { occupancy: store.rackOccupancy });
    if (WDL.labViews) { var cf = WDL.labViews.confidence(compare.time); h += '<h2>Model güveni</h2><p><b>' + esc(cf.label) + '</b> — ' + esc(cf.text) + '</p>'; }
    h += '<h2>Varsayımlar</h2>' + kv([
      ['Sipariş seti', esc(compare.orderName) + (compare.period ? ' · dönem ' + esc(compare.period) : '')],
      ['Başlangıç / bitiş', esc(compare.startLabel)], ['Rota yöntemi', esc(((WDL.picking.STRATEGIES || {})[compare.strategy || 'nearest'] || { label: compare.strategy || 'En yakın sonraki lokasyon' }).label)], ['Parti', compare.batch + ' sipariş / tur'],
      ['Ekipman profili', esc(pr.label) + ' · ' + pr.speedMps + ' m/sn'],
      ['Sabit süreler', 'tur ' + t.perTourSec + ' sn · durak ' + t.perStopSec + ' sn · satır ' + t.perLineSec + ' sn · adet ' + t.perUnitSec + ' sn · kat başı ' + t.perLevelSec + ' sn'],
      ['Yanal mesafe / mesafe katsayısı', (t.lateral ? 'dahil' : 'hariç') + ' / ' + t.distanceFactor + (t.distanceFactor === 1 ? ' <span class="warn">(kalibre edilmedi)</span>' : '')],
      ['Günlük sipariş · iş günü · saatlik maliyet', (t.ordersPerDay || 'veriden') + ' · ' + t.workDays + ' gün · ' + t.hourlyCost + ' TL'],
      ['Palet hareketi', t.moveMin + ' dk / hareket'],
      ['ABC eşikleri', 'A %' + Math.round(ctx.rules.aShare * 100) + ' · A+B %' + Math.round(ctx.rules.bShare * 100) + ' (sipariş satır adedi) · kat cezası ' + ctx.rules.levelPenalty + ' m']
    ]);
    h += '<h2>Veri ve doğrulama durumu</h2>' + kv([
      ['Fiziksel plan', phys.error + ' hata · ' + phys.warning + ' uyarı'],
      ['Stok', store.stock ? Object.keys(store.stock.plan.carriers).length + ' taşıyıcı · ' + stockIssues.length + ' stok bulgusu' : 'stok seti yok'],
      ['Adres', Object.keys(p.addresses).length + ' adres'],
      ['Senaryo güncelliği', compare.rows.filter(function (r) { return r.stale && r.stale.length; }).map(function (r) { return esc(r.label) + ': ' + esc(r.stale.join(', ')); }).join('<br>') || '<span class="ok">tüm senaryolar güncel</span>']
    ]);
    h += '<p class="lead" style="margin-top:24px">Bu rapor yerel olarak üretildi; içerdiği veriler cihaz dışına gönderilmedi.</p>' +
      // İndirilen rapor ayrı bir belgedir; satır içi onclick yerine tek küçük betik (WDL sayfasının CSP denetimi satır içi işleyiciye izin vermez)
      '<scr' + 'ipt>document.getElementById("yazdir").addEventListener("click",function(){window.print();});</scr' + 'ipt></body></html>';
    return h;
  }

  function download(compare, ctx) {
    WDL.ui.downloadText(build(compare, ctx), 'wdl-karar-raporu-' + new Date().toISOString().slice(0, 10) + '.html', 'text/html');
  }

  WDL.report = { build: build, download: download, planSvg: planSvg };
})(globalThis.WDL = globalThis.WDL || {});
