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
  function snapshot(pick, tm) {
    var totals = pick.res.totals;
    return { at: pick.at, label: pick.label, src: pick.src, strategy: pick.strategy, lines: totals.lines, unfound: totals.unfound, perOrderSec: tm.perOrderSec, hoursPerDay: tm.hoursPerDay, linesPerHour: tm.totalSec ? totals.found / (tm.totalSec / 3600) : 0, mPerLine: totals.avgPerLine, needed: tm.resources.neededPerShift, costPerYear: tm.costPerYear };
  }
  function record(lineageId, snap) {
    var k = 'kpi:' + lineageId;
    return WDL.db.getSetting(k).then(function (arr) { arr = (arr || []).concat([snap]).slice(-60); return WDL.db.setSetting(k, arr); });
  }

  function spark(vals, color) {
    if (vals.length < 2) return ('<small>' + __('eğilim için en az 2 çalıştırma') + '</small>');
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), w = 160, h = 34, r = mx - mn || 1;
    var pts = vals.map(function (v, i) { return (4 + i * (w - 8) / (vals.length - 1)).toFixed(1) + ',' + (h - 4 - (v - mn) / r * (h - 8)).toFixed(1); });
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="' + __a('eğilim') + '"><polyline points="' + pts.join(' ') + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linejoin="round"/><circle cx="' + pts[pts.length - 1].split(',')[0] + '" cy="' + pts[pts.length - 1].split(',')[1] + '" r="3" fill="' + color + '"/></svg>';
  }

  /** R24 Darboğaz ve israf: yöneticinin ilk sorusu "gün yetişiyor mu, nerede tıkanıyor?"; sayılar Günlük Akış sonucundan */
  function dayBlock() {
    var A = WDL.simViews.api, V = WDL.dayViews, L = V && V.last();
    if (!V) return '';
    if (!L) {
      return '<div class="card" data-dash="day"><h3>' + __('Darboğaz ve israf') + '</h3><p>' + (A.ready() ? __('Bir günü baştan sona çalıştırın: siparişler yetişiyor mu, iş nerede bekliyor, zaman nereye gidiyor?') : __('Adres, stok ve sipariş hazır olunca bir gün baştan sona çalıştırılır; darboğaz ve kayıp burada görünür.')) + '</p><div class="btnrow"><button type="button" class="btn primary" data-go="dayflow">' + __('Günlük Akış\'a git') + '</button></div></div>';
    }
    var x = L.res, lead = x.avgLeadH || 1, sum = { v: 0, m: 0, w: 0 };
    V.PART.forEach(function (p) { sum[p[2]] += x.parts[p[0]] / lead; });
    return '<div class="card" data-dash="day"><h3>' + (L.d.date ? __('Darboğaz ve israf — {0}', [L.d.date]) : __('Darboğaz ve israf')) + '</h3>' + L.stale + '<div class="info' + (L.verdict.bad ? ' warn' : '') + '"><b>' + L.verdict.text + '</b> ' + L.verdict.more + '</div>'
      + '<p style="margin:10px 0 4px">' + __('Bir siparişin zamanı ({0}):', [TM.fmtDuration(x.avgLeadH * 3600)]) + ' ' + ['v', 'm', 'w'].map(function (k) { return '<span style="white-space:nowrap;margin-right:12px"><span aria-hidden="true" style="display:inline-block;width:10px;height:10px;border-radius:2px;background:' + V.KIND[k][1] + '"></span> ' + V.KIND[k][0] + ' <b data-dashk="' + k + '">' + U.pctText(sum[k]) + '</b></span>'; }).join('') + '</p><div aria-hidden="true" style="display:flex;height:14px;border-radius:4px;overflow:hidden">' + ['v', 'm', 'w'].map(function (k) { return '<span style="width:' + (100 * sum[k]).toFixed(2) + '%;background:' + V.KIND[k][1] + ';box-shadow:inset -1px 0 #fff"></span>'; }).join('') + '</div>'
      + (L.waste ? '<p style="margin-top:8px">' + __('{0}En büyük kayıp: {1}{2} (sürenin {3} kadarı). Denenebilir: {4}.', ['<b>', L.waste.label, '</b>', U.pctText(L.waste.share), L.waste.lever]) + '</p>' : '') + '<div class="btnrow"><button type="button" class="btn" data-go="dayflow">' + __('Ayrıntı: Günlük Akış') + '</button></div></div>';
  }

  function render(el) {
    if (!el || !store.plan) return;
    var A = WDL.simViews.api, p = store.plan, s = WDL.simViews.state, occ = store.occupancy, oc = occ ? occ.counts : null;
    var active = oc ? oc.empty + oc.zero + oc.stocked + oc.full + oc.over : 0, used = oc ? oc.zero + oc.stocked + oc.full + oc.over : 0;
    var lp = s && s.lastPick && s.lineage === p.lineageId ? TM.compute(s.lastPick.res.totals, s.time, WDL.simViews.api.daysInData()) : null;
    var t = lp && s.lastPick.res.totals, miss = t && t.unfound ? ' · ' + __('{0} satır eksik', [t.unfound]) : '', none = s && s.pickNote ? __('son sonuç güncel değil') : __('toplama simülasyonu yok');
    var lab = WDL.labViews ? WDL.labViews.state : null, conf = WDL.labViews && s ? WDL.labViews.confidence(s.time) : null;
    var tiles = [
      [__('Adres'), Object.keys(p.addresses || {}).length.toLocaleString('tr-TR'), (active ? __('%{0} dolu', [Math.round(100 * used / active)]) : __('stok yüklü değil')) + (oc && oc.invalid ? ' · ' + __('{0} geçersiz', [oc.invalid]) : '')],
      [__('Sipariş başı süre'), lp ? TM.fmtDuration(lp.perOrderSec) : '—', lp ? __('{0} kişi-saat/gün', [n1(lp.hoursPerDay)]) + miss : none, lp ? '' : 'picking'],
      [__('Satır / kişi-saat'), lp ? Math.round(lp.resources.modelLinesPerHour).toLocaleString('tr-TR') : '—', lp ? __('model, mola ve bekleme hariç') : ''],
      [__('Gereken toplamacı'), lp ? n1(lp.resources.neededPerShift) : '—', lp && s.time.pickers ? __('mevcut {0} · yük %{1}', [s.time.pickers, Math.round(100 * (lp.resources.load || 0))]) : __('vardiya başı')],
      [__('Yıllık toplama maliyeti'), lp && lp.costPerYear !== null ? Math.round(lp.costPerYear).toLocaleString('tr-TR') + ' TL' : '—', !lp ? '' : lp.costPerYear === null ? __('saatlik maliyet girilmedi; gir') : __('{0} TL/sa', [s.time.hourlyCost]) + miss, lp && lp.costPerYear === null ? 'picking' : ''],
      [__('İkmal yükü'), lab && lab.rep.res ? __('{0} sa/gün', [n1(lab.rep.res.hoursPerDay)]) : '—', lab && lab.rep.res ? __('{0} görev', [Math.round(lab.rep.res.tasksPerDay)]) : __('Toplama → İkmal')],
      [__('Senaryo'), s ? String(s.scenarios.length) : '0', __('kayıtlı slotting senaryosu')],
      [__('Model güveni'), conf ? conf.label : '—', conf ? conf.text : '']
    ];
    var h = '<h2 style="margin-top:8px">' + __('Yönetim panosu') + '</h2>' + (lp ? A.staleNote(s.lastPick.st) : s && s.pickNote ? '<div class="info warn" style="margin:8px 0">' + __('Son toplama sonucu gösterilmiyor: {0}. Toplama Simülasyonu\'nu yeniden çalıştırın.', [esc(s.pickNote)]) + '</div>' : '')
      + (t && t.unfound ? '<div class="info warn" style="margin:8px 0">' + __('{0} / {1} sipariş satırının adresi bulunamadı; süre, toplamacı ve maliyet bu satırları içermiyor, gerçek iş yükü daha yüksektir.', [t.unfound, t.lines]) + '</div>' : '') + dayBlock() + '<div class="dash" style="margin-top:12px">' + tiles.map(function (t) { return '<div class="tile"><span>' + esc(t[0]) + '</span><b>' + esc(t[1]) + '</b><small title="' + esc(t[2]) + '">' + (t[3] ? '<a href="#" data-go="' + t[3] + '">' + esc(t[2]) + '</a>' : esc(t[2])) + '</small></div>'; }).join('') + '</div><div id="dashTrend"><p class="hint">' + __('Eğilim yükleniyor…') + '</p></div>';
    el.innerHTML = h;
    WDL.db.getSetting('kpi:' + p.lineageId).then(function (arr) {
      arr = arr || []; var t = document.getElementById('dashTrend'); if (!t) return;
      if (!arr.length) { t.innerHTML = ('<p class="hint">' + __('Eğilim: henüz toplama simülasyonu kaydı yok. Her çalıştırma bir nokta ekler.') + '</p>'); return; }
      var last = arr.slice(-12), z = last.length - 1;
      // Son nokta ekrandaki sonuçsa karttaki değerle aynı olsun (süre/maliyet değerleri sonradan değişmiş olabilir)
      if (lp && last[z].at === s.lastPick.at) last[z] = Object.assign({}, last[z], snapshot(s.lastPick, lp));
      var share = function (x) { return x.lines ? (x.unfound || 0) / x.lines : 0; }, same = Math.abs(share(last[0]) - share(last[z])) < 1e-9;
      var ad = last[z].label; if (last[z].strategy) { try { ad = A.assignmentFor(last[z].src).label + ' · ' + WDL.picking.STRATEGIES[last[z].strategy].label; } catch (e) { /* silinmiş senaryo: kayıttaki ad */ } }
      t.innerHTML = '<h3>' + __('Eğilim (son {0} çalıştırma)', [last.length]) + '</h3><table class="simple"><tr><th>' + __('Gösterge') + '</th><th>' + __('Eğilim') + '</th><th>' + __('Son') + '</th><th>' + __('İlk → son') + '</th></tr>' + [[__('Sipariş başı süre (sn)'), 'perOrderSec', '#256abf'], [__('Kişi-saat / gün'), 'hoursPerDay', '#256abf'], [__('Satır başı yürüme (m)'), 'mPerLine', '#d06a1b'], [__('Gereken toplamacı'), 'needed', '#067647']].map(function (k) {
          var v = last.map(function (x) { return x[k[1]] || 0; }), d = v[0] ? v[v.length - 1] / v[0] - 1 : 0;
          return '<tr><td>' + k[0] + '</td><td>' + spark(v, k[2]) + '</td><td>' + n1(v[v.length - 1]) + '</td><td>' + (same && z > 0 ? U.pctText(d, 0, true) : '—') + '</td></tr>';
        }).join('') + '</table>' + (same ? '' : '<div class="info warn" style="margin-top:8px">' + __('Yüzde hesaplanmadı: ilk çalıştırmada {0}, sonuncuda {1} sipariş satırı bulunamadı. Bulunamayan satır süreye girmediği için düşüş iyileşme sayılmaz.', [last[0].unfound || 0, last[z].unfound || 0]) + '</div>') + '<p class="hint">' + __('Son çalıştırma: {0} · {1}', [esc(ad), new Date(last[last.length - 1].at).toLocaleString('tr-TR')]) + '</p>';
    });
  }

  WDL.dashboard = { render: render, record: record, snapshot: snapshot };
})(globalThis.WDL = globalThis.WDL || {});
