/*
 * WDL — Editör etkileşimleri (fare, dokunma, klavye)
 *
 * Modlar:
 *   select : seç / taşı / boyutlandır / döndür / dikdörtgenle çoklu seç
 *   pan    : planı kaydır
 *   place  : tıklanan noktaya seçili nesne tipini yerleştir (sonra seçime döner)
 *
 * Sürükleme sırasında plan geçici olarak değişir; bırakınca TEK bir geçmiş adımı oluşur.
 * Esc ile sürükleme iptal edilir ve nesneler eski konumuna döner.
 */
(function (WDL) {
  'use strict';
  var G = WDL.geometry, M = WDL.model, O = WDL.ops, V = WDL.validation, U = WDL.util;
  var store = WDL.store, R = WDL.renderer;

  // Sayı alanı odaktayken sayfa kaydırılırsa tarayıcı değeri değiştirir; parametre fark edilmeden kayardı.
  document.addEventListener('wheel', function (e) { if (e.target === document.activeElement && e.target.type === 'number') e.target.blur(); }, { passive: true });

  var I = {
    mode: 'select', placeType: null, placeSubtype: null,
    multiToggle: false, spaceDown: false, lastPointer: null
  };
  var svg, pointers = new Map(), drag = null, pinch = null;

  var MODE_TEXT = {
    select: __('Seçim'), pan: __('Kaydırma'), place: __('Yerleştirme')
  };

  function setMode(mode, type, subtype) {
    I.mode = mode; I.placeType = type || null; I.placeSubtype = subtype || null;
    svg.style.cursor = mode === 'pan' ? 'grab' : mode === 'place' || mode === 'measure' ? 'crosshair' : 'default';
    if (mode !== 'measure' && R.overlay.measure && R.overlay.measure.done === false) { R.overlay.measure = null; R.renderOverlay(); }
    store.emit('mode');
  }

  function modeDescription() {
    if (store.isLocked()) return ('' + __('{0}Salt okunur{1} — onaylı plan kilitli. Kaydırma ve yakınlaştırma serbest.', ['<b>', '</b>']));
    var touch = WDL.ui && WDL.ui.isTouch;
    if (I.mode === 'measure') {
      var mm = R.overlay.measure, L = mm && mm.b ? Math.hypot(mm.b.x - mm.a.x, mm.b.y - mm.a.y) : null;
      return '' + __('{0}Mod: Ölçüm{1} — iki noktaya {2}{3} (Shift: yatay/dikey kilit). Esc: çık.', ['<b>', '</b>', touch ? 'dokunun' : __('tıklayın'), L !== null ? ' · <b>' + (Math.round(L * 100) / 100).toString().replace('.', ',') + ' m</b>' : '']);
    }
    if (I.mode === 'pan') return ('' + __('{0}Mod: Kaydırma{1} — sürükleyerek planı kaydırın. Seçime dönmek için V / Seç.', ['<b>', '</b>']));
    if (I.mode === 'place') {
      var lbl = I.placeType === 'area' ? M.AREA_SUBTYPES[I.placeSubtype] : M.TYPES[I.placeType].label;
      return '' + __('{0}Mod: Yerleştir — {1}{2} — plana {3}. İptal: Esc / Seç.', ['<b>', lbl, '</b>', touch ? 'dokunun' : __('tıklayın')]);
    }
    var t = '<b>' + __('Mod: Seçim') + '</b>' + (I.multiToggle ? (' + <b>' + __('çoklu seçim açık') + '</b>') : '') + ' — ';
    t += touch ? __('nesneye dokun: seç, sürükle: taşı, boş alanda sürükle: kaydır.') : __('tıkla: seç, Shift+tıkla: ekle/çıkar, boş alanda sürükle: alanla seç, Boşluk+sürükle: kaydır.');
    return t;
  }

  function snapOn(e) { var s = store.plan.settings || {}; return s.snap !== false && !(e && e.altKey); }
  function gridStep() { return (store.plan.settings && store.plan.settings.gridStep) || 0.5; }

  function groupMembers(o) {
    if (!o.groupId) return [o.id];
    return Object.values(store.plan.objects).filter(function (x) { return x.groupId === o.groupId; }).map(function (x) { return x.id; });
  }

  function sameSet(a, b) { if (a.length !== b.length) return false; var s = {}; a.forEach(function (x) { s[x] = 1; }); return b.every(function (x) { return s[x]; }); }

  function snapshot(ids) { var m = {}; ids.forEach(function (id) { m[id] = U.clone(store.plan.objects[id]); }); return m; }

  function restore(before) { Object.keys(before).forEach(function (id) { store.plan.objects[id] = U.clone(before[id]); }); }

  function cancelDrag() {
    if (drag && drag.before && drag.active) { restore(drag.before); }
    drag = null; R.overlay.marquee = null; R.overlay.guides = [];
    R.render();
  }

  // ---- Yerleştirme ----
  function nextAisleCode() {
    var used = {}; Object.values(store.plan.objects).forEach(function (o) { if (o.type === 'aisle' && o.code) used[o.code.toUpperCase()] = 1; });
    var n = 1; while (used['K' + n]) n++; return 'K' + n;
  }

  function placeAt(p) {
    var t = I.placeType, props = {};
    if (t === 'area') props.subtype = I.placeSubtype || 'receiving';
    if (t === 'aisle') props.code = nextAisleCode();
    var o = M.createObject(t, props);
    var step = snapOn() ? gridStep() : 0;
    o.x = U.round(G.snap(p.x - o.length / 2, step), 4);
    o.y = U.round(G.snap(p.y - o.width / 2, step), 4);
    if (t === 'rack') ['A', 'B'].forEach(function (s) { var a = V.findAdjacentAisle(store.plan, o, s); if (a) o.faces[s].aisleId = a.id; });
    var node = store.exec(O.addObjects(store.plan, [o]));
    if (node) store.setSelection([o.id]);
    setMode('select');
  }

  // ---- Taşıma + akıllı yapışma ----
  function buildSnapTargets(excludeIds) {
    var ex = {}; excludeIds.forEach(function (id) { ex[id] = 1; });
    var xs = [0, store.plan.site.width], ys = [0, store.plan.site.depth];
    Object.values(store.plan.objects).forEach(function (o) {
      if (ex[o.id] || !(o.length > 0) || !(o.width > 0) || !store.onActiveFloor(o)) return;
      var b = G.aabb(o); xs.push(b.minX, b.maxX); ys.push(b.minY, b.maxY);
    });
    return { xs: xs, ys: ys };
  }

  function bestSnap(edges, targets, thr) {
    var best = null;
    edges.forEach(function (e) {
      targets.forEach(function (t) {
        var d = t - e;
        if (Math.abs(d) <= thr && (!best || Math.abs(d) < Math.abs(best.d))) best = { d: d, v: t };
      });
    });
    return best;
  }

  function doMove(world, e) {
    var dx = world.x - drag.startWorld.x, dy = world.y - drag.startWorld.y;
    var b = drag.box, guides = [];
    if (snapOn(e)) {
      var thr = 8 / R.view.scale;
      var nb = { minX: b.minX + dx, maxX: b.maxX + dx, minY: b.minY + dy, maxY: b.maxY + dy };
      var sx = bestSnap([nb.minX, nb.maxX], drag.targets.xs, thr);
      var sy = bestSnap([nb.minY, nb.maxY], drag.targets.ys, thr);
      if (sx) { dx += sx.d; guides.push({ axis: 'x', v: sx.v }); } else { var st = gridStep(); dx = G.snap(b.minX + dx, st) - b.minX; }
      if (sy) { dy += sy.d; guides.push({ axis: 'y', v: sy.v }); } else { var st2 = gridStep(); dy = G.snap(b.minY + dy, st2) - b.minY; }
    }
    Object.keys(drag.before).forEach(function (id) {
      var o = store.plan.objects[id], bo = drag.before[id];
      o.x = U.round(bo.x + dx, 4); o.y = U.round(bo.y + dy, 4);
    });
    R.overlay.guides = guides;
    drag.delta = { x: dx, y: dy };
    R.updateObjects(Object.keys(drag.before));
  }

  function doResize(world, e) {
    var b = drag.before[drag.id], o = store.plan.objects[drag.id];
    var pl = G.toLocal(b, world), hx = drag.hx, hy = drag.hy, step = snapOn(e) ? gridStep() : 0;
    var L = b.length, W = b.width, ncx = 0, ncy = 0;
    if (hx) { var ax = -hx * b.length / 2; L = Math.max(0.1, step ? G.snap(hx * (pl.x - ax), step) || step : hx * (pl.x - ax)); ncx = ax + hx * L / 2; }
    if (hy) { var ay = -hy * b.width / 2; W = Math.max(0.1, step ? G.snap(hy * (pl.y - ay), step) || step : hy * (pl.y - ay)); ncy = ay + hy * W / 2; }
    var c = G.toWorld(b, { x: ncx, y: ncy });
    o.length = U.round(L, 4); o.width = U.round(W, 4);
    o.x = U.round(c.x - L / 2, 4); o.y = U.round(c.y - W / 2, 4);
    R.updateObjects([drag.id]);
  }

  function doRotate(world, e) {
    var b = drag.before[drag.id], o = store.plan.objects[drag.id], c = G.center(b);
    var ang = Math.atan2(world.y - c.y, world.x - c.x) * 180 / Math.PI + 90;
    if (!(e && (e.altKey || e.shiftKey))) ang = Math.round(ang / 15) * 15;
    o.rotation = G.normAngle(ang);
    R.updateObjects([drag.id]);
  }

  // ---- İşaretçi olayları ----
  function onDown(e) {
    if (e.button === 2) return;
    try { svg.setPointerCapture(e.pointerId); } catch (x) { /* yoksay */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.pointerType === 'touch') WDL.ui.isTouch = true;
    if (pointers.size === 2) {
      cancelDrag();
      var pts = Array.from(pointers.values());
      pinch = { d: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), mid: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 } };
      return;
    }
    if (pointers.size > 2) return;
    var world = R.screenToWorld(e.clientX, e.clientY);
    var base = { sx: e.clientX, sy: e.clientY, startWorld: world, active: false, touch: e.pointerType === 'touch' };
    var locked = store.isLocked();

    if (e.button === 1 || I.spaceDown || I.mode === 'pan') { drag = Object.assign(base, { kind: 'pan', last: { x: e.clientX, y: e.clientY } }); svg.style.cursor = 'grabbing'; return; }
    if (I.mode === 'place' && !locked) { drag = Object.assign(base, { kind: 'place' }); return; }
    if (I.mode === 'measure') {
      var mz = R.overlay.measure;
      if (!mz || mz.done) R.overlay.measure = { a: world, b: null, done: false };
      else { mz.b = lockAxis(mz.a, world, e.shiftKey); mz.done = true; I.lastMeasure = { a: mz.a, b: mz.b, length: Math.hypot(mz.b.x - mz.a.x, mz.b.y - mz.a.y) }; }
      R.renderOverlay(); store.emit('mode'); drag = null; return;
    }

    var hEl = e.target.closest && e.target.closest('[data-handle]');
    if (hEl && store.selection.length === 1 && !locked) {
      var id = store.selection[0], h = hEl.getAttribute('data-handle');
      if (h === 'rot') drag = Object.assign(base, { kind: 'rotate', id: id, before: snapshot([id]) });
      else { var hv = h.split(',').map(Number); drag = Object.assign(base, { kind: 'resize', id: id, hx: hv[0], hy: hv[1], before: snapshot([id]) }); }
      return;
    }

    var oEl = e.target.closest && e.target.closest('#layerObjects [data-id]');
    if (oEl) {
      var oid = oEl.getAttribute('data-id'), o = store.plan.objects[oid];
      var ids = e.altKey ? [oid] : groupMembers(o);
      var additive = e.shiftKey || e.ctrlKey || e.metaKey || I.multiToggle;
      var drillTo = null;
      if (additive) {
        var sel = store.selection.slice();
        var allIn = ids.every(function (x) { return sel.indexOf(x) >= 0; });
        sel = allIn ? sel.filter(function (x) { return ids.indexOf(x) < 0; }) : sel.concat(ids);
        store.setSelection(sel);
        drag = Object.assign(base, { kind: 'none' });
        return;
      }
      if (store.selection.indexOf(oid) < 0) store.setSelection(ids);
      else if (ids.length > 1 && sameSet(store.selection, ids)) drillTo = oid; // ikinci dokunuş: gruptaki tek nesne
      var moveIds = store.selection.slice();
      drag = Object.assign(base, {
        kind: locked ? 'none' : 'move', drillTo: drillTo,
        before: locked ? null : snapshot(moveIds),
        box: G.unionBox(moveIds.map(function (x) { return store.plan.objects[x]; }).filter(function (x) { return x.length > 0 && x.width > 0; })),
        targets: buildSnapTargets(moveIds)
      });
      return;
    }

    // Boş alan
    if (base.touch && !I.multiToggle) drag = Object.assign(base, { kind: 'pan', last: { x: e.clientX, y: e.clientY }, clearOnTap: true });
    else drag = Object.assign(base, { kind: 'marquee', additive: e.shiftKey || I.multiToggle });
  }

  function onMove(e) {
    var world = R.screenToWorld(e.clientX, e.clientY);
    I.lastPointer = world;
    store.emit('pointer', world);
    if (I.mode === 'measure' && R.overlay.measure && !R.overlay.measure.done) { R.overlay.measure.b = lockAxis(R.overlay.measure.a, world, e.shiftKey); R.renderOverlay(); store.emit('mode'); }
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size >= 2) {
      var pts = Array.from(pointers.values());
      var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      var mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      R.panBy(mid.x - pinch.mid.x, mid.y - pinch.mid.y);
      if (pinch.d > 0) R.zoomAt(d / pinch.d, mid.x, mid.y);
      pinch.d = d; pinch.mid = mid;
      return;
    }
    if (!drag) return;
    var thr = drag.touch ? 8 : 3;
    if (!drag.active) {
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < thr) return;
      drag.active = true;
    }
    switch (drag.kind) {
      case 'pan': R.panBy(e.clientX - drag.last.x, e.clientY - drag.last.y); drag.last = { x: e.clientX, y: e.clientY }; break;
      case 'move': doMove(world, e); break;
      case 'resize': doResize(world, e); break;
      case 'rotate': doRotate(world, e); break;
      case 'marquee':
        R.overlay.marquee = { x0: drag.startWorld.x, y0: drag.startWorld.y, x1: world.x, y1: world.y };
        R.renderOverlay(); break;
    }
  }

  function onUp(e) {
    pointers.delete(e.pointerId);
    try { svg.releasePointerCapture(e.pointerId); } catch (x) { /* yoksay */ }
    if (pinch) { if (pointers.size < 2) pinch = null; drag = null; return; }
    if (!drag) return;
    var d = drag; drag = null;
    var world = R.screenToWorld(e.clientX, e.clientY);
    if (d.kind === 'pan') { svg.style.cursor = I.mode === 'pan' ? 'grab' : 'default'; if (!d.active && d.clearOnTap) store.setSelection([]); return; }
    if (d.kind === 'place') { if (!d.active) placeAt(world); return; }
    if (d.kind === 'marquee') {
      R.overlay.marquee = null;
      if (!d.active) { if (!d.additive) store.setSelection([]); R.renderOverlay(); return; }
      var box = { minX: Math.min(d.startWorld.x, world.x), maxX: Math.max(d.startWorld.x, world.x), minY: Math.min(d.startWorld.y, world.y), maxY: Math.max(d.startWorld.y, world.y) };
      var hit = Object.values(store.plan.objects).filter(function (o) { return o.length > 0 && o.width > 0 && store.onActiveFloor(o) && G.boxesIntersect(G.aabb(o), box); }).map(function (o) { return o.id; });
      store.setSelection(d.additive ? store.selection.concat(hit) : hit);
      return;
    }
    if (d.kind === 'move' && !d.active) { if (d.drillTo) store.setSelection([d.drillTo]); return; }
    if (!d.active || !d.before) return;
    R.overlay.guides = [];
    var n = Object.keys(d.before).length;
    var label = d.kind === 'move' ? __('Taşındı: {0} nesne ({1}, {2} m)', [n, U.round(d.delta ? d.delta.x : 0, 2), U.round(d.delta ? d.delta.y : 0, 2)])
      : d.kind === 'resize' ? __('Boyutlandırıldı: {0}', [labelOf(d.id)]) : __('Döndürüldü: {0} → {1}°', [labelOf(d.id), store.plan.objects[d.id].rotation]);
    var cmd = O.fromSnapshots(d.kind, label, d.before, store.plan);
    if (!cmd.patches.length) { R.render(); return; }
    if (!store.exec(cmd)) { restore(d.before); R.render(); }
  }

  function lockAxis(a, b, on) { if (!on) return b; return Math.abs(b.x - a.x) > Math.abs(b.y - a.y) ? { x: b.x, y: a.y } : { x: a.x, y: b.y }; }

  function labelOf(id) { var o = store.plan.objects[id]; return M.typeLabel(o) + (o.code ? ' ' + o.code : ''); }

  function onWheel(e) {
    e.preventDefault();
    var factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
    R.zoomAt(factor, e.clientX, e.clientY);
  }

  // ---- Klavye ----
  function typingTarget(e) {
    var t = e.target, tag = t && t.tagName;
    return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || (t && t.isContentEditable) || document.querySelector('dialog[open]');
  }

  function nudge(dx, dy) {
    if (!store.selection.length || store.isLocked()) return;
    var before = snapshot(store.selection);
    store.selection.forEach(function (id) { var o = store.plan.objects[id]; o.x = U.round(o.x + dx, 4); o.y = U.round(o.y + dy, 4); });
    store.exec(O.fromSnapshots('nudge', __('Kaydırıldı ({0}, {1} m)', [dx, dy]), before, store.plan));
  }

  function onKey(e) {
    if (!WDL.ui || WDL.ui.activeView !== 'layout') return;
    if (typingTarget(e) || !store.state) return;
    var k = e.key, mod = e.ctrlKey || e.metaKey;
    if (k === ' ') { I.spaceDown = true; svg.style.cursor = 'grab'; e.preventDefault(); return; }
    if (mod && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey) store.redo(); else store.undo(); return; }
    if (mod && (k === 'y' || k === 'Y')) { e.preventDefault(); store.redo(); return; }
    if (mod && (k === 'd' || k === 'D')) { e.preventDefault(); store.duplicateSelection(); return; }
    if (mod && (k === 'a' || k === 'A')) { e.preventDefault(); store.setSelection(Object.keys(store.plan.objects)); return; }
    if (mod && (k === 'g' || k === 'G')) { e.preventDefault(); WDL.ui.groupAction(e.shiftKey ? 'ungroup' : 'group'); return; }
    if (mod && (k === 's' || k === 'S')) { e.preventDefault(); store.saveNow(); return; }
    if (mod) return;
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); if (!store.isLocked()) store.deleteSelection(); return; }
    if (k === 'Escape' && I.mode === 'measure') { R.overlay.measure = null; setMode('select'); R.renderOverlay(); return; }
    if ((k === 'm' || k === 'M') && !mod) { setMode('measure'); return; }
    if (k === 'Escape' && R.overlay.route && !drag) { if (WDL.anim) WDL.anim.stop(true); R.overlay.route = null; R.render(); store.emit('mode'); return; }
    if (k === 'Escape') { if (drag) cancelDrag(); else if (I.mode !== 'select') setMode('select'); else store.setSelection([]); return; }
    if (k === 'v' || k === 'V') { setMode('select'); return; }
    if (k === 'h' || k === 'H') { setMode('pan'); return; }
    if (k === 'f' || k === 'F') { R.fitSite(); return; }
    if ((k === 'r' || k === 'R') && store.selection.length && !store.isLocked()) { store.exec(O.rotateBy(store.plan, store.selection, e.shiftKey ? -90 : 90)); return; }
    var step = e.shiftKey ? 1 : 0.1;
    if (k === 'ArrowLeft') { e.preventDefault(); nudge(-step, 0); }
    if (k === 'ArrowRight') { e.preventDefault(); nudge(step, 0); }
    if (k === 'ArrowUp') { e.preventDefault(); nudge(0, -step); }
    if (k === 'ArrowDown') { e.preventDefault(); nudge(0, step); }
  }

  function onKeyUp(e) { if (e.key === ' ') { I.spaceDown = false; svg.style.cursor = I.mode === 'pan' ? 'grab' : 'default'; } }

  function init(svgEl) {
    svg = svgEl;
    svg.addEventListener('pointerdown', onDown);
    svg.addEventListener('pointermove', onMove);
    svg.addEventListener('pointerup', onUp);
    svg.addEventListener('pointercancel', function (e) { pointers.delete(e.pointerId); pinch = null; cancelDrag(); });
    svg.addEventListener('wheel', onWheel, { passive: false });
    svg.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
  }

  WDL.interaction = { init: init, setMode: setMode, state: I, modeDescription: modeDescription, cancelDrag: cancelDrag, MODE_TEXT: MODE_TEXT };
})(globalThis.WDL = globalThis.WDL || {});
