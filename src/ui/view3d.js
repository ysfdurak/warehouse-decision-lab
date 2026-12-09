/*
 * WDL — 3B Görünüm ekranı
 *
 * 3B çizim ayrı bir sayfadadır (3b/index.html) ve bu ekranda bir çerçeve (iframe) içinde açılır. Böylece:
 *  - 3B kütüphanesi ve modeller (≈16 MB) yalnız bu ekran açılınca yüklenir; wdl.html küçük kalır.
 *  - 3B sayfası tek başına da (örnek yerleşimle) açılabilir.
 * Haberleşme postMessage iledir (sözleşme: src/3b/index.html "WDL bağlantısı" bölümü). Sahne listesi çekirdekte
 * üretilir: core/scene3d.js. Bu dosya yalnız ekranı, tur oynatıcıyı ve eklenen paketlerin saklanmasını yönetir.
 */
(function (WDL) {
  'use strict';
  var SC = WDL.scene3d, PK = WDL.picking, TM = WDL.timeModel, store = WDL.store;

  var SRC = 'src/3b/index.html';      // tools/build.js bunu dist için '3b/index.html' yapar
  var MAX_EXTRAS = 2000;

  var V = { el: null, frame: null, ready: false, dirty: true, lastSent: null, extras: null, extrasFor: null, waitTimer: null,
    tour: null, raf: null, summary: '', color: 'normal', floor: null, pickers: null, rate: null };

  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function mmss(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function active() { return WDL.ui && WDL.ui.activeView === 'view3d'; }
  /** Hedef köken: sunucudan açıldıysa yalnız kendi kökeni (3B sayfası aynı kökenden gelir). Çift tıklamayla (file://) açılan sayfada
   *  köken "null" (opak) olduğu için tarayıcı yalnız '*' kabul eder; o durumda 3B sayfası gönderenin çerçevenin sahibi olduğunu
   *  (e.source === window.parent) denetler. */
  var TARGET = location.protocol === 'file:' ? '*' : location.origin;
  function post(msg) { if (V.frame && V.frame.contentWindow && V.ready) { msg.wdl3b = 1; V.frame.contentWindow.postMessage(msg, TARGET); } }
  function key() { return store.plan ? 'view3d:' + (store.plan.lineageId || store.plan.id) : null; }

  /** 3B'de eklenen paketler: yalnız bilinen alanlar ve sınırlı sayıda kayıt saklanır */
  function cleanExtras(list) {
    if (!Array.isArray(list)) return [];
    return list.slice(0, MAX_EXTRAS).filter(function (k) { return k && typeof k.tip === 'string' && isFinite(k.x) && isFinite(k.z); }).map(function (k) {
      var o = {}; try { o = JSON.parse(JSON.stringify(k.o || {})); } catch (e) { o = {}; }
      var r = { tip: k.tip.slice(0, 40), x: Number(k.x), z: Number(k.z), ry: Number(k.ry) || 0, o: o };
      if (typeof k.id === 'string') r.id = k.id.slice(0, 40); if (k.sen === false) r.sen = false; return r;
    });
  }

  function loadExtras() {
    var k = key(); if (!k) return Promise.resolve([]);
    if (V.extrasFor === k && V.extras) return Promise.resolve(V.extras);
    return WDL.db.getSetting(k).then(function (v) { V.extrasFor = k; V.extras = cleanExtras(v && v.items); return V.extras; }).catch(function () { V.extrasFor = k; V.extras = []; return V.extras; });
  }

  function heatData() {
    var S = pick(); if (!S || !S.lastPick.res.heat || !WDL.heat) return null;
    try { return WDL.heat.fromPick(store.plan, S.lastPick.res, 'lines'); } catch (e) { return null; }
  }
  function floorsMulti() { return WDL.model.floorsOf(store.plan).length > 1; }
  function allFloors() { return V.floor === '*' && floorsMulti(); }

  function sendPlan() {
    if (!V.ready || !store.plan) return Promise.resolve();
    stopTour(true);
    V.sending = loadExtras().then(function (extras) {
      var fid = !floorsMulti() ? store.floorId() : V.floor === '*' ? '*' : (V.floor || store.floorId());
      var scene = SC.build(store.plan, store.stock ? store.stock.plan : null, { floorId: fid, occupancy: store.occupancy || undefined, color: V.color, heat: V.color === 'heat' ? heatData() : null });
      V.summary = scene.ozet; V.dirty = false; V.lastSent = Date.now(); V.sentFloor = fid;
      post({ is: 'plan', sahne: scene, ekler: extras });
      V.sending = null; paintBar();
    });
    return V.sending;
  }

  // ---------------- Oynatıcı: tek tur ya da vardiya (birden çok toplayıcı) ----------------
  function pick() { var S = WDL.simViews && WDL.simViews.state; return S && S.lastPick && S.lastPick.res && S.lastPick.res.tours && S.lastPick.res.tours.length ? S : null; }

  /** Bir turun oynatma verisi: zaman çizelgesi, hacim birikimi, durak adresleri */
  function tourData(S, tour) {
    var res = S.lastPick.res, tl = PK.tourTimeline(res, tour, S.time), caps = TM.capByType(S.time), cap = (caps[tour.type] || caps._default || {}).volumeL, set = store.stock ? store.stock.plan : null;
    return { tl: tl, vol: SC.tourVolume(tl, tour, set, cap), stops: SC.tourStops(store.plan, res, tl, set, store.occupancy || undefined) };
  }
  /** Çizilen kata ait olmayan toplayıcı gizlenir (tek kat görünümünde başka kattaki tur) */
  function floorOk(seg, t) {
    if (!floorsMulti() || allFloors()) return true;
    var tl = seg.tl, p = PK.timelineAt(tl, t), i = 1; while (i < tl.cum.length - 1 && tl.cum[i] < p.distance) i++;
    var f = (tl.points[i] || {}).f; return !f || f === V.sentFloor;
  }

  function startTour(i) {
    var S = pick(); if (!S || !V.ready) return;
    var tour = S.lastPick.res.tours[i]; if (!tour) return;
    stopTour(true);
    var d = tourData(S, tour), plan = store.plan, elev = SC.elevations(plan, allFloors());
    V.tour = { mode: 'tour', idx: i, lists: [[{ i: i, t0: 0, tl: d.tl, vol: d.vol, stops: d.stops }]], totalSec: d.tl.totalSec, t: 0, playing: false, rate: V.rate || 10, last: 0, ry: [0], elev: elev };
    var f0 = (d.tl.points[0] || {}).f;
    post({ is: 'tur', izle: true, kisiler: frames(), rotaY: (f0 && elev[f0]) || 0,
      rota: d.tl.points.map(function (p) { var c = SC.toScene(plan, p); return [c.x, c.z]; }),
      duraklar: d.tl.stops.map(function (s) { var c = SC.toScene(plan, d.tl.points[s.idx]); return [c.x, c.z]; }) });
    paintBar(); toggle();
  }

  /** Vardiya: simülasyonun sakladığı tüm turlar, N toplayıcıya sırayla dağıtılır (R22.13) */
  function startShift() {
    var S = pick(); if (!S || !V.ready) return;
    stopTour(true);
    var n = Math.max(1, Math.min(12, Math.round(V.pickers || S.time.pickers || 4)));
    var sp = SC.shiftPlan(S.lastPick.res.tours, n, function (tour) { return tourData(S, tour); });
    if (!sp.tours) return;
    V.tour = { mode: 'shift', idx: -1, lists: sp.pickers.filter(function (l) { return l.length; }), totalSec: sp.totalSec, tours: sp.tours, t: 0, playing: false, rate: V.rate || 30, last: 0, ry: [], elev: SC.elevations(store.plan, allFloors()) };
    post({ is: 'tur', izle: true, rota: null, kisiler: frames() });
    paintBar(); toggle();
  }

  /** O anki kare: her toplayıcı için konum, yön, doluluk, durak */
  function frames() {
    var A = V.tour, out = [], st = { done: 0, stops: 0, hacimL: 0, capL: 0, totalL: 0, unknown: 0, busy: 0, kinds: {} };
    A.lists.forEach(function (list, k) {
      var at = SC.shiftAt(list, A.t); if (!at) return;
      var f = SC.tourFrame(store.plan, at.seg.tl, at.t, at.seg.vol, A.ry[k] || 0, at.seg.stops, A.elev); A.ry[k] = f.ry;
      list.forEach(function (sg) { st.stops += sg.tl.stops.length; st.totalL += sg.vol.totalL; st.unknown += sg.vol.unknownSkus; if (sg !== at.seg && sg.t0 < at.seg.t0) st.done += sg.tl.stops.length; });
      st.done += f.done; st.hacimL = f.hacimL; st.capL = at.seg.vol.capL; st.segTotalL = at.seg.vol.totalL; st.dolu = f.dolu; st.kind = at.idle ? 'end' : f.kind; if (!at.idle) st.busy++;
      if (!floorOk(at.seg, at.t)) return;
      out.push({ id: k === 0 ? 'tur' : 'tur' + k, x: f.x, z: f.z, y: f.y, ry: f.ry, yuru: f.yuru && A.playing && !at.idle, dolu: at.idle ? 0 : f.dolu, durak: at.idle ? null : f.durak, bak: f.bak, kat: f.kat, ilerleme: at.idle ? null : f.ilerleme });
    });
    A.st = st; return out;
  }

  function stopTour(silent) {
    if (V.raf) cancelAnimationFrame(V.raf); V.raf = null;
    if (V.tour) { V.rate = V.tour.rate; V.tour = null; post({ is: 'tur', bitir: true }); }
    if (!silent) paintBar();
  }

  function frameMsg() {
    var A = V.tour; if (!A) return;
    post({ is: 'tur', kisiler: frames() });
    paintInfo();
  }

  function tick(ts) {
    var A = V.tour; if (!A || !A.playing) return;
    if (!active()) { A.playing = false; paintInfo(); return; }
    var dt = A.last ? Math.min(0.25, (ts - A.last) / 1000) : 0; A.last = ts;
    A.t = Math.min(A.totalSec, A.t + dt * A.rate);
    if (A.t >= A.totalSec) A.playing = false;
    frameMsg();
    if (A.playing) V.raf = requestAnimationFrame(tick);
  }

  function toggle() {
    var A = V.tour; if (!A) return;
    if (A.t >= A.totalSec) A.t = 0;
    A.playing = !A.playing; A.last = 0;
    if (A.playing) V.raf = requestAnimationFrame(tick);
    frameMsg();
  }

  /** Durak atlama (tek turda); vardiyada 1 dakikalık adım */
  function step(dir) {
    var A = V.tour; if (!A) return;
    if (A.mode === 'shift') { A.t = Math.max(0, Math.min(A.totalSec, A.t + dir * 60)); A.playing = false; frameMsg(); return; }
    var starts = A.lists[0][0].tl.events.filter(function (e) { return e.kind === 'stop'; }).map(function (e) { return e.t0; });
    var t = dir > 0 ? starts.filter(function (x) { return x > A.t + 1e-6; })[0] : starts.filter(function (x) { return x < A.t - 1e-6; }).pop();
    A.t = t === undefined ? (dir > 0 ? A.totalSec : 0) : t; A.playing = false; frameMsg();
  }

  // ---------------- Çubuk ----------------
  function paintInfo() {
    var A = V.tour, info = V.el && V.el.querySelector('.v3-info'); if (!info) return;
    if (!A) { info.textContent = V.summary; info.title = V.summary; return; }
    var st = A.st || { done: 0, stops: 0, hacimL: 0 }, txt;
    if (A.mode === 'shift') {
      txt = __('{0} · {1} tur · {2}/{3} durak · {4} / {5}{6}', [A.t >= A.totalSec ? __('Vardiya bitti') : __('{0} / {1} toplayıcı çalışıyor', [st.busy, A.lists.length]), A.tours, st.done, st.stops, mmss(A.t), mmss(A.totalSec), st.totalL > 0 ? ' ' + __('· toplam {0} L', [Math.round(st.totalL)]) : (' ' + __('· hacim hesaplanamadı: ürün ölçüleri eksik'))]);
    } else {
      var s1 = st.kind === 'stop' ? __('Durakta') : st.kind === 'start' ? __('Tur hazırlığı') : A.t >= A.totalSec ? __('Tur bitti') : __('Yürüyor');
      var hac = st.segTotalL > 0 ? (st.capL ? __('Araç: {0} / {1} L (%{2})', [Math.round(st.hacimL), Math.round(st.capL), Math.round(100 * st.dolu)]) : __('Toplanan hacim: {0} / {1} L · araç hacim kapasitesi tanımlı değil', [Math.round(st.hacimL), Math.round(st.segTotalL)]))
        : __('Hacim hesaplanamadı: ürün ölçüleri eksik');
      txt = __('{0} · {1}/{2} durak · {3} / {4} · {5}{6}', [s1, st.done, st.stops, mmss(A.t), mmss(A.totalSec), hac, st.unknown && st.segTotalL > 0 ? ' ' + __('· {0} SKU ölçüsüz', [st.unknown]) : '']);
    }
    info.textContent = txt; info.title = txt;
    var rg = V.el.querySelector('.v3-range'); if (rg) rg.value = String(Math.round(1000 * A.t / (A.totalSec || 1)));
    var pb = V.el.querySelector('[data-v3=play]'); if (pb) pb.textContent = A.playing ? '⏸' : '▶';
  }

  function paintBar() {
    if (!V.el) return;
    var bar = V.el.querySelector('.v3-bar'), S = pick(), A = V.tour, h = '';
    if (!store.plan) { bar.innerHTML = ('<span class="v3-info">' + __('Plan yok.') + '</span>'); return; }
    h += '<label class="tbgroup-label" for="v3Color">' + __('Renk') + '</label><select id="v3Color" data-v3="color" title="' + __a('Raf hücrelerinin rengi') + '">' + [['normal', __('Normal')], ['occupancy', __('Doluluk')], ['heat', __('Isı (toplama)')]].map(function (o) { return '<option value="' + o[0] + '"' + (V.color === o[0] ? ' selected' : '') + (o[0] === 'heat' && !heatData() ? ' disabled' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
    if (floorsMulti()) {
      var cur = V.floor === '*' ? '*' : (V.floor || store.floorId());
      h += '<label class="tbgroup-label" for="v3Floor">' + __('Kat') + '</label><select id="v3Floor" data-v3="floor">' + WDL.model.floorsOf(store.plan).map(function (f) { return '<option value="' + esc(f.id) + '"' + (cur === f.id ? ' selected' : '') + '>' + esc(f.name || f.id) + '</option>'; }).join('') + '<option value="*"' + (cur === '*' ? ' selected' : '') + '>' + __('Tüm katlar') + '</option></select>';
    }
    h += '<span class="sep"></span>';
    if (S) {
      var tours = S.lastPick.res.tours, np = Math.max(1, Math.min(12, Math.round(V.pickers || S.time.pickers || 4)));
      h += '<label class="tbgroup-label" for="v3Tour">' + __('Oynat') + '</label><select id="v3Tour" data-v3="tour"><option value="">' + __('Seçin…') + '</option><option value="shift"' + (A && A.mode === 'shift' ? ' selected' : '') + '>' + __('Vardiya: {0} tur birlikte', [tours.length]) + '</option>' + tours.map(function (tr, i) {
        return '<option value="' + i + '"' + (A && A.idx === i ? ' selected' : '') + '>' + __('Tur {0} · {1} m · {2} durak', [i + 1, Math.round(tr.distance), tr.stops]) + '</option>'; }).join('') + '</select><label class="tbgroup-label" for="v3Pickers" title="' + __a('Vardiya oynatmada toplayıcı sayısı') + '">' + __('Toplayıcı') + '</label><input id="v3Pickers" data-v3="pickers" type="number" min="1" max="12" value="' + np + '" title="' + __a('Vardiya oynatmada toplayıcı sayısı (1–12)') + '">';
      if (A) h += '<button type="button" class="tb" data-v3="prev" title="' + (A.mode === 'shift' ? __('1 dakika geri') : __('Önceki durak')) + '">⏮</button><button type="button" class="tb primary" data-v3="play" title="' + __a('Oynat / duraklat') + '">▶</button><button type="button" class="tb" data-v3="next" title="' + (A.mode === 'shift' ? __('1 dakika ileri') : __('Sonraki durak')) + '">⏭</button><select data-v3="rate" title="' + __a('Hız çarpanı') + '">' + [1, 5, 10, 30, 60, 120].map(function (r) { return '<option value="' + r + '"' + (r === A.rate ? ' selected' : '') + '>×' + r + '</option>'; }).join('') + '</select><input class="v3-range" type="range" min="0" max="1000" value="0" aria-label="' + __a('Oynatma zamanı') + '"><button type="button" class="tb" data-v3="close" title="' + __a('Oynatmayı kapat') + '">×</button>';
    } else h += ('<span class="tbgroup-label">' + __('Tur oynatmak için önce') + ' <a href="#" data-go="picking">' + __('Toplama Simülasyonu') + '</a>' + __('\'nu çalıştırın.') + '</span>');
    h += ('<span class="v3-info"></span><button type="button" class="tb" data-v3="refresh" title="' + __a('Planı ve stoğu yeniden çiz') + '">' + __('⟳ Yenile') + '</button>');
    bar.innerHTML = h; paintInfo();
  }

  function onClick(e) {
    var b = e.target.closest('[data-v3]'); if (!b || b.tagName === 'SELECT' || b.tagName === 'INPUT') return;
    var k = b.getAttribute('data-v3');
    if (k === 'play') toggle(); else if (k === 'prev') step(-1); else if (k === 'next') step(1); else if (k === 'close') stopTour(); else if (k === 'refresh') sendPlan();
  }
  function onInput(e) {
    var k = e.target.getAttribute && e.target.getAttribute('data-v3');
    if (e.target.classList.contains('v3-range') && V.tour) { V.tour.playing = false; V.tour.t = Number(e.target.value) / 1000 * V.tour.totalSec; frameMsg(); }
    if (k === 'rate' && V.tour) V.tour.rate = Number(e.target.value);
    if (e.type !== 'change') return;
    if (k === 'tour') { if (e.target.value === '') stopTour(); else if (e.target.value === 'shift') startShift(); else startTour(Number(e.target.value)); }
    if (k === 'pickers') { V.pickers = Math.max(1, Math.min(12, Math.round(Number(e.target.value)) || 1)); if (V.tour && V.tour.mode === 'shift') startShift(); else paintBar(); }
    if (k === 'color') { V.color = e.target.value; sendPlan(); }
    if (k === 'floor') { V.floor = e.target.value; sendPlan(); }
  }

  function onMessage(e) {
    if (!V.frame || e.source !== V.frame.contentWindow || !e.data || e.data.wdl3b !== 1) return;
    if (TARGET !== '*' && e.origin !== TARGET) return;
    if (e.data.is === 'hazir') { V.ready = true; clearTimeout(V.waitTimer); var m = V.el.querySelector('.v3-missing'); if (m) m.classList.add('hidden'); sendPlan().then(function () { if (V.pending !== undefined && V.pending !== null) { var i = V.pending; V.pending = null; if (i === 'shift') startShift(); else startTour(i); } }); }
    if (e.data.is === 'ek') {
      var k = key(); if (!k) return;
      V.extras = cleanExtras(e.data.liste); V.extrasFor = k;
      WDL.db.setSetting(k, { items: V.extras, updatedAt: new Date().toISOString() }).catch(function (err) { store.emit('toast', { text: __('3B\'de eklenen paketler kaydedilemedi: {0}', [err && err.message || err]) }); });
    }
  }

  /** Ekranı göster. İlk çağrıda çerçeve kurulur; sonrakilerde plan değiştiyse yeniden gönderilir. */
  function render(el) {
    if (!V.el) {
      V.el = el;
      el.innerHTML = '<div class="toolbar v3-bar"></div><div class="v3-wrap"><iframe class="v3-frame" title="' + __a('3B depo görünümü') + '" src="' + SRC + '?wdl=1&lang=' + (window.DIL === 'en' ? 'en' : 'tr') + '"></iframe><div class="v3-missing hidden"><div class="card"><h3>' + __('3B dosyaları bulunamadı') + '</h3><p>' + __('3B görünüm,') + ' <code>wdl.html</code> ' + __('dosyasının yanındaki') + ' <code>3b</code> ' + __('klasöründen yüklenir. Klasörü') + ' <code>wdl.html</code> ' + __('ile aynı yere kopyalayıp sayfayı yenileyin. Diğer ekranlar bu klasör olmadan da çalışır.') + '</p></div></div></div>';
      V.frame = el.querySelector('iframe');
      window.addEventListener('message', onMessage);
      el.addEventListener('click', onClick); el.addEventListener('input', onInput); el.addEventListener('change', onInput);
      V.waitTimer = setTimeout(function () { if (!V.ready) el.querySelector('.v3-missing').classList.remove('hidden'); }, 8000);
    }
    paintBar();
    if (V.ready && V.dirty) sendPlan();
  }

  function init() {
    store.on('change', function () { V.dirty = true; if (active() && V.ready) { clearTimeout(V.sendTimer); V.sendTimer = setTimeout(sendPlan, 400); } });
    store.on('load', function () { V.extras = null; V.extrasFor = null; V.dirty = true; V.floor = null; if (V.color === 'heat') V.color = 'normal'; });
  }

  WDL.view3d = { render: render, init: init, playTour: function (i) { if (!V.ready) { V.pending = i; return; } (V.sending || Promise.resolve()).then(function () { if (i === 'shift') startShift(); else startTour(i); }); }, refresh: sendPlan, state: V, SRC: SRC };
})(globalThis.WDL = globalThis.WDL || {});
