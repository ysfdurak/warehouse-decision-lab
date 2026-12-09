/*
 * WDL — 3B sahne üretimi (plan + stok → çizim listesi)
 *
 * Bu modül çizim YAPMAZ; 3B sayfasının (src/3b/index.html) kuracağı paket listesini üretir. DOM'a bağımlı değildir,
 * Node testlerinde ve MCP sunucusunda aynı kod çalışır.
 *
 * KURAL SETİ (R22, bkz. docs/06-kural-setleri.md):
 *  R22.1 3B görünüm plandan türetilir; plan nesnelerinin yeri yalnız Depo Yerleşimi ekranında değişir.
 *  R22.2 Koordinat: plan (x sağa, y aşağı, sol üst köşe 0,0) → sahne (X sağa, Z öne, bina merkezi 0,0); dönüş açısı = −plan açısı.
 *  R22.3 Raf hücreleri adres katmanından gelir (rackId, yüz, göz, pozisyon, bölme, kat sırası). Adresi olmayan raf boş iskelet çizilir.
 *  R22.4 Palet: adreste taşıyıcı varsa çizilir. Sıfır stoklu taşıyıcı = boş palet.
 *  R22.5 Koli ölçüsü SABİT DEĞİLDİR (GEÇİCİ kural):
 *        - SKU'da birim ölçü ve koli içi adet varsa: koli hacmi = birim hacim × koli içi adet, koli adedi = ⌈miktar / koli içi adet⌉.
 *        - Birim ölçü var, koli içi adet yoksa: toplam hacim varsayılan koliye (60×40×40 cm = 96 L = 32 desi) bölünür.
 *        - Ölçü yoksa hacim bilinmez; palet varsayılan koliyle dolu çizilir ve "ölçüsüz" sayılır.
 *        Koli biçimi hacimden türetilir (boy : en : yükseklik = 3 : 2 : 2); gerçek koli ölçüsü alanı eklenince bu türetme kalkar.
 *  R22.6 Tur animasyonunda araba doluluğu = toplanan hacim / araç hacim kapasitesi (capVolumeL). Kapasite tanımlı değilse
 *        turun toplam hacmine oranlanır ve bu durum arayüzde belirtilir.
 *  R22.10 Görünüm rengi: normal · doluluk (sıfır stok gri, stoklu açık mavi, dolu koyu mavi, kapasite aşımı kırmızı) · ısı (toplama
 *        simülasyonundaki sipariş satırı; 2B ısı haritasıyla aynı renk ölçeği ve karekök ölçek).
 *  R22.11 Çok katlı depo: etkin kat ya da tüm katlar. Tüm katlarda her kat kendi kotunda (elevation) çizilir; üst katlara döşeme eklenir.
 *  R22.12 Durakta toplayıcı adresin bulunduğu raf yüzüne döner; uzanma yüksekliği adresin raf katından gelir.
 *  R22.13 Vardiya oynatma: turlar sırayla, o an boşta olan (en erken boşalan) toplayıcıya verilir (GEÇİCİ). Toplayıcılar birbirini
 *        beklemez ve çarpışmaz; koridor sıkışması 3B'de canlandırılmaz. Yalnız simülasyonun sakladığı turlar oynatılır (keepRoutes).
 *  R22.7 3B'de eklenen ekipman, hat ve personel plana yazılmaz; plan soyuna bağlı ayrı kayıtta saklanır (view3d:<soy kimliği>).
 */
