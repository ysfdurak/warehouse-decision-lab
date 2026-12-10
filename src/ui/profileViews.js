/*
 * WDL — Adres kural profilleri (Adres Yönetimi → Kural profilleri)
 * Adresleme kuralları her yere değil, seçilen koridor gruplarına uygulanır. Her profilin kendi
 * modeli (A/B), tek numara tarafı, başlangıç/yön/adım ve kesinti kuralları vardır.
 */
(function (WDL) {
  'use strict';
  var A = WDL.addressing, O = WDL.ops, U = WDL.util, store = WDL.store;
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var editId = null, msg = '';

  function profiles() { return store.plan.addressProfiles || []; }
  function codesOf(ids) { return ids.map(function (id) { var a = store.plan.objects[id]; return a ? a.code : '?'; }).sort(function (a, b) { return a.localeCompare(b, 'tr', { numeric: true }); }); }
  function compress(codes) { return codes.length > 10 ? codes.slice(0, 4).join(', ') + ' … ' + codes.slice(-2).join(', ') : codes.join(', '); }
  function optSummary(o) {
    o = Object.assign({}, A.DEFAULT_OPTIONS, o || {});
    return __('Model {0}{1} · başlangıç {2} · {3} · adım {4} · kapalı göz: {5} · ardışık raf: {6}', [o.model, o.model === 'A' ? ' ' + __('· tek: {0}', [o.oddSide === 'left' ? 'sol' : __('sağ')]) : '', o.start, o.direction === 'desc' ? 'azalan' : 'artan', o.step, o.disabledBays === 'skip' ? 'atla' : __('ayır'), o.perRack === 'restart' ? __('baştan') : 'devam']);
  }
  function sel(id, val, list) { return '<select id="' + id + '">' + list.map(function (x) { return '<option value="' + x[0] + '"' + (String(x[0]) === String(val) ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>'; }

  function render(el, tabs) {
    var p = store.plan, locked = store.isLocked(), list = profiles(), pc = A.profileConflicts(p);
    var addressable = Object.values(p.objects).filter(function (o) { return o.type === 'aisle' && o.addressable !== false; });
    var unassigned = addressable.filter(function (a) { return !pc.owner[a.id]; });
    var ed = editId ? list.filter(function (x) { return x.id === editId; })[0] : null, o = Object.assign({}, A.DEFAULT_OPTIONS, ed ? ed.options : {});
    var dis = locked ? ' disabled' : '';
    var h = '<div class="page"><h1>' + __('Adres Yönetimi') + '</h1>' + tabs + '<p class="lead">' + __('Adresleme kuralları koridor gruplarına {0}profil{1} olarak atanır; örneğin palet bölgesinde Model A, minirack bölgesinde Model B. "Profillere göre" adres oluşturulduğunda profili olmayan koridorlar adreslenmez.', ['<b>', '</b>']) + '</p>' + (locked ? ('<div class="info warn">' + __('Onaylı plan kilitli.') + '</div>') : '') + (pc.conflicts.length ? '<div class="info warn">' + __('Çakışma: {0}', [esc(pc.conflicts.join(', '))]) + '</div>' : '');
    h += list.length ? '<table class="simple"><tr><th>' + __('Profil') + '</th><th>' + __('Koridorlar') + '</th><th>' + __('Kurallar') + '</th><th></th></tr>' + list.map(function (x) {
      var cs = codesOf(x.aisleIds || []);
      return '<tr><td><b>' + esc(x.name) + '</b></td><td>' + __('{0} koridor', [cs.length]) + '<br><small>' + esc(compress(cs)) + '</small></td><td><small>' + esc(optSummary(x.options)) + '</small></td><td><button class="btn" data-pf-ed="' + x.id + '"' + dis + '>' + __('Düzenle') + '</button> <button class="btn danger" data-pf-del="' + x.id + '"' + dis + '>' + __('Sil') + '</button></td></tr>'; }).join('') + '</table>'
      : ('<div class="empty">' + __('Henüz profil yok. Profil olmadan adres oluşturma tüm koridorlara tek kural uygular.') + '</div>');
    h += '<div class="info" style="margin-top:8px">' + __('Profili olmayan adres taşıyan koridor:') + ' <b>' + unassigned.length + '</b>' + (unassigned.length ? ' (' + esc(compress(codesOf(unassigned.map(function (a) { return a.id; })))) + ')' : '') + '</div>';
    h += '<h3 style="margin-top:20px">' + (ed ? __('Profili düzenle: {0}', [esc(ed.name)]) : __('Yeni profil')) + '</h3><div class="card"><div class="form" style="grid-template-columns:1fr 2fr"><div class="field"><label>' + __('Profil adı') + '</label><input id="pfName" value="' + esc(ed ? ed.name : __('Bölge {0}', [list.length + 1])) + '"' + dis + '></div><div class="field"><label>' + __('Koridorlar — "A01, A03", önek "B*", aralık "A01..A08"') + '</label><input id="pfAisles" value="' + esc(ed ? codesOf(ed.aisleIds).join(', ') : '') + '"' + dis + '></div></div><div class="btnrow" style="margin:6px 0"><button class="btn" data-pf="fromsel"' + dis + '>' + __('Depo Yerleşimi\'nde seçili koridorları al') + '</button><button class="btn" data-pf="unassigned"' + dis + '>' + __('Profilsiz koridorların hepsini al') + '</button></div><div class="form" style="grid-template-columns:repeat(4,1fr)"><div class="field"><label>' + __('Model') + '</label>' + sel('pfModel', o.model, [['A', __('A — tek/çift')], ['B', __('B — yüz başına kod')]]) + '</div><div class="field"><label>' + __('Tek numara / tek kod tarafı') + '</label>' + sel('pfOdd', o.oddSide, [['left', __('Sol yüz')], ['right', __('Sağ yüz')]]) + '</div><div class="field"><label>' + __('Başlangıç numarası') + '</label><input type="number" min="0" step="1" id="pfStart" value="' + o.start + '"></div><div class="field"><label>' + __('Adım') + '</label><input type="number" min="1" step="1" id="pfStep" value="' + o.step + '"></div><div class="field"><label>' + __('Yön') + '</label>' + sel('pfDir', o.direction, [['asc', __('Artan')], ['desc', __('Azalan')]]) + '</div><div class="field"><label>' + __('Kapalı gözler') + '</label>' + sel('pfDis', o.disabledBays, [['reserve', __('Numara ayrılır')], ['skip', __('Atlanır')]]) + '</div><div class="field"><label>' + __('Aynı yüzde ardışık raflar') + '</label>' + sel('pfRack', o.perRack, [['continue', __('Numara devam eder')], ['restart', __('Her rafta baştan')]]) + '</div><div></div></div><div class="btnrow"><button class="btn primary" data-pf="save"' + dis + '>' + (ed ? __('Profili güncelle') : __('Profil ekle')) + '</button>' + (ed ? ('<button class="btn" data-pf="cancel">' + __('Vazgeç') + '</button>') : '') + '<button class="btn" data-pf="generate"' + (list.length && !locked ? '' : ' disabled') + '>' + __('Profillere göre adres oluştur…') + '</button></div>' + (msg ? '<div class="info' + (/^Hata/.test(msg) ? ' warn' : '') + '" style="margin-top:8px">' + esc(msg) + '</div>' : '') + '</div></div>';
    el.innerHTML = h; msg = '';
  }

  function rerender() { WDL.views.renderAddress(document.getElementById('view-module')); }
  function v(id) { return document.getElementById(id).value; }

  function onClick(e) {
    var p = store.plan, list = profiles().slice();
    var ed = e.target.closest('[data-pf-ed]'); if (ed) { editId = ed.getAttribute('data-pf-ed'); rerender(); return; }
    var del = e.target.closest('[data-pf-del]');
    if (del) {
      if (!del.getAttribute('data-confirm')) { del.setAttribute('data-confirm', '1'); del.textContent = __('Emin misiniz?'); return; }
      store.exec(O.updatePlanMeta(p, { addressProfiles: list.filter(function (x) { return x.id !== del.getAttribute('data-pf-del'); }) }, __('Adres profili silindi')));
      return;
    }
    var b = e.target.closest('[data-pf]'); if (!b || b.disabled) return;
    var k = b.getAttribute('data-pf');
    if (k === 'cancel') { editId = null; rerender(); }
    if (k === 'fromsel') {
      var ids = store.selection.filter(function (id) { var o = p.objects[id]; return o && o.type === 'aisle' && o.addressable !== false; });
      if (!ids.length) { msg = __('Hata: Depo Yerleşimi\'nde adres taşıyan koridor seçili değil.'); rerender(); return; }
      document.getElementById('pfAisles').value = codesOf(ids).join(', ');
    }
    if (k === 'unassigned') {
      var pc = A.profileConflicts(p);
      document.getElementById('pfAisles').value = codesOf(Object.values(p.objects).filter(function (o) { return o.type === 'aisle' && o.addressable !== false && (!pc.owner[o.id] || pc.owner[o.id] === editId); }).map(function (o) { return o.id; })).join(', ');
    }
    if (k === 'save') {
      var r = A.aislesFromText(p, v('pfAisles'));
      if (!r.ids.length) { msg = __('Hata: Koridor bulunamadı{0}.', [r.unknown.length ? ' (' + r.unknown.join(', ') + ')' : '']); rerender(); return; }
      var start = Math.round(Number(v('pfStart'))), step = Math.round(Number(v('pfStep')));
      if (!(start >= 0) || !(step >= 1)) { msg = __('Hata: başlangıç ≥ 0, adım ≥ 1 olmalı.'); rerender(); return; }
      var prof = { id: editId || U.newId('prf'), name: v('pfName').trim() || __('Profil'), aisleIds: r.ids,
        options: { model: v('pfModel'), oddSide: v('pfOdd'), start: start, step: step, direction: v('pfDir'), disabledBays: v('pfDis'), perRack: v('pfRack') } };
      var next = editId ? list.map(function (x) { return x.id === editId ? prof : x; }) : list.concat([prof]);
      var pc2 = A.profileConflicts(p, next);
      if (pc2.conflicts.length) { msg = __('Hata: {0}. Bir koridor yalnız bir profilde olabilir.', [pc2.conflicts.join(', ')]); rerender(); return; }
      msg = __('{0}: {1} ({2} koridor){3}. Mevcut adresler değişmedi; uygulamak için "Profillere göre adres oluştur".', [editId ? __('Profil güncellendi') : __('Profil eklendi'), prof.name, r.ids.length, r.unknown.length ? '. Bulunamayan: ' + r.unknown.join(', ') : '']);
      editId = null;
      store.exec(O.updatePlanMeta(p, { addressProfiles: next }, __('Adres profili: {0}', [prof.name])));
    }
    if (k === 'generate') WDL.dialogs.addressGenerate({ scope: 'profiles' });
  }

  WDL.profileViews = { render: render, onClick: onClick };
})(globalThis.WDL = globalThis.WDL || {});
