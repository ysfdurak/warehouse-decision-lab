/*
 * WDL — Raf ön görünümü (kat × göz ızgarası) (Görselleştirme)
 * Seçili rafın her erişim yüzü için: satırlar raf katları (üstte en üst kat), sütunlar göz / palet pozisyonu / bölme.
 * Renk: doluluk durumu, ağırlık kullanımı veya (açıksa) ısı haritası değeri. Salt okunur.
 */
(function (WDL) {
  'use strict';
  var store = WDL.store, C = WDL.capacity;
  var mode = 'occupancy';

  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var STATE = {
    empty: ['#ffffff', __('Boş')], zero: ['#fef0c7', __('Sıfır stok (yer dolu)')], stocked: ['#9ec5f4', __('Stoklu')], full: ['#256abf', __('Tam dolu')], over: ['#d92d20', __('Kapasite aşımı')], inactive: ['#e4e7ec', __('Pasif göz')]
  };

  function cellInfo(a, eff) {
    var occ = store.occupancy && store.occupancy.byAddress[a.id], cap = eff(a), heat = WDL.renderer.overlay.heat;
    var st = a.status === 'inactive' && !occ ? 'inactive' : occ ? occ.state : 'empty', fill, fg = '#1d2430';
    if (mode === 'heat' && heat && heat.metric !== 'traffic') {
      var v = heat.byAddress[a.id] || 0; fill = v > 0 ? WDL.heat.color(WDL.heat.norm(v, heat.max.address)) : '#ffffff';
      if (WDL.heat.norm(v, heat.max.address) > 0.6) fg = '#fff';
    } else if (mode === 'weight') {
      var w = occ ? occ.weightKg : 0, t = cap.maxWeightKg ? w / cap.maxWeightKg : 0;
      fill = !occ ? '#ffffff' : !cap.maxWeightKg ? '#e4e7ec' : t > 1 ? '#d92d20' : WDL.heat.color(Math.min(1, t) * 0.8);
      if (t > 0.75) fg = '#fff';
    } else { fill = STATE[st][0]; if (st === 'full' || st === 'over') fg = '#fff'; }
    var tip = __('{0} · {1} · kapasite {2} taşıyıcı{3}', [a.code, STATE[st][1], cap.carriers, cap.maxWeightKg ? ', ' + cap.maxWeightKg + ' kg' : '']);
    if (occ) tip += '\n' + __('{0}\nAğırlık: {1} kg', [occ.carriers.map(function (c) { return c.id + ': ' + (c.lines || []).map(function (l) { return l.sku + ' × ' + l.qty; }).join(', '); }).join('\n'), Math.round(occ.weightKg)]);
    if (heat && heat.byAddress[a.id]) tip += '\n' + heat.label + ': ' + Math.round(heat.byAddress[a.id] * 10) / 10 + ' ' + heat.unit;
    return { fill: fill, fg: fg, tip: tip, n: occ ? occ.carriers.length : 0 };
  }

  function faceGrid(r, face, list, eff) {
    var ppb = Math.max(1, r.positionsPerBay || 1), spp = Math.max(1, r.slotsPerPosition || 1), cols = r.bayCount * ppb * spp;
    var levels = {}; list.forEach(function (a) { if (a.sub === undefined || a.sub === null) levels[a.levelIndex] = a.level; else if (levels[a.levelIndex] === undefined) levels[a.levelIndex] = Math.floor(a.level / 10); });
    var lvIdx = Object.keys(levels).map(Number).sort(function (x, y) { return y - x; });
    var cell = {}; list.forEach(function (a) { var k = a.levelIndex + '|' + ((a.bay * ppb + a.pos) * spp + (a.sub !== undefined && a.sub !== null ? 0 : a.slot)); (cell[k] = cell[k] || []).push(a); });
    var aisle = r.faces[face] && r.faces[face].aisleId && store.plan.objects[r.faces[face].aisleId];
    var h = '<h3 style="margin:12px 0 6px">' + __('{0} yüzü{1}', [face, aisle ? ' ' + __('— koridor {0}', [esc(aisle.code || '')]) : (' ' + __('— koridora bağlı değil'))]) + '</h3><div class="rv-wrap"><table class="rv"><tr><th></th>';
    for (var b = 0; b < r.bayCount; b++) h += '<th colspan="' + (ppb * spp) + '" class="rv-bay">' + __('Göz {0}', [b + 1]) + '</th>';
    h += '</tr>';
    function td(a, edge) { var ci = cellInfo(a, eff); return '<td class="' + edge + '" style="background:' + ci.fill + ';color:' + ci.fg + '" title="' + esc(ci.tip) + '">' + esc(a.position) + (ci.n > 1 ? '<sup>' + ci.n + '</sup>' : '') + '</td>'; }
    lvIdx.forEach(function (li) {
      h += '<tr><th class="rv-lv">' + __('Kat {0}', [esc(levels[li])]) + '</th>';
      for (var c = 0; c < cols; c++) {
        var arr = cell[li + '|' + c], edge = (c + 1) % (ppb * spp) === 0 ? 'rv-edge' : '';
        if (!arr) { h += '<td class="rv-none ' + edge + '" title="' + __a('Adres yok') + '"></td>'; continue; }
        if (arr[0].sub === undefined || arr[0].sub === null) { h += td(arr[0], edge); continue; }
        // Minirack eki: alt katlar × bölmeler iç ızgarası
        var subs = {}, slots = {}; arr.forEach(function (a) { subs[a.sub] = a.level; slots[a.slot] = 1; });
        var sk = Object.keys(subs).map(Number).sort(function (x, y) { return y - x; }), sl = Object.keys(slots).map(Number).sort(function (x, y) { return x - y; });
        var by = {}; arr.forEach(function (a) { by[a.sub + '|' + a.slot] = a; });
        h += '<td class="rv-ins ' + edge + '" title="' + __a('Minirack eki') + '"><table class="rv rv-inner">' + sk.map(function (j) { return '<tr><th class="rv-lv">' + esc(subs[j]) + '</th>' + sl.map(function (q) { var a = by[j + '|' + q]; return a ? td(a, '') : '<td class="rv-none"></td>'; }).join('') + '</tr>'; }).join('') + '</table></td>';
      }
      h += '</tr>';
    });
    return h + '</table></div>';
  }

  function legend() {
    var heat = WDL.renderer.overlay.heat;
    if (mode === 'heat' && heat) return '<div class="rv-leg">' + __('{0}: beyaz = yok → koyu turuncu = en çok ({1})', [esc(heat.label), esc(heat.source || '')]) + '</div>';
    if (mode === 'weight') return ('<div class="rv-leg">' + __('Ağırlık kullanımı: açık = az → koyu = sınıra yakın · kırmızı = aşım · gri = sınır tanımsız') + '</div>');
    return '<div class="rv-leg">' + Object.keys(STATE).map(function (k) { return '<span><i style="background:' + STATE[k][0] + '"></i>' + STATE[k][1] + '</span>'; }).join('') + '</div>';
  }

  function body(rid) {
    var r = store.plan.objects[rid], list = (store.addressIndex[rid] || []).slice(), eff = C.resolver(store.plan);
    var heat = WDL.renderer.overlay.heat;
    if (mode === 'heat' && !(heat && heat.metric !== 'traffic')) mode = 'occupancy';
    var h = '<p class="hint" style="margin:0">' + __('{0} adres · {1} göz × {2} pozisyon × {3} bölme. Hücre = adres (sıra no); üst simge = taşıyıcı sayısı. Üzerine gelince içerik.', [list.length, r.bayCount, r.positionsPerBay || 1, r.slotsPerPosition || 1]) + '</p><div class="btnrow"><label>' + __('Renk:') + ' <select id="rvMode"><option value="occupancy"' + (mode === 'occupancy' ? ' selected' : '') + '>' + __('Doluluk durumu') + '</option><option value="weight"' + (mode === 'weight' ? ' selected' : '') + '>' + __('Ağırlık kullanımı') + '</option>' + (heat && heat.metric !== 'traffic' ? '<option value="heat"' + (mode === 'heat' ? ' selected' : '') + '>' + __('Isı haritası ({0})', [esc(heat.label)]) + '</option>' : '') + '</select></label></div>';
    if (!store.stock) h += ('<div class="info warn">' + __('Stok seti yüklü değil; doluluk ve ağırlık boş görünür.') + '</div>');
    h += legend();
    ['A', 'B'].forEach(function (f) { var l = list.filter(function (a) { return a.face === f; }); if (l.length) h += faceGrid(r, f, l, eff); });
    return h;
  }

  function open(rid) {
    if (!store.plan.objects[rid]) return;
    var r = store.plan.objects[rid];
    WDL.dialogs.open('<header><h2>' + __('Raf ön görünümü — {0}', [esc(r.name || (WDL.model.RACK_TYPES[r.rackType || 'pallet'] || {}).label || __('Raf'))]) + '</h2><button class="btn" data-close>✕</button></header><div class="body single" id="rvBody">' + body(rid) + '</div><footer><button class="btn" data-close>' + __('Kapat') + '</button></footer>', function (root) {
      root.addEventListener('change', function (e) {
        if (e.target.id !== 'rvMode') return;
        mode = e.target.value; root.querySelector('#rvBody').innerHTML = body(rid);
      });
    });
  }

  WDL.rackView = { open: open };
})(globalThis.WDL = globalThis.WDL || {});
