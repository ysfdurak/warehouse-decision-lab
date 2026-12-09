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
    return 'Model ' + o.model + (o.model === 'A' ? ' · tek: ' + (o.oddSide === 'left' ? 'sol' : 'sağ') : '') + ' · başlangıç ' + o.start + ' · ' + (o.direction === 'desc' ? 'azalan' : 'artan') + ' · adım ' + o.step + ' · kapalı göz: ' + (o.disabledBays === 'skip' ? 'atla' : 'ayır') + ' · ardışık raf: ' + (o.perRack === 'restart' ? 'baştan' : 'devam');
  }
  function sel(id, val, list) { return '<select id="' + id + '">' + list.map(function (x) { return '<option value="' + x[0] + '"' + (String(x[0]) === String(val) ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>'; }

  function render(el, tabs) {
    var p = store.plan, locked = store.isLocked(), list = profiles(), pc = A.profileConflicts(p);
    var addressable = Object.values(p.objects).filter(function (o) { return o.type === 'aisle' && o.addressable !== false; });
    var unassigned = addressable.filter(function (a) { return !pc.owner[a.id]; });
    var ed = editId ? list.filter(function (x) { return x.id === editId; })[0] : null, o = Object.assign({}, A.DEFAULT_OPTIONS, ed ? ed.options : {});
    var dis = locked ? ' disabled' : '';
    var h = '<div class="page"><h1>Adres Yönetimi</h1>' + tabs +
      '<p class="lead">Adresleme kuralları koridor gruplarına <b>profil</b> olarak atanır; örneğin palet bölgesinde Model A, minirack bölgesinde Model B. "Profillere göre" adres oluşturulduğunda profili olmayan koridorlar adreslenmez.</p>' +
      (locked ? '<div class="info warn">Onaylı plan kilitli.</div>' : '') +
      (pc.conflicts.length ? '<div class="info warn">Çakışma: ' + esc(pc.conflicts.join(', ')) + '</div>' : '');
    h += list.length ? '<table class="simple"><tr><th>Profil</th><th>Koridorlar</th><th>Kurallar</th><th></th></tr>' + list.map(function (x) {
      var cs = codesOf(x.aisleIds || []);
      return '<tr><td><b>' + esc(x.name) + '</b></td><td>' + cs.length + ' koridor<br><small>' + esc(compress(cs)) + '</small></td><td><small>' + esc(optSummary(x.options)) + '</small></td><td><button class="btn" data-pf-ed="' + x.id + '"' + dis + '>Düzenle</button> <button class="btn danger" data-pf-del="' + x.id + '"' + dis + '>Sil</button></td></tr>'; }).join('') + '</table>'
      : '<div class="empty">Henüz profil yok. Profil olmadan adres oluşturma tüm koridorlara tek kural uygular.</div>';
    h += '<div class="info" style="margin-top:8px">Profili olmayan adres taşıyan koridor: <b>' + unassigned.length + '</b>' + (unassigned.length ? ' (' + esc(compress(codesOf(unassigned.map(function (a) { return a.id; })))) + ')' : '') + '</div>';
    h += '<h3 style="margin-top:20px">' + (ed ? 'Profili düzenle: ' + esc(ed.name) : 'Yeni profil') + '</h3><div class="card"><div class="form" style="grid-template-columns:1fr 2fr">' +
      '<div class="field"><label>Profil adı</label><input id="pfName" value="' + esc(ed ? ed.name : 'Bölge ' + (list.length + 1)) + '"' + dis + '></div>' +
      '<div class="field"><label>Koridorlar — "A01, A03", önek "B*", aralık "A01..A08"</label><input id="pfAisles" value="' + esc(ed ? codesOf(ed.aisleIds).join(', ') : '') + '"' + dis + '></div></div>' +
      '<div class="btnrow" style="margin:6px 0"><button class="btn" data-pf="fromsel"' + dis + '>Depo Yerleşimi\'nde seçili koridorları al</button><button class="btn" data-pf="unassigned"' + dis + '>Profilsiz koridorların hepsini al</button></div>' +
      '<div class="form" style="grid-template-columns:repeat(4,1fr)">' +
      '<div class="field"><label>Model</label>' + sel('pfModel', o.model, [['A', 'A — tek/çift'], ['B', 'B — yüz başına kod']]) + '</div>' +
      '<div class="field"><label>Tek numara / tek kod tarafı</label>' + sel('pfOdd', o.oddSide, [['left', 'Sol yüz'], ['right', 'Sağ yüz']]) + '</div>' +
      '<div class="field"><label>Başlangıç numarası</label><input type="number" min="0" step="1" id="pfStart" value="' + o.start + '"></div>' +
      '<div class="field"><label>Adım</label><input type="number" min="1" step="1" id="pfStep" value="' + o.step + '"></div>' +
      '<div class="field"><label>Yön</label>' + sel('pfDir', o.direction, [['asc', 'Artan'], ['desc', 'Azalan']]) + '</div>' +
      '<div class="field"><label>Kapalı gözler</label>' + sel('pfDis', o.disabledBays, [['reserve', 'Numara ayrılır'], ['skip', 'Atlanır']]) + '</div>' +
      '<div class="field"><label>Aynı yüzde ardışık raflar</label>' + sel('pfRack', o.perRack, [['continue', 'Numara devam eder'], ['restart', 'Her rafta baştan']]) + '</div><div></div></div>' +
      '<div class="btnrow"><button class="btn primary" data-pf="save"' + dis + '>' + (ed ? 'Profili güncelle' : 'Profil ekle') + '</button>' + (ed ? '<button class="btn" data-pf="cancel">Vazgeç</button>' : '') +
      '<button class="btn" data-pf="generate"' + (list.length && !locked ? '' : ' disabled') + '>Profillere göre adres oluştur…</button></div>' +
      (msg ? '<div class="info' + (/^Hata/.test(msg) ? ' warn' : '') + '" style="margin-top:8px">' + esc(msg) + '</div>' : '') + '</div></div>';
    el.innerHTML = h; msg = '';
  }

  function rerender() { WDL.views.renderAddress(document.getElementById('view-module')); }
  function v(id) { return document.getElementById(id).value; }

  function onClick(e) {
    var p = store.plan, list = profiles().slice();
    var ed = e.target.closest('[data-pf-ed]'); if (ed) { editId = ed.getAttribute('data-pf-ed'); rerender(); return; }
    var del = e.target.closest('[data-pf-del]');
    if (del) {
      if (!del.getAttribute('data-confirm')) { del.setAttribute('data-confirm', '1'); del.textContent = 'Emin misiniz?'; return; }
      store.exec(O.updatePlanMeta(p, { addressProfiles: list.filter(function (x) { return x.id !== del.getAttribute('data-pf-del'); }) }, 'Adres profili silindi'));
      return;
    }
    var b = e.target.closest('[data-pf]'); if (!b || b.disabled) return;
    var k = b.getAttribute('data-pf');
    if (k === 'cancel') { editId = null; rerender(); }
    if (k === 'fromsel') {
      var ids = store.selection.filter(function (id) { var o = p.objects[id]; return o && o.type === 'aisle' && o.addressable !== false; });
      if (!ids.length) { msg = 'Hata: Depo Yerleşimi\'nde adres taşıyan koridor seçili değil.'; rerender(); return; }
      document.getElementById('pfAisles').value = codesOf(ids).join(', ');
    }
    if (k === 'unassigned') {
      var pc = A.profileConflicts(p);
      document.getElementById('pfAisles').value = codesOf(Object.values(p.objects).filter(function (o) { return o.type === 'aisle' && o.addressable !== false && (!pc.owner[o.id] || pc.owner[o.id] === editId); }).map(function (o) { return o.id; })).join(', ');
    }
    if (k === 'save') {
      var r = A.aislesFromText(p, v('pfAisles'));
      if (!r.ids.length) { msg = 'Hata: Koridor bulunamadı' + (r.unknown.length ? ' (' + r.unknown.join(', ') + ')' : '') + '.'; rerender(); return; }
      var start = Math.round(Number(v('pfStart'))), step = Math.round(Number(v('pfStep')));
      if (!(start >= 0) || !(step >= 1)) { msg = 'Hata: başlangıç ≥ 0, adım ≥ 1 olmalı.'; rerender(); return; }
      var prof = { id: editId || U.newId('prf'), name: v('pfName').trim() || 'Profil', aisleIds: r.ids,
        options: { model: v('pfModel'), oddSide: v('pfOdd'), start: start, step: step, direction: v('pfDir'), disabledBays: v('pfDis'), perRack: v('pfRack') } };
      var next = editId ? list.map(function (x) { return x.id === editId ? prof : x; }) : list.concat([prof]);
      var pc2 = A.profileConflicts(p, next);
      if (pc2.conflicts.length) { msg = 'Hata: ' + pc2.conflicts.join(', ') + '. Bir koridor yalnız bir profilde olabilir.'; rerender(); return; }
      msg = (editId ? 'Profil güncellendi' : 'Profil eklendi') + ': ' + prof.name + ' (' + r.ids.length + ' koridor)' + (r.unknown.length ? '. Bulunamayan: ' + r.unknown.join(', ') : '') + '. Mevcut adresler değişmedi; uygulamak için "Profillere göre adres oluştur".';
      editId = null;
      store.exec(O.updatePlanMeta(p, { addressProfiles: next }, 'Adres profili: ' + prof.name));
    }
    if (k === 'generate') WDL.dialogs.addressGenerate({ scope: 'profiles' });
  }

  WDL.profileViews = { render: render, onClick: onClick };
})(globalThis.WDL = globalThis.WDL || {});
