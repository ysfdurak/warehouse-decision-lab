/*
 * WDL — Uygulama girişi: menü, araç çubuğu, durum göstergeleri, dosya işlemleri, açılış.
 */
(function (WDL) {
  'use strict';
  var M = WDL.model, O = WDL.ops, H = WDL.history, S = WDL.serialization, U = WDL.util;
  var store = WDL.store, R = WDL.renderer, IA = WDL.interaction;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var ui = WDL.ui = {
    isTouch: ('ontouchstart' in window) || navigator.maxTouchPoints > 0,
    activeView: 'layout',
    isNarrow: function () { return window.matchMedia('(max-width: 820px)').matches; }
  };

  // ---------------- Bildirim ----------------
  var toastTimer;
  function toast(opts) {
    var host = $('toastHost');
    host.innerHTML = '<div class="toast' + (opts.error ? ' err' : '') + '" role="' + (opts.error ? 'alert' : 'status') + '"><span>' + esc(opts.text) + '</span>' + (opts.undo ? ('<button data-undo>' + __('Geri al') + '</button>') : '') + '</div>';
    var b = host.querySelector('[data-undo]');
    if (b) b.addEventListener('click', function () { store.undo(); host.innerHTML = ''; });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { host.innerHTML = ''; }, opts.error ? 9000 : opts.undo ? 6000 : 4000);
  }
  /** Sayfa iletisi: kaydırma nerede olursa olsun görünür ve ekran okuyucu duyurur. "Hata: …" iletisi daha uzun kalır. */
  ui.notice = function (text) { toast({ text: text, error: text.indexOf(__('Hata: {0}', ['']).trim()) === 0 }); };
  store.on('toast', toast);
  ui.toast = toast;

  // ---------------- Menü ----------------
  function buildNav() {
    $('mainNav').innerHTML = WDL.views.MODULES.map(function (m) {
      return '<button data-view="' + m.id + '">' + m.name + (m.status === 'none' ? ('<span class="soon">' + __('(yakında)') + '</span>') : '') + '</button>';
    }).join('');
    $('mainNav').addEventListener('click', function (e) { var b = e.target.closest('[data-view]'); if (b) showView(b.getAttribute('data-view')); });
    document.addEventListener('click', function (e) {
      var g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); closeMenu(); showView(g.getAttribute('data-go')); }
      var x = e.target.closest('[data-example]'); if (x) { e.preventDefault(); ui.loadExample(); }
    });
    // Menü düğmesi: kalemler üst çubuğa sığmayınca (telefon, dar pencere) görünür; tüm ekranlar gruplu listede
    var mb = $('menuBtn'), mp = $('menuPanel');
    mp.innerHTML = MENU_GROUPS.map(function (g) {
      return '<div class="mgroup"><div class="mgtitle">' + g[0] + '</div>' + g[1].map(function (id) { var m = WDL.views.MODULES.filter(function (x) { return x.id === id; })[0]; return m ? '<button type="button" data-go="' + id + '">' + m.name + '</button>' : ''; }).join('') + '</div>';
    }).join('');
    mb.addEventListener('click', function (e) { e.stopPropagation(); var open = mp.hidden; mp.hidden = !open; mb.setAttribute('aria-expanded', String(open)); if (open) { var a = mp.querySelector('[data-go="' + ui.activeView + '"]') || mp.querySelector('button'); if (a) a.focus(); } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !mp.hidden) { closeMenu(); mb.focus(); } });
    document.addEventListener('click', function (e) { if (!mp.hidden && !e.target.closest('#menuPanel')) closeMenu(); });
    window.addEventListener('resize', fitNav); fitNav();
    // Çeviri menü etiketlerini gözlemci ile değiştirir; uzunluk değiştiği için bir sonraki adımda yeniden ölçülür
    setTimeout(fitNav, 0);
    // Dil düğmesi: Türkçe ↔ English (sayfa yeniden yüklenir, adres korunur; seçim bu tarayıcıda hatırlanır)
    var lb = $('langBtn');
    if (lb) {
      var en = window.DIL === 'en';
      lb.textContent = en ? 'Türkçe' : 'English';
      lb.setAttribute('lang', en ? 'tr' : 'en');
      lb.addEventListener('click', function () {
        // Sayfa yeniden yüklenir: önce bekleyen kayıtlar yazılır, açık ekran hatırlanır (toplama sonucu simViews'ta saklıdır)
        try { sessionStorage.setItem('wdl:ekran', ui.activeView); } catch (e) { /* gizli kip */ }
        Promise.all([store.state ? store.saveNow() : null, store.stock ? store.saveStockNow() : null]).then(function () { if (window.dilDegistir) window.dilDegistir(en ? 'tr' : 'en'); });
      });
    }
  }
  /** Menü grupları: kullanıcının sorusuna göre (planla · simüle et · sonuç · ayarlar). Üst çubuk değişmez; bu yalnız menü listesidir. */
  var MENU_GROUPS = [[__('Başla'), ['overview']], [__('Depoyu tanımla'), ['layout', 'address']], [__('Simüle et'), ['slotting', 'picking', 'inbound', 'outbound', 'dayflow']],
    [__('Gör ve karşılaştır'), ['view3d', 'results', 'concepts']], [__('Ayarlar ve veri'), ['params', 'data']]];
  function closeMenu() { var mp = $('menuPanel'), mb = $('menuBtn'); if (mp && !mp.hidden) { mp.hidden = true; mb.setAttribute('aria-expanded', 'false'); } }
  /** Üst çubuğa sığmayan kalem varsa menü düğmesi görünür ve etkin ekranın adı yanında yazar */
  function fitNav() {
    // Ölçmeden önce sınıf kaldırılır: dar ekranda menü gizlendiği için gizliyken ölçmek 'sığıyor' der ve düğme kaybolur
    var nav = $('mainNav'); document.body.classList.remove('nav-dar');
    var over = nav.scrollWidth > nav.clientWidth + 2;
    document.body.classList.toggle('nav-dar', over);
    var m = WDL.views.MODULES.filter(function (x) { return x.id === ui.activeView; })[0];
    $('menuBtn').querySelector('.cur').textContent = m ? m.name : '';
  }

  function showView(id) {
    ui.activeView = id; closeMenu(); setTimeout(fitNav, 0);
    document.querySelectorAll('#mainNav button').forEach(function (b) {
      var on = b.getAttribute('data-view') === id; b.classList.toggle('active', on);
      if (on) { b.setAttribute('aria-current', 'page'); var nav = b.parentNode; if (b.offsetLeft < nav.scrollLeft || b.offsetLeft + b.offsetWidth > nav.scrollLeft + nav.clientWidth * 0.85) nav.scrollLeft = Math.max(0, b.offsetLeft - nav.offsetLeft - nav.clientWidth / 3); } else b.removeAttribute('aria-current');
    });
    var map = { overview: 'view-overview', layout: 'view-layout', data: 'view-data', view3d: 'view-3d' };
    var target = map[id] || 'view-module';
    document.querySelectorAll('.view').forEach(function (v) { v.classList.toggle('active', v.id === target); });
    if (id === 'overview') WDL.views.renderOverview($('view-overview'));
    else if (id === 'data') WDL.views.renderData($('view-data'));
    else if (id === 'view3d') WDL.view3d.render($('view-3d'));
    else if (id === 'params') WDL.paramViews.render($('view-module'));
    else if (id === 'address') WDL.views.renderAddress($('view-module'));
    else if (WDL.simViews.IDS.indexOf(id) >= 0) WDL.simViews.render(id, $('view-module'));
    else if (WDL.flowViews && WDL.flowViews.IDS.indexOf(id) >= 0) WDL.flowViews.render(id, $('view-module'));
    else if (id === 'concepts') WDL.conceptViews.render($('view-module'));
    else if (WDL.dayViews && WDL.dayViews.IDS.indexOf(id) >= 0) WDL.dayViews.render(id, $('view-module'));
    else if (id !== 'layout') WDL.views.renderModule($('view-module'), id);
    else R.requestRender();
  }
  ui.showView = showView;
  /** Açık ekranı yeniden çizer; kaydırma yeri korunur (çizim .page öğesini yeniler, kaydırma başa dönerdi) */
  ui.rerenderView = function () {
    var q = function () { return document.querySelector('.view.active .page'); }, pg = q(), top = pg ? pg.scrollTop : 0, id = ui.activeView;
    showView(id);
    function back() { var n = q(); if (n && n !== pg && top && ui.activeView === id) n.scrollTop = top; }
    back(); Promise.resolve().then(back);   // mal kabul / sevkiyat ekranı bir sonraki adımda çizilir
  };

  // ---------------- Araç çubuğu ----------------
  var TOOLS = [
    ['tool', 'select', '⬚', __('Seç'), __('Seçim modu (V)')],
    ['tool', 'pan', '✋', __('Kaydır'), __('Kaydırma modu (H) — Boşluk tuşuyla da kaydırılır')],
    ['tool', 'measure', '📏', __('Ölç'), __('İki nokta arası mesafe (M)')],
    ['toggle', 'multi', '⧉', __('Çoklu'), __('Dokunmatikte çoklu seçim: dokunuşlar seçime ekler/çıkarır')],
    ['sep'], ['label', __('Yerleştir:')],
    ['place', 'rack', '▭', __('Raf'), __('Tek raf sırası yerleştir')],
    ['place', 'aisle', '┅', __('Koridor'), __('Tek koridor yerleştir')],
    ['place', 'wall', '▬', __('Duvar'), ''], ['place', 'column', '■', __('Kolon'), ''], ['place', 'door', '⊓', __('Kapı'), ''],
    ['area'], ['place', 'obstacle', '⛝', __('Engel'), __('Fiziksel engel (şarj istasyonu, ofis vb.)')], ['place', 'lift', '⇵', __('Kat geçişi'), __('Asansör, rampa, VRC, konveyör veya merdiven (çok katlı depo)')],
    ['floor'],
    ['sep'],
    ['act', 'template', '▦', __('Şablon'), __('Raf–koridor bloğunu toplu oluştur (önerilen yöntem)'), 'primary'],
    ['act', 'aisles', '≡', __('Toplu koridor'), __('A1–A10 gibi kod aralığıyla koridor dizisi')],
    ['sep'],
    ['act', 'undo', '↶', '', __('Geri al (Ctrl+Z)')], ['act', 'redo', '↷', '', __('Yinele (Ctrl+Y)')],
    ['sep'],
    ['act', 'duplicate', '⧉', __('Çoğalt'), __('Seçileni çoğalt (Ctrl+D)')], ['act', 'rotate', '⟳', __('Döndür'), __('90° döndür (R)')],
    ['act', 'delete', '🗑', __('Sil'), __('Seçileni sil (Delete)')], ['act', 'group', '⊞', __('Grupla'), 'Ctrl+G'], ['act', 'ungroup', '⊟', __('Çöz'), __('Gruptan çıkar (Ctrl+Shift+G)')],
    ['sep'],
    ['toggle', 'snap', '⌗', __('Yapış'), __('Grid ve nesne kenarlarına yapış (Alt basılıyken kapalı)')],
    ['act', 'underlay', '🖼', __('Altlık'), __('Plan görseli altlığı: yükle, konumla, ölçümle ölçekle')],
    ['toggle', 'occ', '▥', __('Doluluk'), __('Rafları stok doluluğuna göre renklendir (stok seti gerekir)')],
    ['act', 'settings', '⚙', __('Plan'), __('Plan ayarları, depo ölçüleri, onay')],
    ['act', 'save', '💾', __('Kaydet'), __('Yerel kaydet (Ctrl+S) — otomatik kayıt da açık')],
    ['act', 'export', '⇩', __('Yedek'), __('JSON yedek indir')]
  ];

  function buildToolbar() {
    $('toolbar').innerHTML = TOOLS.map(function (t) {
      if (t[0] === 'sep') return '<span class="sep"></span>';
      if (t[0] === 'floor') return ('<span class="tb" style="padding:0 2px" title="' + __a('Etkin kat (çok katlı depo)') + '"><select id="floorSel" aria-label="' + __a('Etkin kat (çok katlı depo)') + '"></select></span><button class="tb" data-act="floors" title="' + __a('Katlar: ekle, düzenle, asma kat sınırı') + '"><span class="ico">☰</span><span class="lbl">' + __('Katlar') + '</span></button><button class="tb" data-toggle="ghost" title="' + __a('Diğer katları soluk göster') + '"><span class="ico">◌</span></button>');
      if (t[0] === 'label') return '<span class="tbgroup-label">' + t[1] + '</span>';
      if (t[0] === 'area') return '<button class="tb" data-place="area" title="' + __a('Operasyon alanı yerleştir') + '"><span class="ico">▨</span><span class="lbl">' + __('Alan') + '</span></button><span class="tb" style="padding:0 2px"><select id="areaSub" title="' + __a('Alan tipi') + '">' + Object.keys(M.AREA_SUBTYPES).map(function (k) { return '<option value="' + k + '">' + M.AREA_SUBTYPES[k].replace(' alanı', '') + '</option>'; }).join('') + '</select></span>';
      var attr = t[0] === 'tool' ? 'data-tool' : t[0] === 'place' ? 'data-place' : t[0] === 'toggle' ? 'data-toggle' : 'data-act';
      return '<button class="tb' + (t[5] ? ' ' + t[5] : '') + '" ' + attr + '="' + t[1] + '" title="' + esc(t[4] || t[3]) + '"><span class="ico">' + t[2] + '</span>' + (t[3] ? '<span class="lbl">' + t[3] + '</span>' : '') + '</button>';
    }).join('');
    $('toolbar').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || b.disabled) return;
      var tool = b.getAttribute('data-tool'), place = b.getAttribute('data-place'), tog = b.getAttribute('data-toggle'), act = b.getAttribute('data-act');
      if (tool) IA.setMode(tool);
      if (place) { if (store.isLocked()) return toast({ text: __('Onaylı plan kilitli.') }); IA.setMode('place', place, place === 'area' ? $('areaSub').value : null); }
      if (tog === 'multi') { IA.state.multiToggle = !IA.state.multiToggle; store.emit('mode'); }
      if (tog === 'occ') {
        if (!store.stock) { toast({ text: __('Doluluk görünümü için Adres Yönetimi → Stok ve doluluk sekmesinden bir stok seti açın.') }); return; }
        store.showOccupancy = !store.showOccupancy; R.render(); updateToolbar(); updateHud();
      }
      if (tog === 'ghost') { store.showGhost = !store.showGhost; R.render(); updateToolbar(); }
      if (tog === 'snap') {
        var st = Object.assign({}, store.plan.settings); st.snap = st.snap === false;
        store.exec(O.updatePlanMeta(store.plan, { settings: st }, __('Yapışma {0}', [st.snap ? __('açıldı') : __('kapatıldı')])));
      }
      if (act) doAction(act);
    });
    $('floorSel').addEventListener('change', function () { store.activeFloor = this.value; store.setSelection([]); R.render(); updateHud(); });
    $('areaSub').addEventListener('change', function () { if (IA.state.mode === 'place' && IA.state.placeType === 'area') IA.setMode('place', 'area', this.value); });
  }

  function doAction(act) {
    var sel = store.selection;
    switch (act) {
      case 'template': WDL.dialogs.template(); break;
      case 'floors': WDL.dialogs.floors(); break;
      case 'aisles': WDL.dialogs.aisles(); break;
      case 'undo': store.undo(); break;
      case 'redo': store.redo(); break;
      case 'duplicate': store.duplicateSelection(); break;
      case 'rotate': if (sel.length) store.exec(O.rotateBy(store.plan, sel, 90)); break;
      case 'delete': store.deleteSelection(); break;
      case 'group': ui.groupAction('group'); break;
      case 'ungroup': ui.groupAction('ungroup'); break;
      case 'settings': WDL.dialogs.planSettings(); break;
      case 'underlay': WDL.dialogs.underlay(); break;
      case 'save': store.saveNow().then(function () { toast({ text: __('Yerel olarak kaydedildi.') }); }); break;
      case 'export': exportJson(); break;
    }
  }

  ui.groupAction = function (kind) {
    var sel = store.selection;
    if (store.isLocked() || !sel.length) return;
    if (kind === 'group') {
      if (sel.length < 2) return toast({ text: __('Gruplamak için en az 2 nesne seçin.') });
      store.exec(O.group(store.plan, sel));
    } else {
      var cmd = O.ungroup(store.plan, sel);
      if (!cmd.patches.length) toast({ text: __('Seçili nesneler bir grupta değil.') }); else store.exec(cmd);
    }
  };

  function updateToolbar() {
    // Plan yokken plan isteyen düğmeler kapalıdır (tıklanınca sessiz JavaScript hatası veriyordu)
    document.querySelectorAll('#toolbar button').forEach(function (b) { b.disabled = !store.state; });
    if (!store.state) return;
    var locked = store.isLocked(), hasSel = store.selection.length > 0, I = IA.state;
    document.querySelectorAll('#toolbar [data-tool]').forEach(function (b) { b.classList.toggle('active', I.mode === b.getAttribute('data-tool')); });
    document.querySelectorAll('#toolbar [data-place]').forEach(function (b) { b.classList.toggle('active', I.mode === 'place' && I.placeType === b.getAttribute('data-place')); b.disabled = locked; });
    var q = function (s) { return document.querySelector('#toolbar ' + s); };
    var fsel = $('floorSel'), fls = WDL.model.floorsOf(store.plan), cur = store.floorId();
    if (fsel) { var htm = fls.map(function (x) { return '<option value="' + x.id + '"' + (x.id === cur ? ' selected' : '') + '>' + esc(x.name) + (x.kind === 'mezzanine' ? ' (asma)' : '') + '</option>'; }).join(''); if (fsel.innerHTML !== htm) fsel.innerHTML = htm; fsel.parentNode.style.display = fls.length > 1 ? '' : 'none'; }
    var gt = q('[data-toggle=ghost]'); if (gt) { gt.classList.toggle('active', store.showGhost); gt.style.display = fls.length > 1 ? '' : 'none'; }
    q('[data-toggle=multi]').classList.toggle('active', I.multiToggle);
    q('[data-toggle=occ]').classList.toggle('active', !!(store.showOccupancy && store.stock));
    q('[data-toggle=snap]').classList.toggle('active', store.plan.settings.snap !== false);
    q('[data-toggle=snap]').disabled = locked;
    q('[data-act=undo]').disabled = !store.canUndo();
    q('[data-act=redo]').disabled = !store.canRedo();
    ['duplicate', 'rotate', 'delete', 'group', 'ungroup'].forEach(function (a) { q('[data-act=' + a + ']').disabled = locked || !hasSel; });
    ['template', 'aisles'].forEach(function (a) { q('[data-act=' + a + ']').disabled = locked; });
    var lb = $('lockbar');
    if (locked) { lb.classList.remove('hidden'); lb.innerHTML = __('🔒 Bu plan {0}onaylı (v{1}){2} ve kilitli. Değiştirmek için', ['<b>', store.plan.version, '</b>']) + ' <button class="btn" id="lbDraft">' + __('Taslak kopya oluştur') + '</button>'; $('lbDraft').onclick = ui.createDraftCopy; }
    else lb.classList.add('hidden');
  }

  function updatePlanInfo() {
    var p = store.plan;
    if (!p) { $('planName').textContent = ''; return; }
    $('planName').textContent = p.name + ' · v' + p.version;
    $('planKind').textContent = p.kind === 'scenario' ? __('Senaryo') : __('Operasyonel');
    $('planKind').className = 'badge ' + p.kind;
    $('planStatus').textContent = p.status === 'approved' ? __('Onaylı') : __('Taslak');
    $('planStatus').className = 'badge ' + p.status;
  }

  function updateSaveState() {
    var s = store.saveState, el = $('saveState');
    var mem = WDL.db.mode() === 'memory' ? (' ' + __('(geçici bellek!)')) : '';
    el.textContent = s === 'saving' ? __('Kaydediliyor…') : s === 'dirty' ? __('Kaydedilmedi') : s === 'error' ? __('⚠ Kayıt hatası') :
      s === 'saved' ? __('Kaydedildi {0}{1}', [store.lastSaved.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }), mem]) : '';
  }

  var lastPointer = null;
  function updateHud() {
    if (!store.state) return;
    var v = R.view, p = lastPointer;
    $('hud').innerHTML = IA.modeDescription() + '<br>' + __('{0}Ölçek {1} px/m{2} · Yapışma {3}{4}{5}{6}{7}', [p ? __('X {0} m · Y {1} m ·', [U.round(p.x, 2), U.round(p.y, 2)]) + ' ' : '', U.round(v.scale, 1), store.selection.length ? ' · <b>' + __('{0} seçili', [store.selection.length]) + '</b>' : '', store.plan.settings.snap !== false ? __('açık ({0} m)', [store.plan.settings.gridStep]) : __('kapalı'), R.overlay.route ? '<br>' + __('{0}Rota:{1} {2} (Esc: temizle)', ['<b>', '</b>', R.overlay.route.label]) : '', WDL.model.floorsOf(store.plan).length > 1 ? '<br>' + __('{0}Kat:{1} {2} (yalnız bu kat seçilebilir)', ['<b>', '</b>', esc((WDL.model.floorsOf(store.plan).filter(function (x) { return x.id === store.floorId(); })[0] || {}).name)]) : '', R.overlay.heat ? '<br>' + __('{0}Isı haritası:{1} {2} — uzakta raf, yakınlaşınca göz (≥ {3} px/m)', ['<b>', '</b>', R.overlay.heat.label, R.LOD.heatCells]) : '', store.showOccupancy && store.stock ? ('<br>' + __('Doluluk: açık = boş → koyu mavi = dolu · kırmızı kenar = aşım')) : '']);
  }

  // ---------------- Plan açma / oluşturma ----------------
  ui.startPlan = function (makeState) {
    var prev = store.state ? store.saveNow() : Promise.resolve();
    return prev.then(function () {
      var st = makeState();
      if (store.stock) store.saveStockNow();
      store.load(st.plan, st.history);
      $('welcome').classList.add('hidden');
      showView('layout');
      R.fitSite();
      ui.loadAssetsFor(st.plan);
      return ui.loadStockFor(st.plan).then(function () { return store.saveNow(); });
    });
  };

  ui.openPlan = function (id) {
    return (store.state ? store.saveNow() : Promise.resolve()).then(function () { return WDL.db.loadPlan(id); }).then(function (rec) {
      if (!rec) return toast({ text: __('Plan bulunamadı.') });
      M.migratePlan(rec.plan);
      if (store.stock) store.saveStockNow();
      store.load(rec.plan, rec.history && rec.history.nodes ? rec.history : H.createHistory(), rec.updatedAt);
      WDL.db.setSetting('lastPlanId', rec.plan.id);
      $('welcome').classList.add('hidden');
      showView('layout'); R.fitSite();
      ui.loadAssetsFor(rec.plan);
      return ui.loadStockFor(rec.plan);
    });
  };

  /** Plan altlığı görselini önbelleğe yükle. */
  ui.loadAssetsFor = function (plan) {
    var ul = plan && plan.underlay;
    if (!ul || store.assetCache[ul.assetId]) return Promise.resolve();
    return WDL.db.get('assets', ul.assetId).then(function (a) { if (a) { store.assetCache[a.id] = a.dataUrl; R.render(); } });
  };

  /** Planın soyuna bağlı son stok setini aç (yoksa kapat). */
  ui.loadStockFor = function (plan) {
    if (!plan || !plan.lineageId) { store.loadStock(null); return Promise.resolve(); }
    return WDL.db.getSetting('stock:' + plan.lineageId).then(function (id) {
      if (!id) return store.loadStock(null);
      return WDL.db.loadStock(id).then(function (rec) {
        if (!rec) return store.loadStock(null);
        try { store.loadStock(WDL.stock.checkSet(rec.set), rec.history && rec.history.nodes ? rec.history : H.createHistory()); } catch (e) { store.loadStock(null); }
      });
    });
  };

  ui.importStockJson = function () {
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = function () {
      var f = inp.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var b = JSON.parse(String(r.result));
          if (!b || b.format !== 'wdl-stock-bundle') throw new Error(__('Bu dosya bir WDL stok yedeği değil (format "wdl-stock-bundle" olmalı).'));
          var set = WDL.stock.checkSet(b.set);
          WDL.db.loadStock(set.id).then(function (ex) {
            if (ex) set.id = U.newId('stk');
            store.loadStock(set, b.history && b.history.nodes ? b.history : H.createHistory());
            store.saveStockNow();
            toast({ text: __('Stok yedeği yüklendi: {0}{1}', [set.name, set.lineageId !== store.plan.lineageId ? (' ' + __('(başka plana ait; gerekirse "Kodla yeniden eşleştir")')) : '']) });
          });
        } catch (e) { toast({ text: __('Stok yedeği yüklenemedi: {0}', [e.message]) }); }
      };
      r.readAsText(f);
    };
    inp.click();
  };
  ui.importStockText = function (text) { /* test kancası */
    var b = JSON.parse(text), set = WDL.stock.checkSet(b.set);
    store.loadStock(set, b.history && b.history.nodes ? b.history : H.createHistory()); return store.saveStockNow();
  };

  ui.loadSample = function () { return ui.startPlan(function () { return WDL.sample.buildSamplePlan(); }); };

  /**
   * Örnek veriyle dene: ilk kez gelen kişi 10 saniyede sonucu görsün diye örnek plan + adresler + sentetik stok + sentetik
   * sipariş seti birlikte kurulur; ardından toplama simülasyonu çalıştırılmaya hazırdır. Hepsi sentetiktir (gerçek veri yok).
   */
  ui.loadExample = function () {
    return ui.startPlan(function () {
      var st = WDL.sample.buildSamplePlan(), A = WDL.addressing;
      H.execute(st, A.prepare(st.plan, A.generate(st.plan, {}), 'keep').cmd);
      st.plan.name = __('Örnek depo (sentetik veri)');
      return st;
    }).then(function () {
      var set = WDL.stock.synthetic(store.plan, { fill: 0.7, seed: 7 });
      store.loadStock(set, H.createHistory());
      return store.saveStockNow();
    }).then(function () { return WDL.simViews.ensure(); }).then(function () {
      var skus = {}; Object.values(store.stock.plan.carriers).forEach(function (c) { (c.lines || []).forEach(function (l) { skus[l.sku] = 1; }); });
      var set = WDL.orders.synthetic(Object.keys(skus), { orders: 500, avgLines: 3, skew: 1.1, days: 20, seed: 11, lineageId: store.plan.lineageId });
      return WDL.simViews.api.useOrderSet(set, __('Örnek veri hazır: plan, adresler, stok ve 500 siparişlik sentetik set. "Simülasyonu çalıştır" ile başlayın.'));
    }).then(function () { showView('picking'); toast({ text: __('Örnek veri hazır (tamamen sentetik). Toplama simülasyonunu çalıştırabilirsiniz.') }); });
  };

  ui.createDraftCopy = function () {
    var src = store.plan;
    return ui.startPlan(function () {
      var p = U.clone(src);
      p.id = U.newId('plan'); p.version = src.version + 1; p.status = 'draft'; p.approvedAt = null;
      p.parentPlanId = src.id; p.createdAt = p.updatedAt = new Date().toISOString();
      var h = H.createHistory();
      h.nodes.root.label = __('v{0} taslağı oluşturuldu (kaynak: onaylı v{1})', [p.version, src.version]);
      return { plan: p, history: h };
    }).then(function () { toast({ text: __('Yeni taslak sürüm (v{0}) açıldı. Onaylı v{1} korunuyor.', [store.plan.version, store.plan.version - 1]) }); });
  };

  // ---------------- JSON yedek ----------------
  function exportJson() {
    if (!store.state) return;
    var b = S.exportBundle(store.plan, store.state.history);
    var ul = store.plan.underlay;
    if (ul && store.assetCache[ul.assetId]) b.assets = [{ id: ul.assetId, dataUrl: store.assetCache[ul.assetId] }];
    var blob = new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' });
    var a = document.createElement('a');
    var safe = store.plan.name.replace(/[^\wçğıöşüÇĞİÖŞÜ-]+/g, '_').slice(0, 40);
    a.href = URL.createObjectURL(blob);
    a.download = 'wdl-' + safe + '-v' + store.plan.version + '-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast({ text: __('JSON yedek indirildi. Dosya yalnızca bu cihaza kaydedildi.') });
  }
  ui.exportJson = exportJson;

  /* İngilizce kipte indirilen dosya da İngilizce olur. HTML çıktılar (karar raporu, iş emri…) __() ile kurulduğu için zaten
     İngilizcedir; CSV'de başlıklar ve sabit değerler veri anahtarıdır, İngilizce anahtara çevrilir (içe aktarım iki dili de tanır).
     JSON yedekler dile bağlı değildir. */
  var CSV_EN = { siparis_no: 'order_no', miktar: 'qty', tarih: 'date', kanal: 'channel', palet_id: 'pallet_id', tip: 'type', adres: 'location', agirlik_kg: 'weight_kg',
    yukseklik_m: 'height_m', adres_kodu: 'site_code', koridor: 'aisle', sira: 'position', raf_kati: 'level', durum: 'status', kaynak: 'source', adres_id: 'location_id',
    raf_id: 'rack_id', raf_adi: 'rack_name', yuz: 'face', goz: 'bay', palet_pozisyonu: 'pallet_position', bolme: 'compartment', tur: 'kind', kategori: 'category',
    kimlik: 'id', ad_kod: 'name_code', ayrinti: 'detail', eski_adres: 'old_location', yeni_adres: 'new_location', sinif: 'class', tasiyici: 'carrier', toplama_basi_kazanc_m: 'gain_per_pick_m',
    yerlesim: 'slotting', yurume_m: 'walking_m', siparis_basi_sn: 'per_order_s', kisi_saat_gun: 'person_hours_per_day', yillik_maliyet_tl: 'annual_cost_tl',
    hareket: 'moves', bulunamayan_satir: 'lines_not_found', guncel_degil: 'out_of_date', rota: 'route', parti: 'batch', partileme: 'batching',
    tabana_gore: 'vs_baseline', toplamaci_vardiya: 'pickers_per_shift', gunluk_talep: 'daily_demand', gozde_miktar: 'pick_face_qty', yedek_miktar: 'reserve_qty',
    yedek_tasiyici: 'reserve_carriers', karsilama_gun: 'coverage_days', ikmal_gun: 'replenishments_per_day', uyari: 'warning' };
  var CSV_DEGER = { kutu: 'box', palet: 'pallet', pasif: 'inactive', aktif: 'active', 'içe aktarım': 'imported', 'üretim': 'generated', nesne: 'object',
    eklendi: 'added', silindi: 'deleted', 'taşındı': 'moved', 'değişti': 'changed', 'kod değişti': 'code changed' };
  function csvSatir(line) {
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ';') { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur); return out;
  }
  function csvHucre(v) { return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function csvIngilizce(text) {
    var bom = text.charAt(0) === '\uFEFF' ? '\uFEFF' : '', lines = text.slice(bom.length).split('\r\n');
    return bom + lines.map(function (l, i) {
      return csvSatir(l).map(function (c) {
        if (i === 0) return csvHucre(CSV_EN[c] || c);
        if (Object.prototype.hasOwnProperty.call(CSV_DEGER, c)) return CSV_DEGER[c];
        if (/^-?\d+,\d+$/.test(c)) return c.replace(',', '.');   // ondalık virgül → nokta
        return csvHucre(c);   // ekran etiketinden gelen değer zaten __() ile üretildi
      }).join(';');
    }).join('\r\n');
  }
  ui.csvIngilizce = csvIngilizce;   // testler için
  /** İngilizce kipte dosya adı da İngilizce */
  var AD_EN = { 'toplama-listesi-tur': 'pick-list-tour', 'hareket-listesi': 'move-list', 'karar-raporu': 'decision-report', 'adres-etiketleri': 'location-labels', 'is-emri': 'work-order', 'olay-gunlugu': 'event-log', 'toplu-deney': 'batch-experiment',
    'surum-farki': 'version-diff', 'tam-yedek': 'full-backup', karsilastirma: 'comparison', siparisler: 'orders', adresler: 'locations', ikmal: 'replenishment', stok: 'stock', parametreler: 'parameters', sku: 'sku' };
  function dosyaAdi(name) { return window.DIL !== 'en' ? name : name.replace(/^wdl-([a-z-]+?)(?=-\d|\.)/, function (m, k) { return 'wdl-' + (AD_EN[k] || k); }); }
  ui.dosyaAdi = dosyaAdi;

  ui.downloadText = function (text, name, type) {
    if (window.DIL === 'en') {
      if (type === 'text/csv') text = csvIngilizce(text);   // HTML çıktılar (rapor, iş emri) zaten __() ile kuruldu
    }
    var blob = new Blob([text], { type: (type || 'text/plain') + ';charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = dosyaAdi(name);
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  };

  function importText(text) {
    var res, raw = null;
    try { raw = JSON.parse(text); } catch (e) { /* importBundle açıklamalı hata verir */ }
    if (raw && Array.isArray(raw.assets)) raw.assets.forEach(function (a) { if (a && a.id && a.dataUrl) { store.assetCache[a.id] = a.dataUrl; WDL.db.put('assets', a); } });
    try { res = S.importBundle(text); }
    catch (e) { toast({ text: __('İçe aktarılamadı: {0}', [e.message]) }); return Promise.resolve(false); }
    return WDL.db.loadPlan(res.plan.id).then(function (existing) {
      var note = '';
      if (existing) { res.plan.id = U.newId('plan'); note = (' ' + __('Aynı kimlikli plan zaten vardı; mevcut plan korunup bu dosya yeni kopya olarak açıldı.')); }
      if (res.notes && res.notes.length) note += ' ' + res.notes.join(' ');
      return ui.startPlan(function () { return res; }).then(function () { toast({ text: __('Yedek yüklendi: {0}.{1}', [res.plan.name, note]) }); return true; });
    });
  }
  ui.importText = importText;

  ui.importWorkspaceText = function (text, mode) {
    var b;
    try { b = JSON.parse(text); } catch (e) { toast({ text: __('Dosya okunamadı: geçerli JSON değil.'), error: true }); return Promise.resolve(); }
    // importAll yanlış dosyada söz (Promise) döndürmeden hata atar: zincirin içinde çağrılır ki ileti ekrana çıksın
    return Promise.resolve().then(function () { return WDL.workspace.importAll(b, mode); }).then(function (r) {
      toast({ text: __('Tam yedek yüklendi: {0} kayıt eklendi, {1} güncellendi, {2} korundu.', [r.added, r.overwritten, r.skipped]) + (r.notes && r.notes.length ? ' ' + r.notes.join(' ') : '') });
      return WDL.db.getSetting('lastPlanId').then(function (id) { if (!store.state && id) return ui.openPlan(id); });
    }).catch(function (e) { toast({ text: __('Geri yüklenemedi: {0}', [e.message]), error: true }); });
  };

  function importJson() { $('fileInput').value = ''; $('fileInput').click(); }
  ui.importJson = importJson;

  // ---------------- Karşılama ----------------
  function showWelcome() {
    var w = $('welcome');
    w.innerHTML = WDL.acilis.html();   // erken çizilen kartla aynı HTML (src/ui/acilis.js): yeniden çizimde kayma olmaz
    w.classList.remove('hidden'); updateToolbar();
    w.onclick = function (e) {
      var b = e.target.closest('[data-w]'); if (!b) return;
      var k = b.getAttribute('data-w');
      if (k === 'example') ui.loadExample(); else if (k === 'sample') ui.loadSample(); else if (k === 'new') WDL.dialogs.newPlan(); else importJson();
    };
    // Erken çizilen kartta uygulama hazır olmadan basılan düğme: şimdi yapılır (dosya seçimi kullanıcı dokunuşu ister, atlanır)
    var bk = WDL.acilis.bekleyen; WDL.acilis.bekleyen = null;
    if (bk && bk !== 'import') { var eb = w.querySelector('[data-w="' + bk + '"]'); if (eb) eb.click(); }
  }

  // ---------------- Başlatma ----------------
  function init() {
    WDL.acilis.basladi = true;   // erken karşılama kartı artık çizilmez; karar uygulamanın
    buildNav(); buildToolbar();
    R.init($('canvas'));
    WDL.anim.init(); WDL.view3d.init();
    $('heatLegend').addEventListener('click', function (e) { if (e.target.id === 'heatClose') { R.overlay.heat = null; R.render(); updateHud(); } });
    IA.init($('canvas'));
    WDL.panels.init();
    $('zoomIn').onclick = function () { R.zoomAt(1.3); };
    $('zoomOut').onclick = function () { R.zoomAt(1 / 1.3); };
    $('zoomFit').onclick = function () { if (store.state) R.fitSite(); };
    $('fileInput').addEventListener('change', function () {
      var f = this.files[0]; if (!f) return;
      if (f.size > 50 * 1024 * 1024) return toast({ text: __('Dosya çok büyük (50 MB sınırı).') });
      var r = new FileReader(); r.onload = function () { importText(String(r.result)); }; r.readAsText(f);
    });
    $('view-data').addEventListener('click', function (e) { if (e.target.closest('#dataLab')) WDL.dataLab.onClick(e); if (e.target.closest('#diffLab')) WDL.labViews.onDiffClick(e); });
    $('view-data').addEventListener('input', function (e) { if (e.target.closest('#dataLab')) WDL.dataLab.onInput(e); });
    document.addEventListener('click', function (e) {
      var b = e.target.closest('#view-data [data-act]'); if (!b) return;
      var a = b.getAttribute('data-act');
      if (a === 'plans') WDL.dialogs.plans(); if (a === 'new') WDL.dialogs.newPlan(); if (a === 'sample') ui.loadSample();
      if (a === 'export') exportJson(); if (a === 'import') importJson();
      if (a === 'stocksets') WDL.stockViews.setsDialog(); if (a === 'stockjson') ui.importStockJson();
      if (a === 'wsexp') WDL.workspace.exportAll().then(function (bdl) {
        ui.downloadText(JSON.stringify(bdl), 'wdl-tam-yedek-' + new Date().toISOString().slice(0, 10) + '.json', 'application/json');
        var sm = WDL.workspace.summary(bdl); toast({ text: __('Tam yedek indirildi: {0} plan, {1} stok seti, {2} sipariş seti, {3} senaryo.', [sm.plans, sm.stock, sm.orders, sm.scenarios]) });
      });
      if (a === 'wsimp') {
        var ow = document.getElementById('wsOverwrite') && document.getElementById('wsOverwrite').checked;
        var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json'; inp.id = 'wsFile'; document.body.appendChild(inp);
        inp.onchange = function () { var f = inp.files[0]; if (!f) return; f.text().then(function (t) { return ui.importWorkspaceText(t, ow ? 'overwrite' : 'merge'); }).finally(function () { inp.remove(); }); };
        inp.click();
      }
    });

    store.on('change', function () { R.render(); updateToolbar(); updatePlanInfo(); updateHud(); if (ui.activeView === 'overview') WDL.views.renderOverview($('view-overview')); if (ui.activeView === 'address') WDL.views.renderAddress($('view-module')); });
    $('view-module').addEventListener('click', function (e) { if (ui.activeView === 'address') WDL.views.onAddressClick(e); else if (WDL.simViews.IDS.indexOf(ui.activeView) >= 0) WDL.simViews.onClick(e); else if (WDL.flowViews.IDS.indexOf(ui.activeView) >= 0) WDL.flowViews.onClick(e); else if (WDL.dayViews.IDS.indexOf(ui.activeView) >= 0) WDL.dayViews.onClick(e); else if (ui.activeView === 'concepts') WDL.conceptViews.onClick(e); });
    $('view-module').addEventListener('input', function (e) { if (WDL.simViews.IDS.indexOf(ui.activeView) >= 0) WDL.simViews.onInput(e); });
    $('view-module').addEventListener('change', function (e) { if (WDL.simViews.IDS.indexOf(ui.activeView) >= 0) WDL.simViews.onChange(e); });
    store.on('selection', function () { R.render(); updateToolbar(); updateHud(); });
    store.on('mode', function () { updateToolbar(); updateHud(); });
    store.on('pointer', function (p) { lastPointer = p; updateHud(); });
    store.on('save', updateSaveState);
    window.addEventListener('beforeunload', function (e) {
      if (store.stockSaveState === 'dirty') store.saveStockNow(); if (store.saveState === 'dirty' || store.saveState === 'saving') { store.saveNow(); e.preventDefault(); e.returnValue = ''; } });

    showView('layout');
    // parametre seti plandan ÖNCE yüklenir: yeni plan ve formlar kullanıcının değerleriyle başlar
    WDL.db.open().then(function () { return WDL.paramViews.boot(); }).then(function () { return WDL.db.getSetting('lastPlanId'); }).then(function (id) {
      if (!id) return showWelcome();
      return WDL.db.loadPlan(id).then(function (rec) {
        if (!rec) return showWelcome();
        M.migratePlan(rec.plan);
        store.load(rec.plan, rec.history && rec.history.nodes ? rec.history : H.createHistory(), rec.updatedAt);
        store.saveState = 'saved'; store.lastSaved = new Date(rec.updatedAt); updateSaveState();
        R.fitSite();
        ui.loadAssetsFor(rec.plan);
        return ui.loadStockFor(rec.plan).then(function () {
          var v = null; try { v = sessionStorage.getItem('wdl:ekran'); sessionStorage.removeItem('wdl:ekran'); } catch (e) { /* gizli kip */ }
          if (v && v !== 'layout' && WDL.views.MODULES.some(function (m) { return m.id === v; })) showView(v);
        });
      });
    }).catch(function (e) { console.error(e); showWelcome(); });
  }

  /**
   * Erişilebilirlik: ekranlar formu metinle üretir ve çoğu yerde <label> alanına bağlı değildir (axe: label, select-name).
   * Her yeniden çizimden sonra .field içindeki etiket alanına bağlanır; etiketsiz seçim kutusuna en yakın açıklamadan ad verilir.
   * Ekran okuyucu alanın ne olduğunu okur; etikete tıklamak alanı seçer.
   */
  var lblSeq = 0;
  function linkLabels(root) {
    root.querySelectorAll('.field').forEach(function (f) {
      var l = f.querySelector('label'), c = f.querySelector('input:not([type=hidden]),select,textarea');
      if (!l || !c || l.htmlFor || l.contains(c)) return;
      if (!c.id) c.id = 'fld' + (++lblSeq);
      l.htmlFor = c.id;
    });
    root.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea').forEach(function (c) {
      if (c.getAttribute('aria-label') || c.getAttribute('aria-labelledby') || (c.id && root.querySelector('label[for="' + c.id + '"]')) || c.closest('label')) return;
      var name = c.getAttribute('title') || c.getAttribute('placeholder');
      if (!name) { var p = c.previousElementSibling; if (p && /^(LABEL|SPAN|B|SMALL)$/.test(p.tagName)) name = p.textContent.trim(); }
      if (!name) { var cell = c.closest('td'), row = c.closest('tr'); if (cell && row) { var tbl = row.closest('table'), th = tbl && tbl.querySelectorAll('tr:first-child th')[[].indexOf.call(row.children, cell)]; name = (row.firstElementChild && row.firstElementChild !== cell ? row.firstElementChild.textContent.trim() + ' · ' : '') + (th ? th.textContent.trim() : ''); } }
      if (name) c.setAttribute('aria-label', name.slice(0, 80));
    });
  }
  /** Pencere adı başlığından; yalnız simge taşıyan düğmeye title'ından ad verilir (ekran okuyucu "↶" yerine "Geri al" okur) */
  function nameIcons() {
    document.querySelectorAll('dialog:not([aria-label])').forEach(function (d) { var h = d.querySelector('h2'); if (h) d.setAttribute('aria-label', h.textContent.trim()); });
    document.querySelectorAll('dialog[aria-label]').forEach(function (d) { var h = d.querySelector('h2'); if (h && h.textContent.trim() !== d.getAttribute('aria-label')) d.setAttribute('aria-label', h.textContent.trim()); });
    document.querySelectorAll('button:not([aria-label])').forEach(function (b) {
      var t = b.textContent.trim(); if (!t || t.length > 2 || /[A-Za-z0-9ÇĞİÖŞÜçğıöşü]/.test(t)) return;
      b.setAttribute('aria-label', b.title || (t === '✕' ? __('Kapat') : t));
    });
  }
  var lblTimer = null;
  new MutationObserver(function () { if (lblTimer) return; lblTimer = setTimeout(function () { lblTimer = null; linkLabels(document.getElementById('main') || document.body); nameIcons(); }, 50); })
    .observe(document.documentElement, { childList: true, subtree: true });
  ui.linkLabels = linkLabels;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(globalThis.WDL = globalThis.WDL || {});