(function (WDL) {
  'use strict';
  var M = WDL.model;

  /** Ayarlar (parametre: params.js). Varsayılan koli yalnız ürün ölçüsü ya da koli içi adet yokken kullanılır (60×40×40 cm = 96 L = 32 desi).
   *  maxCartons: palette tek tek çizilen en çok koli; labelLimit: bundan çok adres varsa etiketler çizilmez (bellek). */
  var CFG = { cartonLengthCm: 60, cartonWidthCm: 40, cartonHeightCm: 40, maxCartons: 16, labelLimit: 12000 };
  function defaultCartonL() { return CFG.cartonLengthCm * CFG.cartonWidthCm * CFG.cartonHeightCm / 1000; }
  var D2R = Math.PI / 180;

  function r2(v) { return Math.round(v * 100) / 100; }
  function r3(v) { return Math.round(v * 1000) / 1000; }

  /** Desi = boy × en × yükseklik (cm) / 3000 */
  function desi(lengthCm, widthCm, heightCm) { return lengthCm * widthCm * heightCm / 3000; }

  /** Plan noktası → sahne noktası */
  function toScene(plan, p) { return { x: p.x - plan.site.width / 2, z: p.y - plan.site.depth / 2 }; }

  function skuMetrics(sku) {
    if (WDL.picking && WDL.picking.skuMetrics) return WDL.picking.skuMetrics(sku);
    var m = sku || {}, L = Number(m.lengthCm), W = Number(m.widthCm), H = Number(m.heightCm);
    return { weightKg: null, volumeL: L > 0 && W > 0 && H > 0 ? L * W * H / 1000 : null, caseQty: Number(m.caseQty) > 1 ? Math.round(Number(m.caseQty)) : 0 };
  }

  /** Hacimden koli ölçüsü (m): boy : en : yükseklik = 3 : 2 : 2 */
  function cartonDims(volumeL) {
    var a = Math.cbrt(Math.max(0.5, volumeL) / 1.5) / 10;                 // dm → m
    return { w: r3(a), d: r3(1.5 * a), h: r3(a) };
  }

  /**
   * Bir adresteki taşıyıcıların koli görünümü (R22.5).
   * Dönüş: { count, volumeL, w, d, h (m), unknown, source: 'case' | 'default' | 'none' } — count null → ölçü bilinmiyor.
   */
  function cartonsFor(set, carriers) {
    var cases = 0, caseVol = 0, loose = 0, unknown = 0, qty = 0;
    (carriers || []).forEach(function (c) {
      (c.lines || []).forEach(function (l) {
        var q = Number(l.qty) || 0; if (!(q > 0)) return; qty += q;
        var m = skuMetrics(((set && set.skus) || {})[l.sku]);
        if (m.volumeL === null) { unknown++; return; }
        if (m.caseQty > 1) { var n = Math.ceil(q / m.caseQty); cases += n; caseVol += n * m.volumeL * m.caseQty; }
        else loose += q * m.volumeL;
      });
    });
    if (!qty) return { count: 0, volumeL: 0, unknown: false, source: 'none' };
    if (!cases && !loose) return { count: null, volumeL: null, unknown: true, source: 'none' };
    var DL = defaultCartonL(), extra = loose > 0 ? Math.max(1, Math.ceil(loose / DL)) : 0, count = cases + extra, vol = caseVol + loose;
    var each = cases && !extra ? caseVol / cases : !cases ? Math.min(DL, loose / extra) : vol / count, dm = cartonDims(each);
    return { count: count, volumeL: vol, w: dm.w, d: dm.d, h: dm.h, unknown: unknown > 0, source: cases && !extra ? 'case' : 'default' };
  }

  function hash(s) { var h = 0; s = String(s || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }

  /** Etikette görünen kısa kod: depo/kat kodu atılır (A01-001-01) */
  function shortCode(a) {
    var p = String(a.code || '').split('-');
    return p.length >= 4 ? p.slice(-3).join('-') : String(a.code || '');   // çok katlıda kat hanesi de atılır (001-K1-B01-001-01 → B01-001-01)
  }

  function item(plan, o, tip, opts) {
    var c = toScene(plan, { x: o.x + o.length / 2, y: o.y + o.width / 2 });
    return { tip: tip, x: r2(c.x), z: r2(c.z), ry: r3(-(o.rotation || 0) * D2R), o: opts, ref: o.id };
  }

  var OCC_COLOR = { zero: 0x9aa3ad, stocked: 0x6aa5e8, full: 0x1f5fa8, over: 0xb42318 };
  function heatInt(t) {
    var R = WDL.heat.RAMP; t = Math.max(0, Math.min(1, t)); var x = t * (R.length - 1), i = Math.min(R.length - 2, Math.floor(x)), f = x - i;
    function ch(k) { return Math.round(R[i][k] + (R[i + 1][k] - R[i][k]) * f); }
    return (ch(0) << 16) | (ch(1) << 8) | ch(2);
  }

  /**
   * Plan + stok seti → sahne.
   * opts: { floorId ('*' = tüm katlar), occupancy (stock.occupancy sonucu; verilmezse hesaplanır), labels: true|false|undefined (otomatik),
   *         color: 'normal' | 'occupancy' | 'heat', heat (heat.fromPick sonucu; color = 'heat' için) }
   * Dönüş: { ad, kat, w, d, h, nesne: [{tip,x,z,ry,o,ref}], koridor, ozet, sayim: {...} }
   */
  function build(plan, stockSet, opts) {
    opts = opts || {};
    var floors = M.floorsOf(plan), all = opts.floorId === '*' && floors.length > 1, fid = all ? null : (opts.floorId && opts.floorId !== '*' ? opts.floorId : floors[0].id), floor = floors.filter(function (f) { return f.id === fid; })[0] || floors[0];
    var elev = {}; floors.forEach(function (f) { elev[f.id] = all ? Number(f.elevation) || 0 : 0; });
    var mode = opts.color === 'occupancy' || (opts.color === 'heat' && opts.heat) ? opts.color : 'normal', hmax = mode === 'heat' ? opts.heat.max.address : 0;
    var occ = opts.occupancy || (stockSet && WDL.stock ? WDL.stock.occupancy(plan, stockSet, WDL.capacity.resolver(plan)) : null);
    var byRack = {}, nAddr = 0;
    Object.values(plan.addresses || {}).forEach(function (a) {
      if (!a.rackId || a.status === 'inactive') return;
      (byRack[a.rackId] = byRack[a.rackId] || []).push(a); nAddr++;
    });
    var labels = opts.labels === undefined ? nAddr <= CFG.labelLimit : !!opts.labels;
    var out = [], cnt = { raf: 0, adres: 0, palet: 0, bosPalet: 0, koli: 0, olcusuz: 0, etiket: 0, koridor: 0, diger: 0, ek: 0, renkli: 0 }, firstAisle = null, top = 0;
    function put(o, tip, o2) { var it = item(plan, o, tip, o2), y = o.type === 'lift' ? Math.min.apply(null, (o.floors && o.floors.length ? o.floors : [M.floorOf(plan, o)]).map(function (f) { return elev[f] || 0; })) : elev[M.floorOf(plan, o)] || 0; if (y) it.y = r2(y); out.push(it); return it; }

    Object.values(plan.objects || {}).forEach(function (o) {
      if ((!all && !M.onFloor(plan, o, fid)) || !(o.length > 0) || !(o.width > 0)) return;
      if (o.type === 'rack') {
        var cells = [];
        (byRack[o.id] || []).forEach(function (a) {
          var oc = occ && occ.byAddress[a.id], st = !oc ? 0 : oc.qty > 0 ? 2 : 1, cell = [a.bay || 0, a.pos || 0, a.slot || 0, a.levelIndex || 0, a.face === 'B' ? 'B' : 'A', labels ? shortCode(a) : '', st];
          cnt.adres++; if (labels) cnt.etiket++;
          if (st === 2) {
            var k = cartonsFor(stockSet, oc.carriers);
            cnt.palet++; if (k.count === null) { cnt.olcusuz++; cell.push(-1, CFG.cartonWidthCm / 100, CFG.cartonLengthCm / 100, CFG.cartonHeightCm / 100); }   // −1: ölçü yok, varsayılan koliyle dolu çiz else { cnt.koli += k.count; cell.push(k.count, k.w, k.d, k.h); }
            cell.push(hash((((oc.carriers[0] || {}).lines || [])[0] || {}).sku) % 8);
          } else if (st === 1) cnt.bosPalet++;
          // görünüm rengi (R22.10) ve minirack eki (R22.3)
          var col = null;
          if (mode === 'occupancy' && oc && OCC_COLOR[oc.state]) col = OCC_COLOR[oc.state];
          if (mode === 'heat') { var hv = opts.heat.byAddress[a.id]; if (hv > 0) col = heatInt(0.25 + 0.75 * WDL.heat.norm(hv, hmax)); }   // en açık ton aydınlık sahnede seçilmediği için ölçek 0,25'ten başlar
          var ins = a.sub !== undefined && a.sub !== null ? M.findInsert(o, a.bay, a.pos, a.levelIndex, a.face) : null;
          if (col !== null || ins) { while (cell.length < 12) cell.push(0); cell.push(col); if (col !== null) cnt.renkli++; }
          if (ins) { cell.push(a.sub, ins.slots || 3, ins.levels || 3); cnt.ek++; }
          cells.push(cell);
        });
        cnt.raf++;
        top = Math.max(top, (elev[M.floorOf(plan, o)] || 0) + (o.levels || 1) * (o.levelHeight || 1.5));
        put(o, 'rafPlan', { boy: r2(o.length), der: r2(o.width), goz: o.bayCount || 1, kat: o.levels || 1, katY: r2(o.levelHeight || 1.5), poz: o.positionsPerBay || 1,
          bolme: o.slotsPerPosition || 1, tur: o.rackType || 'pallet', etiket: labels, hucre: cells });
      } else if (o.type === 'aisle') {
        cnt.koridor++;
        var it = put(o, 'koridor', { boy: r2(o.length), en: r2(o.width), kod: o.code || '', adresli: o.addressable !== false });
        if (o.addressable !== false && o.code && (!firstAisle || String(o.code).localeCompare(String(firstAisle.kod), 'tr', { numeric: true }) < 0))
          firstAisle = { kod: o.code, x: it.x, z: it.z, y: it.y || 0, boy: r2(o.length), th: r3(-(o.rotation || 0) * D2R + Math.PI / 2) };
      } else if (o.type === 'wall') { cnt.diger++; put(o, 'duvar', { boy: r2(o.length), en: r2(o.width), h: o.height || 8 }); }
      else if (o.type === 'column') { cnt.diger++; put(o, 'kolon', {}); }
      else if (o.type === 'door') { cnt.diger++; put(o, 'kapi', { boy: r2(o.length), en: r2(o.width), h: o.height || 4.5, ad: o.name || '' }); }
      else if (o.type === 'area') { cnt.diger++; put(o, 'alan', { boy: r2(o.length), en: r2(o.width), alt: o.subtype || 'other', ad: o.name || M.typeLabel(o) }); }
      else if (o.type === 'obstacle') { cnt.diger++; put(o, 'engel', { boy: r2(o.length), en: r2(o.width), h: o.height || 2, ad: o.name || '' }); }
      else if (o.type === 'lift') { cnt.diger++; put(o, 'gecis', { boy: r2(o.length), en: r2(o.width), ad: o.name || (M.LIFT_KINDS[o.liftKind] || {}).label || __('Kat geçişi') }); }
    });

    // üst kat döşemeleri (R22.11)
    if (all) floors.forEach(function (f) {
      if (!(elev[f.id] > 0)) return;
      var b = f.bounds && f.bounds.w > 0 && f.bounds.h > 0 ? f.bounds : { x: 0, y: 0, w: plan.site.width, h: plan.site.depth }, c = toScene(plan, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
      out.push({ tip: 'doseme', x: r2(c.x), z: r2(c.z), ry: 0, y: r2(elev[f.id]), o: { boy: r2(b.w), en: r2(b.h), ad: f.name || '' }, ref: f.id });
    });

    var ozet = __('{0} raf, {1} koridor, {2} adres{3}{4}{5}{6}', [cnt.raf, cnt.koridor, cnt.adres, stockSet ? __(', {0} stoklu palet{1}', [cnt.palet, cnt.bosPalet ? ' ' + __('+ {0} boş palet', [cnt.bosPalet]) : '']) : (' ' + __('· stok seti yok, raflar boş çizildi')), cnt.olcusuz ? ' ' + __('· {0} palette ürün ölçüsü yok (varsayılan koliyle çizildi)', [cnt.olcusuz]) : '', labels ? '' : (' ' + __('· adres sayısı çok olduğu için etiketler çizilmedi')), opts.color === 'heat' && mode !== 'heat' ? (' ' + __('· ısı için önce toplama simülasyonunu çalıştırın')) : '']);
    return { ad: plan.name || __('Plan'), kat: floors.length > 1 ? (all ? __('tüm katlar') : floor.name) : '', renk: mode, koliSinir: CFG.maxCartons, w: plan.site.width, d: plan.site.depth, h: Math.max(plan.site.height || 10, all ? top + 1.5 : 0), nesne: out, koridor: firstAisle, ozet: ozet, sayim: cnt };
  }

  /**
   * Turun hacim birikimi: her durak bittiğinde arabaya eklenen hacim (L).
   * Dönüş: { perStop: [L], totalL, capL (null = tanımsız), unknownSkus }
   */
  function tourVolume(tl, tour, stockSet, capL) {
    var per = [], total = 0, unk = 0, skus = (stockSet && stockSet.skus) || {};
    tl.stops.forEach(function (st) {
      var v = 0;
      st.skus.forEach(function (s) { var m = skuMetrics(skus[s]), q = (tour.qtyBySku && tour.qtyBySku[s]) || 0; if (m.volumeL === null) unk++; else v += m.volumeL * q; });
      per.push(v); total += v;
    });
    return { perStop: per, totalL: total, capL: capL > 0 ? capL : null, unknownSkus: unk };
  }

  /**
   * Turun durakları için adres bilgisi (R22.12): durağın düğümündeki adreslerden, toplanan SKU'yu taşıyanı.
   * Dönüş: [{ code, x, y (plan koordinatı, raf yüzü üstünde), level (kat sırası), heightM }] — bulunamazsa null.
   */
  function tourStops(plan, res, tl, stockSet, occupancy) {
    var G = WDL.geometry, byNode = {}, an = (res.graph && res.graph.addrNode) || {};
    Object.keys(an).forEach(function (aid) { (byNode[an[aid]] = byNode[an[aid]] || []).push(aid); });
    var occ = occupancy || (stockSet && WDL.stock ? WDL.stock.occupancy(plan, stockSet, WDL.capacity.resolver(plan)) : null);
    function holds(aid, sku) { var o = occ && occ.byAddress[aid]; return !!o && o.carriers.some(function (c) { return (c.lines || []).some(function (l) { return l.sku === sku && l.qty > 0; }); }); }
    return tl.stops.map(function (st) {
      var list = (byNode[st.node] || []).filter(function (id) { return plan.addresses[id] && plan.addresses[id].rackId && plan.objects[plan.addresses[id].rackId]; });
      var aid = list.filter(function (id) { return holds(id, st.skus[0]); })[0] || list[0]; if (!aid) return null;
      var a = plan.addresses[aid], r = plan.objects[a.rackId], sgn = a.face === 'B' ? 1 : -1;
      var w = G.toWorld(r, { x: -r.length / 2 + ((a.bay || 0) + ((a.pos || 0) + 0.5) / (r.positionsPerBay || 1)) * r.length / (r.bayCount || 1), y: sgn * r.width / 2 });
      return { code: shortCode(a), x: w.x, y: w.y, level: a.levelIndex || 0, heightM: (a.levelIndex || 0) * (r.levelHeight || 1.5) };
    });
  }

  /** Kat kimliği → kot (m). allFloors değilse hepsi 0 (yalnız etkin kat çizilir). */
  function elevations(plan, allFloors) { var e = {}; M.floorsOf(plan).forEach(function (f) { e[f.id] = allFloors ? Number(f.elevation) || 0 : 0; }); return e; }

  /**
   * Vardiya oynatma planı (R22.13): turlar sırayla en erken boşalan toplayıcıya verilir.
   * make(tour, index) → { tl, vol, stops } (çağıran üretir). Dönüş: { pickers: [[{ i, t0, tl, vol, stops }]], totalSec, tours }
   */
  function shiftPlan(tours, nPickers, make) {
    var n = Math.max(1, Math.min(12, Math.round(nPickers) || 1)), free = [], lists = [], total = 0;
    for (var k = 0; k < n; k++) { free.push(0); lists.push([]); }
    tours.forEach(function (tour, i) {
      var m = make(tour, i); if (!m || !m.tl || !(m.tl.totalSec > 0)) return;
      var best = 0; for (var q = 1; q < n; q++) if (free[q] < free[best] - 1e-9) best = q;
      lists[best].push({ i: i, t0: free[best], tl: m.tl, vol: m.vol, stops: m.stops }); free[best] += m.tl.totalSec; total = Math.max(total, free[best]);
    });
    return { pickers: lists, totalSec: total, tours: lists.reduce(function (s, l) { return s + l.length; }, 0) };
  }
  /** Vardiya planında T anında toplayıcının yürüttüğü parça: { seg, t } — başlamadıysa ilk parçanın başı, bittiyse son parçanın sonu */
  function shiftAt(list, T) {
    if (!list.length) return null;
    for (var i = 0; i < list.length; i++) if (T < list[i].t0 + list[i].tl.totalSec) return { seg: list[i], t: Math.max(0, T - list[i].t0), idle: false };
    var last = list[list.length - 1]; return { seg: last, t: last.tl.totalSec, idle: true };
  }

  /**
   * Tur zaman çizelgesinde t anı → 3B karesi.
   * vol: tourVolume sonucu; prevRy: yön değişmediğinde korunacak son açı; stops: tourStops sonucu; elev: elevations sonucu.
   * Dönüş: { x, z, y, ry, yuru, dolu (0..1), hacimL, durak: [başlık, metin] | null, bak (durakta raf yönü), el (uzanma yüksekliği, m),
   *          kat (kat sırası), ilerleme (durak içinde 0..1), done, kind }
   */
  function tourFrame(plan, tl, t, vol, prevRy, stops, elev) {
    var PK = WDL.picking, p = PK.timelineAt(tl, t), q = PK.timelineAt(tl, Math.min(tl.totalSec, t + 0.6)), c = toScene(plan, p);
    var dx = q.x - p.x, dy = q.y - p.y, ry = Math.hypot(dx, dy) > 1e-4 ? Math.atan2(-dy, dx) : (prevRy || 0);
    var got = 0; for (var i = 0; i < p.done && i < vol.perStop.length; i++) got += vol.perStop[i];
    var base = vol.capL || vol.totalL, durak = null, bak = null, el = null, kat = null, prog = null, y = 0;
    if (elev) { var pi = 1; while (pi < tl.cum.length - 1 && tl.cum[pi] < p.distance) pi++; var pf = (tl.points[pi] || tl.points[0] || {}).f; y = (pf && elev[pf]) || 0; }
    if (p.kind === 'stop' && tl.stops[p.stop]) {
      var st = tl.stops[p.stop], ad = stops && stops[p.stop], ev = tl.events.filter(function (e) { return e.kind === 'stop' && e.stop === p.stop; })[0];
      durak = [(p.stop + 1) + '/' + tl.stops.length + '  ' + (ad ? ad.code : __('ÜRÜN AL')), st.skus.length > 1 ? __('{0} SKU · {1} adet', [st.skus.length, st.units]) : __('{0} · {1} adet', [st.skus[0], st.units])];
      prog = ev && ev.t1 > ev.t0 ? Math.max(0, Math.min(1, (t - ev.t0) / (ev.t1 - ev.t0))) : 0;
      if (ad) { bak = r3(Math.atan2(-(ad.y - p.y), ad.x - p.x)); el = r2(ad.heightM); kat = ad.level; }
    }
    return { x: r2(c.x), z: r2(c.z), y: r2(y), ry: r3(ry), yuru: p.kind === 'walk' && t < tl.totalSec, dolu: base > 0 ? Math.min(1, got / base) : 0, hacimL: got, durak: durak,
      bak: bak, el: el, kat: kat, ilerleme: prog, done: p.done, kind: p.kind };
  }

  WDL.scene3d = { CFG: CFG, get DEFAULT_CARTON_L() { return defaultCartonL(); }, get LABEL_LIMIT() { return CFG.labelLimit; }, desi: desi, toScene: toScene,
    cartonDims: cartonDims, cartonsFor: cartonsFor, shortCode: shortCode, build: build, tourVolume: tourVolume, tourFrame: tourFrame,
    tourStops: tourStops, elevations: elevations, shiftPlan: shiftPlan, shiftAt: shiftAt, OCC_COLOR: OCC_COLOR };
})(globalThis.WDL = globalThis.WDL || {});
