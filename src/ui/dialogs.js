/*
 * WDL — Diyaloglar: şablon, toplu koridor, plan ayarları, plan listesi, yeni plan
 * Her toplu işlemden önce önizleme gösterilir; onaylanınca TEK geçmiş adımı olarak uygulanır.
 */
(function (WDL) {
  'use strict';
  var G = WDL.geometry, M = WDL.model, T = WDL.templates, O = WDL.ops, V = WDL.validation, U = WDL.util, H = WDL.history;
  var store = WDL.store, R = WDL.renderer;

  var dlg;
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function open(html, mount) {
    dlg = document.getElementById('dlg');
    dlg.innerHTML = '<div class="dlg">' + html + '</div>';
    dlg.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', close); });
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
    // Her diyalog yeni bir iç kapsayıcı alır; olay dinleyicileri önceki diyaloglardan taşınmaz
    if (mount) mount(dlg.firstChild);
  }
  function close() { if (dlg && dlg.open) { if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); } }

  function field(name, label, value, opts) {
    opts = opts || {};
    var type = opts.type || 'number';
    return '<div class="field' + (opts.full ? ' full' : '') + '" data-f="' + name + '"><label>' + label + '</label><input name="' + name + '" type="' + type + '"' +
      (type === 'number' ? ' inputmode="decimal" step="' + (opts.step || 'any') + '"' : '') + ' value="' + esc(value) + '">' + (opts.hint ? '<div class="hint">' + opts.hint + '</div>' : '') + '</div>';
  }
  function select(name, label, value, options, opts) {
    opts = opts || {};
    return '<div class="field' + (opts.full ? ' full' : '') + '"><label>' + label + '</label><select name="' + name + '">' +
      options.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === value ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>';
  }
  function readForm(root) {
    var o = {};
    root.querySelectorAll('input[name],select[name]').forEach(function (i) { o[i.name] = i.type === 'checkbox' ? i.checked : i.value; });
    return o;
  }

  function existingCodes() { return Object.values(store.plan.objects).filter(function (o) { return o.type === 'aisle'; }).map(function (o) { return o.code; }); }

  /** Mevcut nesnelerin sağında boş bir başlangıç noktası öner. */
  function suggestOrigin() {
    var objs = Object.values(store.plan.objects).filter(function (o) { return (o.type === 'rack' || o.type === 'aisle') && o.length > 0; });
    if (!objs.length) return { x: 2, y: 2 };
    var b = G.unionBox(objs);
    return { x: U.round(b.maxX + 2, 1), y: U.round(Math.max(0, b.minY), 1) };
  }

  /** Önizleme SVG'si: depo sınırı, mevcut nesneler (soluk) ve yeni nesneler. */
  function previewSvg(newObjs, badIds) {
    var S = store.plan.site;
    var all = Object.values(store.plan.objects).concat(newObjs).filter(function (o) { return o.length > 0 && o.width > 0; });
    var b = G.unionBox(all.concat([{ minX: 0, minY: 0, maxX: S.width, maxY: S.depth }]));
    var pad = Math.max(b.maxX - b.minX, b.maxY - b.minY) * 0.03;
    var vb = (b.minX - pad) + ' ' + (b.minY - pad) + ' ' + (b.maxX - b.minX + 2 * pad) + ' ' + (b.maxY - b.minY + 2 * pad);
    function poly(o, fill, stroke) {
      return '<polygon points="' + G.corners(o).map(function (p) { return p.x.toFixed(3) + ',' + p.y.toFixed(3); }).join(' ') + '" fill="' + fill + '" stroke="' + stroke + '" vector-effect="non-scaling-stroke" stroke-width="1"/>';
    }
    var s = '<svg viewBox="' + vb + '" preserveAspectRatio="xMidYMid meet"><rect x="0" y="0" width="' + S.width + '" height="' + S.depth + '" fill="#fff" stroke="#8a94a3" vector-effect="non-scaling-stroke"/>';
    Object.values(store.plan.objects).forEach(function (o) { if (o.length > 0 && o.width > 0) s += poly(o, '#e4e7ec', '#c3c9d1'); });
    newObjs.forEach(function (o) {
      var bad = badIds[o.id];
      if (o.type === 'aisle') s += poly(o, bad ? '#fde2df' : '#f6f1e1', bad ? '#b42318' : '#c9b98a');
      else s += poly(o, bad ? '#f9b4ab' : '#d6e4f3', bad ? '#b42318' : '#3a6ea5');
    });
    newObjs.forEach(function (o) {
      if (o.type === 'aisle' && o.code) {
        var c = G.center(o), fs = Math.max(0.6, Math.min(o.width * 0.6, 2));
        s += '<text x="' + c.x + '" y="' + c.y + '" font-size="' + fs + '" text-anchor="middle" dominant-baseline="central" font-family="system-ui" font-weight="700" fill="#5c4a14">' + esc(o.code) + '</text>';
      }
    });
    return s + '</svg>';
  }

  /** Yeni nesnelerin mevcut planla birlikte doğrulanması (önizleme için). */
  function previewIssues(newObjs) {
    var temp = { site: store.plan.site, objects: Object.assign({}, store.plan.objects), groups: {} };
    newObjs.forEach(function (o) { temp.objects[o.id] = o; });
    var ids = {}; newObjs.forEach(function (o) { ids[o.id] = 1; });
    var issues = V.validatePlan(temp).filter(function (is) { return is.objectIds.some(function (id) { return ids[id]; }); });
    var bad = {};
    issues.forEach(function (is) { if (is.severity === 'error') is.objectIds.forEach(function (id) { bad[id] = 1; }); });
    return { issues: issues, bad: bad };
  }

  function statsHtml(lines, issues) {
    var errs = issues.filter(function (i) { return i.severity === 'error'; });
    var warns = issues.filter(function (i) { return i.severity === 'warning'; });
    var h = lines.join('<br>');
    if (errs.length) h += '<br><b style="color:var(--danger)">' + __('{0} hata:', [errs.length]) + '</b> ' + errs.slice(0, 3).map(function (i) { return esc(i.message); }).join(' · ') + (errs.length > 3 ? ' · …' : '');
    if (warns.length) h += '<br><b style="color:var(--warn)">' + __('{0} uyarı:', [warns.length]) + '</b> ' + warns.slice(0, 2).map(function (i) { return esc(i.message); }).join(' · ') + (warns.length > 2 ? ' · …' : '');
    if (!errs.length && !warns.length) h += ('<br><b style="color:var(--ok)">' + __('✓ Çakışma veya sınır ihlali yok.') + '</b>');
    return h;
  }

  // ---------------- Şablon ----------------
  var lastTemplate = null;
  function template() {
    if (store.isLocked()) return store.emit('toast', { text: __('Onaylı plan kilitli.') });
    var d = Object.assign({}, T.DEFAULTS, lastTemplate || {});
    var o = suggestOrigin(); d.originX = o.x; d.originY = o.y;
    if (lastTemplate) {
      // Son kullanılan kodların devamını öner
      try { var r = U.codeRange(lastTemplate.codeStart, lastTemplate.codeEnd); var m = /^(.*?)(\d+)$/.exec(r[r.length - 1]); var n = +m[2] + 1, pw = m[2].length; var pz = function (x) { x = String(x); while (x.length < pw) x = '0' + x; return x; };
        d.codeStart = m[1] + pz(n); d.codeEnd = m[1] + pz(n + r.length - 1); } catch (e) { /* yoksay */ }
    }
    // Planda kullanılan kodlarla çakışmayan bir harf öneki öner (A1–A4 doluysa B1–B4 ...)
    var used = {}; existingCodes().forEach(function (c) { used[String(c).toUpperCase()] = 1; });
    try {
      var want = U.codeRange(d.codeStart, d.codeEnd).length;
      if (U.codeRange(d.codeStart, d.codeEnd).some(function (c) { return used[c.toUpperCase()]; })) {
        for (var li = 0; li < 26; li++) {
          var L = String.fromCharCode(65 + li), free = true;
          var pad2 = function (x) { return x < 10 ? '0' + x : String(x); };
          for (var k = 1; k <= want; k++) if (used[L + pad2(k)] || used[L + k]) { free = false; break; }
          if (free) { d.codeStart = L + '01'; d.codeEnd = L + pad2(want); break; }
        }
      }
    } catch (e) { /* yoksay */ }
    var layouts = [['single', __('Tekli'), __('R K R K')], ['facing', __('Karşılıklı'), __('R K R · R K R')], ['backToBack', __('Sırt sırta'), __('R K R|R K R')]];
    var html = '<header><h2>' + __('Şablonla raf–koridor bloğu oluştur') + '</h2><button class="btn" data-close>✕</button></header><div class="body"><div><div class="field"><label>' + __('Raf–koridor düzeni') + '</label><div class="layoutpick">' + layouts.map(function (l) {
        return '<button type="button" data-layout="' + l[0] + '"' + (d.layout === l[0] ? ' class="active"' : '') + '><span class="pic">' + l[2] + '</span>' + l[1] + '</button>'; }).join('') + '</div><input type="hidden" name="layout" value="' + d.layout + '"><div class="hint">' + __('R = raf sırası, K = koridor, | = sırt sırta boşluk') + '</div></div><div class="form" style="margin-top:10px">' + field('codeStart', __('Başlangıç koridor kodu'), d.codeStart, { type: 'text' }) + field('codeEnd', __('Bitiş koridor kodu'), d.codeEnd, { type: 'text', hint: '<span id="codeCount"></span>' }) + select('orientation', __('Raf yönü'), d.orientation, [['vertical', __('Dikey (raflar Y boyunca)')], ['horizontal', __('Yatay (raflar X boyunca)')]], { full: true }) + field('rackLength', __('Raf uzunluğu (m)'), d.rackLength) + field('rackDepth', __('Raf derinliği (m)'), d.rackDepth) + select('rackType', __('Raf tipi'), d.rackType, Object.keys(M.RACK_TYPES).map(function (k) { return [k, M.RACK_TYPES[k].label]; }), { full: true }) + field('bayCount', __('Göz sayısı (raf başı)'), d.bayCount, { step: 1 }) + field('levels', __('Raf kat sayısı'), d.levels, { step: 1, hint: __('Zemin katı 01') }) + field('positionsPerBay', __('Gözdeki palet pozisyonu'), d.positionsPerBay, { step: 1, hint: __('Adresteki "sıra" birimi') }) + field('slotsPerPosition', __('Palet alanı başına adres'), d.slotsPerPosition, { step: 1, hint: __('Palet rafı 1, minirack 3') }) + field('levelStart', __('İlk raf katı kodu'), d.levelStart, { step: 1, hint: __('Palet 01, minirack 11') }) + field('levelHeight', __('Kat yüksekliği (m)'), d.levelHeight) + field('rackHeight', __('Raf yüksekliği (m)'), d.rackHeight) + field('aisleWidth', __('Koridor genişliği (m)'), d.aisleWidth, { hint: __('Sabit güvenli değer varsayılmaz') }) + field('flueGap', __('Sırt sırta boşluk (m)'), d.flueGap) + field('unitGap', __('Bloklar arası boşluk (m)'), d.unitGap) + '<div class="field"><label>&nbsp;</label><label class="check"><input type="checkbox" name="crossAisles"' + (d.crossAisles ? ' checked' : '') + '> ' + __('Baş/son ara koridor') + '</label></div>' + field('crossAisleWidth', __('Ara koridor genişliği (m)'), d.crossAisleWidth) + field('originX', __('Başlangıç X (m)'), d.originX) + field('originY', __('Başlangıç Y (m)'), d.originY) + '<div class="field full"><label class="check"><input type="checkbox" name="group"' + (d.group ? ' checked' : '') + '> ' + __('Oluşturulanları raf grubu olarak bağla (her nesne yine ayrı düzenlenebilir)') + '</label></div></div></div><div class="preview"><svg></svg><div class="stats" id="tplStats"></div></div></div><footer><span class="msg">' + __('Onaydan sonra tek adımda geri alınabilir.') + '</span><button class="btn" data-close>' + __('Vazgeç') + '</button><button class="btn primary" id="tplCreate">' + __('Oluştur') + '</button></footer>';
    var result = null;
    open(html, function (root) {
      var timer;
      function update() {
        var p = readForm(root);
        root.querySelector('[data-f="flueGap"]').style.display = p.layout === 'backToBack' ? '' : 'none';
        root.querySelector('[data-f="unitGap"]').style.display = p.layout === 'facing' ? '' : 'none';
        root.querySelector('[data-f="crossAisleWidth"]').style.display = p.crossAisles ? '' : 'none';
        var stats = root.querySelector('#tplStats'), btn = root.querySelector('#tplCreate');
        try {
          var cc = U.codeRange(p.codeStart, p.codeEnd, 200);
          root.querySelector('#codeCount').textContent = __('{0} koridor üretilecek', [cc.length]);
        } catch (e) { root.querySelector('#codeCount').textContent = ''; }
        try {
          result = T.rackBlock(p, existingCodes());
          var pi = previewIssues(result.objects), s = result.summary, ex = s.extent;
          root.querySelector('.preview svg').outerHTML = previewSvg(result.objects, pi.bad);
          stats.className = 'stats';
          stats.innerHTML = statsHtml([
            '<b>' + s.racks + '</b> ' + __('raf sırası,') + ' <b>' + s.aisles + '</b> ' + __('koridor{0},', [s.crossAisles ? ' ' + __('+ {0} ara koridor', [s.crossAisles]) : '']) + ' <b>' + s.bays + '</b> ' + __('göz,') + ' <b>' + s.positions + '</b> ' + __('adres birimi'),
            __('Kapladığı alan: {0} × {1} m (X {2}–{3}, Y {4}–{5})', [U.round(ex.maxX - ex.minX, 2), U.round(ex.maxY - ex.minY, 2), U.round(ex.minX, 2), U.round(ex.maxX, 2), U.round(ex.minY, 2), U.round(ex.maxY, 2)])
          ], pi.issues);
          btn.disabled = false;
          btn.textContent = Object.keys(pi.bad).length ? __('Hatalarla oluştur') : __('Oluştur');
        } catch (e) {
          result = null; stats.className = 'stats bad'; stats.textContent = e.message; btn.disabled = true;
        }
        var nBad = result ? previewIssues(result.objects).issues.filter(function (i) { return i.severity === 'error'; }).length : 0;
        root.querySelector('footer .msg').innerHTML = result ? (nBad ? '<span style="color:var(--danger)">' + __('Önizlemede {0} hata var (ayrıntı önizleme altında). Başlangıç X/Y veya ölçüleri değiştirin.', [nBad]) + '</span>' : __('Onaydan sonra tek adımda geri alınabilir.')) : '<span style="color:var(--danger)">' + esc(stats.textContent) + '</span>';
      }
      root.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(update, 120); });
      root.addEventListener('change', function (e) {
        // Raf tipi seçilince tipin varsayılan bölme ve kat değeri forma yazılır
        if (e.target.name === 'rackType') {
          var rt = M.RACK_TYPES[e.target.value];
          root.querySelector('input[name=slotsPerPosition]').value = rt.slotsPerPosition;
          root.querySelector('input[name=levels]').value = rt.levels;
          root.querySelector('input[name=levelStart]').value = rt.levelStart;
        }
        update();
      });
      root.querySelectorAll('[data-layout]').forEach(function (b) {
        b.addEventListener('click', function () {
          root.querySelectorAll('[data-layout]').forEach(function (x) { x.classList.toggle('active', x === b); });
          root.querySelector('input[name=layout]').value = b.getAttribute('data-layout'); update();
        });
      });
      root.querySelector('#tplCreate').addEventListener('click', function () {
        if (!result) return;
        lastTemplate = readForm(root);
        var label = __('Şablon: {0}', [result.group ? result.group.name : __('{0} raf, {1} koridor', [result.summary.racks, result.summary.aisles])]);
        if (store.exec(O.addObjects(store.plan, result.objects, result.group, label))) {
          store.setSelection(result.objects.map(function (o) { return o.id; }));
          close();
          var ex = result.summary.extent;
          R.fit({ minX: Math.min(0, ex.minX) - 2, minY: Math.min(0, ex.minY) - 2, maxX: Math.max(store.plan.site.width, ex.maxX) + 2, maxY: Math.max(store.plan.site.depth, ex.maxY) + 2 });
          store.emit('toast', { text: __('{0} nesne oluşturuldu.', [result.objects.length]), undo: true });
        }
      });
      update();
    });
  }

  // ---------------- Toplu koridor ----------------
  function aisles() {
    if (store.isLocked()) return store.emit('toast', { text: __('Onaylı plan kilitli.') });
    var o = suggestOrigin();
    var html = '<header><h2>' + __('Koridorları kod aralığıyla toplu oluştur') + '</h2><button class="btn" data-close>✕</button></header><div class="body"><div class="form">' + field('codeStart', __('Başlangıç kodu'), 'A1', { type: 'text' }) + field('codeEnd', __('Bitiş kodu'), 'A10', { type: 'text', hint: __('A1–A10 → 10 koridor') }) + select('orientation', __('Yön'), 'vertical', [['vertical', __('Dikey')], ['horizontal', __('Yatay')]], { full: true }) + field('originX', __('Başlangıç X (m)'), o.x) + field('originY', __('Başlangıç Y (m)'), o.y) + field('length', __('Koridor uzunluğu (m)'), 27) + field('width', __('Koridor genişliği (m)'), 3.2) + field('pitch', __('Eksenler arası mesafe (m)'), 5.6, { full: true, hint: __('Bir koridorun başından diğerinin başına; arada raf için yer kalır.') }) + '</div><div class="preview"><svg></svg><div class="stats" id="aStats"></div></div></div><footer><span class="msg">' + __('Rafsız koridor dizisi üretir. Raflı blok için Şablon kullanın.') + '</span><button class="btn" data-close>' + __('Vazgeç') + '</button><button class="btn primary" id="aCreate">' + __('Oluştur') + '</button></footer>';
    var result = null;
    open(html, function (root) {
      function update() {
        var p = readForm(root), stats = root.querySelector('#aStats'), btn = root.querySelector('#aCreate');
        try {
          result = T.aisleSeries(p, existingCodes());
          var pi = previewIssues(result.objects);
          root.querySelector('.preview svg').outerHTML = previewSvg(result.objects, pi.bad);
          stats.className = 'stats'; stats.innerHTML = statsHtml(['<b>' + result.summary.aisles + '</b> ' + __('koridor: {0} … {1}', [esc(result.objects[0].code), esc(result.objects[result.objects.length - 1].code)])], pi.issues);
          btn.disabled = false;
        } catch (e) { result = null; stats.className = 'stats bad'; stats.textContent = e.message; btn.disabled = true; }
      }
      root.addEventListener('input', update);
      root.querySelector('#aCreate').addEventListener('click', function () {
        if (!result) return;
        if (store.exec(O.addObjects(store.plan, result.objects, null, __('Toplu koridor: {0}–{1}', [result.objects[0].code, result.objects[result.objects.length - 1].code])))) {
          store.setSelection(result.objects.map(function (x) { return x.id; })); close();
          store.emit('toast', { text: __('{0} koridor oluşturuldu.', [result.objects.length]), undo: true });
        }
      });
      update();
    });
  }

  // ---------------- Plan ayarları ----------------
  function planSettings() {
    var p = store.plan, locked = store.isLocked(), c = V.counts(store.physicalIssues());
    var AF = WDL.addressFormat, af = AF.normalize((p.settings || {}).address);
    var html = '<header><h2>' + __('Plan ayarları') + '</h2><button class="btn" data-close>✕</button></header><div class="body single"><div class="form">' + field('name', __('Plan adı'), p.name, { type: 'text', full: true }) + select('kind', __('Plan türü'), p.kind, [['operational', __('Operasyonel plan')], ['scenario', __('Deneysel senaryo planı')]], { full: true }) + field('width', __('Depo genişliği X (m)'), p.site.width) + field('depth', __('Depo derinliği Y (m)'), p.site.depth) + field('height', __('İç yükseklik (m)'), p.site.height) + field('gridStep', __('Grid / yapışma adımı (m)'), (p.settings || {}).gridStep || 0.5) + '<div class="field full"><label class="check"><input type="checkbox" name="snap"' + ((p.settings || {}).snap !== false ? ' checked' : '') + '> ' + __('Grid\'e ve nesne kenarlarına yapış (Alt basılıyken geçici kapalı)') + '</label></div></div><div class="sec">' + __('Adres biçimi') + '</div><div class="form">' + field('afSite', __('Adres kodu (bu depo / depo katı)'), af.siteCode, { type: 'text', hint: __('Her depo veya depo içi kat için farklı kod') }) + field('afSep', __('Ayraç'), af.separator, { type: 'text' }) + '<div class="field"><label>' + __('Kat bilgisi (çok katlı)') + '</label><select name="afFloor">' + [['none', __('Yok (kodlar katlar arası tekil olmalı)')], ['site', __('Kat başına adres kodu (Katlar penceresi)')], ['segment', __('Ayrı kat hanesi: 001-K1-A01-…')]].map(function (o) { return '<option value="' + o[0] + '"' + ((af.floorMode || 'none') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' + field('wSite', __('Adres kodu hanesi'), af.widths.site, { step: 1 }) + field('wAisle', __('Koridor hanesi'), af.widths.aisle, { step: 1, hint: __('A1 → A01 (3 hane)') }) + field('wPos', __('Sıra (palet pozisyonu) hanesi'), af.widths.position, { step: 1 }) + field('wLevel', __('Raf katı hanesi'), af.widths.level, { step: 1, hint: __('Zemin = 01') }) + '<div class="field full"><div class="info">' + __('Örnek adres:') + ' <b id="afPreview"></b> <span class="hint">' + __('(Adres kodu–Koridor–Sıra–Raf katı). Burada yalnızca biçim tanımlanır; adresler Adres Yönetimi\'nde üretilir.') + '</span></div></div></div><div id="psErr" class="info warn hidden"></div><div class="sec">' + __('Plan sürümü ve onay') + '</div><div class="card"><div class="row"><span>' + __('Sürüm') + '</span><b>v' + p.version + (p.parentPlanId ? (' ' + __('(önceki sürümden türetildi)')) : '') + '</b></div><div class="row"><span>' + __('Durum') + '</span><b>' + (p.status === 'approved' ? __('Onaylı — {0}', [new Date(p.approvedAt).toLocaleString('tr-TR')]) : __('Taslak')) + '</b></div><div class="row"><span>' + __('Fiziksel doğrulama') + '</span><b>' + __('{0} hata · {1} uyarı', [c.error, c.warning]) + '</b></div>' + (p.status === 'approved'
        ? '<p class="hint">' + __('Onaylı plan sessizce değiştirilemez. Düzenlemek için yeni bir taslak sürüm oluşturun; onaylı sürüm aynen korunur.') + '</p><button class="btn primary" id="psDraft">' + __('Taslak kopya oluştur (v{0})', [p.version + 1]) + '</button>'
        : '<p class="hint">' + __('Onaylanan plan kilitlenir. Onay yetkisi kuralı henüz kesinleşmedi; şu an her kullanıcı onaylayabilir.') + '</p><button class="btn" id="psApprove"' + (c.error ? ' disabled' : '') + '>' + __('Planı onayla') + '</button>' + (c.error ? ' <span class="hint" style="color:var(--danger)">' + __('{0} hata giderilmeden onaylanamaz.', [c.error]) + '</span>' : '')) + '</div></div><footer><button class="btn" data-close>' + __('Kapat') + '</button>' + (locked ? '' : ('<button class="btn primary" id="psSave">' + __('Uygula') + '</button>')) + '</footer>';
    open(html, function (root) {
      if (locked) root.querySelectorAll('.form input,.form select').forEach(function (i) { i.disabled = true; });
      function readAf() {
        var f = readForm(root);
        return { siteCode: f.afSite.trim(), separator: f.afSep, floorMode: f.afFloor || 'none', widths: { site: Number(f.wSite), aisle: Number(f.wAisle), position: Number(f.wPos), level: Number(f.wLevel) } };
      }
      function prev() {
        var a = readAf(), errs = AF.check(a), el = root.querySelector('#afPreview');
        el.textContent = errs.length ? '—' : AF.format({ aisle: 'A1', position: 500, level: 1 }, a);
      }
      root.addEventListener('input', prev); prev();
      var save = root.querySelector('#psSave');
      if (save) save.addEventListener('click', function () {
        var f = readForm(root), err = [];
        var w = Number(f.width), d = Number(f.depth), h = Number(f.height), g = Number(f.gridStep);
        if (!(w > 0) || !(d > 0)) err.push(__('Depo ölçüleri 0\'dan büyük olmalı.'));
        if (!(h > 0)) err.push(__('İç yükseklik 0\'dan büyük olmalı.'));
        if (!(g > 0) || g > 10) err.push(__('Grid adımı 0–10 m arasında olmalı.'));
        if (!f.name.trim()) err.push(__('Plan adı boş olamaz.'));
        var afv = readAf(); err = err.concat(AF.check(afv));
        var box = root.querySelector('#psErr');
        if (err.length) { box.textContent = err.join(' '); box.classList.remove('hidden'); return; }
        var cmd = O.updatePlanMeta(store.plan, { name: f.name.trim(), kind: f.kind, site: { width: w, depth: d, height: h }, settings: { gridStep: g, snap: !!f.snap, address: afv } }, __('Plan ayarları değiştirildi'));
        if (cmd.patches.length) store.exec(cmd);
        close(); R.render();
      });
      var ap = root.querySelector('#psApprove');
      if (ap) ap.addEventListener('click', function () {
        store.revalidate();
        if (V.counts(store.physicalIssues()).error) return;
        store.exec(O.updatePlanMeta(store.plan, { status: 'approved', approvedAt: new Date().toISOString() }, __('Plan onaylandı (v{0})', [store.plan.version])));
        store.saveNow(); close(); store.emit('toast', { text: __('Plan onaylandı ve kilitlendi.') });
      });
      var dr = root.querySelector('#psDraft');
      if (dr) dr.addEventListener('click', function () { close(); WDL.ui.createDraftCopy(); });
    });
  }

  // ---------------- Yeni plan ----------------
  function newPlan() {
    var html = '<header><h2>' + __('Yeni depo planı') + '</h2><button class="btn" data-close>✕</button></header><div class="body single"><div class="form">' + field('name', __('Plan adı'), __('Yeni depo planı'), { type: 'text', full: true }) + field('width', __('Depo genişliği X (m)'), 60) + field('depth', __('Depo derinliği Y (m)'), 40) + field('height', __('İç yükseklik (m)'), 10) + select('kind', __('Plan türü'), 'operational', [['operational', __('Operasyonel plan')], ['scenario', __('Deneysel senaryo')]]) + '<div class="field full"><label class="check"><input type="checkbox" name="walls" checked> ' + __('Çevre duvarlarını ekle (0,3 m)') + '</label></div></div><div id="npErr" class="info warn hidden"></div></div><footer><button class="btn" data-close>' + __('Vazgeç') + '</button><button class="btn primary" id="npOk">' + __('Oluştur') + '</button></footer>';
    open(html, function (root) {
      root.querySelector('#npOk').addEventListener('click', function () {
        var f = readForm(root), w = Number(f.width), d = Number(f.depth), h = Number(f.height);
        if (!(w > 0 && d > 0 && h > 0) || w > 5000 || d > 5000) { var b = root.querySelector('#npErr'); b.textContent = __('Ölçüler 0\'dan büyük ve 5000 m\'den küçük olmalı.'); b.classList.remove('hidden'); return; }
        close();
        WDL.ui.startPlan(function () {
          var plan = M.createPlan({ name: f.name || __('Yeni depo planı'), width: w, depth: d, height: h, kind: f.kind });
          var state = { plan: plan, history: H.createHistory() };
          if (f.walls) {
            var t = 0.3, mk = function (x, y, L, W, n) { var o = M.createObject('wall', { name: n }); o.x = x; o.y = y; o.length = L; o.width = W; return o; };
            H.execute(state, O.addObjects(plan, [mk(0, 0, w, t, __('Kuzey duvar')), mk(0, d - t, w, t, __('Güney duvar')), mk(0, 0, t, d, __('Batı duvar')), mk(w - t, 0, t, d, __('Doğu duvar'))], null, __('Çevre duvarları')));
          }
          return state;
        });
      });
    });
  }

  // ---------------- Plan listesi ----------------
  function plans() {
    WDL.db.listPlans().then(function (list) {
      var cur = store.plan && store.plan.id;
      var rows = list.map(function (p) {
        return '<tr><td><b>' + esc(p.name) + '</b>' + (p.id === cur ? (' <span class="badge">' + __('açık') + '</span>') : '') + '<br><small>' + esc(p.id) + '</small></td><td>v' + p.version + ' · ' + (p.status === 'approved' ? __('Onaylı') : __('Taslak')) + '<br><small>' + (p.kind === 'scenario' ? __('Senaryo') : __('Operasyonel')) + '</small></td><td>' + p.objectCount + '</td><td>' + new Date(p.updatedAt).toLocaleString('tr-TR') + '</td><td><button class="btn" data-open="' + p.id + '">' + __('Aç') + '</button> ' + (p.status === 'approved' || p.id === cur ? '' : '<button class="btn danger" data-del="' + p.id + '">' + __('Sil') + '</button>') + '</td></tr>';
      }).join('');
      var html = '<header><h2>' + __('Yerel planlar') + '</h2><button class="btn" data-close>✕</button></header><div class="body single"><div class="info">' + __('Planlar yalnızca bu tarayıcıda ({0}) tutulur. Tarayıcı verilerini silmek planları da siler; düzenli JSON yedek alın. Onaylı planlar buradan silinemez.', [WDL.db.mode() === 'indexeddb' ? 'IndexedDB' : __('geçici bellek — kalıcı değil!')]) + '</div>' + (list.length ? '<table class="planlist"><tr><th>' + __('Plan') + '</th><th>' + __('Sürüm') + '</th><th>' + __('Nesne') + '</th><th>' + __('Son kayıt') + '</th><th></th></tr>' + rows + '</table>' : ('<div class="empty">' + __('Kayıtlı plan yok.') + '</div>')) + '</div><footer><button class="btn" data-close>' + __('Kapat') + '</button></footer>';
      open(html, function (root) {
        root.addEventListener('click', function (e) {
          var o = e.target.closest('[data-open]'), d = e.target.closest('[data-del]');
          if (o) { close(); WDL.ui.openPlan(o.getAttribute('data-open')); }
          if (d) {
            if (d.getAttribute('data-confirm')) { WDL.db.deletePlan(d.getAttribute('data-del')).then(plans); }
            else { d.setAttribute('data-confirm', '1'); d.textContent = __('Emin misiniz? Sil'); }
          }
        });
      });
    });
  }

  /** R21 Katlar penceresi: ekle / düzenle / sil (boş kat), asma kat sınırı. Tek kat varsayılan; hepsi isteğe bağlı. */
  function floors() {
    var p = store.plan, fl = WDL.util.clone(WDL.model.floorsOf(p)), M = WDL.model;
    function count(id) { return Object.values(p.objects).filter(function (o) { return M.floorOf(p, o) === id || (o.floors || []).indexOf(id) >= 0; }).length; }
    function rowsHtml() {
      return fl.map(function (x, i) {
        var b = x.bounds ? [x.bounds.x, x.bounds.y, x.bounds.w, x.bounds.h].join(', ') : '';
        return '<tr><td><input type="text" data-fi="' + i + ':name" value="' + esc(x.name) + '" style="width:120px"></td><td><input type="text" data-fi="' + i + ':code" value="' + esc(x.code) + '" style="width:50px" title="' + __a('Ayrı kat hanesi için kod') + '"></td><td><input type="text" data-fi="' + i + ':siteCode" value="' + esc(x.siteCode || '') + '" style="width:60px" title="' + __a('Kat başına adres kodu modu için') + '"></td><td><select data-fi="' + i + ':kind"><option value="building"' + (x.kind !== 'mezzanine' ? ' selected' : '') + '>' + __('Bina katı') + '</option><option value="mezzanine"' + (x.kind === 'mezzanine' ? ' selected' : '') + '>' + __('Asma kat') + '</option></select></td><td><input type="number" step="0.1" data-fi="' + i + ':elevation" value="' + esc(x.elevation || 0) + '" style="width:60px"></td><td><input type="text" data-fi="' + i + ':bounds" value="' + esc(b) + '" placeholder="x, y, en, boy" style="width:110px" title="' + __a('Asma kat sınırı (m)') + '"></td><td>' + count(x.id) + '</td><td>' + (fl.length > 1 && !count(x.id) ? '<button class="btn danger" data-fdel="' + i + '">' + __('Sil') + '</button>' : '') + '</td></tr>';
      }).join('');
    }
    function html() {
      return '<header><h2>' + __('Katlar (çok katlı depo)') + '</h2><button class="btn" data-close>✕</button></header><div class="body single"><p class="hint">' + __('Tek kat varsayılandır; katlar isteğe bağlıdır. Nesneler etkin kata eklenir. Katlar arası geçiş "Kat geçişi" nesnesiyle (asansör, rampa, VRC, konveyör, merdiven) tanımlanır. Kat sırası yüksekliğe göre.') + '</p><table class="simple"><tr><th>' + __('Ad') + '</th><th>' + __('Kat kodu') + '</th><th>' + __('Adres kodu') + '</th><th>' + __('Tür') + '</th><th>' + __('Yükseklik (m)') + '</th><th>' + __('Asma kat sınırı') + '</th><th>' + __('Nesne') + '</th><th></th></tr>' + rowsHtml() + '</table><div class="btnrow"><button class="btn" data-fadd="building">' + __('Bina katı ekle') + '</button><button class="btn" data-fadd="mezzanine">' + __('Asma kat ekle') + '</button></div><div id="flErr" class="info warn hidden"></div></div><footer><button class="btn" data-close>' + __('Vazgeç') + '</button><button class="btn primary" data-fsave>' + __('Kaydet') + '</button></footer>';
    }
    function read(root) {
      root.querySelectorAll('[data-fi]').forEach(function (inp) {
        var k = inp.getAttribute('data-fi').split(':'), x = fl[+k[0]];
        if (k[1] === 'elevation') x.elevation = Number(inp.value) || 0;
        else if (k[1] === 'bounds') { var v = inp.value.split(/[,; ]+/).filter(Boolean).map(Number); x.bounds = v.length === 4 && v.every(function (n) { return isFinite(n); }) && v[2] > 0 && v[3] > 0 ? { x: v[0], y: v[1], w: v[2], h: v[3] } : null; if (!x.bounds) delete x.bounds; }
        else x[k[1]] = inp.value.trim();
      });
    }
    open(html(), function (root) {
      root.addEventListener('click', function (e) {
        var a = e.target.closest('[data-fadd],[data-fdel],[data-fsave]'); if (!a) return;
        read(root);
        if (a.hasAttribute('data-fadd')) { var n = fl.length; fl.push({ id: WDL.util.newId('fl'), name: (a.getAttribute('data-fadd') === 'mezzanine' ? (__('Asma kat') + ' ') : (__('Kat') + ' ')) + n, code: 'K' + n, siteCode: '', kind: a.getAttribute('data-fadd'), elevation: n * 4 }); root.innerHTML = html(); root.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', close); }); return; }
        if (a.hasAttribute('data-fdel')) { fl.splice(+a.getAttribute('data-fdel'), 1); root.innerHTML = html(); root.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', close); }); return; }
        var errs = [], seen = {};
        fl.forEach(function (x) { if (!x.name) errs.push(__('Kat adı boş olamaz.')); if (seen[x.code]) errs.push(__('Kat kodu tekrar ediyor: {0}', [x.code])); seen[x.code] = 1; });
        if (errs.length) { var el = root.querySelector('#flErr'); el.textContent = errs.join(' '); el.classList.remove('hidden'); return; }
        store.exec(WDL.ops.updatePlanMeta(p, { floors: fl }, __('Katlar güncellendi ({0})', [fl.length])));
        close(); WDL.ui.updateToolbar && WDL.ui.updateToolbar();
      });
    });
  }

  WDL.dialogs = { floors: floors, open: open, close: close, template: template, aisles: aisles, planSettings: planSettings, newPlan: newPlan, plans: plans, previewIssues: previewIssues };
})(globalThis.WDL = globalThis.WDL || {});

/*
 * WDL — Adres diyalogları (Aşama 2): adres oluşturma ve CSV içe aktarma
 */
(function (WDL) {
  'use strict';
  var A = WDL.addressing, AF = WDL.addressFormat, store = WDL.store, D = WDL.dialogs;
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var last = null; // son kullanılan seçenekler (oturum içi)

  function optionsForm(o, opts) {
    opts = opts || {};
    function sel(name, label, val, list, hint) {
      return '<div class="field"><label>' + label + '</label><select name="' + name + '">' + list.map(function (x) { return '<option value="' + x[0] + '"' + (String(x[0]) === String(val) ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>' + (hint ? '<div class="hint">' + hint + '</div>' : '') + '</div>';
    }
    function num(name, label, val, hint) { return '<div class="field"><label>' + label + '</label><input type="number" step="1" min="0" name="' + name + '" value="' + val + '">' + (hint ? '<div class="hint">' + hint + '</div>' : '') + '</div>'; }
    var h = '<div class="field"><label>' + __('Karşılıklı yüz modeli') + '</label><div class="layoutpick" style="grid-template-columns:1fr 1fr"><button type="button" data-model="A"' + (o.model === 'A' ? ' class="active"' : '') + '><span class="pic">' + __('sol 1 3 5 · sağ 2 4 6') + '</span>' + __('Model A — tek / çift') + '</button><button type="button" data-model="B"' + (o.model === 'B' ? ' class="active"' : '') + '><span class="pic">A01: 1 2 3 · A02: 1 2 3</span>' + __('Model B — her yüz ayrı kod') + '</button></div><input type="hidden" name="model" value="' + o.model + '"></div>';
    h += '<div class="form" style="margin-top:8px">' + sel('oddSide', __('Tek numara / tek kod tarafı'), o.oddSide, [['left', __('Sol yüz (yürüme yönüne göre)')], ['right', __('Sağ yüz')]]) + (opts.scopeList ? sel('scope', __('Kapsam'), opts.scope, opts.scopeList) : '<div></div>') + '</div><div class="sec">' + __('Geçici varsayılanlar — henüz kesinleşmedi') + '</div><div class="form">' + num('start', __('Başlangıç numarası'), o.start) + num('step', __('Adım'), o.step, __('Model A\'da yüz başına etkin adım 2×')) + sel('direction', __('Yön'), o.direction, [['asc', __('Artan')], ['desc', __('Azalan')]], __('Başlangıç ucu: koridorun "adres başlangıcı" ayarı')) + sel('disabledBays', __('Kapalı gözler'), o.disabledBays, [['reserve', __('Numara ayrılır (pasif adres)')], ['skip', __('Atlanır')]]) + sel('perRack', __('Aynı yüzde ardışık raflar'), o.perRack, [['continue', __('Numara devam eder')], ['restart', __('Her rafta baştan')]]) + (opts.showMode ? sel('mode', __('Mevcut adresler'), o.mode, [['keep', __('Korunur, yalnız eksikler üretilir')], ['renumber', __('Kimlik korunur, kod yeni kurala göre güncellenir')]]) : '<div></div>') + '</div>';
    return h;
  }

  function readOptions(root) {
    var o = {};
    root.querySelectorAll('input[name],select[name]').forEach(function (i) { o[i.name] = i.value; });
    o.start = Number(o.start); o.step = Number(o.step);
    return o;
  }

  function bindModel(root, update) {
    root.querySelectorAll('[data-model]').forEach(function (b) {
      b.addEventListener('click', function () {
        root.querySelectorAll('[data-model]').forEach(function (x) { x.classList.toggle('active', x === b); });
        root.querySelector('input[name=model]').value = b.getAttribute('data-model'); update();
      });
    });
  }

  function issuesHtml(issues) {
    if (!issues.length) return ('<div style="color:var(--ok);font-weight:600">' + __('✓ Kural ihlali yok.') + '</div>');
    return issues.slice(0, 8).map(function (i) {
      var c = i.severity === 'error' ? 'var(--danger)' : i.severity === 'warning' ? 'var(--warn)' : 'var(--muted)';
      return '<div style="color:' + c + '">' + (i.severity === 'error' ? (__('Hata:') + ' ') : i.severity === 'warning' ? (__('Uyarı:') + ' ') : (__('Bilgi:') + ' ')) + esc(i.message) + '</div>';
    }).join('') + (issues.length > 8 ? '<div class="hint">' + __('… {0} madde daha', [issues.length - 8]) + '</div>' : '');
  }

  function generateDialog(gopts) {
    gopts = gopts || {};
    if (store.isLocked()) return store.emit('toast', { text: __('Onaylı plan kilitli.') });
    var nProf = (store.plan.addressProfiles || []).length;
    var o = Object.assign({}, A.DEFAULT_OPTIONS, last || {});
    var selAisles = store.selection.filter(function (id) { var x = store.plan.objects[id]; return x && x.type === 'aisle'; });
    var scopeList = [['all', __('Tüm adres taşıyan koridorlar (tek kural)')]];
    if (nProf) scopeList.unshift(['profiles', __('Kural profillerine göre ({0} profil, her bölge kendi kuralıyla)', [nProf])]);
    if (selAisles.length) scopeList.push(['sel', __('Yalnız seçili {0} koridor', [selAisles.length])]);
    var defScope = gopts.scope && scopeList.some(function (x) { return x[0] === gopts.scope; }) ? gopts.scope : nProf ? 'profiles' : selAisles.length ? 'sel' : 'all';
    var hasAdr = Object.keys(store.plan.addresses || {}).length > 0;
    var html = '<header><h2>' + __('Adres oluştur') + '</h2><button class="btn" data-close>✕</button></header><div class="body"><div>' + optionsForm(o, { scopeList: scopeList, scope: defScope, showMode: hasAdr }) + '<div class="info hidden" id="agProfNote" style="margin-top:8px">' + __('Profil kapsamında her koridor kendi profilinin kurallarıyla üretilir; yukarıdaki model/numara seçenekleri kullanılmaz (yalnız "mevcut adresler" seçeneği geçerli). Profilleri Kural profilleri sekmesinden düzenleyin.') + '</div></div><div class="preview" style="padding:10px;overflow:auto;max-height:70vh"><div id="agOut"></div></div></div><footer><span class="msg" id="agMsg"></span><button class="btn" data-close>' + __('Vazgeç') + '</button><button class="btn primary" id="agOk">' + __('Adresleri oluştur') + '</button></footer>';
    var prepared = null;
    D.open(html, function (root) {
      function update() {
        var opt = readOptions(root);
        if (opt.scope === 'sel') opt.aisleIds = selAisles;
        var byProf = opt.scope === 'profiles';
        root.querySelector('#agProfNote').classList.toggle('hidden', !byProf);
        var res = byProf ? A.generateProfiles(store.plan) : A.generate(store.plan, opt);
        if (byProf) opt.model = 'profil';
        prepared = A.prepare(store.plan, res, opt.mode || 'keep');
        var st = prepared.stats, fmt = AF.normalize(store.plan.settings.address);
        var h = '<div class="sec" style="margin-top:0">' + __('Önizleme') + '</div><div><b>' + res.items.length + '</b> ' + __('adres yuvası ·') + ' <b>' + st.create + '</b> ' + __('yeni') + (st.unchanged ? ' ' + __('· {0} zaten aynı', [st.unchanged]) : '') + (st.keep ? ' ' + __('· {0} mevcut korunacak', [st.keep]) : '') + (st.recode ? ' · <b>' + st.recode + '</b> ' + __('kod güncellenecek') : '') + '</div>';
        if (prepared.conflicts.length) h += '<div style="color:var(--danger)">' + __('{0} kod başka bir adresle çakışıyor (ör. {1}).', [prepared.conflicts.length, esc(prepared.conflicts[0].code)]) + '</div>';
        h += '<div style="margin:6px 0">' + issuesHtml(res.issues) + '</div>';
        // İlk koridordan örnek
        var first = res.perAisle[0];
        if (first) {
          var sample = function (side) {
            var out = [];
            res.items.forEach(function (it) {
              if (out.length < 5 && it.aisleId === first.aisleId && it.levelIndex === 0 && it.side === side) out.push(it.code);
            });
            return out.join('<br>') || '—';
          };
          h += '<div class="sec">' + __('Örnek: koridor {0} (zemin katı)', [esc(first.code)]) + '</div><table class="simple"><tr><th>' + __('Sol yüz{0}', [opt.model === 'B' ? ' (' + esc(first.leftCode) + ')' : '']) + '</th><th>' + __('Sağ yüz{0}', [opt.model === 'B' ? ' (' + esc(first.rightCode) + ')' : '']) + '</th></tr><tr><td style="font-family:ui-monospace,monospace">' + sample('left') + '</td><td style="font-family:ui-monospace,monospace">' + sample('right') + '</td></tr></table>';
        }
        h += '<div class="sec">' + __('Koridorlar ({0})', [res.perAisle.length]) + '</div><table class="simple"><tr><th>' + __('Koridor') + '</th><th>' + __('Adres kodu') + '</th><th>' + __('Sol / sağ yuva') + '</th><th>' + __('Sıra aralığı') + '</th></tr>' + res.perAisle.slice(0, 40).map(function (p) {
            return '<tr><td>' + esc(p.code) + (p.profile ? '<br><small>' + esc(p.profile) + '</small>' : '') + '</td><td>' + esc(p.leftCode === p.rightCode || !p.rightCode ? (p.leftCode || p.code) : p.leftCode + ' / ' + p.rightCode) + '</td><td>' + p.left + ' / ' + p.right + '</td><td>' + (isFinite(p.min) ? p.min + '–' + p.max : '—') + '</td></tr>';
          }).join('') + '</table>' + (res.perAisle.length > 40 ? '<div class="hint">' + __('… {0} koridor daha', [res.perAisle.length - 40]) + '</div>' : '');
        h += '<div class="hint" style="margin-top:6px">' + __('Biçim: {0} (Plan ayarlarından değişir). Raf katı kodu rafın "ilk raf katı kodu" değerinden başlar (minirack 11, 12, 13).', [esc(AF.format({ aisle: 'A1', position: 1, level: 1 }, fmt))]) + '</div>';
        root.querySelector('#agOut').innerHTML = h;
        var btn = root.querySelector('#agOk');
        var nothing = !prepared.cmd.patches.length;
        btn.disabled = prepared.blocked || nothing;
        root.querySelector('#agMsg').innerHTML = prepared.blocked ? ('<span style="color:var(--danger)">' + __('Hatalar giderilmeden adres oluşturulamaz.') + '</span>') : nothing ? __('Yapılacak değişiklik yok.') : __('Tek adımda geri alınabilir. Fiziksel plan değişmez.');
      }
      root.addEventListener('change', update);
      root.addEventListener('input', function (e) { if (e.target.type === 'number') update(); });
      bindModel(root, update);
      root.querySelector('#agOk').addEventListener('click', function () {
        if (!prepared || prepared.blocked) return;
        last = readOptions(root); delete last.scope;
        var n = prepared.stats.create, rc = prepared.stats.recode;
        if (store.exec(prepared.cmd)) {
          D.close();
          store.emit('toast', { text: __('{0} adres oluşturuldu{1}.', [n, rc ? __(', {0} kod güncellendi', [rc]) : '']), undo: true });
        }
      });
      update();
    });
  }

  function importDialog() {
    if (store.isLocked()) return store.emit('toast', { text: __('Onaylı plan kilitli.') });
    var o = Object.assign({}, A.DEFAULT_OPTIONS, last || {});
    var html = '<header><h2>' + __('Adresleri CSV\'den içe aktar') + '</h2><button class="btn" data-close>✕</button></header><div class="body"><div><div class="field"><label>' + __('Dosya (CSV veya Excel) — adres sütunu sihirbazda seçilir') + '</label><button class="btn" id="aiPick" type="button">' + __('Dosya seç ve sütunu eşleştir…') + '</button> <span id="aiName" class="hint"></span></div><div class="info" style="margin:8px 0">' + __('Dosyadaki her adres kodu, aşağıdaki kurallarla fiziksel raflardan hesaplanan kodla karşılaştırılır. Eşleşen adres o raf yuvasına bağlanır. Kurallar mevcut adreslerinizinkiyle aynı olmalı.') + '</div>' + optionsForm(o, {}) + '<div class="field" style="margin-top:8px"><label class="check"><input type="checkbox" id="aiUnmatched"> ' + __('Eşleşmeyenleri de "bağlantısız adres" olarak al') + '</label></div></div><div class="preview" style="padding:10px;overflow:auto;max-height:70vh"><div id="aiOut"><div class="empty">' + __('Dosya seçin.') + '</div></div></div></div><footer><span class="msg" id="aiMsg"></span><button class="btn" data-close>' + __('Vazgeç') + '</button><button class="btn primary" id="aiOk" disabled>' + __('İçe aktar') + '</button></footer>';
    var rows = null, imp = null;
    D.open(html, function (root) {
      function list(arr, fmtFn) { return arr.slice(0, 5).map(function (x) { return esc(fmtFn ? fmtFn(x) : x); }).join(', ') + (arr.length > 5 ? ' …' : ''); }
      function update() {
        if (!rows) return;
        imp = A.planImport(store.plan, rows, readOptions(root));
        var inc = root.querySelector('#aiUnmatched').checked;
        var h = '<div class="sec" style="margin-top:0">' + __('Önizleme') + '</div><table class="simple"><tr><td>' + __('Dosyadaki adres') + '</td><td><b>' + imp.total + '</b>' + (imp.header ? ' ' + __('(başlık satırı: "{0}" sütunu)', [esc(imp.header[imp.column])]) : (' ' + __('(başlık yok, 1. sütun)'))) + '</td></tr><tr><td style="color:var(--ok)">' + __('Fiziksel yuvayla eşleşen') + '</td><td><b>' + imp.matched.length + '</b> ' + list(imp.matched, function (x) { return x.code; }) + '</td></tr><tr><td>' + __('Planda zaten var') + '</td><td>' + imp.existing.length + ' ' + list(imp.existing) + '</td></tr><tr><td style="color:var(--warn)">' + __('Eşleşmeyen') + '</td><td>' + imp.unmatched.length + ' ' + list(imp.unmatched, function (x) { return x.code; }) + '</td></tr><tr><td style="color:var(--warn)">' + __('Yuva başka adresle dolu') + '</td><td>' + imp.slotTaken.length + ' ' + list(imp.slotTaken, function (x) { return x.code + ' (' + x.existing + ')'; }) + '</td></tr><tr><td style="color:var(--danger)">' + __('Biçimi geçersiz') + '</td><td>' + imp.invalid.length + ' ' + list(imp.invalid) + '</td></tr><tr><td style="color:var(--danger)">' + __('Dosyada tekrar eden') + '</td><td>' + imp.dupInFile.length + ' ' + list(imp.dupInFile) + '</td></tr></table>';
        if (imp.unmatched.length && !imp.matched.length) h += ('<div class="info warn" style="margin-top:8px">' + __('Hiçbir kod eşleşmedi. Model (A/B), tek numara tarafı, başlangıç numarası veya koridorların adres başlangıç ucu dosyadaki düzenden farklı olabilir.') + '</div>');
        root.querySelector('#aiOut').innerHTML = h;
        var n = imp.matched.length + (inc ? imp.unmatched.length : 0);
        root.querySelector('#aiOk').disabled = !n;
        root.querySelector('#aiMsg').textContent = n ? __('{0} adres eklenecek; tek adımda geri alınabilir.', [n]) : __('Eklenecek adres yok.');
      }
      root.querySelector('#aiPick').addEventListener('click', function () {
        WDL.importer.open({ title: __('Adres listesi — sütun eşleştirme'), fields: WDL.importer.FIELDS.addresses, onDone: function (r, name) { rows = r; root.querySelector('#aiName').textContent = name; update(); } });
      });
      root.addEventListener('change', function () { update(); });
      bindModel(root, update);
      root.querySelector('#aiOk').addEventListener('click', function () {
        if (!imp) return;
        var cmd = A.importCommand(store.plan, imp, root.querySelector('#aiUnmatched').checked);
        if (store.exec(cmd)) { D.close(); store.emit('toast', { text: __('{0} adres içe aktarıldı.', [cmd.patches.length]), undo: true }); }
      });
    });
  }

  D.addressGenerate = generateDialog;
  D.addressImport = importDialog;
})(globalThis.WDL = globalThis.WDL || {});

/*
 * WDL — Plan altlığı diyaloğu (P2.5): görsel yükle, konumla, saydamlık, ölçümle ölçekle
 */
(function (WDL) {
  'use strict';
  var D = WDL.dialogs, store = WDL.store, O = WDL.ops, U = WDL.util, R = WDL.renderer;
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function setUnderlay(ul, label) { return store.exec(O.updatePlanMeta(store.plan, { underlay: ul }, label)); }

  function underlay() {
    if (store.isLocked()) return store.emit('toast', { text: __('Onaylı plan kilitli.') });
    var ul = store.plan.underlay, m = WDL.interaction.state.lastMeasure;
    var html = '<header><h2>' + __('Plan görseli altlığı') + '</h2><button class="btn" data-close>✕</button></header><div class="body single"><div class="info">' + __('Taranmış plan, CAD çıktısı veya fotoğrafı altlık olarak koyup üzerine çizebilirsiniz. Görsel yalnızca bu cihazda saklanır. Ölçek için: {0}Ölç{1} aracıyla görsel üzerinde bilinen bir uzunluğu (ör. kolon aksı) ölçün, sonra burada gerçek uzunluğunu girin.', ['<b>', '</b>']) + '</div><div class="field" style="margin-top:8px"><label>' + __('Görsel (PNG, JPG, SVG)') + '</label><input type="file" id="ulFile" accept="image/png,image/jpeg,image/svg+xml,image/webp"></div>' + (ul ? '<div class="form" style="margin-top:8px"><div class="field"><label>' + __('Sol üst X (m)') + '</label><input type="number" step="any" id="ulX" value="' + ul.x + '"></div><div class="field"><label>' + __('Sol üst Y (m)') + '</label><input type="number" step="any" id="ulY" value="' + ul.y + '"></div><div class="field"><label>' + __('Genişlik (m)') + '</label><input type="number" step="any" min="0.1" id="ulW" value="' + U.round(ul.widthM, 3) + '"><div class="hint">' + __('Yükseklik orana göre: {0} m', [U.round(ul.heightM, 2)]) + '</div></div><div class="field"><label>' + __('Saydamlık (0–1)') + '</label><input type="number" step="0.05" min="0.05" max="1" id="ulO" value="' + (ul.opacity === undefined ? 0.5 : ul.opacity) + '"></div><div class="field full"><label class="check"><input type="checkbox" id="ulV"' + (ul.visible !== false ? ' checked' : '') + '> ' + __('Altlığı göster') + '</label></div></div><div class="sec">' + __('Ölçümle ölçekle') + '</div>' + (m ? '<div class="form"><div class="field"><label>' + __('Son ölçüm (planda)') + '</label><input readonly value="' + U.round(m.length, 3) + ' m"></div><div class="field"><label>' + __('Gerçek uzunluk (m)') + '</label><input type="number" step="any" min="0.01" id="ulReal"></div></div><div class="btnrow"><button class="btn" id="ulScale">' + __('Ölçeği uygula') + '</button></div><div class="hint">' + __('Altlık, ölçümün ilk noktası sabit kalacak şekilde büyütülür/küçültülür.') + '</div>' : ('<p class="hint">' + __('Önce araç çubuğundaki {0}Ölç{1} ile altlık üzerinde iki nokta arasını ölçün.', ['<b>', '</b>']) + '</p>')) : '') + '<div id="ulErr" class="info warn hidden"></div></div><footer>' + (ul ? ('<button class="btn danger" id="ulDel">' + __('Altlığı kaldır') + '</button>') : '') + '<span class="msg"></span><button class="btn" data-close>' + __('Kapat') + '</button>' + (ul ? ('<button class="btn primary" id="ulSave">' + __('Uygula') + '</button>') : '') + '</footer>';
    D.open(html, function (root) {
      function err(t) { var b = root.querySelector('#ulErr'); b.textContent = t; b.classList.remove('hidden'); }
      root.querySelector('#ulFile').addEventListener('change', function () {
        var f = this.files[0]; if (!f) return;
        if (f.size > 15 * 1024 * 1024) return err(__('Görsel 15 MB\'den küçük olmalı.'));
        var r = new FileReader();
        r.onload = function () {
          var url = String(r.result), img = new Image();
          img.onload = function () {
            var id = U.newId('ast'), S = store.plan.site, w = S.width, h = w * (img.naturalHeight || 1) / (img.naturalWidth || 1);
            WDL.db.put('assets', { id: id, dataUrl: url, name: f.name, createdAt: new Date().toISOString() }).then(function () {
              store.assetCache[id] = url;
              setUnderlay({ assetId: id, x: 0, y: 0, widthM: w, heightM: h, aspect: h / w, opacity: 0.5, visible: true }, __('Altlık eklendi: {0}', [f.name]));
              D.close(); R.fitSite(); store.emit('toast', { text: __('Altlık eklendi. Ölç aracıyla bilinen bir uzunluğu ölçüp Altlık → Ölçeği uygula ile ölçekleyin.') });
            });
          };
          img.onerror = function () { err(__('Görsel açılamadı.')); };
          img.src = url;
        };
        r.readAsDataURL(f);
      });
      var sv = root.querySelector('#ulSave');
      if (sv) sv.addEventListener('click', function () {
        var x = Number(root.querySelector('#ulX').value), y = Number(root.querySelector('#ulY').value), w = Number(root.querySelector('#ulW').value), o = Number(root.querySelector('#ulO').value);
        if (!isFinite(x) || !isFinite(y) || !(w > 0) || !(o > 0 && o <= 1)) return err(__('Değerleri kontrol edin: genişlik > 0, saydamlık 0–1.'));
        var n = Object.assign({}, ul, { x: x, y: y, widthM: w, heightM: w * (ul.aspect || ul.heightM / ul.widthM), opacity: o, visible: root.querySelector('#ulV').checked });
        setUnderlay(n, __('Altlık ayarlandı')); D.close();
      });
      var sc = root.querySelector('#ulScale');
      if (sc) sc.addEventListener('click', function () {
        var real = Number(root.querySelector('#ulReal').value);
        if (!(real > 0) || !(m.length > 0)) return err(__('Gerçek uzunluğu girin.'));
        var k = real / m.length, a = m.a;
        var n = Object.assign({}, ul, { x: U.round(a.x + (ul.x - a.x) * k, 4), y: U.round(a.y + (ul.y - a.y) * k, 4), widthM: U.round(ul.widthM * k, 4), heightM: U.round(ul.heightM * k, 4) });
        setUnderlay(n, __('Altlık ölçeklendi (×{0})', [U.round(k, 4)]));
        R.overlay.measure = null; WDL.interaction.state.lastMeasure = null; D.close();
        store.emit('toast', { text: __('Altlık ölçeklendi. Ölçümü tekrar alıp kontrol edebilirsiniz.'), undo: true });
      });
      var dl = root.querySelector('#ulDel');
      if (dl) dl.addEventListener('click', function () { setUnderlay(null, __('Altlık kaldırıldı')); D.close(); });
    });
  }

  D.underlay = underlay;
})(globalThis.WDL = globalThis.WDL || {});
