/*
 * WDL — Yönetim panosu (Genel Bakış). Tek ekranda temel göstergeler ve zaman içindeki eğilim.
 * Her toplama simülasyonu çalıştırıldığında gösterge anlık görüntüsü plan soyuna kaydedilir (settings 'kpi:<soy>',
 * en çok 60 kayıt). Değerler modeldir; model güveni rozeti kalibrasyon durumunu söyler.
 */
(function (WDL) {
  'use strict';
  var store = WDL.store, TM = WDL.timeModel, U = WDL.util;
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function n1(x) { return x === null || x === undefined || !isFinite(x) ? '—' : U.round(x, 1).toLocaleString('tr-TR'); }

  /** Toplama sonucundan gösterge kaydı */
  function snapshot(label, totals, tm) {
    return { at: new Date().toISOString(), label: label, perOrderSec: tm.perOrderSec, hoursPerDay: tm.hoursPerDay, linesPerHour: tm.totalSec ? totals.found / (tm.totalSec / 3600) : 0, mPerLine: totals.avgPerLine, needed: tm.resources.neededPerShift, costPerYear: tm.costPerYear };
  }
  function record(lineageId, snap) {
    var k = 'kpi:' + lineageId;
    return WDL.db.getSetting(k).then(function (arr) { arr = (arr || []).concat([snap]).slice(-60); return WDL.db.setSetting(k, arr); });
  }

  function spark(vals, color) {
    if (vals.length < 2) return '<small>eğilim için en az 2 çalıştırma</small>';
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), w = 160, h = 34, r = mx - mn || 1;
    var pts = vals.map(function (v, i) { return (4 + i * (w - 8) / (vals.length - 1)).toFixed(1) + ',' + (h - 4 - (v - mn) / r * (h - 8)).toFixed(1); });
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="eğilim"><polyline points="' + pts.join(' ') + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linejoin="round"/><circle cx="' + pts[pts.length - 1].split(',')[0] + '" cy="' + pts[pts.length - 1].split(',')[1] + '" r="3" fill="' + color + '"/></svg>';
  }

  function render(el) {
    if (!el || !store.plan) return;
    var p = store.plan, s = WDL.simViews.state, occ = store.occupancy, oc = occ ? occ.counts : null;
    var active = oc ? oc.empty + oc.zero + oc.stocked + oc.full + oc.over : 0, used = oc ? oc.zero + oc.stocked + oc.full + oc.over : 0;
    var lp = s && s.lastPick && s.lineage === p.lineageId ? TM.compute(s.lastPick.res.totals, s.time, WDL.simViews.api.daysInData()) : null;
    var lab = WDL.labViews ? WDL.labViews.state : null, conf = WDL.labViews && s ? WDL.labViews.confidence(s.time) : null;
    var tiles = [
      ['Adres', Object.keys(p.addresses || {}).length.toLocaleString('tr-TR'), (active ? '%' + Math.round(100 * used / active) + ' dolu' : 'stok yüklü değil')],
      ['Sipariş başı süre', lp ? TM.fmtDuration(lp.perOrderSec) : '—', lp ? n1(lp.hoursPerDay) + ' kişi-saat/gün' : 'toplama simülasyonu yok'],
      ['Satır / kişi-saat', lp ? Math.round(lp.resources.modelLinesPerHour).toLocaleString('tr-TR') : '—', lp ? 'model' : ''],
      ['Gereken toplamacı', lp ? n1(lp.resources.neededPerShift) : '—', lp && s.time.pickers ? 'mevcut ' + s.time.pickers + ' · yük %' + Math.round(100 * (lp.resources.load || 0)) : 'vardiya başı'],
      ['Yıllık toplama maliyeti', lp ? Math.round(lp.costPerYear).toLocaleString('tr-TR') + ' TL' : '—', lp ? s.time.hourlyCost + ' TL/sa' : ''],
      ['İkmal yükü', lab && lab.rep.res ? n1(lab.rep.res.hoursPerDay) + ' sa/gün' : '—', lab && lab.rep.res ? Math.round(lab.rep.res.tasksPerDay) + ' görev' : 'Toplama → İkmal'],
      ['Senaryo', s ? String(s.scenarios.length) : '0', 'kayıtlı slotting senaryosu'],
      ['Model güveni', conf ? conf.label : '—', conf ? conf.text.slice(0, 60) + (conf.text.length > 60 ? '…' : '') : '']
    ];
    var h = '<h2 style="margin-top:8px">Yönetim panosu</h2><div class="dash">' + tiles.map(function (t) { return '<div class="tile"><span>' + esc(t[0]) + '</span><b>' + esc(t[1]) + '</b><small>' + esc(t[2]) + '</small></div>'; }).join('') + '</div><div id="dashTrend"><p class="hint">Eğilim yükleniyor…</p></div>';
    el.innerHTML = h;
    WDL.db.getSetting('kpi:' + p.lineageId).then(function (arr) {
      arr = arr || []; var t = document.getElementById('dashTrend'); if (!t) return;
      if (!arr.length) { t.innerHTML = '<p class="hint">Eğilim: henüz toplama simülasyonu kaydı yok. Her çalıştırma bir nokta ekler.</p>'; return; }
      var last = arr.slice(-12);
      t.innerHTML = '<h3>Eğilim (son ' + last.length + ' çalıştırma)</h3><table class="simple"><tr><th>Gösterge</th><th>Eğilim</th><th>Son</th><th>İlk → son</th></tr>' +
        [['Sipariş başı süre (sn)', 'perOrderSec', '#256abf'], ['Kişi-saat / gün', 'hoursPerDay', '#256abf'], ['Satır başı yürüme (m)', 'mPerLine', '#d06a1b'], ['Gereken toplamacı', 'needed', '#067647']].map(function (k) {
          var v = last.map(function (x) { return x[k[1]] || 0; }), d = v[0] ? v[v.length - 1] / v[0] - 1 : 0;
          return '<tr><td>' + k[0] + '</td><td>' + spark(v, k[2]) + '</td><td>' + n1(v[v.length - 1]) + '</td><td>' + (d > 0 ? '+' : '') + Math.round(100 * d) + '%</td></tr>';
        }).join('') + '</table><p class="hint">Son çalıştırma: ' + esc(last[last.length - 1].label) + ' · ' + new Date(last[last.length - 1].at).toLocaleString('tr-TR') + '</p>';
    });
  }

  WDL.dashboard = { render: render, record: record, snapshot: snapshot };
})(globalThis.WDL = globalThis.WDL || {});
