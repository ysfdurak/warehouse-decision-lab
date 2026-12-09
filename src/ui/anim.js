/*
 * WDL — Tur animasyonu (Görselleştirme)
 * Seçilen turu planda oynatır: yürüme hızıyla ilerleme, durakta bekleme (süre modeli R10/R11).
 * Denetim: oynat/duraklat, önceki/sonraki durak, hız çarpanı, zaman çubuğu ile kaydırma.
 * Yalnız çizim katmanını (overlay) günceller; planı değiştirmez.
 */
(function (WDL) {
  'use strict';
  var R = WDL.renderer, PK = WDL.picking, TM = WDL.timeModel;
  var A = { tl: null, t: 0, playing: false, rate: 10, raf: null, last: 0, label: '' };

  function el() { return document.getElementById('animCtl'); }
  function mmss(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }

  /** res: picking.simulate sonucu, tour: res.tours[i], timeParams: süre parametreleri */
  function start(res, tour, timeParams, label) {
    stop(true);
    A.tl = PK.tourTimeline(res, tour, timeParams); A.t = 0; A.label = label || '';
    R.overlay.route = { points: A.tl.points, label: label, stops: A.tl.stops.map(function (s) { return A.tl.points[s.idx]; }) };
    paint(); controls();
  }

  function stop(keepRoute) {
    if (A.raf) cancelAnimationFrame(A.raf); A.raf = null; A.playing = false; A.tl = null;
    R.overlay.anim = null; var c = el(); if (c) { c.classList.add('hidden'); c.innerHTML = ''; }
    if (!keepRoute) R.renderOverlay();
  }

  function paint() {
    if (!A.tl) return;
    var p = PK.timelineAt(A.tl, A.t);
    R.overlay.anim = p; R.renderOverlay();
    var c = el(); if (!c || !c.firstChild) return;
    var st = p.kind === 'stop' ? __('Durakta ({0}. durak)', [p.stop + 1]) : p.kind === 'start' ? __('Tur hazırlığı') : A.t >= A.tl.totalSec ? __('Tur bitti') : __('Yürüyor');
    c.querySelector('.an-info').textContent = __('{0} · {1}/{2} durak tamam · {3} / {4} · {5} / {6} m', [st, p.done, A.tl.stops.length, mmss(A.t), mmss(A.tl.totalSec), Math.round(p.distance), Math.round(A.tl.totalM)]);
    c.querySelector('.an-range').value = String(Math.round(1000 * A.t / (A.tl.totalSec || 1)));
    c.querySelector('[data-an=play]').textContent = A.playing ? '⏸' : '▶';
  }

  function frame(ts) {
    if (!A.playing || !A.tl) return;
    var dt = A.last ? (ts - A.last) / 1000 : 0; A.last = ts;
    A.t = Math.min(A.tl.totalSec, A.t + dt * A.rate);
    if (A.t >= A.tl.totalSec) A.playing = false;
    paint();
    if (A.playing) A.raf = requestAnimationFrame(frame);
  }

  function toggle() {
    if (!A.tl) return;
    if (A.t >= A.tl.totalSec) A.t = 0;
    A.playing = !A.playing; A.last = 0;
    if (A.playing) A.raf = requestAnimationFrame(frame); else paint();
    paint();
  }

  /** Durak atlama: dir = +1 sonraki durağın başına, −1 öncekinin başına */
  function step(dir) {
    if (!A.tl) return;
    var starts = A.tl.events.filter(function (e) { return e.kind === 'stop'; }).map(function (e) { return e.t0; });
    var t = dir > 0 ? starts.filter(function (x) { return x > A.t + 1e-6; })[0] : starts.filter(function (x) { return x < A.t - 1e-6; }).pop();
    A.t = t === undefined ? (dir > 0 ? A.tl.totalSec : 0) : t; A.playing = false; paint();
  }

  function seek(frac) { if (!A.tl) return; A.t = frac * A.tl.totalSec; paint(); }

  function controls() {
    var c = el(); if (!c) return;
    c.classList.remove('hidden');
    c.innerHTML = '<div class="an-top"><b>' + String(A.label).replace(/[&<>]/g, '') + '</b><button type="button" data-an="close" title="' + __a('Animasyonu kapat') + '">×</button></div><div class="an-row"><button type="button" data-an="prev" title="' + __a('Önceki durak') + '">⏮</button><button type="button" data-an="play" title="' + __a('Oynat / duraklat') + '">▶</button><button type="button" data-an="next" title="' + __a('Sonraki durak') + '">⏭</button><select data-an="rate" title="' + __a('Hız çarpanı') + '">' + [1, 5, 10, 30, 60].map(function (r) { return '<option value="' + r + '"' + (r === A.rate ? ' selected' : '') + '>×' + r + '</option>'; }).join('') + '</select><input class="an-range" type="range" min="0" max="1000" value="0" aria-label="' + __a('Tur zamanı') + '"></div><div class="an-info"></div>';
    paint();
  }

  function onClick(e) {
    var b = e.target.closest('[data-an]'); if (!b) return;
    var k = b.getAttribute('data-an');
    if (k === 'play') toggle(); else if (k === 'prev') step(-1); else if (k === 'next') step(1);
    else if (k === 'close') { stop(); R.overlay.route = null; R.render(); WDL.store.emit('mode'); }
  }
  function onInput(e) {
    if (e.target.classList.contains('an-range')) { A.playing = false; seek(Number(e.target.value) / 1000); }
    if (e.target.getAttribute('data-an') === 'rate') A.rate = Number(e.target.value);
  }

  function init() {
    var c = el(); if (!c) return;
    c.addEventListener('click', onClick); c.addEventListener('input', onInput); c.addEventListener('change', onInput);
  }

  WDL.anim = { start: start, stop: stop, toggle: toggle, step: step, seek: seek, init: init, state: A, fmt: TM.fmtDuration };
})(globalThis.WDL = globalThis.WDL || {});
