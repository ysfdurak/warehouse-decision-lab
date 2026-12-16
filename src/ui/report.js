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

  function n1(x) { return U.round(x, 1).toLocaleString('tr-TR'); }
  function build(compare, ctx) {
    var p = store.plan, t = compare.time, pr = t.profiles[t.profile], phys = WDL.validation.counts(store.physicalIssues());
    var stockIssues = store.issues.filter(function (i) { return i.layer === 'stock'; });
    var base = compare.rows[0], old = compare.staleNow || [];
    // Daha çok satırı bulunamayan yerleşim daha kısa görünür: en iyi seçimine girmez
    var best = compare.rows.filter(function (r) { return r.t.found && r.t.unfound <= base.t.unfound; }).sort(function (a, b) { return a.tm.totalSec - b.tm.totalSec; })[0];
    var saveH = base && best && base !== best ? base.tm.hoursPerDay - best.tm.hoursPerDay : 0;
    var css = 'body{font:13px/1.45 Arial,Helvetica,sans-serif;color:#1d2430;margin:24px;max-width:1000px}h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:22px 0 8px;border-bottom:1px solid #d9dee5;padding-bottom:4px}' +
      'table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #eceff3;padding:5px 6px;text-align:left;font-size:12px}table.kv th{width:38%;color:#5f6b7a;font-weight:600}.lead{color:#5f6b7a}' +
      '.box{border:1px solid #d9dee5;border-radius:8px;padding:10px 12px;background:#f8fafc}.warn{color:#b54708}.ok{color:#067647}.btn{padding:6px 12px;border:1px solid #1f5fa8;background:#1f5fa8;color:#fff;border-radius:6px;cursor:pointer}@media print{.noprint{display:none}body{margin:10mm}}';
    var h = '<!DOCTYPE html><html lang="' + (window.DIL === 'en' ? 'en' : 'tr') + '"><head><meta charset="utf-8"><title>' + __('WDL karar raporu — {0}', [esc(p.name)]) + '</title><style>' + css + '</style></head><body><div class="noprint" style="text-align:right"><button class="btn" id="yazdir" type="button">' + __('Yazdır / PDF olarak kaydet') + '</button></div><h1>' + __('Karar raporu — {0}', [esc(p.name)]) + '</h1><p class="lead">' + __('{0} · plan v{1} ({2}, {3}) · Warehouse Decision Lab {4}', [new Date().toLocaleString('tr-TR'), p.version, p.status === 'approved' ? __('onaylı') : __('taslak'), p.kind === 'scenario' ? __('senaryo') : __('operasyonel'), esc(WDL.serialization.APP_VERSION)]) + '</p>';
    if (old.length) h += '<div class="box warn"><b>' + __('Bu rapordaki karşılaştırma güncel değil:') + '</b> ' + esc(old.join(', ')) + '. ' + __('Sayılar {0} tarihli karşılaştırmadan; karar vermeden önce yeniden karşılaştırın.', [new Date(compare.createdAt).toLocaleString('tr-TR')]) + '</div>';
    h += '<h2>' + __('Özet') + '</h2><div class="box">' + (best && base && best !== base
      ? __('En iyi sonuç:') + ' <b>' + esc(best.label) + '</b>' + __('. Mevcut yerleşime göre sipariş başı süre') + ' <b>' + TM.fmtDuration(base.tm.perOrderSec) + ' → ' + TM.fmtDuration(best.tm.perOrderSec) + '</b>' + (t.hourlyCost === null ? __(', günlük iş yükü {0}{1} kişi-saat{2} azalır. Saatlik maliyet girilmediği için TL karşılığı verilmedi.', ['<b>', n1(saveH), '</b>']) : __(', günlük iş yükü {0}{1} kişi-saat{2} azalır (yıllık ≈', ['<b>', n1(saveH), '</b>']) + ' <b>' + Math.round(saveH * t.hourlyCost * t.workDays).toLocaleString('tr-TR') + ' TL</b>).') + (best.moves ? ' ' + __('Gereken hareket: {0} ({1} kişi-saat).', [best.moves, n1(TM.moveEconomics(best.moves, saveH, t).hours)]) : '')
      : __('Karşılaştırılan yerleşimler arasında mevcut yerleşimden daha iyi bir sonuç yok.')) + '<br><span class="warn">' + __('Sonuçlar modeldir; aşağıdaki varsayımlar ve "geçici" kurallar onaylanmadan karar dayanağı olarak kullanılmamalıdır.') + '</span></div>';
    h += '<h2>' + __('Karşılaştırma') + '</h2>' + WDL.simViews.compareTable(compare).replace(/style="color:var\(--ok\)"/g, 'class="ok"').replace(/style="color:var\(--danger\)"/g, 'class="warn"').replace(/style="color:var\(--warn\)"/g, 'class="warn"');
    h += '<h2>' + __('Plan') + '</h2>' + planSvg(p, { occupancy: store.rackOccupancy });
    if (WDL.labViews) { var cf = WDL.labViews.confidence(compare.time); h += '<h2>' + __('Model güveni') + '</h2><p><b>' + esc(cf.label) + '</b> — ' + esc(cf.text) + '</p>'; }
    h += '<h2>' + __('Varsayımlar') + '</h2>' + kv([
      [__('Sipariş seti'), esc(compare.orderName) + (compare.period ? ' ' + __('· dönem {0}', [esc(compare.period)]) : '')],
      [__('Başlangıç / bitiş'), esc(compare.startLabel)], [__('Rota yöntemi'), esc(((WDL.picking.STRATEGIES || {})[compare.strategy || 'nearest'] || { label: compare.strategy || __('En yakın sonraki lokasyon') }).label)], [__('Parti'), __('{0} sipariş / tur', [compare.batch])],
      [__('Ekipman profili'), __('{0} · {1} m/sn', [esc(pr.label), pr.speedMps])],
      [__('Sabit süreler'), __('tur {0} sn · durak {1} sn · satır {2} sn · adet {3} sn · kat başı {4} sn', [t.perTourSec, t.perStopSec, t.perLineSec, t.perUnitSec, t.perLevelSec])],
      [__('Yanal mesafe / mesafe katsayısı'), (t.lateral ? __('dahil') : __('hariç')) + ' / ' + t.distanceFactor + (t.distanceFactor === 1 ? (' <span class="warn">' + __('(kalibre edilmedi)') + '</span>') : '')],
      [__('Günlük sipariş · iş günü · saatlik maliyet'), t.hourlyCost === null ? __('{0} · {1} gün · maliyet girilmedi', [t.ordersPerDay || __('veriden'), t.workDays]) : __('{0} · {1} gün · {2} TL', [t.ordersPerDay || __('veriden'), t.workDays, t.hourlyCost])],
      [__('Palet hareketi'), __('{0} dk / hareket', [t.moveMin])],
      [__('ABC eşikleri'), __('A %{0} · A+B %{1} (sipariş satır adedi) · kat cezası {2} m', [Math.round(ctx.rules.aShare * 100), Math.round(ctx.rules.bShare * 100), ctx.rules.levelPenalty])]
    ]);
    h += '<h2>' + __('Veri ve doğrulama durumu') + '</h2>' + kv([
      [__('Fiziksel plan'), __('{0} hata · {1} uyarı', [phys.error, phys.warning])],
      [__('Stok'), store.stock ? __('{0} taşıyıcı · {1} stok bulgusu', [Object.keys(store.stock.plan.carriers).length, stockIssues.length]) : __('stok seti yok')],
      [__('Adres'), __('{0} adres', [Object.keys(p.addresses).length])],
      [__('Senaryo güncelliği'), compare.rows.filter(function (r) { return r.stale && r.stale.length; }).map(function (r) { return esc(r.label) + ': ' + esc(r.stale.join(', ')); }).join('<br>') || ('<span class="ok">' + __('tüm senaryolar güncel') + '</span>')],
      [__('Karşılaştırma'), new Date(compare.createdAt).toLocaleString('tr-TR') + ' · ' + (old.length ? '<span class="warn">' + __('güncel değil: {0}', [esc(old.join(', '))]) + '</span>' : '<span class="ok">' + __('güncel') + '</span>')]
    ]);
    h += '<p class="lead" style="margin-top:24px">' + __('Bu rapor yerel olarak üretildi; içerdiği veriler cihaz dışına gönderilmedi.') + '</p><script>document.getElementById("yazdir").addEventListener("click",function(){window.print();});</script></body></html>';
    return h;
  }

  function download(compare, ctx) {
    WDL.ui.downloadText(build(compare, ctx), 'wdl-karar-raporu-' + new Date().toISOString().slice(0, 10) + '.html', 'text/html');
  }

  WDL.report = { build: build, download: download, planSvg: planSvg };
})(globalThis.WDL = globalThis.WDL || {});
