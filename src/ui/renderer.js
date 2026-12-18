/*
 * WDL — SVG çizim motoru
 *
 * Kamera: { cx, cy, scale }  (scale = metre başına ekran pikseli)
 * Dünya birimi metredir; SVG viewBox kamera ile hesaplanır.
 *
 * Performans:
 *  - Görünüm dışındaki nesneler çizilmez (culling).
 *  - Yakınlaştırma seviyesine göre detay: uzakta raf bloğu, yakında göz çizgileri ve etiketler.
 *  - Sürükleme sırasında yalnızca hareket eden nesneler yeniden çizilir.
 */
(function (WDL) {
  'use strict';
  var G = WDL.geometry, M = WDL.model, store = WDL.store;

  var svg, gGrid, gObj, gOver;
  var view = { cx: 30, cy: 20, scale: 10 };
  var overlay = { marquee: null, guides: [], ghost: null };
  var raf = null;

  var LOD = { bays: 5, rackLabel: 16, aisleLabel: 2.2, areaLabel: 1.2, addressLabel: 26, heatCells: 16 };

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function f(n) { return Math.round(n * 1000) / 1000; }

  function size() { var r = svg.getBoundingClientRect(); return { w: r.width || 800, h: r.height || 600 }; }

  function viewBoxRect() {
    var s = size();
    var w = s.w / view.scale, h = s.h / view.scale;
    return { x: view.cx - w / 2, y: view.cy - h / 2, w: w, h: h };
  }

  function applyViewBox() {
    var r = viewBoxRect();
    svg.setAttribute('viewBox', f(r.x) + ' ' + f(r.y) + ' ' + f(r.w) + ' ' + f(r.h));
  }

  function screenToWorld(clientX, clientY) {
    var b = svg.getBoundingClientRect(), r = viewBoxRect();
    return { x: r.x + (clientX - b.left) / view.scale, y: r.y + (clientY - b.top) / view.scale };
  }

  function worldToScreen(p) {
    var b = svg.getBoundingClientRect(), r = viewBoxRect();
    return { x: b.left + (p.x - r.x) * view.scale, y: b.top + (p.y - r.y) * view.scale };
  }

  function textEl(x, y, str, px, extra) {
    var fs = px / view.scale;
    return '<text x="' + f(x) + '" y="' + f(y) + '" font-size="' + f(fs) + '" text-anchor="middle" dominant-baseline="central"' + (extra || '') + '>' + esc(str) + '</text>';
  }

  /** Doluluk oranı → dolgu rengi (açık griden koyu maviye). */
  function occColor(ratio) {
    var t = Math.max(0, Math.min(1, ratio)), a = [242, 244, 247], b = [31, 95, 168];
    return 'rgb(' + a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); }).join(',') + ')';
  }

  function objectSvg(o) {
    var c = G.center(o), L = o.length, W = o.width, sc = view.scale;
    var hl = L / 2, hw = W / 2;
    var cls = 'obj o-' + o.type + (o.type === 'area' ? ' ' + (o.subtype || 'other') : '') + (o.status === 'inactive' ? ' inactive' : '');
    var sev = store.issueIndex[o.id];
    if (sev === 'error') cls += ' err'; else if (sev === 'warning') cls += ' warn';
    if (store.selection.indexOf(o.id) >= 0) cls += ' sel';
    var sw = sev === 'error' ? 2 : 1;
    var s = '<g class="' + esc(cls) + '" data-id="' + esc(o.id) + '" transform="translate(' + f(c.x) + ' ' + f(c.y) + ') rotate(' + f(o.rotation || 0) + ')">';
    if (!(L > 0) || !(W > 0)) {
      // Geçersiz ölçü: tıklanabilir küçük işaret
      return s + '<rect class="body" x="-0.3" y="-0.3" width="0.6" height="0.6" vector-effect="non-scaling-stroke" stroke-width="2"/></g>';
    }
    var occStyle = '', heat = overlay.heat, heatCells = '';
    if (heat && o.type === 'rack' && heat.metric !== 'traffic') {
      if (sc >= LOD.heatCells) { occStyle = ' style="fill:#fff"'; heatCells = heatCellsSvg(o, heat); }
      else { var hv = heat.byRack[o.id] || 0; occStyle = ' style="fill:' + (hv > 0 ? WDL.heat.color(WDL.heat.norm(hv, heat.max.rack)) : '#fff') + '"'; }
    } else if (heat && o.type === 'aisle' && heat.metric === 'traffic') {
      var av = heat.byAisle[o.id] || 0; if (av > 0) occStyle = ' style="fill:' + WDL.heat.color(WDL.heat.norm(av, heat.maxAisle)) + '"';
    } else if (o.type === 'rack' && store.showOccupancy && store.stock) {
      var ro = store.rackOccupancy[o.id];
      occStyle = ro && ro.cap ? ' style="fill:' + occColor(ro.placed / ro.cap) + (ro.over ? ';stroke:#b42318' : '') + '"' : ' style="fill:#fff"';
      if (ro && ro.over) sw = 2.5;
    }
    s += '<rect class="body" x="' + f(-hl) + '" y="' + f(-hw) + '" width="' + f(L) + '" height="' + f(W) + '" vector-effect="non-scaling-stroke" stroke-width="' + sw + '"' + occStyle + '/>' + heatCells;
    if (heat && occStyle && (o.type === 'rack' || o.type === 'aisle') && sc < LOD.heatCells) {
      var tv = o.type === 'rack' ? heat.byRack[o.id] : heat.byAisle[o.id];
      s += '<title>' + esc((o.type === 'rack' ? __('Raf') : __('Koridor {0}', [o.code || ''])) + ' · ' + heat.label + ': ' + fmtV(tv || 0) + ' ' + heat.unit) + '</title>';
    }
    var flip = (o.rotation % 360 + 360) % 360 > 90 && (o.rotation % 360 + 360) % 360 <= 270 ? ' transform="rotate(180 0 0)"' : '';
    if (o.type === 'rack') {
      var bw = L / Math.max(1, o.bayCount || 1);
      if (sc >= LOD.bays && o.bayCount > 1) {
        for (var i = 0; i < o.bayCount; i++) {
          var ov = (o.bayOverrides || {})[i];
          if (ov && ov.disabled) s += '<rect class="bay-off" x="' + f(-hl + i * bw) + '" y="' + f(-hw) + '" width="' + f(bw) + '" height="' + f(W) + '"/>';
          if (i > 0) s += '<line class="bay" x1="' + f(-hl + i * bw) + '" y1="' + f(-hw) + '" x2="' + f(-hl + i * bw) + '" y2="' + f(hw) + '" vector-effect="non-scaling-stroke"/>';
        }
      }
      // Erişim yüzü işaretleri (koridora bakan kenar)
      var t = Math.min(W * 0.22, 4 / sc + 0.04);
      if (o.faces && o.faces.A && o.faces.A.aisleId) s += '<rect class="face" x="' + f(-hl) + '" y="' + f(-hw) + '" width="' + f(L) + '" height="' + f(t) + '"/>';
      if (o.faces && o.faces.B && o.faces.B.aisleId) s += '<rect class="face" x="' + f(-hl) + '" y="' + f(hw - t) + '" width="' + f(L) + '" height="' + f(t) + '"/>';
      if (sc >= LOD.rackLabel && !(sc >= LOD.addressLabel && store.addressIndex[o.id])) s += '<g' + flip + '>' + textEl(0, 0, __('{0} göz × {1} kat', [o.bayCount || 0, o.levels || 0]), 10) + '</g>';
    } else if (o.type === 'aisle') {
      s += '<line class="mid" x1="' + f(-hl) + '" y1="0" x2="' + f(hl) + '" y2="0" vector-effect="non-scaling-stroke"/>';
      if (sc >= LOD.aisleLabel) {
        s += '<circle class="start" cx="' + f(-hl + Math.min(L * 0.1, 0.6)) + '" cy="0" r="' + f(Math.min(W * 0.25, 4 / sc)) + '"/>';
        var tx = '<g' + flip + '>' + textEl(0, 0, o.code || '(kodsuz)', 12, ' font-weight="700"') + '</g>';
        s += tx;
      }
    } else if (o.type === 'area' && sc >= LOD.areaLabel) {
      s += '<g' + flip + '>' + textEl(0, 0, o.name || M.AREA_SUBTYPES[o.subtype] || __('Alan'), 12) + '</g>';
    } else if ((o.type === 'obstacle' || o.type === 'door') && sc >= 8 && o.name) {
      s += '<g' + flip + '>' + textEl(0, o.type === 'door' ? -W / 2 - 8 / sc : 0, o.name, 10) + '</g>';
    }
    return s + '</g>';
  }

  function fmtV(v) { return (Math.round(v * 10) / 10).toLocaleString('tr-TR'); }

  /** Yakın görünüm: raf içinde göz hücreleri (katlar toplanır), raf yerel koordinatında */
  function heatCellsSvg(o, heat) {
    var arr = store.addressIndex[o.id]; if (!arr) return '';
    var bw = o.length / Math.max(1, o.bayCount), ppb = Math.max(1, o.positionsPerBay || 1), spp = Math.max(1, o.slotsPerPosition || 1), cw = bw / ppb / spp;
    var hl = o.length / 2, hw = o.width / 2, seen = {}, out = '', g = Math.min(cw * 0.08, 0.04), hasIns = {};
    arr.forEach(function (a) { if (a.sub !== undefined && a.sub !== null) hasIns[a.face + '|' + a.bay + '|' + a.pos] = 1; });
    arr.forEach(function (a) {
      var k = WDL.heat.cellKey(a); if (seen[k]) return; seen[k] = 1;
      var ins = a.sub !== undefined && a.sub !== null, n = ins ? a.insSlots || 3 : spp, w = bw / ppb / n;
      var v = heat.byCell[k] || 0, x = -hl + (a.bay + (a.pos + a.slot / n) / ppb) * bw;
      // Ekli sütunda: ek bölmeleri koridor tarafı yarıda, üstteki palet katları arka yarıda
      var split = hasIns[a.face + '|' + a.bay + '|' + a.pos], hh = split ? hw / 2 : hw;
      var y = a.face === 'A' ? (split && !ins ? -hw / 2 : -hw) : (split && ins ? hw / 2 : 0);
      out += '<rect x="' + f(x + g) + '" y="' + f(y + g) + '" width="' + f(w - 2 * g) + '" height="' + f(hh - 2 * g) + '" fill="' + (v > 0 ? WDL.heat.color(WDL.heat.norm(v, heat.max.cell)) : '#f6f7f9') + '"><title>' + esc((ins ? __('{0} (minirack eki, tüm alt katlar)', [a.code]) : __('{0} (tüm katlar)', [a.code])) + ' · ' + heat.label + ': ' + fmtV(v) + ' ' + heat.unit) + '</title></rect>';
    });
    return out;
  }

  /** Isı haritası lejantı (HTML, tuvalin üstünde) */
  function renderLegend() {
    var el = document.getElementById('heatLegend'); if (!el) return;
    var h = overlay.heat;
    if (!h) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    var lvl = h.metric === 'traffic' ? 'koridor' : view.scale >= LOD.heatCells ? __('göz (katlar toplamı)') : 'raf';
    var mx = h.metric === 'traffic' ? h.maxAisle : view.scale >= LOD.heatCells ? h.max.cell : h.max.rack;
    var stops = [0, 0.25, 0.5, 0.75, 1].map(function (t) { return WDL.heat.color(t); });
    el.classList.remove('hidden');
    el.innerHTML = '<div class="hl-top"><b>' + esc(h.label) + '</b><button type="button" id="heatClose" title="' + __a('Isı haritasını kapat') + '">×</button></div><div class="hl-sub">' + __('{0} · birim: {1}', [esc(h.source || ''), lvl]) + '</div><div class="hl-bar" style="background:linear-gradient(90deg,' + stops.join(',') + ')"></div><div class="hl-ax"><span>0</span><span>' + fmtV(mx / 4) + '</span><span>' + fmtV(mx) + ' ' + esc(h.unit) + '</span></div><div class="hl-sub">' + __('Karekök ölçek · beyaz = hiç yok · üzerine gelince değer') + '</div>';
  }

  function gridSvg(vr) {
    var p = store.plan, S = p.site, sc = view.scale;
    var out = '<rect class="site-floor" x="0" y="0" width="' + S.width + '" height="' + S.depth + '" vector-effect="non-scaling-stroke" stroke-width="1.5"/>';
    var ul = p.underlay;
    if (ul && ul.visible !== false && store.assetCache[ul.assetId]) {
      out += '<image href="' + store.assetCache[ul.assetId] + '" x="' + f(ul.x) + '" y="' + f(ul.y) + '" width="' + f(ul.widthM) + '" height="' + f(ul.heightM) + '" opacity="' + (ul.opacity === undefined ? 0.5 : ul.opacity) + '" preserveAspectRatio="none" pointer-events="none"/>';
    }
    var base = (p.settings && p.settings.gridStep) || 0.5;
    var steps = [base, 1, 2, 5, 10, 25, 50];
    var step = steps.filter(function (st) { return st * sc >= 10; })[0] || 100;
    var x0 = Math.max(0, Math.floor(vr.x / step) * step), x1 = Math.min(S.width, vr.x + vr.w);
    var y0 = Math.max(0, Math.floor(vr.y / step) * step), y1 = Math.min(S.depth, vr.y + vr.h);
    var lines = 0;
    for (var x = x0; x <= x1 && lines < 600; x += step, lines++) {
      var major = Math.abs(x / 10 - Math.round(x / 10)) < 1e-6;
      out += '<line class="grid-line' + (major ? ' major' : '') + '" x1="' + f(x) + '" y1="0" x2="' + f(x) + '" y2="' + S.depth + '" vector-effect="non-scaling-stroke"/>';
    }
    for (var y = y0; y <= y1 && lines < 1200; y += step, lines++) {
      var majorY = Math.abs(y / 10 - Math.round(y / 10)) < 1e-6;
      out += '<line class="grid-line' + (majorY ? ' major' : '') + '" x1="0" y1="' + f(y) + '" x2="' + S.width + '" y2="' + f(y) + '" vector-effect="non-scaling-stroke"/>';
    }
    // Ölçek etiketi: her 10 m'de bir eksen değeri
    if (sc >= 3) {
      for (var mx = 0; mx <= S.width; mx += sc >= 12 ? 5 : 10) if (mx >= vr.x && mx <= vr.x + vr.w) out += '<text x="' + mx + '" y="' + f(-6 / sc) + '" font-size="' + f(10 / sc) + '" text-anchor="middle" fill="#7a8494">' + mx + ' m</text>';
      for (var my = 0; my <= S.depth; my += sc >= 12 ? 5 : 10) if (my >= vr.y && my <= vr.y + vr.h) out += '<text x="' + f(-6 / sc) + '" y="' + my + '" font-size="' + f(10 / sc) + '" text-anchor="end" dominant-baseline="central" fill="#7a8494">' + my + '</text>';
    }
    return out;
  }

  var ORDER = { area: 0, aisle: 1, door: 2, obstacle: 3, rack: 4, column: 5, wall: 6, lift: 7 };

  function renderObjects() {
    var vr = viewBoxRect(), pad = 2;
    var box = { minX: vr.x - pad, minY: vr.y - pad, maxX: vr.x + vr.w + pad, maxY: vr.y + vr.h + pad };
    var all = Object.values(store.plan.objects).filter(function (o) {
      if (!(o.length > 0) || !(o.width > 0)) return true;
      return G.boxesIntersect(G.aabb(o), box);
    });
    // R21: yalnız etkin kat seçilebilir/çizilir; diğer katlar isteğe bağlı soluk (tıklanamaz)
    var multi = WDL.model.floorsOf(store.plan).length > 1, list = multi ? all.filter(function (o) { return store.onActiveFloor(o); }) : all;
    list.sort(function (a, b) { return (ORDER[a.type] || 0) - (ORDER[b.type] || 0); });
    var ghost = multi && store.showGhost ? '<g class="ghost" pointer-events="none">' + all.filter(function (o) { return !store.onActiveFloor(o) && o.length > 0; }).map(function (o) { var cs = G.corners(o); return '<polygon points="' + cs.map(function (p) { return f(p.x) + ',' + f(p.y); }).join(' ') + '" fill="#98a2b3" fill-opacity="0.12" stroke="#98a2b3" stroke-opacity="0.5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>'; }).join('') + '</g>' : '';
    var fl = multi ? WDL.model.floorsOf(store.plan).filter(function (x) { return x.id === store.floorId(); })[0] : null, mz = '';
    if (fl && fl.kind === 'mezzanine' && fl.bounds) mz = '<rect pointer-events="none" x="' + f(fl.bounds.x) + '" y="' + f(fl.bounds.y) + '" width="' + f(fl.bounds.w) + '" height="' + f(fl.bounds.h) + '" fill="none" stroke="#7a5af8" stroke-width="2" stroke-dasharray="10 6" vector-effect="non-scaling-stroke"><title>' + __('Asma kat sınırı: {0}', [esc(fl.name)]) + '</title></rect>';
    gObj.innerHTML = ghost + mz + list.map(objectSvg).join('') + addressLabels(list);
    gGrid.innerHTML = gridSvg(vr);
  }

  /** Yakın görünümde raf yüzlerine sıra numarası (yalnız zemin katı, en fazla 800 etiket). */
  function addressLabels(list) {
    if (view.scale < LOD.addressLabel || !WDL.addressing) return '';
    var out = '', n = 0, fs = 9 / view.scale;
    for (var i = 0; i < list.length && n < 800; i++) {
      var o = list[i]; if (o.type !== 'rack') continue;
      var arr = store.addressIndex[o.id]; if (!arr) continue;
      for (var j = 0; j < arr.length && n < 800; j++) {
        var a = arr[j]; if (a.levelIndex !== 0) continue;
        var w = WDL.addressing.slotWorld(store.plan, a); if (!w) continue;
        var stc = '';
        if (store.showOccupancy && store.occupancy) { var oc = store.occupancy.byAddress[a.id]; stc = ' s-' + (oc ? oc.state : 'empty'); }
        out += '<text class="adr-label' + (a.status === 'inactive' ? ' off' : '') + stc + '" x="' + f(w.x) + '" y="' + f(w.y) + '" font-size="' + f(fs) + '" text-anchor="middle" dominant-baseline="central">' + esc(a.position) + '</text>';
        n++;
      }
    }
    return out;
  }

  function handlesFor(o) {
    var sc = view.scale, hs = 10 / sc;
    var c = G.center(o), hl = o.length / 2, hw = o.width / 2;
    var s = '<g transform="translate(' + f(c.x) + ' ' + f(c.y) + ') rotate(' + f(o.rotation || 0) + ')">';
    var rotY = -hw - 28 / sc;
    s += '<line x1="0" y1="' + f(-hw) + '" x2="0" y2="' + f(rotY) + '" stroke="#0b63ce" vector-effect="non-scaling-stroke"/>';
    s += '<circle class="handle rot" data-handle="rot" cx="0" cy="' + f(rotY) + '" r="' + f(hs * 0.75) + '" vector-effect="non-scaling-stroke"/>';
    [-1, 0, 1].forEach(function (hx) {
      [-1, 0, 1].forEach(function (hy) {
        if (!hx && !hy) return;
        var big = (WDL.ui && WDL.ui.isTouch) ? 1.6 : 1;
        var size = hs * big;
        s += '<rect class="handle" data-handle="' + hx + ',' + hy + '" x="' + f(hx * hl - size / 2) + '" y="' + f(hy * hw - size / 2) + '" width="' + f(size) + '" height="' + f(size) + '" vector-effect="non-scaling-stroke"/>';
      });
    });
    return s + '</g>';
  }

  function renderOverlay() {
    var s = '', sel = store.selection, objs = store.plan.objects;
    sel.forEach(function (id) {
      var o = objs[id]; if (!o || !(o.length > 0) || !(o.width > 0)) return;
      var cs = G.corners(o);
      s += '<polygon class="sel-outline" points="' + cs.map(function (p) { return f(p.x) + ',' + f(p.y); }).join(' ') + '" vector-effect="non-scaling-stroke" stroke-width="2"/>';
    });
    if (sel.length === 1 && objs[sel[0]] && objs[sel[0]].length > 0 && objs[sel[0]].width > 0 && !store.isLocked()) s += handlesFor(objs[sel[0]]);
    if (overlay.marquee) {
      var m = overlay.marquee;
      s += '<rect class="marquee" x="' + f(Math.min(m.x0, m.x1)) + '" y="' + f(Math.min(m.y0, m.y1)) + '" width="' + f(Math.abs(m.x1 - m.x0)) + '" height="' + f(Math.abs(m.y1 - m.y0)) + '" vector-effect="non-scaling-stroke"/>';
    }
    overlay.guides.forEach(function (g) {
      var vr = viewBoxRect();
      if (g.axis === 'x') s += '<line class="guide" x1="' + f(g.v) + '" y1="' + f(vr.y) + '" x2="' + f(g.v) + '" y2="' + f(vr.y + vr.h) + '" vector-effect="non-scaling-stroke"/>';
      else s += '<line class="guide" x1="' + f(vr.x) + '" y1="' + f(g.v) + '" x2="' + f(vr.x + vr.w) + '" y2="' + f(g.v) + '" vector-effect="non-scaling-stroke"/>';
    });
    if (overlay.measure) {
      var ma = overlay.measure.a, mb = overlay.measure.b || ma, len = Math.hypot(mb.x - ma.x, mb.y - ma.y);
      s += '<line x1="' + f(ma.x) + '" y1="' + f(ma.y) + '" x2="' + f(mb.x) + '" y2="' + f(mb.y) + '" stroke="#0b63ce" stroke-width="2" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/>' +
        '<circle cx="' + f(ma.x) + '" cy="' + f(ma.y) + '" r="' + f(4 / view.scale) + '" fill="#0b63ce"/><circle cx="' + f(mb.x) + '" cy="' + f(mb.y) + '" r="' + f(4 / view.scale) + '" fill="#0b63ce"/>' +
        '<text x="' + f((ma.x + mb.x) / 2) + '" y="' + f((ma.y + mb.y) / 2 - 10 / view.scale) + '" font-size="' + f(12 / view.scale) + '" text-anchor="middle" fill="#0b3d75" font-weight="700" stroke="#fff" stroke-width="' + f(3 / view.scale) + '" paint-order="stroke">' + (Math.round(len * 100) / 100).toString().replace('.', ',') + ' m</text>';
    }
    if (overlay.route && overlay.route.points.length > 1) {
      var rp = overlay.route.points;
      s += '<polyline class="route-hint" points="' + rp.map(function (p) { return f(p.x) + ',' + f(p.y); }).join(' ') + '" fill="none" stroke="#e0119d" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke" opacity="0.85"/>';
      var rr = 5 / view.scale;
      s += '<circle cx="' + f(rp[0].x) + '" cy="' + f(rp[0].y) + '" r="' + f(rr * 1.6) + '" fill="#067647"/>';
      (overlay.route.stops || []).forEach(function (p, i) {
        s += '<circle cx="' + f(p.x) + '" cy="' + f(p.y) + '" r="' + f(rr * 1.4) + '" fill="#fff" stroke="#e0119d" vector-effect="non-scaling-stroke" stroke-width="2"/>' +
          '<text x="' + f(p.x) + '" y="' + f(p.y) + '" font-size="' + f(9 / view.scale) + '" text-anchor="middle" dominant-baseline="central" fill="#7a0b57" font-weight="700" pointer-events="none">' + (i + 1) + '</text>';
      });
    }
    if (overlay.anim) {
      var an = overlay.anim, r0 = 7 / view.scale;
      (overlay.route && overlay.route.stops || []).forEach(function (p, i) {
        if (i < an.done) s += '<circle cx="' + f(p.x) + '" cy="' + f(p.y) + '" r="' + f(r0 * 1.2) + '" fill="#067647" opacity="0.85"/>';
      });
      s += '<circle cx="' + f(an.x) + '" cy="' + f(an.y) + '" r="' + f(r0 * 1.5) + '" fill="#e0119d" stroke="#fff" stroke-width="2" vector-effect="non-scaling-stroke"/>' +
        '<circle cx="' + f(an.x) + '" cy="' + f(an.y) + '" r="' + f(r0 * 0.5) + '" fill="#fff"/>';
    }
    if (overlay.focus) {
      overlay.focus.forEach(function (id) {
        var o = objs[id]; if (!o || !(o.length > 0)) return;
        var b = G.aabb(o), p = 6 / view.scale;
        s += '<rect class="err-outline" x="' + f(b.minX - p) + '" y="' + f(b.minY - p) + '" width="' + f(b.maxX - b.minX + 2 * p) + '" height="' + f(b.maxY - b.minY + 2 * p) + '" vector-effect="non-scaling-stroke" stroke-width="2"/>';
      });
    }
    gOver.innerHTML = s;
  }

  function render() {
    if (!store.plan || !svg) return;
    applyViewBox();
    renderObjects();
    renderOverlay();
    renderLegend();
  }

  function requestRender() {
    if (raf) return;
    raf = requestAnimationFrame(function () { raf = null; render(); });
  }

  /** Sürükleme sırasında yalnız belirli nesneleri güncelle. */
  function updateObjects(ids) {
    ids.forEach(function (id) {
      var o = store.plan.objects[id]; if (!o) return;
      var el = gObj.querySelector('[data-id="' + CSS.escape(String(id)) + '"]');
      if (!el) return;
      var tmp = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      tmp.innerHTML = objectSvg(o);
      el.replaceWith(tmp.firstChild);
    });
    renderOverlay();
  }

  function fit(box, margin) {
    var s = size(); margin = margin === undefined ? 40 : margin;
    var w = Math.max(1, box.maxX - box.minX), h = Math.max(1, box.maxY - box.minY);
    view.scale = Math.max(0.5, Math.min(200, Math.min((s.w - 2 * margin) / w, (s.h - 2 * margin) / h)));
    view.cx = (box.minX + box.maxX) / 2; view.cy = (box.minY + box.maxY) / 2;
    render();
  }

  function fitSite() {
    var S = store.plan.site;
    fit({ minX: -1, minY: -2, maxX: S.width + 1, maxY: S.depth + 1 });
  }

  function zoomAt(factor, clientX, clientY) {
    var before = clientX !== undefined ? screenToWorld(clientX, clientY) : { x: view.cx, y: view.cy };
    view.scale = Math.max(0.5, Math.min(200, view.scale * factor));
    if (clientX !== undefined) {
      var after = screenToWorld(clientX, clientY);
      view.cx += before.x - after.x; view.cy += before.y - after.y;
    }
    requestRender();
  }

  function panBy(dxPx, dyPx) { view.cx -= dxPx / view.scale; view.cy -= dyPx / view.scale; requestRender(); }

  function init(svgEl) {
    svg = svgEl;
    gGrid = svg.querySelector('#layerGrid'); gObj = svg.querySelector('#layerObjects'); gOver = svg.querySelector('#layerOverlay');
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(function () { requestRender(); }).observe(svg);
  }

  WDL.renderer = {
    init: init, render: render, requestRender: requestRender, renderOverlay: renderOverlay, updateObjects: updateObjects,
    screenToWorld: screenToWorld, worldToScreen: worldToScreen, fit: fit, fitSite: fitSite, zoomAt: zoomAt, panBy: panBy,
    view: view, overlay: overlay, objectSvg: objectSvg, LOD: LOD
  };
})(globalThis.WDL = globalThis.WDL || {});
