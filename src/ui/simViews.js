/*
 * WDL — Simülasyon ekranları: Adresleme Simülasyonu, Toplama Simülasyonu, Sonuçlar ve Karşılaştırma
 * Sipariş setleri ve senaryolar plandan/stoktan bağımsız saklanır (IndexedDB: orders, scenarios).
 * Hiçbir simülasyon gerçek stok kaydını değiştirmez.
 *
 * Bu sürümde: süre/maliyet katmanı (R10), artımlı slotting (R6.10–12), senaryo eskime uyarısı,
 * sipariş dönem filtresi, model kalibrasyonu.
 */
(function (WDL) {
  'use strict';
  var N = WDL.network, OR = WDL.orders, SL = WDL.slotting, PK = WDL.picking, A = WDL.addressing, U = WDL.util, TM = WDL.timeModel;
  var store = WDL.store;

  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function m(x) { return x === null || x === undefined || !isFinite(x) ? '—' : Math.round(x).toLocaleString('tr-TR') + ' m'; }
  function tl(x) { return x === null || !isFinite(x) ? '—' : Math.round(x).toLocaleString('tr-TR') + ' TL'; }
  function hr(x) { return !isFinite(x) ? '—' : __('{0} kişi-saat', [U.round(x, 1).toLocaleString('tr-TR')]); }

  var S = {
    lineage: null, orderSet: null, scenarios: [], startKey: null, endKey: null,
    rules: Object.assign({}, SL.DEFAULTS), time: TM.normalize({}), period: { from: '', to: '' },
    slotMode: 'incremental', maxMoves: 50, minGain: 5, lambda: 0.5, iters: 20000,
    folds: {}, lastSlot: null, lastPick: null, compare: null, calib: null, busy: false, msg: '',
    pickSource: 'current', batchSize: 1, pickPath: '', strategy: 'nearest'
  };
  var ppCache = { key: null, val: null };
  /** Toplama yolu (R7.14–16): metin → ayrıştırma + adres sırası (önbellekli) */
  function pickPathInfo() {
    var p = store.plan, text = S.pickPath || '';
    if (!text.trim()) return null;
    var key = p.id + '|' + store.state.history.current + '|' + text;
    if (ppCache.key !== key) { var parsed = WDL.pickPath.parse(p, text); ppCache = { key: key, val: Object.assign({ parsed: parsed }, WDL.pickPath.sequence(p, parsed)) }; }
    return ppCache.val;
  }

  function anchors() { return store.plan ? N.anchorOptions(store.plan) : []; }
  function anchorBy(key) { return anchors().filter(function (a) { return a.key === key; })[0] || null; }

  function ensure() {
    var p = store.plan; if (!p) return Promise.resolve();
    if (S.lineage === p.lineageId) return (S.loading || Promise.resolve()).then(restorePick);
    S.savedPick = S.pickNote = null;
    S.lineage = p.lineageId; S.orderSet = null; S.scenarios = []; S.lastSlot = S.lastPick = S.compare = S.calib = null;
    return (S.loading = WDL.db.getSetting('sim:' + p.lineageId).then(function (cfg) {
      cfg = cfg || {};
      var def = N.defaultAnchor(p);
      S.startKey = cfg.startKey && anchorBy(cfg.startKey) ? cfg.startKey : def ? def.key : null;
      S.endKey = cfg.endKey && anchorBy(cfg.endKey) ? cfg.endKey : S.startKey;
      S.rules = Object.assign({}, SL.DEFAULTS, cfg.rules || {});
      S.time = TM.normalize(cfg.time || {});
      S.period = cfg.period || { from: '', to: '' };
      S.pickPath = cfg.pickPath || ''; S.strategy = cfg.strategy || 'nearest';
      if (cfg.lambda !== undefined) S.lambda = cfg.lambda; if (cfg.iters) S.iters = cfg.iters; if (cfg.batching) S.batching = cfg.batching;
      if (cfg.slotMode) S.slotMode = cfg.slotMode; if (cfg.maxMoves) S.maxMoves = cfg.maxMoves; if (cfg.minGain !== undefined) S.minGain = cfg.minGain;
      return Promise.all([cfg.orderSetId ? WDL.db.get('orders', cfg.orderSetId) : null, WDL.db.all('scenarios')]);
    }).then(function (r) {
      if (r && r[0]) S.orderSet = r[0];
      S.scenarios = ((r && r[1]) || []).filter(function (x) { return x.lineageId === p.lineageId; }).sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; });
      return WDL.db.getSetting('pick:' + p.lineageId);
    }).then(function (rec) { if (S.lineage === p.lineageId && !S.lastPick) { S.savedPick = rec || null; restorePick(); } }));
  }

  // ---------------- Sonucun güncelliği ----------------
  /** Simülasyonun sonucunu değiştiren ayarlar (süre/maliyet değerleri hariç: onlar ekranda yeniden hesaplanır) */
  function simKey() {
    var t = S.time;
    return JSON.stringify([S.startKey, S.endKey, (S.pickPath || '').trim(), S.period, t.split, TM.capByType(t),
      (t.zones || []).map(function (z) { return [z.id, z.aisles, z.floorId, z.batchSize, z.depot, z.typeId]; }), (t.pickTypes || []).map(function (x) { return [x.id, x.scope, x.batchSize, x.depot]; })]);
  }
  /** Sonuç üretilirken alınan damga: plan, adres, stok, sipariş parmak izi + ayarlar */
  function stamp() { return { fp: SL.fingerprint(store.plan, store.stock && store.stock.plan, S.orderSet), key: simKey() }; }
  /** Damgadan bu yana ne değişti: [] → sonuç güncel */
  function staleNow(st) {
    if (!st) return [];
    var r = SL.staleReasons(st.fp, store.plan, store.stock && store.stock.plan, S.orderSet);
    if (st.key !== simKey()) r.push(__('toplama ayarları ya da dönem değişti'));
    return r;
  }
  function staleNote(st) {
    var r = staleNow(st);
    return r.length ? '<div class="info warn" data-stale="1" style="margin:8px 0"><b>' + __('Bu sonuç güncel değil:') + '</b> ' + esc(r.join(', ')) + '. ' + __('Yeniden çalıştırın.') + '</div>' : '';
  }
  /** Karşılaştırma tablosu, hassasiyet, yatırım ve rapor hep aynı (şimdiki) süre/maliyet değerlerini ve güncellik bilgisini kullanır */
  function refreshCompare() {
    var C = S.compare; if (!C) return null;
    C.time = TM.normalize(S.time); C.staleNow = staleNow(C.st);
    C.rows.forEach(function (r) {
      r.tm = TM.compute(r.t, C.time, daysInData());
      var sc = S.scenarios.filter(function (s) { return 'sc:' + s.id === r.key; })[0];
      if (sc) r.stale = SL.staleReasons(sc.fingerprint, store.plan, store.stock && store.stock.plan, S.orderSet);
    });
    return C;
  }
  /** Hiç satır toplanamadıysa 0 m / 0 TL sonuç yazmak yerine neden söylenir */
  function needFound(t) {
    if (t.found || !t.lines) return;
    var o = orders(), sku = o.lines[0] && o.lines[0].sku, car = Object.values(store.stock.plan.carriers)[0];
    throw new Error(__('Sipariş satırlarının hiçbiri stokta bulunamadı ({0} satır); süre ve maliyet hesaplanmadı. Sipariş ve stok dosyalarındaki SKU kodları aynı biçimde olmalı (siparişte: {1}, stokta: {2}).', [t.lines, sku || '—', car && car.lines[0] ? car.lines[0].sku : '—']));
  }

  // ---------------- Son toplama sonucunun saklanması ----------------
  /* Sayfa yenilenince ve dil değişince sonuç kaybolmasın: toplamlar ve listelenen turlar ayar olarak saklanır. Koridor ağı
     saklanmaz, plandan yeniden kurulur; düğüm sırası tutmuyorsa ya da veri değiştiyse eski sonuç gösterilmez, nedeni yazılır. */
  function graphSig(g) { var h = 0; g.nodes.forEach(function (n, i) { h = (h * 31 + Math.round(n.x * 100) * 7 + Math.round(n.y * 100) * 13 + i) | 0; }); return g.nodes.length + ':' + h; }
  function pickLabel(src, strategy) { return assignmentFor(src).label + ' · ' + PK.STRATEGIES[strategy].label; }
  function savePick() {
    var L = S.lastPick, r = L.res; S.savedPick = null; S.pickNote = null;
    return WDL.db.setSetting('pick:' + S.lineage, JSON.parse(JSON.stringify({ src: L.src, strategy: L.strategy, at: L.at, st: L.st, sig: graphSig(r.graph), startKey: S.startKey, endKey: S.endKey, totals: r.totals, tours: r.tours, heat: r.heat, pickTypes: r.pickTypes,
      params: Object.assign({}, r.params, { pickSeq: null }), startNode: r.startNode, endNode: r.endNode }))).catch(function (e) { console.error(e); });
  }
  function clearResults() {
    S.lastSlot = S.lastPick = S.compare = S.savedPick = S.pickNote = null;
    if (WDL.dayViews) WDL.dayViews.state.res = WDL.dayViews.state.bn = WDL.dayViews.state.rules = WDL.dayViews.state.period = null;
    return S.lineage ? WDL.db.setSetting('pick:' + S.lineage, null) : Promise.resolve();
  }
  function restorePick() {
    var k = S.savedPick; if (!k || S.lastPick || !store.stock || !S.orderSet) return;
    S.savedPick = null;
    var why = staleNow(k.st), src = k.src === 'current' || S.scenarios.some(function (s) { return 'sc:' + s.id === k.src; });
    if (!src) why.push(__('senaryo silinmiş'));
    if (why.length || !PK.STRATEGIES[k.strategy]) { S.pickNote = why.join(', '); return; }
    var ctx = baseCtx(); if (graphSig(ctx.graph) !== k.sig) { S.pickNote = __('fiziksel yerleşim değişti'); return; }
    // 0.1.0 ulaşılamayan bitişte 0 m yazıyordu (R7.33); o sürümden kalan sonuç yeniden gösterilmez
    if ((k.tours || []).some(function (t) { var a = t.startNode !== undefined ? t.startNode : k.startNode, b = t.endNode !== undefined ? t.endNode : k.endNode; return !isFinite(N.dijkstra(ctx.graph, a).dist[b]); })) { S.pickNote = __('bitiş noktasına yol yok'); return; }
    S.lastPick = { label: pickLabel(k.src, k.strategy), src: k.src, strategy: k.strategy, at: k.at, st: k.st,
      res: { totals: k.totals, tours: k.tours, graph: ctx.graph, startNode: k.startNode, endNode: k.endNode, params: k.params, heat: k.heat, pickTypes: k.pickTypes, plan: store.plan, stockSet: store.stock.plan, assignment: assignmentFor(k.src).assignment } };
  }

  function saveCfg() {
    var p = store.plan;
    return WDL.db.setSetting('sim:' + p.lineageId, { startKey: S.startKey, endKey: S.endKey, rules: S.rules, time: S.time, period: S.period,
      slotMode: S.slotMode, maxMoves: S.maxMoves, minGain: S.minGain, orderSetId: S.orderSet ? S.orderSet.id : null, pickPath: S.pickPath, strategy: S.strategy, lambda: S.lambda, iters: S.iters, batching: S.batching });
  }

  /** Dönem filtresi uygulanmış sipariş seti görünümü */
  function orders() {
    if (!S.orderSet) return null;
    var lines = OR.filterLines(S.orderSet, S.period.from, S.period.to);
    return { id: S.orderSet.id, name: S.orderSet.name, lines: lines };
  }
  function daysInData() { var o = orders(); return o ? OR.dateRange(o.lines).days : 0; }

  function prereq() {
    var p = store.plan, st = store.stock, o = orders(), inv = A.invalidAddresses(p), bad = inv.orphan.length + inv.slotMissing.length;
    return {
      addresses: Object.keys(p.addresses || {}).length - bad, badAddresses: bad, carriers: st ? Object.keys(st.plan.carriers).length : 0,
      orders: o ? o.lines.length : 0, start: !!anchorBy(S.startKey),
      physErr: store.physicalIssues().filter(function (i) { return i.severity === 'error'; }).length,
      disconnected: store.issues.some(function (i) { return i.code === 'AISLE_DISCONNECTED'; })
    };
  }
  function ready() { var q = prereq(); return q.addresses && q.carriers && q.orders && q.start; }

  /** Senaryo için önerilen ad. Kutuya yazılan ad veridir (çevirmen kutu içeriğine dokunmaz); İngilizce kipte öneri sözlükten gelir. */
  function onerilenAd(r) {
    var ad = __('{0} · kat {1} m', [r.mode === 'improve' ? __('Takas λ={0} · {1} hareket', [r.params.lambda, r.moves.length]) : r.mode === 'incremental' ? __('Artımlı {0} hareket', [r.moves.length]) :
      __('Tam ABC {0}/{1}', [Math.round(r.params.aShare * 100), Math.round(r.params.bShare * 100)]), r.params.levelPenalty]);
    return ad;
  }
  function check(ok, t, hint) { return '<li>' + (ok ? '✅ ' : '⬜ ') + t + (hint && !ok ? ' <small style="color:var(--muted)">— ' + hint + '</small>' : '') + '</li>'; }

  function prereqCard() {
    var q = prereq();
    return '<div class="card"><h3>' + __('Ön koşullar') + '</h3><ul style="list-style:none;padding:0">' + (q.badAddresses ? '<li>⚠️ ' + __('Adresler: {0} kullanılabilir, {1} geçersiz (rafı ya da gözü yok)', [q.addresses, q.badAddresses]) + ' <small style="color:var(--muted)">— ' + __('Adres Yönetimi → Geçersiz adresleri temizle') + '</small></li>' : check(q.addresses > 0, __('Adresler ({0})', [q.addresses]), __('Adres Yönetimi → Adres oluştur'))) + check(q.carriers > 0, __('Stok seti ({0} taşıyıcı)', [q.carriers]), __('Adres Yönetimi → Stok ve doluluk')) + check(q.orders > 0, __('Sipariş satırı ({0}{1})', [q.orders, S.period.from || S.period.to ? __(', dönem filtreli') : '']), S.period.from && S.period.to && S.period.from > S.period.to ? __('dönem sonu, dönem başından önce: {0} → {1}', [S.period.from, S.period.to]) : S.orderSet && S.orderSet.lines.length ? __('seçilen dönemde sipariş yok; dönemi değiştirin ya da boşaltın') : __('sentetik üretin, CSV/Excel yükleyin veya Veri atölyesinde girin')) + check(q.start, __('Başlangıç / bitiş noktası'), __('planda kapı veya operasyon alanı olmalı')) + '</ul>' + (q.physErr ? '<div class="info warn">' + __('Fiziksel planda {0} hata var; sonuçlar gerçekçi olmayabilir.', [q.physErr]) + '</div>' : '') + (q.disconnected ? ('<div class="info warn">' + __('Kopuk koridor var; bu koridorlardaki adreslere yol bulunamaz.') + '</div>') : '') + '</div>';
  }

  function anchorSelect(id, val) {
    return '<select id="' + id + '">' + anchors().map(function (a) { return '<option value="' + a.key + '"' + (a.key === val ? ' selected' : '') + '>' + esc(a.label) + '</option>'; }).join('') + '</select>';
  }

  function ordersCard() {
    var s = S.orderSet, sm = s ? OR.summary(s) : null, rng = s ? OR.dateRange(s.lines) : null;
    return '<div class="card"><h3>' + __('Sipariş seti') + '</h3>' + (s ? '<div class="row"><span>' + __('Ad') + '</span><b>' + esc(s.name) + '</b></div><div class="row"><span>' + __('Sipariş / satır') + '</span><b>' + sm.orders + ' / ' + sm.lines + '</b></div><div class="row"><span>' + __('Farklı SKU') + '</span><b>' + sm.skus + '</b></div>' + (rng.days ? '<div class="row"><span>' + __('Tarih aralığı') + '</span><b>' + __('{0} → {1} ({2} gün)', [rng.from, rng.to, rng.days]) + '</b></div><div class="form" style="margin-top:6px"><div class="field"><label>' + __('Dönem başı') + '</label><input type="date" id="perFrom" value="' + esc(S.period.from) + '"></div><div class="field"><label>' + __('Dönem sonu') + '</label><input type="date" id="perTo" value="' + esc(S.period.to) + '"></div></div>' : ('<div class="row"><span>' + __('Tarih') + '</span><b>' + __('yok (dönem filtresi kapalı)') + '</b></div>')) : ('<p>' + __('Sipariş seti yok.') + '</p>')) + '<div class="form" style="margin-top:8px"><div class="field"><label>' + __('Sipariş adedi') + '</label><input type="number" id="soN" value="500" min="1" max="20000"></div><div class="field"><label>' + __('Ort. satır / sipariş') + '</label><input type="number" id="soL" value="3" min="1" step="0.5"></div><div class="field"><label>' + __('Pareto üssü') + '</label><input type="number" id="soK" value="1.1" step="0.1" min="0"></div><div class="field"><label>' + __('Gün sayısı') + '</label><input type="number" id="soD" value="20" min="0" max="365"></div></div><div class="btnrow"><button class="btn" data-sim="ordsyn"' + (store.stock ? '' : ' disabled') + '>' + __('Sentetik sipariş üret') + '</button><button class="btn" data-sim="ordimp">' + __('CSV / Excel yükle…') + '</button>' + (s ? ('<button class="btn" data-sim="ordexp">' + __('CSV dışa aktar') + '</button>') : '') + '</div><p class="hint" style="font-size:12px;color:var(--muted)">' + __('Sütunlar: siparis_no, sku, miktar; isteğe bağlı tarih ve kanal. Elle giriş: Veri Yönetimi → Veri atölyesi.') + '</p></div>';
  }

  function pointsCard() {
    return '<div class="card"><h3>' + __('Toplama başlangıç / bitiş') + '</h3><div class="field"><label>' + __('Başlangıç') + '</label>' + anchorSelect('simStart', S.startKey) + '</div><div class="field" style="margin-top:6px"><label>' + __('Bitiş') + '</label>' + anchorSelect('simEnd', S.endKey) + '</div><p class="hint" style="font-size:12px;color:var(--muted)">' + __('Nokta, en yakın koridor orta hattına dik bağlanır.') + '</p></div>';
  }

  /** Katlanır bölüm: seyrek değişen ayarlar kapalı gelir, başlığında şimdiki değeri yazar. Kullanıcının açtığı açık kalır;
      force: dolu/varsayılandan farklıysa kendiliğinden açık. Kapalıyken de alanlar sayfadadır, okunur ve denetlenir. */
  function fold(key, title, hint, body, force) {
    var open = S.folds._all || (key in S.folds ? S.folds[key] : !!force);
    return '<details class="card fold" data-fold="' + key + '" style="margin-top:12px"' + (open ? ' open' : '') + '><summary><b>' + title + '</b>' + (hint ? ' <span class="hint">' + hint + '</span>' : '') + '</summary>' + body + '</details>';
  }
  document.addEventListener('toggle', function (e) { var k = e.target.getAttribute && e.target.getAttribute('data-fold'); if (k) S.folds[k] = e.target.open; }, true);

  /** Süre ve maliyet parametreleri (R10), kaynak (R10.8–9) ve toplama tipleri (R12) — tüm değerler geçici */
  function timeCard(main) {
    var t = S.time, pr = t.profiles[t.profile];
    function num(id, label, v, step, hint) { return '<div class="field"><label>' + label + '</label><input type="number" min="0" step="' + (step || 'any') + '" data-tm="' + id + '" value="' + esc(v === null || v === undefined ? '' : v) + '"' + (hint ? ' placeholder="' + hint + '"' : '') + '></div>'; }
    var D0 = TM.normalize({}), more = ['perTourSec', 'perStopSec', 'perUnitSec', 'perLevelSec', 'perCaseSec', 'capWeightKg', 'capVolumeL', 'distanceFactor', 'ordersPerDay', 'workDays', 'moveMin', 'shiftsPerDay', 'obsLinesPerShift', 'lateral'], changed = more.filter(function (k) { return t[k] !== D0[k]; }).length;
    var sum = __('{0}, {1} m/sn, satır {2} sn, vardiya {3} sa × {4}, verimlilik %{5}, {6}', [esc(pr.label), n1(pr.speedMps), n1(t.perLineSec), n1(t.shiftHours), t.shiftsPerDay, t.utilization, t.hourlyCost === null ? __('saatlik maliyet yok') : __('{0} TL/sa', [t.hourlyCost])]);
    var h = '<div class="form" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))"><div class="field"><label>' + __('Ekipman profili (genel)') + '</label><select data-tm="profile">' + Object.keys(t.profiles).map(function (k) { return '<option value="' + k + '"' + (k === t.profile ? ' selected' : '') + '>' + esc(t.profiles[k].label) + '</option>'; }).join('') + '</select></div>' + num('speed', __('Hız (m/sn)'), pr.speedMps, 0.1) + num('perLineSec', __('Satır başı alma (sn)'), t.perLineSec) + num('pickers', __('Toplamacı sayısı (vardiya başı)'), t.pickers, 1, __('boş = hesapla')) + num('shiftHours', __('Vardiya süresi (sa)'), t.shiftHours, 0.5) + num('utilization', __('Verimlilik (%)'), t.utilization, 1) + num('hourlyCost', __('Saatlik maliyet (TL)'), t.hourlyCost, 1, __('boş = TL yok')) + '</div>';
    h += fold('timeAdv', __('Diğer süre, kapasite ve gün ayarları'), changed ? __('{0} tanesi varsayılandan farklı', [changed]) : __('{0} değer, hepsi varsayılan', [more.length]), '<div class="form" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));margin-top:8px">' + num('perTourSec', __('Tur başı hazırlık (sn)'), t.perTourSec) + num('perStopSec', __('Durak başı konumlanma (sn)'), t.perStopSec) + num('perUnitSec', __('Adet başı (sn)'), t.perUnitSec) + num('perLevelSec', __('Kat başı ek süre (sn)'), t.perLevelSec) + num('perCaseSec', __('Koli başı (sn) — tam koli'), t.perCaseSec) + num('moveMin', __('Palet hareketi (dk)'), t.moveMin, 0.5) + num('capWeightKg', __('Araç kapasitesi (kg)'), t.capWeightKg, 1, __('boş = sınırsız')) + num('capVolumeL', __('Araç kapasitesi (litre)'), t.capVolumeL, 1, __('boş = sınırsız')) + num('distanceFactor', __('Mesafe katsayısı (kalibrasyon)'), t.distanceFactor, 0.01) + num('ordersPerDay', __('Günlük sipariş'), t.ordersPerDay, 1, __('boş = veriden')) + num('shiftsPerDay', __('Günlük vardiya'), t.shiftsPerDay, 1) + num('workDays', __('Yıllık iş günü'), t.workDays, 1) + num('obsLinesPerShift', __('Gözlenen: satır / kişi / vardiya'), t.obsLinesPerShift, 1, __('sahadan, isteğe bağlı')) + '<div class="field full"><label class="check"><input type="checkbox" data-tm="lateral"' + (t.lateral ? ' checked' : '') + '> ' + __('Yanal mesafe: her durakta koridor genişliği kadar ek yürüme (orta hat → raf → orta hat)') + '</label></div></div><p class="hint" style="font-size:12px;color:var(--muted)">' + __('Verimlilik: molalar, bekleme, ikmal vb. düşüldükten sonra toplamaya giden süre payı. Gözlenen performans girilirse model performansıyla karşılaştırılır; fark büyükse uyarı çıkar, parametreler kendiliğinden değişmez.') + '</p>');
    h += fold('types', __('Toplama tipleri (R12)'), t.pickTypes.length ? __('{0} tip tanımlı', [t.pickTypes.length]) : __('tek tip; palet, minirack gibi ayrımlar için açın'), pickTypesBlock(t), t.pickTypes.length > 0);
    h += fold('zones', __('Bölgeler (R7.25)'), (t.zones || []).length ? __('{0} bölge tanımlı', [t.zones.length]) : __('tüm depo tek bölge'), zonesBlock(t), (t.zones || []).length > 0);
    h += '<div class="btnrow"><button class="btn" data-sim="timedef">' + __('Varsayılan değerler') + '</button></div>';
    // Toplama ekranında açık gelir (değerler burada girilir); Adresleme ve Sonuçlar aynı değerleri kullanır, özetiyle kapalı durur
    if (!main) return fold('time', __('Süre ve maliyet ayarları'), sum, h);
    h = '<h3 style="margin-top:20px">' + __('Süre ve maliyet (R10; örnek değerler, kendi deponuzunkini girin)') + '</h3><div class="card">' + h + '</div>';
    return h;
  }

  /** R7.25 Bölgeler: toplama tiplerinden bağımsız; aynı tip birden çok bölgede olabilir */
  function zonesBlock(t) {
    var zs = t.zones || [], fls = WDL.model.floorsOf(store.plan), multiF = fls.length > 1, depots = [];
    Object.values(store.plan.objects).forEach(function (o) { if (o.type !== 'lift') return; (o.floors || []).forEach(function (f) { depots.push({ key: 'lift:' + o.id + ':' + f, label: (WDL.model.LIFT_KINDS[o.liftKind] || {}).label + ' @ ' + ((fls.filter(function (x) { return x.id === f; })[0] || {}).name) }); }); });
    WDL.network.anchorOptions(store.plan).forEach(function (a) { depots.push({ key: a.key, label: a.label }); });
    var h = ('<p class="hint" style="font-size:12px;color:var(--muted)">' + __('İsteğe bağlı. Bölge = koridor listesi ve/veya depo katı. Bir adres listede önce gelen bölgeye aittir; aynı toplama tipi birden çok bölgede kullanılabilir. Tur oluşturma: {0}bölge × tip{1} (her bölgede her tip ayrı tur), {2}yalnız bölge{3} (bölgedeki her şey tek tur; süreler bölgenin tipinden) veya {4}yalnız tip{5} (bölgeler yalnız raporlama).', ['<b>', '</b>', '<b>', '</b>', '<b>', '</b>']) + '</p>');
    h += '<div class="form" style="grid-template-columns:1fr 3fr"><div class="field"><label>' + __('Tur oluşturma') + '</label><select data-tm="split">' + [['zoneType', __('Bölge × toplama tipi')], ['zone', __('Yalnız bölge')], ['type', __('Yalnız toplama tipi')]].map(function (o) { return '<option value="' + o[0] + '"' + ((t.split || 'zoneType') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div><div></div></div>';
    if (zs.length) {
      h += '<div style="overflow:auto"><table class="simple pt"><tr><th>#</th><th>' + __('Ad') + '</th><th>' + __('Koridorlar') + '</th>' + (multiF ? ('<th>' + __('Depo katı') + '</th>') : '') + '<th>' + __('Tip (yalnız bölge modunda)') + '</th><th>' + __('Başlangıç/bitiş') + '</th><th>' + __('Parti') + '</th><th>' + __('Toplamacı') + '</th><th></th></tr>' + zs.map(function (z, i) {
          return '<tr><td>' + (i + 1) + '</td><td><input type="text" data-zn="' + i + ':name" value="' + esc(z.name) + '" style="width:140px"></td><td><input type="text" data-zn="' + i + ':aisles" value="' + esc(z.aisles || '') + '" placeholder="A01..A04, B*" style="width:130px"></td>' + (multiF ? '<td><select data-zn="' + i + ':floorId"><option value="">' + __('hepsi') + '</option>' + fls.map(function (f) { return '<option value="' + f.id + '"' + (z.floorId === f.id ? ' selected' : '') + '>' + esc(f.name) + '</option>'; }).join('') + '</select></td>' : '') + '<td><select data-zn="' + i + ':typeId"><option value="">' + __('genel') + '</option>' + (t.pickTypes || []).map(function (x) { return '<option value="' + x.id + '"' + (z.typeId === x.id ? ' selected' : '') + '>' + esc(x.label) + '</option>'; }).join('') + '</select></td><td><select data-zn="' + i + ':depot"><option value="">' + __('genel / tipin') + '</option>' + depots.map(function (d) { return '<option value="' + esc(d.key) + '"' + (z.depot === d.key ? ' selected' : '') + '>' + esc(d.label) + '</option>'; }).join('') + '</select></td><td><input type="number" min="1" data-zn="' + i + ':batchSize" value="' + esc(z.batchSize || '') + '" style="width:50px"></td><td><input type="number" min="0" data-zn="' + i + ':pickers" value="' + esc(z.pickers || '') + '" style="width:50px"></td><td><button class="btn danger" data-zndel="' + i + '">' + __('Sil') + '</button></td></tr>';
        }).join('') + '</table></div>';
    } else h += ('<div class="empty" style="padding:8px">' + __('Bölge tanımlı değil — tüm depo tek bölge.') + '</div>');
    return h + '<div class="btnrow"><button class="btn" data-sim="znadd">' + __('Bölge ekle') + '</button><button class="btn" data-sim="znsug">' + __('Koridor harflerine göre öner') + '</button>' + (zs.length ? ('<button class="btn" data-sim="znclear">' + __('Tüm bölgeleri kaldır') + '</button>') : '') + '</div>';
  }

  /** R12 toplama tipleri tablosu: boş hücre = genel değer */
  function pickTypesBlock(t) {
    var rows = t.pickTypes || [], fls = WDL.model.floorsOf(store.plan), multiF = fls.length > 1, depots = [];
    Object.values(store.plan.objects).forEach(function (o) { if (o.type !== 'lift') return; (o.floors || []).forEach(function (f) { var fn = (fls.filter(function (x) { return x.id === f; })[0] || {}).name; depots.push({ key: 'lift:' + o.id + ':' + f, label: (WDL.model.LIFT_KINDS[o.liftKind] || {}).label + (o.name ? ' ' + o.name : '') + ' @ ' + fn }); }); });
    function cell(i, k, v, w, ph) { return '<td><input type="number" min="0" step="any" data-pt="' + i + ':' + k + '" value="' + esc(v === undefined || v === null ? '' : v) + '" placeholder="' + esc(ph === undefined ? '' : ph) + '" style="width:' + (w || 58) + 'px"></td>'; }
    var h = ('<p class="hint" style="font-size:12px;color:var(--muted)">' + __('Tip tanımlanmazsa tüm adresler genel parametrelerle toplanır. Tanımlanırsa her adres, kapsamı uyan {0}ilk{1} tipe aittir (sıra = öncelik); her tip kendi turlarını oluşturur (bölgesel toplama). Boş hücre genel değeri kullanır. Hiçbir tipe uymayan adres "tanımsız" olarak ayrıca raporlanır.', ['<b>', '</b>']) + '</p>');
    if (rows.length) {
      h += '<div style="overflow:auto"><table class="simple pt"><tr><th>#</th><th>' + __('Ad') + '</th><th>' + __('Ekipman') + '</th><th>' + __('Hız m/sn') + '</th><th>' + __('Parti') + '</th><th>' + __('Tur sn') + '</th><th>' + __('Durak sn') + '</th><th>' + __('Satır sn') + '</th><th>' + __('Adet sn') + '</th><th>' + __('Kat sn') + '</th><th>' + __('Koli sn') + '</th><th>' + __('Kap. kg') + '</th><th>' + __('Kap. L') + '</th><th>' + __('Raf tipi') + '</th>' + (multiF ? ('<th>' + __('Depo katı') + '</th><th>' + __('Başlangıç/bitiş') + '</th>') : '') + '<th>' + __('Kat sırası (1=zemin)') + '</th><th>' + __('Koridorlar') + '</th><th>' + __('Toplamacı') + '</th><th></th></tr>' + rows.map(function (x, i) {
          var sc = x.scope || {};
          return '<tr><td>' + (i + 1) + '</td><td><input type="text" data-pt="' + i + ':label" value="' + esc(x.label) + '" style="width:190px"></td><td><select data-pt="' + i + ':profile"><option value="">(genel)</option>' + Object.keys(t.profiles).map(function (k) { return '<option value="' + k + '"' + (x.profile === k ? ' selected' : '') + '>' + esc(t.profiles[k].label) + '</option>'; }).join('') + '</select></td>' + cell(i, 'speedMps', x.speedMps, 52, 'profil') + cell(i, 'batchSize', x.batchSize, 46, S.batchSize) + cell(i, 'perTourSec', x.perTourSec, 50, t.perTourSec) + cell(i, 'perStopSec', x.perStopSec, 50, t.perStopSec) + cell(i, 'perLineSec', x.perLineSec, 50, t.perLineSec) + cell(i, 'perUnitSec', x.perUnitSec, 50, t.perUnitSec) + cell(i, 'perLevelSec', x.perLevelSec, 50, t.perLevelSec) + cell(i, 'perCaseSec', x.perCaseSec, 50, t.perCaseSec) + cell(i, 'capWeightKg', x.capWeightKg, 56, t.capWeightKg || '∞') + cell(i, 'capVolumeL', x.capVolumeL, 56, t.capVolumeL || '∞') + '<td><select data-pt="' + i + ':scope.rackType"><option value="">' + __('hepsi') + '</option>' + Object.keys(WDL.model.RACK_TYPES).map(function (k) { return '<option value="' + k + '"' + (sc.rackType === k ? ' selected' : '') + '>' + esc(WDL.model.RACK_TYPES[k].label) + '</option>'; }).join('') + '</select></td>' + (multiF ? '<td><select data-pt="' + i + ':scope.floorId"><option value="">' + __('hepsi') + '</option>' + fls.map(function (f) { return '<option value="' + f.id + '"' + (sc.floorId === f.id ? ' selected' : '') + '>' + esc(f.name) + '</option>'; }).join('') + '</select></td><td><select data-pt="' + i + ':depot"><option value="">' + __('genel başlangıç') + '</option>' + depots.map(function (d) { return '<option value="' + d.key + '"' + (x.depot === d.key ? ' selected' : '') + '>' + esc(d.label) + '</option>'; }).join('') + '</select></td>' : '') + '<td style="white-space:nowrap"><input type="number" min="1" step="1" data-pt="' + i + ':scope.levelFrom" value="' + esc(sc.levelFrom || '') + '" style="width:44px"> – <input type="number" min="1" step="1" data-pt="' + i + ':scope.levelTo" value="' + esc(sc.levelTo || '') + '" style="width:44px"></td><td><input type="text" data-pt="' + i + ':scope.aisles" value="' + esc(sc.aisles || '') + '" placeholder="' + __a('ör. A01..A04, B*') + '" style="width:120px"></td>' + cell(i, 'pickers', x.pickers, 50, '') + '<td><button class="btn danger" data-ptdel="' + i + '">' + __('Sil') + '</button></td></tr>';
        }).join('') + '</table></div>';
    } else h += ('<div class="empty" style="padding:8px">' + __('Toplama tipi tanımlı değil — tek tip (genel parametreler).') + '</div>');
    return h + '<div class="btnrow"><button class="btn" data-sim="ptadd">' + __('Tip ekle') + '</button><button class="btn" data-sim="ptpreset">' + __('Örnek tipleri yükle (palet zemin / palet üst / minirack)') + '</button>' + (rows.length ? ('<button class="btn" data-sim="ptclear">' + __('Tüm tipleri kaldır') + '</button>') : '') + '</div>';
  }

  function readTime() {
    var t = TM.normalize(S.time);
    var nullable = { ordersPerDay: 1, pickers: 1, obsLinesPerShift: 1, hourlyCost: 1, capWeightKg: 1, capVolumeL: 1 };
    document.querySelectorAll('[data-tm]').forEach(function (i) {
      var k = i.getAttribute('data-tm');
      if (k === 'profile') t.profile = i.value;
      else if (k === 'split') t.split = i.value;
      else if (k === 'lateral') t.lateral = i.checked;
      else if (k === 'speed') { /* profil seçimi değişmiş olabilir: hızı seçili profile yaz */ }
      else if (nullable[k]) t[k] = i.value === '' ? null : Number(i.value);
      else t[k] = Number(i.value);
    });
    var sp = document.querySelector('[data-tm=speed]');
    if (sp && document.querySelector('[data-tm=profile]').value === S.time.profile) t.profiles[t.profile].speedMps = Number(sp.value);
    document.querySelectorAll('[data-pt]').forEach(function (i) {
      var parts = i.getAttribute('data-pt').split(':'), x = t.pickTypes[+parts[0]], k = parts[1]; if (!x) return;
      var v = i.value === '' ? undefined : i.type === 'number' ? Number(i.value) : i.value;
      if (k.indexOf('scope.') === 0) { x.scope = x.scope || {}; k = k.slice(6); if (v === undefined) delete x.scope[k]; else x.scope[k] = v; }
      else if (v === undefined) delete x[k]; else x[k] = v;
    });
    document.querySelectorAll('[data-zn]').forEach(function (i) {
      var parts = i.getAttribute('data-zn').split(':'), z = t.zones[+parts[0]], k = parts[1]; if (!z) return;
      var v = i.value === '' ? undefined : i.type === 'number' ? Number(i.value) : i.value;
      if (v === undefined) delete z[k]; else z[k] = v;
    });
    var errs = TM.check(t); if (errs.length) { S.folds.time = S.folds.timeAdv = S.folds.types = S.folds.zones = true; }   // hatalı alan kapalı bölümde kalmasın
    if (errs.length) throw new Error(errs.join(' '));
    S.time = t; saveCfg();
  }

  /** Simülasyona giden seçenekler: toplama tipleri + ısı verisi */
  /** R7.30–R7.31: partilemenin geliş sırasına göre gecikmesi ve bölge dengesi (benzer partileme ya da bölge varsa) */
  function waitKpis(t) {
    var w = t.wait, h = '';
    if (w && w.n && (S.batching === 'similar' || w.max > 0)) h += '<div><b style="color:' + (w.max >= 3 ? 'var(--warn)' : 'inherit') + '" title="' + __a('Geliş sırasına (tarih, sipariş no) göre en çok kaç parti geç toplandı; sipariş: {0}', [w.worst || '—']) + '">' + __('{0} parti', [w.max]) + '</b><span>' + __('en çok bekleyen sipariş ({0} sipariş geç)', [w.late]) + '</span></div>';
    if (t.zoneBalance !== null && t.zoneBalance !== undefined) h += '<div><b style="color:' + (t.zoneBalance < 0.5 ? 'var(--warn)' : 'inherit') + '">' + pct(t.zoneBalance) + '</b><span>' + __('bölge boşalma dengesi (en az / en çok yürüme)') + '</span></div>';
    return h;
  }
  function simOpts(extra) {
    var pp = pickPathInfo(), o = Object.assign({ zones: S.time.zones || [], split: S.time.split || 'zoneType', capByType: TM.capByType(S.time), batching: S.batching || 'sequential', batchSize: S.batchSize, ageWeight: Number(S.ageWeight) || 0, pickTypes: S.time.pickTypes || [], heat: true, strategy: S.strategy, pickSeq: pp ? pp.seq : null }, extra || {});
    if (PK.STRATEGIES[o.strategy] && PK.STRATEGIES[o.strategy].needsPath && !pp) throw new Error(__('"{0}" için önce toplama yolunu tanımlayın.', [PK.STRATEGIES[o.strategy].label]));
    return o;
  }

  /** Toplama yolu kartı */
  function pickPathCard() {
    var pp = pickPathInfo();
    var h = '<p class="hint" style="font-size:12px;color:var(--muted)">' + __('Toplayıcının izlediği koridor sırası. Yazım:') + ' <code>A01&gt;, A02&lt;, A03&gt;</code> — <b>&gt;</b> ' + __('koridorun başlangıç ucundan (●) bitişine,') + ' <b>&lt;</b> ' + __('tersine; aralık') + ' <code>A01..A08&gt;</code> ' + __('ve joker') + ' <code>B*</code> ' + __('kullanılabilir. Yol tanımlıysa bir SKU birden çok adreste (ör. minirack ve palet zemini) bulunduğunda {0}yolda önce gelen adresten{1} toplanır. Boş bırakılırsa en yakın adres kuralı geçerli.', ['<b>', '</b>']) + '</p><div class="form" style="grid-template-columns:3fr 1fr"><div class="field"><label>' + __('Yol') + '</label><textarea id="ppText" rows="2" style="width:100%;border:1px solid var(--line);border-radius:6px;padding:6px;font-family:ui-monospace,monospace">' + esc(S.pickPath) + '</textarea></div><div class="field"><label>' + __('Öneri için koridorlar (boş = hepsi)') + '</label><input type="text" id="ppFilter" placeholder="' + __a('ör. A*, B01..B03') + '"></div></div><div class="btnrow"><button class="btn" data-sim="ppserp">' + __('Serpantin (S) öner') + '</button><button class="btn" data-sim="ppone">' + __('Tek yön öner') + '</button>' + (pp ? ('<button class="btn" data-sim="ppshow">' + __('Planda göster') + '</button><button class="btn" data-sim="ppclear">' + __('Yolu kaldır') + '</button>') : '') + '</div>';
    if (pp) {
      var ps = pp.parsed;
      h += '<div class="info' + (ps.unknown.length || ps.duplicates.length || pp.offPath ? ' warn' : '') + '" style="margin-top:8px">' + __('{0} koridor ·', [ps.steps.length]) + ' <b>' + pp.onPath + '</b> ' + __('adres yolda · {0} adres yol dışında{1}{2}{3}', [pp.offPath, ps.unknown.length ? '<br>' + __('Tanınmayan: {0}', [esc(ps.unknown.join(', '))]) : '', ps.duplicates.length ? '<br>' + __('Yolda iki kez geçen koridor (ilki kullanıldı): {0}', [esc(ps.duplicates.join(', '))]) : '', pp.offPath ? ('<br>' + __('Yol dışındaki adresler, SKU\'nun yolda hiç adresi yoksa kullanılır ve sonuçta sayılır.')) : '']) + '</div>';
    }
    return fold('path', __('Toplama yolu (R7.14–R7.16)'), pp ? __('{0} koridorluk yol tanımlı', [pp.parsed.steps.length]) : __('tanımlı değil; en yakın adres kuralı geçerli'), h, !!pp);
  }

  function pct(x) { return U.pctText(x); }
  function n1(x) { return x === null || x === undefined || !isFinite(x) ? '—' : U.round(x, 1).toLocaleString('tr-TR'); }

  /** R10.12 Duyarlılık: hangi değer sonucu en çok etkiler (kullanıcı önce onu ölçsün) */
  function sensitivityBlock(L) {
    if (!L || !L.res || !L.res.totals) return '';
    var rows = TM.sensitivity(L.res.totals, S.time, daysInData()), base = TM.compute(L.res.totals, S.time, daysInData()).hoursPerDay;
    if (!rows.length) return '';
    return '<details class="card" style="margin-top:12px"><summary><b>' + __('Hangi değer sonucu en çok etkiler?') + '</b> <span class="hint">' + __('Önce ölçülmesi gereken: {0}', [esc(rows[0].label)]) + '</span></summary><p class="hint">' + __('Her değer tek başına %20 artarsa günlük iş yükü (şu an {0} kişi-saat) ne kadar değişir. Üstteki değerler sonucu en çok belirler; kendi deponuzda önce bunları ölçün (zaman etüdü ya da toplama kaydıyla kalibrasyon). Değerler Parametreler ekranından ya da aşağıdaki süre ayarlarından değişir.', [n1(base)]) + '</p><table class="simple"><tr><th>' + __('Değer') + '</th><th>' + __('Şu an') + '</th><th>' + __('%20 artarsa') + '</th><th>' + __('Etki') + '</th></tr>' + rows.map(function (x) {
        return '<tr><td>' + esc(x.label) + '</td><td>' + n1(x.value) + ' ' + esc(x.unit) + '</td><td>' + __('{0}{1} kişi-saat/gün', [x.deltaH > 0 ? '+' : '', n1(x.deltaH)]) + '</td><td>' + U.pctText(x.deltaPct, 1, true) + '</td></tr>'; }).join('') + '</table><p class="hint">' + __('Hız artınca süre azalır (eksi). Etki doğrusal değildir; ±%20 dışında yeniden hesaplayın (R10.12).') + '</p></details>';
  }

  /** Kaynak kartı ve tip kırılımı (sonuç ekranı) */
  function resourceBlock(tm) {
    var r = tm.resources, p = tm.params;
    var h = '<h3 style="margin-top:16px">' + __('Kaynak ihtiyacı (R10.8–R10.9)') + '</h3><div class="kpi"><div><b>' + n1(r.neededPerShift) + '</b><span>' + __('gereken toplamacı / vardiya (model)') + '</span></div>' + (r.capacityH ? '<div><b style="color:' + (r.load > 1 ? 'var(--danger)' : r.load > 0.9 ? 'var(--warn)' : 'inherit') + '">' + pct(r.load) + '</b><span>' + __('kapasite kullanımı ({0} kişi × {1} vardiya)', [p.pickers, p.shiftsPerDay]) + '</span></div>' : '') + '<div><b>' + Math.round(r.modelLinesPerShift).toLocaleString('tr-TR') + '</b><span>' + __('model: satır / kişi / vardiya') + '</span></div>' + (r.obsLinesPerShift ? '<div><b>' + Math.round(r.obsLinesPerShift).toLocaleString('tr-TR') + '</b><span>' + __('gözlenen: satır / kişi / vardiya') + '</span></div><div><b>' + n1(r.neededPerShiftObs) + '</b><span>' + __('gereken toplamacı / vardiya (gözlenene göre)') + '</span></div>' : '') + '<div><b>' + Math.round(r.dailyLines).toLocaleString('tr-TR') + '</b><span>' + __('günlük satır') + '</span></div></div>';
    if (r.obsWarning) h += '<div class="info warn">' + __('Gözlenen performans modelden {0} ({1}{2}%). Model {3} olabilir: satır/durak süreleri, verimlilik ve mesafe katsayısını (kalibrasyon) gözden geçirin. Parametreler kendiliğinden değiştirilmedi.', [r.obsGap < 0 ? __('düşük') : __('yüksek'), r.obsGap > 0 ? '+' : '', Math.round(100 * r.obsGap), r.obsGap < 0 ? 'iyimser' : __('kötümser')]) + '</div>';
    if (r.capacityH && r.load > 1) h += '<div class="info warn">' + __('Model iş yükü mevcut kapasiteyi aşıyor: günlük {0} kişi-saat gerekli, kapasite {1} kişi-saat.', [n1(tm.hoursPerDay), n1(r.capacityH)]) + '</div>';
    if (tm.parts.length > 1 || (tm.parts[0] && tm.parts[0].id !== '_all')) {
      h += '<h3 style="margin-top:12px">' + (tm.parts.some(function (x) { return x.zone; }) ? __('Bölge / toplama tipi kırılımı (R7.25, R12)') : __('Toplama tipi kırılımı (R12)')) + '</h3><table class="simple"><tr><th>' + __('Tip') + '</th><th>' + __('Ekipman · hız') + '</th><th>' + __('Tur') + '</th><th>' + __('Satır') + '</th><th>' + __('Yürüme') + '</th><th>' + __('Süre payı') + '</th><th>' + __('Kişi-saat / gün') + '</th><th>' + __('Satır / saat') + '</th><th>' + __('Gereken / vardiya') + '</th><th>' + __('Tanımlı toplamacı · yük') + '</th></tr>' + tm.parts.map(function (x) {
          return '<tr' + (x.id === '_none' ? ' style="color:var(--warn)"' : '') + '><td><b>' + esc(x.label) + '</b></td><td>' + __('{0} · {1} m/sn', [esc(x.profile), U.round(x.speedMps, 2)]) + '</td><td>' + x.totals.tours + '</td><td>' + x.totals.found + '</td><td>' + m(x.travelM) + '</td><td>' + pct(x.share) + '</td><td>' + n1(x.hoursPerDay) + '</td><td>' + Math.round(x.linesPerHour) + '</td><td>' + n1(x.neededPerShift) + '</td><td>' + (x.pickers ? x.pickers + ' · <b style="color:' + (x.load > 1 ? 'var(--danger)' : 'inherit') + '">' + pct(x.load) + '</b>' : '—') + '</td></tr>';
        }).join('') + '</table>';
      if (tm.parts.some(function (x) { return x.id === '_none'; })) h += ('<div class="info warn">' + __('Bazı satırlar hiçbir toplama tipinin kapsamına uymayan adreslerden toplandı ("tanımsız"); genel parametrelerle hesaplandı. Tip kapsamlarını gözden geçirin.') + '</div>');
    }
    return h;
  }

  function heatButtons() {
    var cur = WDL.renderer.overlay.heat;
    return '<h3 style="margin-top:16px">' + __('Planda göster') + '</h3><div class="btnrow">' + Object.keys(WDL.heat.METRICS).map(function (k) { return '<button class="btn' + (cur && cur.metric === k ? ' primary' : '') + '" data-heat="' + k + '">' + __('Isı haritası: {0}', [WDL.heat.METRICS[k].label]) + '</button>'; }).join('') + (cur ? ('<button class="btn" data-heat="off">' + __('Isı haritasını kapat') + '</button>') : '') + '</div><p class="hint" style="font-size:12px;color:var(--muted)">' + __('Uzak görünümde raf toplamı, yakınlaşınca göz bazında (katlar toplanır). Kat ayrıntısı: rafı seçip özellikler panelinde "Ön görünüm".') + '</p>';
  }

  function staleBadge(sc) {
    var r = SL.staleReasons(sc.fingerprint, store.plan, store.stock && store.stock.plan, S.orderSet);
    return r.length ? '<span class="badge" style="background:var(--warn-weak);color:var(--warn)" title="' + esc(r.join(', ')) + '">' + __('güncel değil: {0}', [esc(r.join(', '))]) + '</span>' : ('<span class="badge" style="background:var(--ok-weak);color:var(--ok)">' + __('güncel') + '</span>');
  }

  // ---------------- Adresleme simülasyonu ----------------
  function renderSlotting(el) {
    var r = S.rules;
    var h = '<div class="page"><h1>' + __('Adresleme Simülasyonu') + '</h1><p class="lead">' + __('Ürünleri sipariş satır adedine göre ABC sınıflarına ayırır. {0}Artımlı{1} modda mevcut yerleşimden başlayıp en çok kazandıran N palet hareketini önerir; {2}tam{3} modda bütün taşıyıcıları baştan yerleştirir. Gerçek stok değişmez.', ['<b>', '</b>', '<b>', '</b>']) + '</p><div class="cards">' + prereqCard() + ordersCard() + pointsCard() + '</div>';
    h += '<h3 style="margin-top:20px">' + __('Kurallar (R5–R6)') + '</h3><div class="card"><div class="form" style="grid-template-columns:repeat(4,1fr)"><div class="field"><label>' + __('Yöntem') + '</label><select id="slMode"><option value="incremental"' + (S.slotMode === 'incremental' ? ' selected' : '') + '>' + __('Artımlı — en iyi N hareket') + '</option><option value="full"' + (S.slotMode === 'full' ? ' selected' : '') + '>' + __('Tam yeniden yerleşim') + '</option><option value="improve"' + (S.slotMode === 'improve' ? ' selected' : '') + '>' + __('Takas + birliktelik (mevcuttan)') + '</option></select></div><div class="field"><label>' + __('En fazla hareket (N) · artımlı') + '</label><input type="number" id="slN" value="' + S.maxMoves + '" min="1" max="2000"></div><div class="field"><label>' + __('Asgari kazanç (m / toplama) · artımlı') + '</label><input type="number" id="slG" value="' + S.minGain + '" min="0" step="0.5"></div><div class="field"><label>' + __('Birliktelik ağırlığı λ · takas') + '</label><input type="number" id="slLam" value="' + S.lambda + '" min="0" step="0.1" title="' + __a('0 = yalnız takas; büyüdükçe aynı siparişte geçen ürünler yakına toplanır') + '"></div><div class="field"><label>' + __('Deneme sayısı · takas') + '</label><input type="number" id="slIt" value="' + S.iters + '" min="100" max="200000" step="100"></div><div></div><div></div><div></div><div class="field"><label>' + __('A sınıfı satır payı (%)') + '</label><input type="number" id="rA" value="' + Math.round(r.aShare * 100) + '" min="1" max="99"></div><div class="field"><label>' + __('A+B satır payı (%)') + '</label><input type="number" id="rB" value="' + Math.round(r.bShare * 100) + '" min="2" max="100"></div><div class="field"><label>' + __('Kat cezası (m / kat)') + '</label><input type="number" id="rL" value="' + r.levelPenalty + '" min="0" step="0.5"></div><div class="field"><label>&nbsp;</label><label class="check"><input type="checkbox" id="rT"' + (r.typeMatch ? ' checked' : '') + '> ' + __('Taşıyıcı tipi = raf tipi') + '</label></div></div><p class="hint" style="font-size:12px;color:var(--muted)">' + __('Adres skoru = başlangıçtan yürüme mesafesi + kat cezası × raf katı sırası. Kapasite, ağırlık ve yükseklik sınırı her zaman uygulanır.') + '</p><div class="btnrow"><button class="btn primary" data-sim="slotrun"' + (ready() ? '' : ' disabled') + '>' + __('Senaryo oluştur') + '</button><button class="btn" data-sim="rulesdef">' + __('Varsayılan kurallar') + '</button></div></div>';
    h += timeCard();
    var L = S.lastSlot;
    if (L) {
      var ab = L.res.abc.summary, tot = L.res.abc.totalLines || 1, cur = L.current, ec = L.econ;
      var reasons = {}; L.res.unplaced.forEach(function (u) { reasons[u.reason] = (reasons[u.reason] || 0) + 1; });
      h += '<h3 style="margin-top:20px" data-result="slot" tabindex="-1">' + __('Sonuç (kaydedilmedi) — {0}', [L.res.mode === 'incremental' ? __('artımlı') : L.res.mode === 'improve' ? __('takas + birliktelik') : __('tam yerleşim')]) + '</h3><div class="kpi">' + (L.res.mode === 'improve' ? '<div><b>' + L.res.moves.length + '</b><span>' + __('yer değiştiren taşıyıcı ({0} takas)', [L.res.objective.accepted]) + '</span></div><div><b>' + pct(1 - L.res.objective.after.place / (L.res.objective.before.place || 1)) + '</b><span>' + __('yerleşim maliyeti düşüşü') + '</span></div>' + (L.res.params.lambda > 0 ? '<div><b>' + pct(1 - L.res.objective.after.affinity / (L.res.objective.before.affinity || 1)) + '</b><span>' + __('birlikte geçen ürünler arası mesafe düşüşü ({0} çift)', [L.res.objective.pairs]) + '</span></div>' : '') : '') + (L.res.mode === 'improve' ? '' : L.res.mode === 'incremental' ? '<div><b>' + L.res.moves.length + '</b><span>' + __('önerilen hareket') + '</span></div>' : '<div><b>' + Object.keys(L.res.assignment).length + '</b><span>' + __('yerleşen taşıyıcı') + '</span></div><div><b>' + L.movesTotal + '</b><span>' + __('gereken hareket') + '</span></div>') + '<div><b style="color:' + (L.res.unplaced.length ? 'var(--danger)' : 'inherit') + '">' + L.res.unplaced.length + '</b><span>' + __('yerleştirilemeyen') + '</span></div><div><b>' + (ec.saveH >= 0 ? '' : '+') + hr(Math.abs(ec.saveH)) + '</b><span>' + __('günlük {0}', [ec.saveH >= 0 ? __('kazanç') : __('kayıp')]) + '</span></div><div><b>' + tl(S.time.hourlyCost === null ? null : ec.saveH * S.time.hourlyCost * S.time.workDays) + '</b><span>' + __('yıllık kazanç') + '</span></div><div><b>' + hr(ec.move.hours) + '</b><span>' + __('hareket emeği') + '</span></div><div><b>' + (ec.move.paybackDays === null ? '—' : __('{0} gün', [n1(ec.move.paybackDays)])) + '</b><span>' + __('geri dönüş') + '</span></div></div>' + (L.res.unplaced.length ? '<div class="info warn" style="margin-bottom:8px">' + __('Yerleştirilemeyenler: {0}', [Object.keys(reasons).map(function (k) { return esc(k) + ' (' + reasons[k] + ')'; }).join(', ')]) + '</div>' : '') + '<table class="simple"><tr><th>' + __('Sınıf') + '</th><th>SKU</th><th>' + __('Satır payı') + '</th><th>' + __('Taşıyıcı') + '</th><th>' + __('Ort. mesafe — mevcut') + '</th><th>' + __('Ort. mesafe — senaryo') + '</th><th>' + __('Fark') + '</th></tr>' + ['A', 'B', 'C', '-'].map(function (k) {
          var sv = L.res.stats[k], cv = cur[k], d = sv.avgDist !== null && cv.avgDist ? 100 * (sv.avgDist - cv.avgDist) / cv.avgDist : null;
          return '<tr><td><b>' + (k === '-' ? __('Hareketsiz') : k) + '</b></td><td>' + (ab[k] ? ab[k].skus : '—') + '</td><td>' + (ab[k] ? pct(ab[k].lines / tot) : '—') + '</td><td>' + sv.n + '</td><td>' + m(cv.avgDist) + '</td><td>' + m(sv.avgDist) + '</td><td style="color:' + (d !== null && d < 0 ? 'var(--ok)' : 'inherit') + '">' + (d === null ? '—' : U.pctText(d / 100, 0, true)) + '</td></tr>';
        }).join('') + '</table>';
      if ((L.res.mode === 'incremental' || L.res.mode === 'improve') && L.res.moves.length) {
        h += '<h3 style="margin-top:16px">' + __('Hareket listesi (toplama sıklığı × kazanca göre sıralı)') + '</h3><table class="simple"><tr><th>#</th><th>' + __('Taşıyıcı') + '</th><th>SKU</th><th>' + __('Sınıf') + '</th><th>' + __('Eski adres') + '</th><th>' + __('Yeni adres') + '</th><th>' + __('Toplama başı kazanç') + '</th></tr>' + L.res.moves.slice(0, 100).map(function (mv, i) { return '<tr><td>' + (i + 1) + '</td><td style="font-family:ui-monospace,monospace">' + esc(mv.carrierId) + '</td><td>' + esc(mv.sku) + '</td><td>' + mv.cls + '</td><td style="font-family:ui-monospace,monospace">' + esc(mv.fromCode) + '</td><td style="font-family:ui-monospace,monospace">' + esc(mv.toCode) + '</td><td>' + n1(mv.scoreGain) + ' m</td></tr>'; }).join('') + '</table>' + (L.res.moves.length > 100 ? '<p class="hint">' + __('İlk 100 / {0}', [L.res.moves.length]) + '</p>' : '') + '<div class="btnrow"><button class="btn" data-sim="movesexp">' + __('Hareket listesini CSV indir') + '</button></div><p class="hint">' + __('Bu liste öncelik sırasıdır, uygulama sırası değil. Sahada uygulanacak sıra için senaryoyu kaydedip Toplama Simülasyonu → Yazdırılabilir çıktılar → Hareket iş emri\'ni kullanın.') + '</p>';
      }
      h += '<div class="form" style="grid-template-columns:2fr 1fr;margin-top:10px"><div class="field"><label>' + __('Senaryo adı') + '</label><input type="text" id="scName" value="' + esc(onerilenAd(L.res)) + '"></div><div class="field"><label>&nbsp;</label><button class="btn primary" data-sim="slotsave">' + __('Senaryoyu kaydet') + '</button></div></div>';
    }
    h += scenarioList() + msgBox() + '</div>';
    el.innerHTML = h;
  }

  function scenarioList() {
    if (!S.scenarios.length) return ('<h3 style="margin-top:20px">' + __('Kayıtlı senaryolar') + '</h3><div class="empty">' + __('Henüz senaryo yok.') + '</div>');
    return '<h3 style="margin-top:20px">' + __('Kayıtlı senaryolar') + '</h3><table class="simple"><tr><th>' + __('Ad') + '</th><th>' + __('Tarih') + '</th><th>' + __('Yöntem') + '</th><th>' + __('Hareket / yerleşmeyen') + '</th><th>' + __('Durum') + '</th><th></th></tr>' + S.scenarios.map(function (s) {
      return '<tr><td><b>' + esc(s.name) + '</b></td><td>' + new Date(s.createdAt).toLocaleString('tr-TR') + '</td><td>' + (s.mode === 'incremental' ? __('artımlı') : s.mode === 'improve' ? __('takas') : __('tam')) + '</td><td>' + (s.moves || 0) + ' / ' + s.unplaced + '</td><td>' + staleBadge(s) + '</td><td><button class="btn danger" data-scdel="' + s.id + '">' + __('Sil') + '</button></td></tr>';
    }).join('') + '</table>';
  }

  // ---------------- Toplama simülasyonu ----------------
  function sourceOptions() {
    var sid = store.stock && store.stock.plan.id;
    return [['current', __('Mevcut stok yerleşimi')]].concat(S.scenarios.filter(function (s) { return s.stockSetId === sid; }).map(function (s) { return ['sc:' + s.id, __('Senaryo: {0}', [s.name])]; }));
  }

  function timeKpis(t, tm) {
    return '<div><b>' + m(t.distance) + '</b><span>' + __('toplam yürüme (model)') + '</span></div><div><b>' + TM.fmtDuration(tm.perOrderSec) + '</b><span>' + __('sipariş başı süre') + '</span></div><div><b>' + hr(tm.hoursPerDay) + '</b><span>' + __('günlük iş yükü ({0} sipariş)', [Math.round(tm.dailyOrders)]) + '</span></div><div><b>' + tl(tm.costPerYear) + '</b><span>' + __('yıllık toplama maliyeti') + '</span></div><div><b>' + pct(tm.travelShare) + '</b><span>' + __('sürenin yürüme payı') + '</span></div>';
  }

  function renderPicking(el) {
    var h = '<div class="page"><h1>' + __('Toplama Simülasyonu') + '</h1><p class="lead">' + __('Siparişleri koridor ağı üzerinde seçilen rota yöntemiyle (şu an:') + ' <b>' + esc(((WDL.picking.STRATEGIES || {})[S.strategy || 'nearest'] || { label: __('En yakın sonraki lokasyon') }).label) + '</b>' + __(') toplar; mesafeyi süre ve maliyete çevirir. Turlar planda gösterilebilir.') + '</p><div class="cards">' + prereqCard() + ordersCard() + pointsCard() + '</div><h3 style="margin-top:20px">' + __('Çalıştır (R7)') + '</h3><div class="card"><div class="form" style="grid-template-columns:2fr 1fr 1fr"><div class="field"><label>' + __('Yerleşim') + '</label><select id="pkSrc">' + sourceOptions().map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === S.pickSource ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></div><div class="field"><label>' + __('Rota yöntemi') + '</label><select id="pkStr">' + Object.keys(PK.STRATEGIES).map(function (k) { return '<option value="' + k + '"' + (k === S.strategy ? ' selected' : '') + '>' + PK.STRATEGIES[k].label + '</option>'; }).join('') + '</select></div><div class="field"><label>' + __('Parti (sipariş / tur)') + '</label><input type="number" id="pkBatch" value="' + S.batchSize + '" min="1" max="50"></div></div>' + fold('batch', __('Partileme ayrıntısı'), S.batching === 'similar' ? __('benzer siparişler birlikte') : __('sipariş no sırasıyla'), '<div class="form" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr));margin-top:8px"><div class="field"><label>' + __('Partileme (R7.22)') + '</label><select id="pkBatching"><option value="sequential"' + (S.batching !== 'similar' ? ' selected' : '') + '>' + __('Sıralı (sipariş no)') + '</option><option value="similar"' + (S.batching === 'similar' ? ' selected' : '') + '>' + __('Benzer siparişler (ortak koridor)') + '</option></select></div><div class="field"><label title="' + __a('0 = yalnız ortak koridor. 1\'e doğru eski siparişler partiye öncelikli girer (R7.30); sipariş tarihi yoksa etkisizdir.') + '">' + __('Sipariş yaşı ağırlığı') + '</label><input type="number" id="pkAge" value="' + (Number(S.ageWeight) || 0) + '" min="0" max="1" step="0.1"></div></div>', S.batching === 'similar') + '<div class="btnrow"><button class="btn primary" data-sim="pickrun"' + (ready() ? '' : ' disabled') + '>' + __('Simülasyonu çalıştır') + '</button>' + (WDL.renderer.overlay.route ? ('<button class="btn" data-sim="routeclear">' + __('Plandaki rotayı temizle') + '</button>') : '') + '</div></div>';
    h += timeCard(true) + pickPathCard();
    var L = S.lastPick;
    if (L) {
      var t = L.res.totals, tm = TM.compute(t, S.time, daysInData());
      h += '<h3 style="margin-top:20px" data-result="pick" tabindex="-1">' + __('Sonuç — {0}', [esc(L.label)]) + '</h3>' + staleNote(L.st) + '<div class="kpi">' + timeKpis(t, tm) + '<div><b>' + t.tours + ' / ' + t.lines + '</b><span>' + __('tur / satır') + '</span></div><div><b style="color:' + (t.unfound ? 'var(--warn)' : 'inherit') + '">' + t.unfound + '</b><span>' + __('lokasyonu bulunamayan satır') + '</span></div>' + waitKpis(t) + '</div>' + (t.ordersInSet > t.orders ? '<div class="info warn">' + __('{0} siparişin ilk {1} tanesi simüle edildi (Parametreler › Bir simülasyonda işlenen en çok sipariş). Günlük iş yükü ve maliyet bütün siparişlere ölçeklendi; tur ve mesafe toplamları yalnız simüle edilenleri kapsar.', [t.ordersInSet, t.orders]) + '</div>' : '') + (t.unfound ? '<div class="info warn">' + __('{0} SKU için toplanabilir lokasyon yok (stokta yok veya sıfır stok).', [t.unfoundSkuCount]) + ' ' + __('{0} / {1} satır süreye ve maliyete girmedi; gerçek iş yükü bu sonuçtan yüksektir.', [t.unfound, t.lines]) + '</div>' : '') + (t.byGroup && Object.keys(t.byGroup).some(function (k) { return t.byGroup[k].zone === '_nozone' && t.byGroup[k].found; }) ? ('<div class="info warn">' + __('Bazı satırlar hiçbir bölgeye girmeyen adreslerden toplandı ("Bölge dışı"). Bölge kapsamlarını gözden geçirin.') + '</div>') : '') + (t.verticalSec ? '<div class="info">' + __('Kat geçişi: {0}{1}{2} kez, toplam {0}{3}{2} dikey süre (asansör/rampa bekleme + kat süresi) yürüme süresine eklendi.', ['<b>', t.floorChanges, '</b>', TM.fmtDuration(t.verticalSec)]) + '</div>' : '') + (t.badDepot ? ('<div class="info warn">' + __('Bazı toplama tiplerinin başlangıç noktası (kat geçişi) bulunamadı; genel başlangıç kullanıldı.') + '</div>') : '') + (t.capSplits || t.overCapLines ? '<div class="info">' + __('Araç kapasitesi nedeniyle') + ' <b>' + t.capSplits + '</b> ' + __('ek tur oluştu{0}.', [t.overCapLines ? '; <b>' + t.overCapLines + '</b> ' + __('satır tek başına kapasiteyi aşıyor (ayrı tur sayıldı)') : '']) + '</div>' : '') + (t.unknownDims ? '<div class="info warn">' + __('{0} satırda SKU ölçüsü/ağırlığı eksik; kapasite hesabında 0 sayıldı. Veri Yönetimi → SKU ana verisinden tamamlayın.', [t.unknownDims]) + '</div>' : '') + (t.cases ? '<div class="info">' + __('{0} tam koli ({1} adet) koli süresiyle, kalan {2} adet adet süresiyle hesaplandı.', [t.cases.toLocaleString('tr-TR'), t.caseUnits.toLocaleString('tr-TR'), (t.units - t.caseUnits).toLocaleString('tr-TR')]) + '</div>' : '') + (t.offPathSkus ? '<div class="info warn">' + __('{0} SKU\'nun toplama yolunda adresi yok; bu SKU\'lar yol dışındaki adreslerden (en yakın kuralıyla) toplandı. Yolu genişletin.', [t.offPathSkus]) + '</div>' : '') + (Object.keys(L.res.totals.methods || {}).length ? '<div class="info">' + __('Her tur için seçilen yöntem: {0}', [Object.keys(L.res.totals.methods).map(function (k) { return esc(PK.STRATEGIES[k].label) + ' <b>' + L.res.totals.methods[k] + '</b>'; }).join(' · ')]) + '</div>' : '') + (WDL.labViews ? WDL.labViews.confidenceBadge(S.time) : '') + resourceBlock(tm) + sensitivityBlock(L) + heatButtons() + '<h3 style="margin-top:16px">' + __('Turlar') + '</h3><table class="simple" style="margin-top:8px"><tr><th>' + __('Tur') + '</th>' + (L.res.pickTypes.length ? ('<th>' + __('Tip') + '</th>') : '') + '<th>' + __('Siparişler') + '</th><th>' + __('Satır') + '</th><th>' + __('Durak') + '</th><th>' + __('Mesafe') + '</th><th>' + __('Süre (model)') + '</th><th></th></tr>' + L.res.tours.map(function (tr, i) {
          var tl = PK.tourTimeline(L.res, tr, S.time);
          return '<tr><td>' + (i + 1) + '</td>' + (L.res.pickTypes.length ? '<td>' + esc(TM.forType(S.time, tr.type).typeLabel) + '</td>' : '') + '<td>' + esc(tr.orders.slice(0, 3).join(', ')) + (tr.orders.length > 3 ? ' …' : '') + '</td><td>' + tr.lines + '</td><td>' + tr.stops + '</td><td>' + m(tr.distance) + '</td><td>' + TM.fmtDuration(tl.totalSec) + '</td><td>' + (tr.stops ? '<button class="btn" data-route="' + i + '">' + __('Planda göster') + '</button> <button class="btn" data-anim="' + i + '">' + __('▶ Oynat') + '</button> <button class="btn" data-anim3d="' + i + '" title="' + __a('Turu 3B görünümde oynat: araba doluluğu toplanan hacme göre artar') + '">' + __('▶ 3B') + '</button>' : ('<small>' + __('durak yok') + '</small>')) + '</td></tr>'; }).join('') + '</table><div class="btnrow"><button class="btn" data-anim3d="shift" title="' + __a('Listelenen tüm turları birden çok toplayıcıyla 3B görünümde oynat') + '">' + __('▶ Vardiyayı 3B oynat') + '</button></div><p class="hint">' + __('İlk {0} tur listelenir. Tur süresi: yürüme (hız) + tur hazırlığı + durak ve satır süreleri (süre modeliyle aynı bileşenler: yürüme × mesafe katsayısı, yanal yürüme, tur/durak/satır/adet/kat süreleri).', [L.res.tours.length]) + '</p>';
    }
    // Kalibrasyon
    var C = S.calib;
    h += fold('calib', __('Model doğrulama (kalibrasyon)'), __('sahada ölçülen bir rotayla karşılaştır'), '<p class="hint" style="font-size:12px;color:var(--muted)">' + __('Depoda gerçekten yürüdüğünüz bir rotayı girin: adres kodlarını sırayla yazın, ölçtüğünüz mesafeyi (adım sayar/ölçüm tekerleği) ve/veya süreyi girin. Model aynı rotayı başlangıç → adresler → bitiş olarak hesaplar ve sapmayı gösterir.') + '</p><div class="form" style="grid-template-columns:2fr 1fr 1fr"><div class="field"><label>' + __('Adres kodları (sırayla, virgül/satır)') + '</label><textarea id="clCodes" rows="3" style="width:100%;border:1px solid var(--line);border-radius:6px;padding:6px">' + esc(C ? C.codes : '') + '</textarea></div><div class="field"><label>' + __('Ölçülen mesafe (m)') + '</label><input type="number" id="clM" min="0" step="any" value="' + esc(C ? C.measuredM : '') + '"></div><div class="field"><label>' + __('Ölçülen süre (sn)') + '</label><input type="number" id="clS" min="0" step="any" value="' + esc(C ? C.measuredS : '') + '"></div></div><div class="btnrow"><button class="btn" data-sim="calrun"' + (prereq().addresses && prereq().start ? '' : ' disabled') + '>' + __('Modelle karşılaştır') + '</button>' + (C && C.factor && !C.missing.length ? '<button class="btn primary" data-sim="calapply">' + __('Mesafe katsayısını {0} olarak uygula', [U.round(C.factor, 3)]) + '</button>' : '') + '</div>' + (C ? '<div class="info" style="margin-top:8px">' + __('Model mesafesi:') + ' <b>' + m(C.modelM) + '</b>' + (C.measuredM ? ' ' + __('· ölçülen:') + ' <b>' + m(C.measuredM) + '</b>' : '') + (C.factor ? ' ' + __('· sapma:') + ' <b>' + U.pctText(C.factor - 1, 1, true) + '</b>' : '') + (C.measuredS ? ' ' + __('· ölçülen süre:') + ' <b>' + TM.fmtDuration(C.measuredS) + '</b>' + __(', modelin bu rota için tahmini:') + ' <b>' + TM.fmtDuration(C.modelS) + '</b>' : '') + (C.missing.length ? '<br><span style="color:var(--warn)">' + __('Bulunamayan kodlar: {0}', [esc(C.missing.join(', '))]) + '</span> ' + __('Model mesafesi eksik rotayla hesaplandığı için katsayı önerilmedi; kodları düzeltip yeniden karşılaştırın.') : '') + '</div>' : ''), !!C);
    if (ready() && WDL.labViews) h += WDL.labViews.pickingCards();
    el.innerHTML = h + msgBox() + '</div>';
  }

  // ---------------- Sonuçlar ve karşılaştırma ----------------
  function renderResults(el) {
    var opts = sourceOptions(), C = refreshCompare();
    var h = '<div class="page"><h1>' + __('Sonuçlar ve Karşılaştırma') + '</h1><p class="lead">' + __('Seçilen yerleşimleri {0}aynı sipariş seti, dönem, başlangıç/bitiş, rota yöntemi ve süre parametreleriyle{1} toplar. Fark, mevcut yerleşime göredir.', ['<b>', '</b>']) + '</p><div class="card"><h3>' + __('Karşılaştırılacak yerleşimler') + '</h3>' + opts.map(function (o) {
        var sc = o[0] === 'current' ? null : S.scenarios.filter(function (s) { return 'sc:' + s.id === o[0]; })[0];
        return '<label class="check"><input type="checkbox" class="cmpSel" value="' + o[0] + '" checked> ' + esc(o[1]) + (sc ? ' ' + staleBadge(sc) : '') + '</label>'; }).join('') + '<div class="form" style="grid-template-columns:1fr 3fr;margin-top:8px"><div class="field"><label>' + __('Parti (sipariş / tur)') + '</label><input type="number" id="cmpBatch" value="' + S.batchSize + '" min="1" max="50"></div><div></div></div><div class="btnrow"><button class="btn primary" data-sim="cmprun"' + (ready() ? '' : ' disabled') + '>' + __('Karşılaştır') + '</button>' + (S.compare ? ('<button class="btn" data-sim="cmpexp">' + __('CSV dışa aktar') + '</button><button class="btn" data-sim="report">' + __('Karar raporu (HTML/PDF)') + '</button>') : '') + '</div>' + (opts.length < 2 ? '<p class="hint" data-cmp-tek="1">' + __('Şimdilik tek yerleşim var; kıyas için ikinci bir yerleşim gerekir.') + ' <a href="#" data-go="slotting">' + __('Adresleme Simülasyonu\'nda senaryo oluştur') + '</a></p>' : '') + (ready() ? '' : ('<p class="hint">' + __('Ön koşullar için Adresleme Simülasyonu sayfasına bakın.') + '</p>')) + '</div>';
    h += timeCard();
    if (C) {
      h += '<h3 style="margin-top:20px" data-result="cmp" tabindex="-1">' + __('Sonuç') + '</h3>' + staleNote(C.st) + compareTable(C);
      var max = Math.max.apply(null, C.rows.map(function (r) { return r.tm.perOrderSec; }).concat([1])), bh = 26, w = 560;
      var svg = '<svg viewBox="0 0 ' + (w + 260) + ' ' + (C.rows.length * bh + 10) + '" style="width:100%;max-width:820px;margin-top:12px" role="img" aria-label="' + __a('Sipariş başı süre') + '">';
      C.rows.forEach(function (r, i) {
        var bw = Math.max(2, (w - 90) * r.tm.perOrderSec / max), y = i * bh + 4;
        svg += '<text x="0" y="' + (y + 16) + '" font-size="12" fill="#1d2430" translate="no">' + esc(String(r.label).slice(0, 32)) + '</text><rect x="240" y="' + y + '" width="' + bw + '" height="18" rx="3" fill="' + (r.key === 'current' ? '#98a2b3' : '#1f5fa8') + '"/><text x="' + (246 + bw) + '" y="' + (y + 14) + '" font-size="11" fill="#5f6b7a">' + TM.fmtDuration(r.tm.perOrderSec) + '</text>';
      });
      h += '<div class="card" style="margin-top:12px"><h3>' + __('Sipariş başı toplama süresi') + '</h3>' + svg + '</svg><p class="hint">' + __('Sipariş seti: {0}{1} · başlangıç: {2} · parti: {3} · profil: {4}{5}', [esc(C.orderName), C.period ? ' ' + __('· dönem: {0}', [esc(C.period)]) : '', esc(C.startLabel), C.batch, esc(C.time.profiles[C.time.profile].label), C.time.pickTypes && C.time.pickTypes.length ? ' ' + __('· {0} toplama tipi', [C.time.pickTypes.length]) : '']) + '</p></div>';
      h += sideBySide(C);
    }
    if (ready() && WDL.labViews) h += WDL.labViews.resultsCards();
    el.innerHTML = h + msgBox() + '</div>';
  }

  /** İleti: sayfanın sonunda kalır, ayrıca görünür alanda bildirim olarak çıkar (uzun sayfada ileti ekran dışında kalıyordu) */
  function msgBox() { var t = S.msg; S.msg = ''; if (!t) return ''; WDL.ui.notice(t); return '<div class="info" style="margin-top:8px">' + esc(t) + '</div>'; }

  /** Senaryo yan yana: aynı bakış açısı, ortak ölçekli talep ısı haritası (raf), sağda taşınan paletler okla */
  function sideBySide(C) {
    if (!S.sbs || C.rows.length < 1) return '';
    var rowBy = {}; C.rows.forEach(function (r) { rowBy[r.key] = r; });
    var L = rowBy[S.sbs.left] || C.rows[0], Rr = rowBy[S.sbs.right] || C.rows[C.rows.length - 1], p = store.plan, ol = orders().lines;
    var hl = WDL.heat.demand(p, store.stock.plan, L.assignment, ol, S.sbs.metric), hr2 = WDL.heat.demand(p, store.stock.plan, Rr.assignment, ol, S.sbs.metric), mx = WDL.heat.sharedMax(hl, hr2);
    function fills(hd) { var o = {}; Object.keys(hd.byRack).forEach(function (rid) { o[rid] = WDL.heat.color(WDL.heat.norm(hd.byRack[rid], mx.rack)); }); return o; }
    var arrows = [], moved = 0;
    Object.keys(Rr.assignment).forEach(function (cid) {
      var from = L.assignment[cid], to = Rr.assignment[cid]; if (!from || !to || from === to) return; moved++;
      if (arrows.length >= 300) return;
      var a = WDL.addressing.slotWorld(p, p.addresses[from]), b = WDL.addressing.slotWorld(p, p.addresses[to]); if (a && b) arrows.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    });
    function sel(id, v) { return '<select id="' + id + '">' + C.rows.map(function (r) { return '<option value="' + esc(r.key) + '"' + (r.key === v ? ' selected' : '') + '>' + esc(r.label) + '</option>'; }).join('') + '</select>'; }
    function top(hd) { var arr = Object.keys(hd.byRack).map(function (k) { return hd.byRack[k]; }).sort(function (a, b) { return b - a; }), tot = arr.reduce(function (x, y) { return x + y; }, 0), k = Math.max(1, Math.ceil(arr.length * 0.2)); return tot ? arr.slice(0, k).reduce(function (x, y) { return x + y; }, 0) / tot : 0; }
    return '<h3 style="margin-top:20px">' + __('Yan yana (aynı ölçek)') + '</h3><div class="card"><div class="form" style="grid-template-columns:1fr 1fr 1fr"><div class="field"><label>' + __('Sol') + '</label>' + sel('sbsL', L.key) + '</div><div class="field"><label>' + __('Sağ') + '</label>' + sel('sbsR', Rr.key) + '</div><div class="field"><label>' + __('Ölçü') + '</label><select id="sbsM"><option value="lines"' + (S.sbs.metric === 'lines' ? ' selected' : '') + '>' + __('Sipariş satırı') + '</option><option value="units"' + (S.sbs.metric === 'units' ? ' selected' : '') + '>' + __('Adet') + '</option></select></div></div><div class="sbs"><div class="card"><h4>' + esc(L.label) + '</h4>' + WDL.report.planSvg(p, { rackFill: fills(hl) }) + '<p class="hint">' + __('En yoğun %20 rafın satır payı:') + ' <b>' + pct(top(hl)) + '</b></p></div><div class="card"><h4>' + esc(Rr.label) + '</h4>' + WDL.report.planSvg(p, { rackFill: fills(hr2), arrows: arrows }) + '<p class="hint">' + __('En yoğun %20 rafın satır payı:') + ' <b>' + pct(top(hr2)) + '</b> ' + __('· taşınan taşıyıcı:') + ' <b>' + moved + '</b>' + (moved > arrows.length ? ' ' + __('(ilk {0} ok çizildi)', [arrows.length]) : '') + '</p></div></div><p class="hint" style="font-size:12px;color:var(--muted)">' + __('Talep dağılımı: her SKU\'nun satırları, o yerleşimde SKU\'yu taşıyan adreslere eşit bölünür (rota simülasyonu değil). Renk ölçeği iki planda ortak (karekök); koyu turuncu = en yoğun. Oklar: soldaki adresten sağdaki adrese taşınan taşıyıcılar.') + '</p></div>';
  }

  function compareTable(C) {
    var base = C.rows[0] && C.rows[0].key === 'current' ? C.rows[0] : null;
    return '<table class="simple"><tr><th>' + __('Yerleşim') + '</th><th>' + __('Yürüme') + '</th><th>' + __('Sipariş başı süre') + '</th><th>' + __('Kişi-saat / gün') + '</th><th>' + __('Toplamacı / vardiya') + '</th><th>' + __('Yıllık maliyet') + '</th><th>' + __('Hareket') + '</th><th>' + __('Geri dönüş') + '</th><th>' + __('Bulunamayan') + '</th><th>' + __('Fark') + '</th></tr>' + C.rows.map(function (r) {
      var d = base && r !== base ? 100 * (r.tm.totalSec - base.tm.totalSec) / base.tm.totalSec : null;
      var save = base && r !== base ? base.tm.hoursPerDay - r.tm.hoursPerDay : null;
      var econ = r.moves !== null && save !== null ? TM.moveEconomics(r.moves, save, C.time) : null;
      return '<tr><td><b>' + esc(r.label) + '</b>' + (r.stale && r.stale.length ? '<br><small style="color:var(--warn)">' + __('güncel değil: {0}', [esc(r.stale.join(', '))]) + '</small>' : '') + (base && r.t.unfound !== base.t.unfound ? '<br><small style="color:var(--warn)">' + __('bulunamayan satır sayısı farklı: süreler aynı işi kapsamıyor') + '</small>' : '') + '</td><td>' + m(r.t.distance) + '</td><td>' + TM.fmtDuration(r.tm.perOrderSec) + '</td><td>' + n1(r.tm.hoursPerDay) + '</td><td>' + (r.tm.resources ? n1(r.tm.resources.neededPerShift) : '—') + '</td><td>' + tl(r.tm.costPerYear) + '</td>' +
        '<td>' + (r.moves === null ? '—' : r.moves) + '</td><td>' + (econ && econ.paybackDays !== null ? __('{0} gün', [n1(econ.paybackDays)]) : '—') + '</td><td>' + r.t.unfound + '</td>' +
        '<td style="color:' + (d !== null && d < 0 ? 'var(--ok)' : d > 0 ? 'var(--danger)' : 'inherit') + '">' + (d === null ? (r === base ? __('referans') : '—') : U.pctText(d / 100, 1, true)) + '</td></tr>';
    }).join('') + '</table>';
  }

  function render(id, el) {
    if (!store.plan) { el.innerHTML = ('<div class="page"><p>' + __('Önce bir plan açın.') + '</p></div>'); return; }
    if (S.lineage !== store.plan.lineageId) { el.innerHTML = ('<div class="page"><p>' + __('Yükleniyor…') + '</p></div>'); ensure().then(function () { render(id, el); }); return; }
    restorePick();
    if (S.busy) { el.innerHTML = '<div class="page"><h1>' + __('Hesaplanıyor…') + '</h1><p>' + esc(S.busy) + '</p></div>'; return; }
    if (id === 'slotting') renderSlotting(el); else if (id === 'picking') renderPicking(el); else renderResults(el);
  }

  function rerender() { WDL.ui.rerenderView(); }
  /** Yeniden çizimden sonra odak: öğe yeni DOM'da seçiciyle bulunur */
  function focusTo(sel, scroll) { var x = sel && document.querySelector('#view-module ' + sel); if (!x) return; x.focus({ preventScroll: true }); if (scroll) x.scrollIntoView({ block: 'start' }); }
  function pressedSel(e) {
    var b = e.target.closest && e.target.closest('button'); if (!b) return null;
    var at = ['data-sim', 'data-lab', 'data-heat', 'data-scdel'].filter(function (a) { return b.hasAttribute(a); })[0];
    return at ? '[' + at + '="' + b.getAttribute(at) + '"]' : null;
  }

  function assignmentFor(source) {
    if (source === 'current') return { assignment: SL.currentAssignment(store.plan, store.stock.plan), label: __('Mevcut stok yerleşimi'), moves: null, unplaced: null, stale: null };
    var sc = S.scenarios.filter(function (s) { return 'sc:' + s.id === source; })[0];
    return { assignment: sc.assignment, label: sc.name, moves: sc.moves || 0, unplaced: sc.unplaced, stale: SL.staleReasons(sc.fingerprint, store.plan, store.stock.plan, S.orderSet) };
  }

  function baseCtx(graph) {
    var start = anchorBy(S.startKey), end = anchorBy(S.endKey) || start;
    return { plan: store.plan, stockSet: store.stock.plan, orderSet: orders(), start: start, end: end, graph: graph || N.build(store.plan, [start, end]) };
  }

  /** Uzun hesap. resultSel: bitince gidilecek sonuç başlığı; yoksa (ya da hata olursa) basılan düğmeye ve eski kaydırma yerine dönülür. */
  function busy(text, fn, resultSel) {
    var pg = document.querySelector('#view-module .page'), top = pg ? pg.scrollTop : 0, btn = S.pressed, view = WDL.ui.activeView;
    S.busy = text; rerender();
    setTimeout(function () {
      var ok = true;
      try { fn(); } catch (e) { ok = false; S.msg = __('Hata: {0}', [e.message]); console.warn(e); }
      S.busy = false; rerender();
      if (WDL.ui.activeView !== view) return;
      if (ok && resultSel) { focusTo(resultSel, true); return; }
      pg = document.querySelector('#view-module .page'); if (pg) pg.scrollTop = top;
      focusTo(btn, false);
    }, 30);
  }

  function readRules() {
    var a = Number(document.getElementById('rA').value) / 100, b = Number(document.getElementById('rB').value) / 100;
    if (!(a > 0 && a < 1) || !(b > a && b <= 1)) throw new Error(__('Eşikler: 0 < A < A+B ≤ 100 olmalı.'));
    var l = Number(document.getElementById('rL').value); if (!(l >= 0)) throw new Error(__('Kat cezası 0 veya pozitif olmalı.'));
    S.rules = { aShare: a, bShare: b, levelPenalty: l, typeMatch: document.getElementById('rT').checked };
    S.slotMode = document.getElementById('slMode').value;
    S.maxMoves = Math.max(1, Math.min(2000, +document.getElementById('slN').value || 50));
    S.minGain = Math.max(0, +document.getElementById('slG').value || 0);
    S.lambda = Math.max(0, +document.getElementById('slLam').value || 0);
    S.iters = Math.max(100, Math.min(200000, +document.getElementById('slIt').value || 20000));
  }

  /** Toplama yolu yazılırken saklanır: alandan çıkmadan sayfa yenilenirse ya da dil değişirse metin kaybolmaz */
  var inputTimer = null;
  function onInput(e) { if (e.target.id !== 'ppText') return; S.pickPath = e.target.value; clearTimeout(inputTimer); inputTimer = setTimeout(saveCfg, 200); }

  function onChange(e) {
    if (WDL.labViews && WDL.labViews.onChange(e)) return;
    if (e.target.id === 'simStart') { S.startKey = e.target.value; saveCfg(); }
    if (e.target.id === 'simEnd') { S.endKey = e.target.value; saveCfg(); }
    if (e.target.id === 'pkSrc') S.pickSource = e.target.value;
    if (e.target.id === 'ppText') { S.pickPath = e.target.value; saveCfg(); S.lastPick = S.compare = null; rerender(); return; }
    if (e.target.id === 'pkStr') { S.strategy = e.target.value; saveCfg(); }
    if ((e.target.id === 'sbsL' || e.target.id === 'sbsR' || e.target.id === 'sbsM') && S.sbs) { S.sbs = { left: document.getElementById('sbsL').value, right: document.getElementById('sbsR').value, metric: document.getElementById('sbsM').value }; rerender(); return; }
    if (e.target.hasAttribute && (e.target.hasAttribute('data-zn') || e.target.getAttribute('data-tm') === 'split')) { try { readTime(); S.lastPick = S.compare = null; rerender(); } catch (err) { S.msg = __('Hata: {0}', [err.message]); rerender(); } return; }
    if (e.target.hasAttribute && e.target.hasAttribute('data-pt')) { try { readTime(); if (S.lastPick || S.compare) rerender(); } catch (err) { S.msg = __('Hata: {0}', [err.message]); rerender(); } return; }
    if (e.target.id === 'perFrom' || e.target.id === 'perTo') { S.period = { from: document.getElementById('perFrom').value, to: document.getElementById('perTo').value }; clearResults(); saveCfg(); rerender(); }
    if (e.target.getAttribute && e.target.getAttribute('data-tm') === 'profile') { S.time.profile = e.target.value; saveCfg(); rerender(); }
    else if (e.target.hasAttribute && e.target.hasAttribute('data-tm')) { try { readTime(); if (S.lastPick || S.compare) rerender(); } catch (err) { S.msg = __('Hata: {0}', [err.message]); rerender(); } }
  }

  function onClick(e) {
    var view = WDL.ui.activeView; S.pressed = pressedSel(e);
    handleClick(e);
    // Ekran yeniden çizildiyse basılan düğme yeni DOM'da bulunur: klavye odağı sayfa başına düşmez
    if (!S.busy && S.pressed && WDL.ui.activeView === view && document.activeElement === document.body) focusTo(S.pressed, false);
  }
  function handleClick(e) {
    var p = store.plan;
    try { if (WDL.labViews && WDL.labViews.onClick(e)) return; } catch (err) { S.msg = __('Hata: {0}', [err.message]); rerender(); return; }
    var rt = e.target.closest('[data-route]');
    if (rt) {
      var tour = S.lastPick.res.tours[+rt.getAttribute('data-route')]; WDL.anim.stop(true);
      WDL.renderer.overlay.route = { points: PK.tourPolyline(S.lastPick.res, tour), label: __('Tur {0} · {1} m · {2} durak', [+rt.getAttribute('data-route') + 1, Math.round(tour.distance), tour.stops]), stops: tour.seq.map(function (s) { var n = S.lastPick.res.graph.nodes[s.node]; return { x: n.x, y: n.y }; }) };
      WDL.ui.showView('layout'); WDL.renderer.fitSite(); store.emit('mode'); return;
    }
    var a3 = e.target.closest('[data-anim3d]');
    if (a3) { WDL.ui.showView('view3d'); var v3 = a3.getAttribute('data-anim3d'); WDL.view3d.playTour(v3 === 'shift' ? 'shift' : +v3); return; }
    var an = e.target.closest('[data-anim]');
    if (an) {
      var ti = +an.getAttribute('data-anim'), tr0 = S.lastPick.res.tours[ti];
      WDL.ui.showView('layout'); WDL.renderer.fitSite();
      WDL.anim.start(S.lastPick.res, tr0, S.time, __('Tur {0} · {1} m · {2} durak', [ti + 1, Math.round(tr0.distance), tr0.stops]));
      store.emit('mode'); return;
    }
    var ht = e.target.closest('[data-heat]');
    if (ht) {
      var mk = ht.getAttribute('data-heat');
      if (mk === 'off') { WDL.renderer.overlay.heat = null; rerender(); return; }
      var hd = WDL.heat.fromPick(p, S.lastPick.res, mk); hd.source = __('Toplama simülasyonu: {0}', [S.lastPick.label]);
      WDL.renderer.overlay.heat = hd; WDL.ui.showView('layout'); WDL.renderer.fitSite(); store.emit('mode'); return;
    }
    var znd = e.target.closest('[data-zndel]');
    if (znd) { try { readTime(); } catch (er) { /* silinecek satır */ } S.time.zones.splice(+znd.getAttribute('data-zndel'), 1); saveCfg(); S.lastPick = S.compare = null; rerender(); return; }
    var ptd = e.target.closest('[data-ptdel]');
    if (ptd) { try { readTime(); } catch (er) { /* silinecek satırdaki hata engellemesin */ } S.time.pickTypes.splice(+ptd.getAttribute('data-ptdel'), 1); saveCfg(); S.lastPick = S.compare = null; rerender(); return; }
    var del = e.target.closest('[data-scdel]');
    if (del) {
      if (!del.getAttribute('data-confirm')) { del.setAttribute('data-confirm', '1'); del.textContent = __('Emin misiniz?'); return; }
      WDL.db.del('scenarios', del.getAttribute('data-scdel')).then(function () { S.scenarios = S.scenarios.filter(function (s) { return s.id !== del.getAttribute('data-scdel'); }); rerender(); });
      return;
    }
    var b = e.target.closest('[data-sim]'); if (!b || b.disabled) return;
    var k = b.getAttribute('data-sim');
    try {
      if (k === 'ordsyn') {
        var soN = +document.getElementById('soN').value; if (!(soN >= 1 && soN <= 20000 && soN === Math.round(soN))) throw new Error(__('Sipariş adedi 1–20.000 arası tam sayı olmalı.'));
        var skus = {}; Object.values(store.stock.plan.carriers).forEach(function (c) { (c.lines || []).forEach(function (l) { skus[l.sku] = 1; }); });
        var set = OR.synthetic(Object.keys(skus), { orders: soN, avgLines: +document.getElementById('soL').value || 3, skew: +document.getElementById('soK').value, days: Math.max(0, +document.getElementById('soD').value || 0), seed: Date.now() % 100000, lineageId: p.lineageId });
        setOrderSet(set, __('Sentetik sipariş seti üretildi (gerçek veri içermez).'));
      }
      if (k === 'ordimp') WDL.importer.open({ title: __('Sipariş satırlarını içe aktar'), fields: WDL.importer.FIELDS.orders, check: checkOrders, warn: warnOrders, onDone: function (rows, name) { loadOrderRows(rows, name); } });
      if (k === 'ordexp') WDL.ui.downloadText(OR.exportCsv(S.orderSet), 'wdl-siparisler.csv', 'text/csv');
      if (k === 'rulesdef') { S.rules = Object.assign({}, SL.DEFAULTS); saveCfg(); rerender(); }
      if (k === 'timedef') { S.time = TM.normalize({}); saveCfg(); rerender(); }
      if (k === 'znadd') { readTime(); S.time.zones.push({ id: U.newId('zn'), name: __('Bölge {0}', [S.time.zones.length + 1]), aisles: '' }); saveCfg(); rerender(); }
      if (k === 'znclear') { S.time.zones = []; saveCfg(); S.lastPick = S.compare = null; rerender(); }
      if (k === 'znsug') {
        readTime(); var pre = {};
        Object.values(p.objects).filter(function (o) { return o.type === 'aisle' && o.addressable !== false && o.code; }).forEach(function (o) { var m = String(o.code).match(/^[A-Za-zÇĞİÖŞÜçğıöşü]+/); var k2 = (m ? m[0].toUpperCase() : '#') + '|' + WDL.model.floorOf(p, o); pre[k2] = 1; });
        S.time.zones = Object.keys(pre).sort().map(function (k2) { var a = k2.split('|'), fl = WDL.model.floorsOf(p); return { id: U.newId('zn'), name: __('Bölge {0}{1}', [a[0], fl.length > 1 ? ' · ' + (fl.filter(function (f) { return f.id === a[1]; })[0] || {}).name : '']), aisles: a[0] + '*', floorId: fl.length > 1 ? a[1] : undefined }; });
        saveCfg(); S.lastPick = S.compare = null; S.msg = __('{0} bölge önerildi (koridor kodunun harf önekine göre).', [S.time.zones.length]); rerender();
      }
      if (k === 'ptadd') { readTime(); S.time.pickTypes.push({ id: U.newId('pt'), label: __('Tip {0}', [S.time.pickTypes.length + 1]), scope: {} }); saveCfg(); rerender(); }
      if (k === 'ptpreset') { readTime(); S.time.pickTypes = JSON.parse(JSON.stringify(TM.TYPE_PRESETS)); saveCfg(); S.lastPick = S.compare = null; S.msg = __('Örnek toplama tipleri yüklendi (değerler geçici). Kapsamları deponuza göre düzenleyin.'); rerender(); }
      if (k === 'ppserp' || k === 'ppone') { S.pickPath = WDL.pickPath.suggest(p, k === 'ppone' ? 'oneway' : 'serpentine', document.getElementById('ppFilter').value); saveCfg(); S.lastPick = S.compare = null; rerender(); }
      if (k === 'ppclear') { S.pickPath = ''; if (S.strategy === 'sequence') S.strategy = 'nearest'; saveCfg(); S.lastPick = S.compare = null; rerender(); }
      if (k === 'ppshow') {
        var ppi = pickPathInfo(), pts = WDL.pickPath.polyline(p, ppi.parsed);
        WDL.anim.stop(true);
        WDL.renderer.overlay.route = { points: pts, label: __('Toplama yolu · {0} koridor', [ppi.parsed.steps.length]), stops: ppi.parsed.steps.map(function (s, i) { return pts[2 * i]; }) };
        WDL.ui.showView('layout'); WDL.renderer.fitSite(); store.emit('mode'); return;
      }
      if (k === 'ptclear') { S.time.pickTypes = []; saveCfg(); S.lastPick = S.compare = null; rerender(); }
      if (k === 'slotrun') {
        readRules(); readTime(); saveCfg();
        busy(__('Adres skorları ve yerleşim hesaplanıyor…'), function () {
          var ctx = baseCtx(), opts = Object.assign({ startPoint: ctx.start, maxMoves: S.maxMoves, minGain: S.minGain }, S.rules);
          var curA = SL.currentAssignment(p, store.stock.plan);
          var res = S.slotMode === 'incremental' ? SL.incremental(p, store.stock.plan, ctx.orderSet, opts, ctx.graph) : S.slotMode === 'improve' ? SL.improve(p, store.stock.plan, ctx.orderSet, curA, Object.assign({ lambda: S.lambda, iters: S.iters }, opts), ctx.graph) : SL.run(p, store.stock.plan, ctx.orderSet, opts, ctx.graph);
          var movesTotal = res.mode === 'incremental' || res.mode === 'improve' ? res.moves.length : Object.keys(res.assignment).filter(function (c) { return res.assignment[c] !== curA[c]; }).length;
          var t0 = PK.simulate(Object.assign({ assignment: curA }, ctx), simOpts({ heat: false })).totals; needFound(t0);
          var tc = TM.compute(t0, S.time, daysInData());
          var tn = TM.compute(PK.simulate(Object.assign({ assignment: res.assignment }, ctx), simOpts({ heat: false })).totals, S.time, daysInData());
          var saveH = tc.hoursPerDay - tn.hoursPerDay;
          S.lastSlot = { res: res, current: SL.currentStats(p, store.stock.plan, ctx.orderSet, opts, ctx.graph), movesTotal: movesTotal, econ: { saveH: saveH, move: TM.moveEconomics(movesTotal, saveH, S.time) },
            fingerprint: SL.fingerprint(p, store.stock.plan, S.orderSet) };
        }, '[data-result=slot]');
      }
      if (k === 'movesexp') {
        var rows = [['sira', 'tasiyici', 'sku', 'sinif', 'eski_adres', 'yeni_adres', 'toplama_basi_kazanc_m']].concat(S.lastSlot.res.moves.map(function (mv, i) { return [i + 1, mv.carrierId, mv.sku, mv.cls, mv.fromCode, mv.toCode, U.csvNum(U.round(mv.scoreGain, 1))]; }));
        WDL.ui.downloadText(U.csvText(rows), 'wdl-hareket-listesi.csv', 'text/csv');
      }
      if (k === 'slotsave') {
        var L = S.lastSlot; if (!L) return;   // çift tık: ilk tık senaryoyu aldı
        S.lastSlot = null;
        var rec = { id: U.newId('scn'), name: document.getElementById('scName').value.trim() || __('Senaryo'), kind: 'slotting', mode: L.res.mode || 'full', lineageId: p.lineageId, planId: p.id, stockSetId: store.stock.plan.id, orderSetId: S.orderSet.id,
          createdAt: new Date().toISOString(), params: Object.assign({}, L.res.params, { startPoint: undefined }), startKey: S.startKey, assignment: L.res.assignment, moves: L.movesTotal, moveList: L.res.moves || null,
          unplaced: L.res.unplaced.length, stats: L.res.stats, abc: L.res.abc.summary, fingerprint: L.fingerprint };
        WDL.db.put('scenarios', rec).then(function () { S.scenarios.unshift(rec); S.msg = __('Senaryo kaydedildi: {0}. Toplama Simülasyonu ve Karşılaştırma\'da seçilebilir.', [rec.name]); rerender(); });
      }
      if (k === 'pickrun') {
        readTime();
        S.batchSize = readBatch('pkBatch'); S.batching = document.getElementById('pkBatching').value; S.ageWeight = Math.max(0, Math.min(1, +document.getElementById('pkAge').value || 0)); S.pickSource = document.getElementById('pkSrc').value;
        S.strategy = document.getElementById('pkStr').value; saveCfg(); simOpts();
        busy(__('Turlar hesaplanıyor…'), function () {
          clearPick(); WDL.renderer.overlay.heat = null;   // hata olursa eski sonuç yeni sanılmasın
          var res = PK.simulate(Object.assign({ assignment: assignmentFor(S.pickSource).assignment }, baseCtx()), simOpts()); needFound(res.totals);
          S.lastPick = { label: pickLabel(S.pickSource, S.strategy), src: S.pickSource, strategy: S.strategy, at: new Date().toISOString(), st: stamp(), res: res };
          if (WDL.dashboard) WDL.dashboard.record(p.lineageId, WDL.dashboard.snapshot(S.lastPick, TM.compute(res.totals, S.time, daysInData())));
          savePick();
        }, '[data-result=pick]');
      }
      if (k === 'routeclear') { WDL.anim.stop(true); WDL.renderer.overlay.route = null; WDL.renderer.render(); rerender(); }
      if (k === 'cmprun') {
        readTime();
        var sel = Array.prototype.slice.call(document.querySelectorAll('.cmpSel:checked')).map(function (x) { return x.value; });
        S.batchSize = readBatch('cmpBatch');
        if (!sel.length) throw new Error(__('En az bir yerleşim seçin.'));
        busy(__('Yerleşimler karşılaştırılıyor…'), function () {
          S.compare = null; var ctx = baseCtx(), dd = daysInData();
          var cmp = { st: stamp(), orderName: S.orderSet.name, period: S.period.from || S.period.to ? (S.period.from || '…') + ' → ' + (S.period.to || '…') : '', startLabel: ctx.start.label, batch: S.batchSize, strategy: S.strategy, time: TM.normalize(S.time), createdAt: new Date().toISOString(),
            rows: sel.map(function (src) { var a = assignmentFor(src), t = PK.simulate(Object.assign({ assignment: a.assignment }, ctx), simOpts({ heat: false })).totals; return { key: src, label: a.label, moves: a.moves, unplaced: a.unplaced, stale: a.stale, t: t, tm: TM.compute(t, S.time, dd), assignment: a.assignment }; }) };
          needFound(cmp.rows.reduce(function (a, r) { return r.t.found > a.found ? r.t : a; }, cmp.rows[0].t));
          S.compare = cmp; S.sbs = { left: sel[0], right: sel[sel.length - 1], metric: 'lines' };
        }, '[data-result=cmp]');
      }
      if (k === 'cmpexp') {
        refreshCompare();
        var r2 = [['yerlesim', 'yurume_m', 'siparis_basi_sn', 'kisi_saat_gun', 'yillik_maliyet_tl', 'hareket', 'bulunamayan_satir', 'guncel_degil']].concat(S.compare.rows.map(function (r) { return [r.label, Math.round(r.t.distance), Math.round(r.tm.perOrderSec), U.round(r.tm.hoursPerDay, 2), r.tm.costPerYear === null ? '' : Math.round(r.tm.costPerYear), r.moves === null ? '' : r.moves, r.t.unfound, r.stale && r.stale.length ? r.stale.join(' / ') : '']; }));
        WDL.ui.downloadText(U.csvText(r2), 'wdl-karsilastirma.csv', 'text/csv');
      }
      if (k === 'report') WDL.report.download(refreshCompare(), { rules: S.rules, scenarios: S.scenarios, orderSet: S.orderSet });
      if (k === 'calrun') {
        readTime();
        var codes = document.getElementById('clCodes').value.split(/[\s,;]+/).map(function (x) { return x.trim(); }).filter(Boolean);
        var mm = Number(document.getElementById('clM').value) || null, ms = Number(document.getElementById('clS').value) || null;
        var ctx2 = baseCtx(), g = ctx2.graph, byCode = {}; Object.values(p.addresses).forEach(function (a) { byCode[a.code] = a; });
        var missing = [], cur = g.keyNode[ctx2.start.key], dist = 0, stops = 0, lv = 0;
        codes.forEach(function (c) { var a = byCode[c], n = a && g.addrNode[a.id]; if (n === undefined) { missing.push(c); return; } dist += N.dijkstra(g, cur).dist[n]; cur = n; stops++; lv += a.levelIndex || 0; });
        dist += N.dijkstra(g, cur).dist[g.keyNode[ctx2.end.key]];
        var tmc = TM.compute({ distance: dist, tours: 1, orders: 1, found: stops, stops: stops, units: stops, levelSum: lv, lateralM: 0 }, Object.assign({}, S.time, { distanceFactor: 1, lateral: false, ordersPerDay: 1 }), 0);
        S.calib = { codes: codes.join(', '), measuredM: mm, measuredS: ms, modelM: dist, modelS: tmc.totalSec, factor: mm && dist && isFinite(dist) && !missing.length ? mm / dist : null, missing: missing };
        rerender();
      }
      if (k === 'calapply') { S.time.distanceFactor = U.round(S.calib.factor, 3); saveCfg(); S.msg = __('Mesafe katsayısı {0} olarak kaydedildi (R10.5).', [S.time.distanceFactor]); rerender(); }
    } catch (err) { S.msg = __('Hata: {0}', [err.message]); rerender(); }
  }

  function setOrderSet(set, msg) {
    S.orderSet = set; S.period = { from: '', to: '' }; clearResults();
    WDL.db.put('orders', set).then(saveCfg); S.msg = msg; rerender();
  }

  /** Eşleştirme sihirbazından gelen kanonik satırlar (başlık + veri) */
  function loadOrderRows(rows, name) {
    var r = OR.fromCsv(rows, { name: name || __('İçe aktarılan siparişler'), lineageId: store.plan.lineageId });
    if (!r.set.lines.length) { S.msg = __('Sipariş satırı okunamadı. {0}', [r.rejected[0] ? r.rejected[0].reason : '']); rerender(); return; }
    setOrderSet(r.set, __('{0} sipariş satırı yüklendi{1}.', [r.set.lines.length, r.rejected.length ? __(', {0} satır reddedildi', [r.rejected.length]) : '']) + (r.rejected.length ? ' ' + WDL.importer.rejectedText(r.rejected) : '') + (r.unusual.length ? ' ' + WDL.importer.unusualText(r.unusual) : ''));
  }
  /** İçe aktarma sihirbazı önizlemede aynı denetimi yapar: "hazır" sayısı gerçekten aktarılacak satırdır */
  function checkOrders(rows) { return OR.fromCsv(rows, {}).rejected; }
  function warnOrders(rows) { return WDL.importer.unusualText(OR.fromCsv(rows, {}).unusual); }
  function readBatch(id) { var v = Number(document.getElementById(id).value); if (!(v >= 1 && v <= 50 && v === Math.round(v))) throw new Error(__('Parti 1–50 arası tam sayı olmalı.')); return v; }
  function clearPick() { S.lastPick = S.savedPick = S.pickNote = null; WDL.db.setSetting('pick:' + S.lineage, null); }
  function loadOrderCsv(text, name) { loadOrderRows(A.parseCsv(text), name); }

  /** Dışarıdan sipariş seti kullan (Örnek veriyle dene) */
  function useOrderSet(set, msg) { S.orderSet = set; S.period = { from: '', to: '' }; clearResults(); S.msg = msg; return WDL.db.put('orders', set).then(saveCfg); }

  WDL.simViews = { api: { fold: fold, checkOrders: checkOrders, warnOrders: warnOrders, clearResults: clearResults, stamp: stamp, staleNow: staleNow, staleNote: staleNote, needFound: needFound, useOrderSet: useOrderSet, assignmentFor: assignmentFor, baseCtx: baseCtx, simOpts: function (x) { return simOpts(x); }, orders: orders, daysInData: daysInData, rerender: rerender, busy: busy, sourceOptions: sourceOptions, ready: ready, pickPathInfo: pickPathInfo, readTime: readTime, saveCfg: saveCfg }, render: render, onClick: onClick, onChange: onChange, onInput: onInput, ensure: ensure, state: S, loadOrderCsv: loadOrderCsv, loadOrderRows: loadOrderRows, setOrderSet: setOrderSet, compareTable: compareTable, IDS: ['slotting', 'picking', 'results'] };
})(globalThis.WDL = globalThis.WDL || {});
