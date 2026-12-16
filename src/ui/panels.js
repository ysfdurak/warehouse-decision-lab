/*
 * WDL — Sağ panel: Özellikler, İşlem Adımları, Doğrulama Hataları
 */
(function (WDL) {
  'use strict';
  var G = WDL.geometry, M = WDL.model, O = WDL.ops, H = WDL.history, U = WDL.util;
  var store = WDL.store, R = WDL.renderer;

  var activeTab = 'props';

  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function fmt(n) { return n === undefined || n === null || n === '' ? '' : String(U.round(n, 3)); }

  // ---------- Alan tanımları ----------
  var NUM_RULES = {
    x: { min: -1e6 }, y: { min: -1e6 }, cx: { min: -1e6 }, cy: { min: -1e6 },
    length: { gt: 0, msg: __('Uzunluk 0\'dan büyük olmalı') }, width: { gt: 0, msg: __('Genişlik/derinlik 0\'dan büyük olmalı') },
    height: { min: 0, msg: __('Yükseklik negatif olamaz') }, rotation: {},
    levels: { int: true, min: 1, msg: __('Kat sayısı en az 1') }, bayCount: { int: true, min: 1, max: 500, msg: __('Göz sayısı 1–500 arası') },
    levelHeight: { gt: 0, msg: __('Kat yüksekliği 0\'dan büyük olmalı') }, levelStart: { int: true, min: 0, max: 99, msg: __('0–99 arası tam sayı') }, positionsPerBay: { int: true, min: 1, max: 50, msg: __('1–50 arası tam sayı') }, slotsPerPosition: { int: true, min: 1, max: 20, msg: __('1–20 arası tam sayı') }
  };

  function parseNum(key, raw) {
    var r = NUM_RULES[key] || {};
    var v = Number(String(raw).replace(',', '.'));
    if (raw === '' || !isFinite(v)) return { err: __('Sayı girin') };
    if (r.int && Math.round(v) !== v) return { err: __('Tam sayı girin') };
    if (r.gt !== undefined && !(v > r.gt)) return { err: r.msg };
    if (r.min !== undefined && v < r.min) return { err: r.msg || __('En az {0}', [r.min]) };
    if (r.max !== undefined && v > r.max) return { err: r.msg };
    if (key === 'rotation') v = G.normAngle(v);
    return { v: v };
  }

  function numField(key, label, value, opts) {
    opts = opts || {};
    return '<div class="field' + (opts.full ? ' full' : '') + '"><label>' + label + '</label><input type="number" inputmode="decimal" step="' + (opts.step || 'any') + '" data-key="' + key + '" value="' + esc(value) + '"' + (opts.placeholder ? ' placeholder="' + esc(opts.placeholder) + '"' : '') + '>' + (opts.hint ? '<div class="hint">' + opts.hint + '</div>' : '') + '</div>';
  }
  function textField(key, label, value, opts) {
    opts = opts || {};
    return '<div class="field' + (opts.full ? ' full' : '') + '"><label>' + label + '</label><input type="text" data-key="' + key + '" value="' + esc(value) + '"' + (opts.readonly ? ' readonly' : '') + '>' + (opts.hint ? '<div class="hint">' + opts.hint + '</div>' : '') + '</div>';
  }
  function selField(key, label, value, options, opts) {
    opts = opts || {};
    return '<div class="field' + (opts.full ? ' full' : '') + '"><label>' + label + '</label><select data-key="' + key + '">' +
      options.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(value) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') +
      '</select>' + (opts.hint ? '<div class="hint">' + opts.hint + '</div>' : '') + '</div>';
  }

  function aisleOptions() {
    var list = Object.values(store.plan.objects).filter(function (o) { return o.type === 'aisle'; })
      .sort(function (a, b) { return String(a.code).localeCompare(String(b.code), 'tr', { numeric: true }); });
    return [['', __('— bağlı değil —')]].concat(list.map(function (a) { return [a.id, a.code || __('(kodsuz koridor)')]; }));
  }

  // ---------- Özellikler ----------
  function helpCard() {
    return '<details class="help"><summary>' + __('Bu bölüm: Depo Yerleşimi') + '</summary><ul><li>' + __('{0}Amaç:{1} deponun fiziksel planını ölçülü (metre) olarak kurmak.', ['<b>', '</b>']) + '</li><li>' + __('{0}Önerilen yol:{1} Plan ayarlarında depo ölçüsünü girin → {2}Şablon{3} ile raf–koridor bloklarını toplu oluşturun → gerekirse tek tek düzenleyin.', ['<b>', '</b>', '<i>', '</i>']) + '</li><li>' + __('{0}Eksik gereksinim kontrolü:{1} Doğrulama sekmesindeki hatalar giderilmeden plan onaylanamaz.', ['<b>', '</b>']) + '</li><li>' + __('{0}Sonraki adım:{1} Adres Yönetimi — raf yüzleri koridorlara bağlıysa adres üretilebilir. Yakınlaştırınca raflarda sıra numaraları görünür.', ['<b>', '</b>']) + '</li></ul></details>';
  }

  function renderNoSelection(el) {
    var p = store.plan, s = M.summary(p), c = WDL.validation.counts(store.issues);
    el.innerHTML = helpCard() + '<div class="sec">' + __('Plan') + '</div><div class="card"><div class="row"><span>' + __('Ad') + '</span><b>' + esc(p.name) + '</b></div><div class="row"><span>' + __('Depo ölçüsü') + '</span><b>' + __('{0} × {1} m, h {2} m', [p.site.width, p.site.depth, p.site.height]) + '</b></div><div class="row"><span>' + __('Tür / durum') + '</span><b>' + (p.kind === 'scenario' ? __('Deneysel senaryo') : __('Operasyonel')) + ' · ' + (p.status === 'approved' ? __('Onaylı v{0}', [p.version]) : __('Taslak v{0}', [p.version])) + '</b></div><div class="row"><span>' + __('Raf sırası / koridor') + '</span><b>' + s.racks + ' / ' + s.aisles + '</b></div><div class="row"><span>' + __('Adres birimi') + '</span><b>' + s.positions + '</b></div><div class="row"><span>' + __('Diğer nesneler') + '</span><b>' + (s.total - s.racks - s.aisles) + '</b></div><div class="row"><span>' + __('Doğrulama') + '</span><b>' + __('{0} hata · {1} uyarı', [c.error, c.warning]) + '</b></div><div class="btnrow"><button class="btn" data-act="plan-settings">' + __('Plan ayarları') + '</button><button class="btn" data-act="template">' + __('Şablonla oluştur') + '</button></div></div><p class="hint" style="font-size:12px;color:var(--muted)">' + __('Bir nesne seçin ya da boş alanda sürükleyerek birden fazla nesne seçin. Kısayollar: Sil, Ctrl+Z/Y, Ctrl+D (çoğalt), R (döndür), oklar (0,1 m; Shift ile 1 m), F (sığdır).') + '</p>';
  }

  function renderSingle(el, o) {
    var locked = store.isLocked();
    var h = '<div class="sec">' + esc(M.typeLabel(o)) + '</div><div class="form">';
    h += textField('id', __('Nesne ID (kalıcı)'), o.id, { readonly: true, full: true });
    if (o.type === 'aisle') h += textField('code', __('Koridor kodu'), o.code, { hint: __('Benzersiz olmalı') });
    h += textField('name', __('Ad / not'), o.name, o.type === 'aisle' ? {} : { full: true });
    var oc = G.center(o);
    h += numField('cx', __('Merkez X (m)'), fmt(oc.x)) + numField('cy', __('Merkez Y (m)'), fmt(oc.y));
    h += numField('length', __('Uzunluk (m)'), fmt(o.length)) + numField('width', o.type === 'rack' ? __('Derinlik (m)') : __('Genişlik (m)'), fmt(o.width));
    h += numField('height', __('Yükseklik (m)'), fmt(o.height)) + numField('rotation', __('Dönüş (°)'), fmt(o.rotation), { step: 15 });
    if (o.type === 'area') h += selField('subtype', __('Alan tipi'), o.subtype, Object.keys(M.AREA_SUBTYPES).map(function (k) { return [k, M.AREA_SUBTYPES[k]]; }), { full: true });
    h += selField('status', __('Kullanım durumu'), o.status, [['active', __('Aktif')], ['inactive', __('Kullanım dışı')], ['planned', __('Planlanan')]], { full: true });
    h += '</div>';

    if (o.type === 'rack') {
      h += ('<div class="sec">' + __('Raf yapısı') + '</div><div class="form">');
      h += numField('bayCount', __('Göz sayısı'), o.bayCount, { step: 1 }) + numField('levels', __('Kat sayısı (varsayılan)'), o.levels, { step: 1 });
      h += selField('rackType', __('Raf tipi'), o.rackType || 'pallet', Object.keys(M.RACK_TYPES).map(function (k) { return [k, M.RACK_TYPES[k].label]; }), { full: true });
      h += numField('levelHeight', __('Kat yüksekliği (m)'), fmt(o.levelHeight)) + numField('positionsPerBay', __('Gözdeki palet pozisyonu'), o.positionsPerBay, { step: 1, hint: __('Adresteki "sıra" birimi') });
      h += numField('slotsPerPosition', __('Palet alanı başına adres'), o.slotsPerPosition, { step: 1, hint: __('Palet rafı 1, minirack 3') });
      h += numField('levelStart', __('İlk raf katı kodu'), o.levelStart || 1, { step: 1, hint: __('Palet 01, minirack 11 → 11, 12, 13') });
      h += '<div class="field full"><div class="hint">' + __('Göz genişliği: {0} m · Palet pozisyonu genişliği: {1} m', [U.round(o.length / Math.max(1, o.bayCount), 3), U.round(o.length / Math.max(1, o.bayCount) / Math.max(1, o.positionsPerBay || 1), 3)]) + '<br>' + __('Adres birimi:') + ' <b>' + M.rackPositions(o) + '</b> ' + __('(kat × palet pozisyonu × bölme) · Zemin katı = 01') + '</div></div>';
      h += ('</div><div class="sec">' + __('Erişim yüzleri') + '</div><div class="form">');
      h += selField('faces.A.aisleId', __('A yüzü (üst kenar)'), o.faces.A.aisleId || '', aisleOptions());
      h += selField('faces.B.aisleId', __('B yüzü (alt kenar)'), o.faces.B.aisleId || '', aisleOptions());
      h += ('<div class="field full"><div class="hint">' + __('Rafın fiziksel konumu ile hangi koridordan erişildiği ayrı bilgilerdir. Yüzler planda koyu şeritle gösterilir.') + '</div></div></div>');
      h += ('<div class="btnrow"><button class="btn" data-act="autolink">' + __('Otomatik bağla') + '</button></div>');
      h += '<details class="help" style="margin-top:10px"><summary>' + __('Gözleri tek tek düzenle ({0})', [o.bayCount]) + '</summary>' + bayTable(o) + '</details>';
      if ((o.slotsPerPosition || 1) === 1) h += '<details class="help" style="margin-top:6px"' + (insertCount(o) ? ' open' : '') + '><summary>' + __('Minirack eki — palet pozisyonu içinde ({0})', [insertCount(o)]) + '</summary>' + insertTable(o) + '</details>';
      var nAdr = (store.addressIndex[o.id] || []).length;
      if (nAdr) h += ('<div class="btnrow"><button class="btn" data-act="rackview">' + __('Ön görünüm (kat × göz)') + '</button></div>');
      if (nAdr) h += '<div class="info" style="margin-top:8px">' + __('Bu rafa bağlı') + ' <b>' + nAdr + '</b> ' + __('adres var. Taşımak adres kimliğini ve kodunu değiştirmez; adresin fiziksel konumu rafla birlikte güncellenir.') + '</div>';
    }
    if (o.type === 'lift') {
      var LK = M.LIFT_KINDS, fls = M.floorsOf(store.plan);
      h += ('<div class="sec">' + __('Kat geçişi (R21)') + '</div><div class="form">');
      h += selField('liftKind', __('Tür'), o.liftKind, Object.keys(LK).map(function (k) { return [k, LK[k].label]; }), { full: true, hint: __('Tür değişince süreler türün varsayılanına çekilir (sonra değiştirilebilir).') });
      h += numField('waitSec', __('Bekleme / çağırma (sn)'), o.waitSec, { step: 1 }) + numField('travelSecPerFloor', __('Kat başı süre (sn)'), o.travelSecPerFloor, { step: 1 });
      h += selField('forPicking', __('Toplayıcı yükle geçebilir mi?'), o.forPicking === false ? 'false' : 'true', [['true', __('Evet (asansör, rampa, VRC)')], ['false', __('Hayır — yalnız ürün/yaya (konveyör, merdiven)')]], { full: true });
      h += '<div class="field full"><label>' + __('Bağlı katlar') + '</label>' + fls.map(function (f) { return '<label class="check"><input type="checkbox" data-liftfloor="' + f.id + '"' + ((o.floors || []).indexOf(f.id) >= 0 ? ' checked' : '') + '> ' + esc(f.name) + '</label>'; }).join('') + (fls.length < 2 ? ('<div class="hint">' + __('Tek kat var: önce araç çubuğundaki "Katlar" ile kat ekleyin.') + '</div>') : '') + '</div></div>';
    }
    if (o.type === 'aisle') {
      h += ('<div class="sec">' + __('Koridor yönü ve giriş') + '</div><div class="form">');
      h += selField('entry', __('Personel giriş noktası'), o.entry, [['both', __('İki uçtan')], ['start', __('Yalnız başlangıç ucundan')], ['end', __('Yalnız bitiş ucundan')], ['none', __('Giriş yok (kapalı)')]], { full: true });
      h += selField('addressStartAt', __('Adres numaralandırma başlangıcı'), o.addressStartAt, [['start', __('Başlangıç ucu (● işaretli)')], ['end', __('Bitiş ucu')]], { full: true, hint: __('Çizim başlangıcından ayrı bir kavramdır; adres üretiminde kullanılır.') });
      h += selField('addressable', __('Adres taşır mı?'), o.addressable === false ? 'false' : 'true', [['true', __('Evet — raf koridoru (adreste kullanılır)')], ['false', __('Hayır — ara / ana koridor')]], { full: true });
      h += textField('equipment', __('Ekipman / not'), o.equipment, { full: true, hint: __('Güvenli koridor genişliği için sabit değer varsayılmaz.') });
      h += '</div>';
      var linked = Object.values(store.plan.objects).filter(function (r) { return r.type === 'rack' && (r.faces.A.aisleId === o.id || r.faces.B.aisleId === o.id); }).length;
      h += '<div class="info" style="margin-top:8px">' + __('Bu koridora bağlı raf yüzü:') + ' <b>' + linked + '</b></div>';
    }
    if (o.groupId) {
      var g = store.plan.groups[o.groupId];
      h += '<div class="info" style="margin-top:8px">' + __('Grup:') + ' <b>' + esc(g ? g.name : o.groupId) + '</b>' + __('. Gruptaki tek nesneyi seçmek için seçili gruba tekrar dokunun (masaüstü: Alt+tıkla).') + '</div>';
    }
    h += actionsRow(false);
    el.innerHTML = h;
    if (locked) el.querySelectorAll('input,select,button[data-act]').forEach(function (x) { if (x.getAttribute('data-act') !== 'zoomsel' && x.getAttribute('data-act') !== 'rackview') x.disabled = true; });
  }

  function bayTable(o) {
    if (o.bayCount > 200) return ('<p class="hint">' + __('Göz sayısı çok yüksek; tablo gösterilmiyor.') + '</p>');
    var rows = '';
    for (var i = 0; i < o.bayCount; i++) {
      var ov = (o.bayOverrides || {})[i] || {};
      rows += '<tr><td>' + String(i + 1).padStart(2, '0') + '</td><td><input type="number" min="0" step="1" data-bay="' + i + '" data-bkey="levels" value="' + (ov.levels !== undefined ? ov.levels : o.levels) + '"></td>' +
        '<td><input type="checkbox" data-bay="' + i + '" data-bkey="active"' + (ov.disabled ? '' : ' checked') + '></td></tr>';
    }
    return '<table class="baytable"><tr><th>' + __('Göz') + '</th><th>' + __('Raf katı') + '</th><th>' + __('Aktif') + '</th></tr>' + rows + '</table><div class="hint">' + __('Göz sırası rafın başlangıç (sol/üst) ucundan başlar. Adres numarası değildir.') + '</div>';
  }

  function insertCount(o) { var n = 0; Object.keys(o.bayOverrides || {}).forEach(function (b) { n += ((o.bayOverrides[b] || {}).inserts || []).length; }); return n; }

  /** Palet rafı içinde minirack ekleri (R2.12) */
  function insertTable(o) {
    var rows = '';
    Object.keys(o.bayOverrides || {}).sort(function (a, b) { return a - b; }).forEach(function (b) {
      ((o.bayOverrides[b] || {}).inserts || []).forEach(function (x, i) {
        rows += '<tr><td>' + (+b + 1) + '</td><td>' + (x.face || 'A+B') + '</td><td>' + (x.pos + 1) + '</td><td>' + (x.level + 1) + '</td><td>' + (x.slots || 3) + '</td><td>' + (x.levels || 3) + '</td><td><button class="btn danger" data-act="insdel" data-ins="' + b + ':' + i + '">' + __('Sil') + '</button></td></tr>';
      });
    });
    var num = function (id, label, v, max) { return '<div class="field"><label>' + label + '</label><input type="number" id="' + id + '" min="1" max="' + max + '" step="1" value="' + v + '"></div>'; };
    return (rows ? '<table class="baytable"><tr><th>' + __('Göz') + '</th><th>' + __('Yüz') + '</th><th>' + __('Poz.') + '</th><th>' + __('Raf katı') + '</th><th>' + __('Bölme') + '</th><th>' + __('Alt kat') + '</th><th></th></tr>' + rows + '</table>' : ('<p class="hint">' + __('Ek yok.') + '</p>')) + '<div class="form" style="grid-template-columns:repeat(3,1fr)">' + num('insBay', __('Göz'), 1, o.bayCount) + '<div class="field"><label>' + __('Yüz') + '</label><select id="insFace">' + (o.faces.A.aisleId ? '<option value="A">A</option>' : '') + (o.faces.B.aisleId ? '<option value="B">B</option>' : '') + (o.faces.A.aisleId && o.faces.B.aisleId ? ('<option value="">' + __('A ve B') + '</option>') : '') + (!o.faces.A.aisleId && !o.faces.B.aisleId ? ('<option value="">' + __('(bağlı yüz yok)') + '</option>') : '') + '</select></div>' + num('insPos', __('Pozisyon'), 1, o.positionsPerBay || 1) + num('insLvl', __('Kat sırası'), 1, o.levels) + num('insSlots', __('Bölme'), 3, 9) + num('insLevels', __('Alt kat'), 3, 9) + '</div><div class="btnrow"><button class="btn" data-act="insadd">' + __('Ek ekle') + '</button></div><div class="hint">' + __('Ek, seçilen palet adresinin yerine geçer (iki palet arasında minirack). Aynı sütundaki diğer palet katları kalır. Ek bölmeleri {0}ardışık sıra numarası{1} alır; alt kat kodu = ev sahibi kat × 10 + alt kat (kat 1 → 11, 12, 13). Ek ekledikten sonra Adres Yönetimi → Adres oluştur → {2}yeniden numaralandır{3} ile adresleri güncelleyin; eski palet adresi o zamana kadar "geçersiz" görünür.', ['<b>', '</b>', '<b>', '</b>']) + '</div>';
  }

  function commitInsert(o, act, ref) {
    var ov = U.clone(o.bayOverrides || {}), msg;
    if (act === 'insdel') {
      var b = ref.split(':')[0], i = +ref.split(':')[1];
      ov[b].inserts.splice(i, 1); if (!ov[b].inserts.length) delete ov[b].inserts; if (!Object.keys(ov[b]).length) delete ov[b];
      msg = __('Minirack eki silindi (göz {0})', [+b + 1]);
    } else {
      var v = function (id) { return Math.round(Number(document.getElementById(id).value)); };
      var face = document.getElementById('insFace').value || null;
      var bay = v('insBay') - 1, pos = v('insPos') - 1, lvl = v('insLvl') - 1, slots = v('insSlots'), levels = v('insLevels');
      var cur = ov[bay] || {}, lv = cur.levels !== undefined ? cur.levels : o.levels, err = '';
      if (!(bay >= 0 && bay < o.bayCount)) err = __('Göz 1–{0} olmalı.', [o.bayCount]);
      else if (!(pos >= 0 && pos < (o.positionsPerBay || 1))) err = __('Pozisyon 1–{0} olmalı.', [o.positionsPerBay || 1]);
      else if (!(lvl >= 0 && lvl < lv)) err = __('Kat sırası 1–{0} olmalı.', [lv]);
      else if (!(slots >= 1 && slots <= 9 && levels >= 1 && levels <= 9)) err = __('Bölme ve alt kat 1–9 olmalı.');
      else if ((cur.inserts || []).some(function (x) { return x.pos === pos && x.level === lvl && (!x.face || !face || x.face === face); })) err = __('Bu pozisyon ve katta zaten ek var.');
      if (err) { store.emit('toast', { text: err }); return; }
      var nx = { pos: pos, level: lvl, slots: slots, levels: levels, type: 'minirack' }; if (face) nx.face = face;
      cur.inserts = (cur.inserts || []).concat([nx]); ov[bay] = cur;
      msg = __('Minirack eki: göz {0} poz. {1} kat {2}', [bay + 1, pos + 1, lvl + 1]);
    }
    store.exec(O.updateProps(store.plan, [o.id], { bayOverrides: ov }, msg));
  }

  function actionsRow(multi) {
    return '<div class="sec">' + __('İşlemler') + '</div><div class="btnrow"><button class="btn" data-act="zoomsel">' + __('Odakla') + '</button><button class="btn" data-act="rotate">' + __('Döndür 90°') + '</button><button class="btn" data-act="duplicate">' + __('Çoğalt') + '</button>' + (multi ? ('<button class="btn" data-act="group">' + __('Grupla') + '</button>') : '') + '<button class="btn" data-act="ungroup">' + __('Gruptan çıkar') + '</button><button class="btn danger" data-act="delete">' + __('Sil') + '</button></div>';
  }

  function renderMulti(el, objs) {
    var locked = store.isLocked();
    var byType = {};
    objs.forEach(function (o) { var l = M.typeLabel(o); byType[l] = (byType[l] || 0) + 1; });
    var h = '<div class="sec">' + __('{0} nesne seçili', [objs.length]) + '</div><div class="card">' + Object.keys(byType).map(function (k) { return '<div class="row"><span>' + esc(k) + '</span><b>' + byType[k] + '</b></div>'; }).join('') + '</div>';
    var racks = objs.filter(function (o) { return o.type === 'rack'; });
    if (racks.length) {
      function common(k) { var v = racks[0][k]; return racks.every(function (r) { return r[k] === v; }) ? fmt(v) : ''; }
      h += '<div class="sec">' + __('Raf grubu parametreleri ({0} raf)', [racks.length]) + '</div><div class="form">' + numField('levels', __('Kat sayısı'), common('levels'), { step: 1, placeholder: __('karışık') }) + numField('bayCount', __('Göz sayısı'), common('bayCount'), { step: 1, placeholder: __('karışık') }) + numField('levelHeight', __('Kat yüksekliği (m)'), common('levelHeight'), { placeholder: __('karışık') }) + numField('height', __('Raf yüksekliği (m)'), common('height'), { placeholder: __('karışık') }) + numField('width', __('Derinlik (m)'), common('width'), { placeholder: __('karışık'), hint: __('Merkez sabit kalmaz; konum kontrol edin') }) + numField('length', __('Uzunluk (m)'), common('length'), { placeholder: __('karışık') }) + numField('positionsPerBay', __('Gözdeki palet pozisyonu'), common('positionsPerBay'), { step: 1, placeholder: __('karışık') }) + numField('slotsPerPosition', __('Palet alanı başına adres'), common('slotsPerPosition'), { step: 1, placeholder: __('karışık') }) + '</div><div class="btnrow"><button class="btn" data-act="autolink">' + __('Yüzleri otomatik bağla') + '</button></div>';
    }
    h += '<div class="sec">' + __('Hizalama') + '</div><div class="btnrow">' + [['left', __('Sol')], ['hcenter', __('Yatay orta')], ['right', __('Sağ')], ['top', __('Üst')], ['vcenter', __('Dikey orta')], ['bottom', __('Alt')], ['hdist', __('Yatay dağıt')], ['vdist', __('Dikey dağıt')]]
        .map(function (a) { return '<button class="btn" data-align="' + a[0] + '">' + a[1] + '</button>'; }).join('') + '</div>';
    h += actionsRow(true);
    el.innerHTML = h;
    if (locked) el.querySelectorAll('input,select,button').forEach(function (x) { if (x.getAttribute('data-act') !== 'zoomsel' && x.getAttribute('data-act') !== 'rackview') x.disabled = true; });
  }

  /** Klavyeyle nesne seçimi: plandaki her nesne listede; seçilen nesne planda ortalanır, özellikleri altında açılır */
  function renderPicker() {
    var host = $('objPicker'); if (!host) return;
    var by = {}, sel = store.selection.length === 1 ? store.selection[0] : '';
    Object.values(store.plan.objects).forEach(function (o) { var t = M.typeLabel(o); (by[t] = by[t] || []).push(o); });
    function ad(o) { return (o.type === 'aisle' ? o.code || o.name : o.name || o.code) || M.typeLabel(o) + ' · x ' + U.round(o.x, 1) + ' y ' + U.round(o.y, 1); }
    var h = '<option value="">' + __('Listeden nesne seç…') + '</option>' + Object.keys(by).map(function (t) {
      return '<optgroup label="' + esc(t) + '">' + by[t].sort(function (a, b) { return String(ad(a)).localeCompare(String(ad(b)), 'tr', { numeric: true }); }).map(function (o) { return '<option value="' + esc(o.id) + '">' + esc(ad(o)) + '</option>'; }).join('') + '</optgroup>'; }).join('');
    if (host._h !== h) { host.innerHTML = h; host._h = h; }
    host.value = sel;
  }

  function renderProps() {
    var el = $('tab-props');
    var sel = store.selection.map(function (id) { return store.plan.objects[id]; }).filter(Boolean);
    if (!sel.length) renderNoSelection(el);
    else if (sel.length === 1) renderSingle(el, sel[0]);
    else renderMulti(el, sel);
  }

  function commitField(input) {
    var key = input.getAttribute('data-key'), ids = store.selection.slice();
    if (!key || key === 'id' || !ids.length) return;
    // Çoklu seçimde yalnızca "raf grubu parametreleri" düzenlenir → sadece raflara uygula
    if (ids.length > 1) ids = ids.filter(function (id) { return store.plan.objects[id].type === 'rack'; });
    if (!ids.length) return;
    var val = input.value, err = null;
    if (input.type === 'number') {
      if (val === '' && ids.length > 1) return; // karışık değer boş bırakıldı
      var r = parseNum(key, val); err = r.err; val = r.v;
    } else if (key === 'code') {
      val = val.trim();
      var dup = Object.values(store.plan.objects).some(function (o) { return o.type === 'aisle' && o.id !== ids[0] && String(o.code).toUpperCase() === val.toUpperCase(); });
      if (!val) err = __('Kod boş olamaz'); else if (dup) err = __('Bu kod başka bir koridorda kullanılıyor');
    } else if (key.indexOf('aisleId') > 0) val = val || null;
    else if (key === 'addressable' || key === 'forPicking') val = val === 'true';
    var fieldEl = input.closest('.field');
    var old = fieldEl.querySelector('.err'); if (old) old.remove();
    input.classList.toggle('bad', !!err);
    if (err) { var d = document.createElement('div'); d.className = 'err'; d.textContent = err; fieldEl.appendChild(d); return; }
    var changes = {}; changes[key] = val;
    // Merkez koordinatı girilir, veri modelinde döndürülmemiş sol-üst köşe saklanır
    if (key === 'cx' || key === 'cy') {
      var ob = store.plan.objects[ids[0]];
      changes = key === 'cx' ? { x: U.round(val - ob.length / 2, 4) } : { y: U.round(val - ob.width / 2, 4) };
    }
    if (key === 'liftKind' && M.LIFT_KINDS[val]) { var lk = M.LIFT_KINDS[val]; changes.waitSec = lk.waitSec; changes.travelSecPerFloor = lk.travelSecPerFloor; changes.forPicking = lk.forPicking; }
    // Raf tipi değişince adres bölmesi tipin varsayılanına çekilir (sonra elle değiştirilebilir)
    if (key === 'rackType' && M.RACK_TYPES[val]) {
      var rt = M.RACK_TYPES[val];
      changes.slotsPerPosition = rt.slotsPerPosition; changes.levels = rt.levels; changes.levelStart = rt.levelStart;
    }
    var label = (fieldEl.querySelector('label') || {}).textContent || key;
    var cmd = O.updateProps(store.plan, ids, changes, __('Değiştirildi: {0} → {1}', [label, val === null ? __('boş') : val]));
    // Göz sayısı azalırsa artık var olmayan gözlerin ayarları silinir
    if (key === 'bayCount') cmd.patches.forEach(function (p) { var ov = p.after.bayOverrides || {}; Object.keys(ov).forEach(function (k) { if (+k >= val) delete ov[k]; }); });
    store.exec(cmd);
  }

  function commitBay(input) {
    var o = store.plan.objects[store.selection[0]]; if (!o) return;
    var i = input.getAttribute('data-bay'), k = input.getAttribute('data-bkey');
    var ov = U.clone(o.bayOverrides || {}), cur = ov[i] || {};
    if (k === 'levels') {
      var v = Number(input.value);
      if (!isFinite(v) || v < 0 || Math.round(v) !== v) { input.classList.add('bad'); return; }
      if (v === o.levels) delete cur.levels; else cur.levels = v;
    } else { if (input.checked) delete cur.disabled; else cur.disabled = true; }
    if (Object.keys(cur).length) ov[i] = cur; else delete ov[i];
    store.exec(O.updateProps(store.plan, [o.id], { bayOverrides: ov }, __('Göz {0} düzenlendi', [+i + 1])));
  }

  function zoomToIds(ids) {
    var objs = ids.map(function (id) { return store.plan.objects[id]; }).filter(function (o) { return o && o.length > 0 && o.width > 0; });
    if (!objs.length) return;
    var b = G.unionBox(objs), pad = 4;
    R.fit({ minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad }, 30);
  }

  function onPropsClick(e) {
    var b = e.target.closest('button'); if (!b) return;
    var act = b.getAttribute('data-act'), al = b.getAttribute('data-align'), ids = store.selection.slice();
    if (al) { store.exec(O.align(store.plan, ids, al)); return; }
    switch (act) {
      case 'zoomsel': zoomToIds(ids); break;
      case 'rackview': WDL.rackView.open(ids[0]); break;
      case 'insadd': case 'insdel': commitInsert(store.plan.objects[ids[0]], act, b.getAttribute('data-ins')); break;
      case 'rotate': store.exec(O.rotateBy(store.plan, ids, 90)); break;
      case 'duplicate': store.duplicateSelection(); break;
      case 'delete': store.deleteSelection(); break;
      case 'group': WDL.ui.groupAction('group'); break;
      case 'ungroup': WDL.ui.groupAction('ungroup'); break;
      case 'autolink':
        var cmd = O.autoLink(store.plan, ids);
        if (store.exec(cmd)) store.emit('toast', { text: __('{0} raf yüzü bitişik koridora bağlandı.', [cmd.linked]), undo: true });
        else store.emit('toast', { text: __('Bağlantılar zaten güncel; değişiklik yok.') });
        break;
      case 'plan-settings': WDL.dialogs.planSettings(); break;
      case 'template': WDL.dialogs.template(); break;
    }
  }

  // ---------- İşlem adımları ----------
  function renderHistory() {
    var el = $('tab-history'), h = store.state.history;
    var rows = H.flatten(h);
    var html = '<div class="btnrow" style="margin:0 0 8px"><button class="btn" data-h="undo"' + (store.canUndo() ? '' : ' disabled') + '>' + __('↶ Geri al') + '</button><button class="btn" data-h="redo"' + (store.canRedo() ? '' : ' disabled') + '>' + __('↷ Yinele') + '</button></div><div class="info" style="margin-bottom:8px">' + __('Bir adıma tıklayarak plana o adımdaki haliyle dönebilirsiniz. Oradan yeni bir işlem yaparsanız eski adımlar silinmez, {0}yeni bir dal{1} açılır. Geçmiş, plan ile birlikte yerel olarak kaydedilir.', ['<b>', '</b>']) + '</div><ul class="hist">';
    // Yeni adımlar üstte görünsün
    rows.slice().reverse().forEach(function (r) {
      var n = r.node, cls = r.current ? 'current' : r.applied ? '' : r.redoable ? 'undone' : 'offpath';
      var t = new Date(n.time);
      var meta = t.toLocaleString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit', day: '2-digit', month: '2-digit' }) +
        (n.patches.length ? ' ' + __('· {0} değişiklik', [n.patches.length]) : '') + (r.redoable ? (' ' + __('· geri alındı')) : '') + (cls === 'offpath' ? (' ' + __('· diğer dal')) : '');
      html += '<li class="' + cls + '" data-node="' + n.id + '" style="margin-left:' + Math.min(r.depth, 6) * 12 + 'px"><span class="dot"></span><div><div>' + esc(n.label) + (n.branch ? ('<span class="branch">' + __('dal') + '</span>') : '') + '</div><div class="meta">' + meta + '</div></div></li>';
    });
    el.innerHTML = html + '</ul>';
  }

  // ---------- Doğrulama ----------
  function renderIssues() {
    var el = $('tab-issues'), c = WDL.validation.counts(store.issues);
    var badge = $('issueCount');
    if (c.error) { badge.textContent = c.error; badge.className = 'count'; }
    else if (c.warning) { badge.textContent = c.warning; badge.className = 'count w'; }
    else { badge.className = 'count hidden'; }
    if (!store.issues.length) { el.innerHTML = ('<div class="empty">' + __('✓ Fiziksel doğrulama hatası yok.') + '<br><small>' + __('Çakışma, sınır, koridor bağlantısı ve raf erişim kontrolleri geçti.') + '</small></div>'); return; }
    var pc = WDL.validation.counts(store.physicalIssues());
    var html = '<div class="info" style="margin-bottom:8px">' + __('{0}{1}{2} hata, {0}{3}{2} uyarı. Bir maddeye tıklayınca ilgili nesneler seçilir ve planda vurgulanır. {4}{5}', ['<b>', c.error, '</b>', c.warning, pc.error ? __('Fiziksel hatalar ({0}) giderilmeden plan onaylanamaz.', [pc.error]) + ' ' : '', store.stock ? __('"Stok" etiketli maddeler stok setinden gelir ve plan onayını engellemez.') : '']) + '</div><ul class="issues">';
    store.issues.slice(0, 500).forEach(function (is, i) {
      html += '<li class="' + is.severity + '" data-issue="' + i + '"><div class="sev">' + (is.layer === 'stock' ? __('Stok') + ' · ' : '') + (is.severity === 'error' ? __('Hata') : is.severity === 'warning' ? __('Uyarı') : __('Bilgi')) + ' · ' + is.code + '</div><div>' + esc(is.message) + '</div><div class="fix">' + __('Nasıl düzeltilir: {0}', [esc(is.fix)]) + '</div></li>';
    });
    if (store.issues.length > 500) html += '<li class="info">' + __('… ve {0} madde daha', [store.issues.length - 500]) + '</li>';
    el.innerHTML = html + '</ul>';
  }

  function focusIssue(i) {
    var is = store.issues[i]; if (!is) return;
    var ids = is.objectIds.filter(function (id) { return store.plan.objects[id]; });
    store.setSelection(ids);
    zoomToIds(ids);
    R.overlay.focus = ids;
    R.renderOverlay();
    setTimeout(function () { R.overlay.focus = null; R.renderOverlay(); }, 2500);
    if (WDL.ui.isNarrow()) showTab('props');
  }

  function showTab(t) {
    activeTab = t;
    document.querySelectorAll('#tabs button').forEach(function (b) { var on = b.getAttribute('data-tab') === t; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
    ['props', 'history', 'issues'].forEach(function (k) { $('tab-' + k).classList.toggle('hidden', k !== t); });
    $('side').classList.remove('collapsed');
    renderActive();
  }

  function renderActive() {
    if (!store.state) return;
    renderIssues(); // rozet her zaman güncel
    renderPicker(); if (activeTab === 'props') renderProps();
    if (activeTab === 'history') renderHistory();
  }

  function init() {
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        if (WDL.ui.isNarrow() && activeTab === b.getAttribute('data-tab') && !$('side').classList.contains('collapsed')) { $('side').classList.add('collapsed'); return; }
        showTab(b.getAttribute('data-tab'));
      });
    });
    $('objPicker').addEventListener('change', function () { var id = this.value; store.setSelection(id ? [id] : []); if (id) { showTab('props'); zoomToIds([id]); } });
    $('sheetHandle').addEventListener('click', function () { $('side').classList.toggle('collapsed'); });
    var props = $('tab-props');
    props.addEventListener('change', function (e) {
      var lf = e.target.getAttribute && e.target.getAttribute('data-liftfloor');
      if (lf) { var lo = store.plan.objects[store.selection[0]], fsx = (lo.floors || []).filter(function (x) { return x !== lf; }); if (e.target.checked) fsx.push(lf); store.exec(O.updateProps(store.plan, [lo.id], { floors: fsx }, __('Kat geçişi bağlı katlar'))); return; }
      if (e.target.hasAttribute('data-bay')) commitBay(e.target);
      else if (e.target.hasAttribute('data-key')) commitField(e.target);
    });
    props.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); });
    props.addEventListener('click', onPropsClick);
    $('tab-history').addEventListener('click', function (e) {
      var hb = e.target.closest('[data-h]');
      if (hb) { if (hb.getAttribute('data-h') === 'undo') store.undo(); else store.redo(); return; }
      var li = e.target.closest('[data-node]');
      if (li && !store.isLocked()) store.jumpTo(li.getAttribute('data-node'));
    });
    $('tab-issues').addEventListener('click', function (e) { var li = e.target.closest('[data-issue]'); if (li) focusIssue(+li.getAttribute('data-issue')); });
    store.on('change', renderActive);
    store.on('selection', function () { renderPicker(); if (activeTab === 'props') renderProps(); });
    store.on('load', function () { renderActive(); });
  }

  WDL.panels = { init: init, showTab: showTab, renderActive: renderActive, zoomToIds: zoomToIds };
})(globalThis.WDL = globalThis.WDL || {});
