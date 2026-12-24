/*
 * WDL — Operasyon konsepti karşılaştırması (R23)
 *
 * Soru: "Bu depoya klasik toplama mı, sorter mı, AS/RS (ürün insana) mı, yoksa karma bir yapı mı?"
 * Plan çizilmeden, talep profilinden çalışır. Aynı talep, aynı rastgele günler ve aynı servis hedefiyle
 * her konseptin kadrosu, makinesi, alanı, yatırımı ve nakit akışı bulunur.
 *
 *  R23.1 Talep: SKU sıklığı sıra^-eğim (Pareto). A sınıfı = en sık SKU'ların skuShareA payı. Kanallar: mağaza, e-ticaret.
 *  R23.2 Rota: her kanal × sınıf bir yönteme atanır: cart (arabaya siparişe göre), putwall (dalga + elle ayrıştırma),
 *        sorter (dalga + sorter), gtp (ürün insana: kutu AS/RS ya da shuttle + istasyon).
 *  R23.3 Dalga toplamada durak = dalgada geçen FARKLI SKU sayısı: Σ 1 − (1 − p)^W. Sorterın kazancı buradan gelir.
 *  R23.4 Yürüme: S-şekli beklenen mesafesi (ziyaret edilen koridor × koridor boyu + ana koridorda gidiş-dönüş).
 *  R23.5 GTP istasyonunda bir kutu gelişi birden çok satırı karşılayabilir (aynı R23.3 formülü, istasyon penceresiyle).
 *  R23.6 Gün simülasyonu: 15 dk adımlı kuyruk ağı; iş sırası R23.11; hacim günden güne oynar; makine arızalanır.
 *        Kadro, günlerin en az serviceTarget payında iki kanal da kesim saatine yetişene kadar artırılır, sonra kırpılır.
 *        Bu bir AKIŞ simülasyonudur: tek tek kutu ve kişi izlenmez (o düzey için olay bazlı motor gerekir).
 *  R23.7 Makine tepe gününe göre boyutlanır, işçilik ortalama güne göre ödenir; tepe günlerinde geçici kadro eklenir.
 *  R23.8 A ve B/C farklı sistemden çıkıyorsa karışık e-ticaret siparişi birleştirme ister (ek iş).
 *  R23.10 Dalgada bir SKU'dan koli dolusu istenirse tam koli alınır (adet adet değil); sorterın ikinci kazancı budur.
 *  R23.9 Değerleme: taban klasik toplama; NPV, IRR, geri ödeme finance.investment ile.
 *  R23.13 Sorter boyutu: bir partide en çok ESZAMANLI_MAGAZA mağaza dağıtılır, her birine bir şut; e-ticaret de sorterdan geçerse
 *        ek sipariş grubu şutları eklenir. Hat boyu, konveyör ve alan şut sayısından bulunur; fiyat ve hız src/ortak/sorter-varsayim.js'ten.
 *        Bu bir ön elemedir; besleme, kat ve yerleşim ayrıntısı Sorter Studio'dadır.
 *  R23.12 Talebi sipariş setinden çıkarma: SKU sayısı, gün başına satır ve sipariş, satır başına adet, mağaza sayısı ve
 *        tepe katsayısı (en yoğun gün ÷ ortalama gün) doğrudan sayılır; ABC eğimi, en sık %20 SKU'nun satır payını veren
 *        eğimdir (ikiye bölme). Kanal sütunu yoksa bütün siparişler seçilen kanala yazılır.
 * Bütün sayılar ÖRNEK varsayılandır; karar için kullanıcının kendi verisi ve tedarikçi teklifi girilmelidir.
 */
(function (WDL) {
  'use strict';
  // Sorter fiyatı, hızı ve hat boyu Sorter Studio ile ortak dosyadan (WDL-03); sayfada bundan önce yüklenir, Node'da burada
  var SV = globalThis.SorterVarsayim || require('../ortak/sorter-varsayim.js');

  var DEFAULTS = {
    demand: { skus: 8000, skew: 0.95, skuShareA: 0.2, storeLines: 36000, storeUnits: 2.5, storesPerDay: 100, ecomOrders: 12000, ecomLines: 2, ecomUnits: 1.15, peakFactor: 1.6, dayCv: 0.1 },
    day: { open: 6, close: 22, ecomCutoff: 16, ecomDue: 20, stepMin: 15, serviceTarget: 0.95, onTime: 0.98, utilization: 0.85, days: 40, seed: 7, workDays: 300, peakDays: 40, rule: 'best' },
    // Toplama süreleri timeModel varsayılanlarıyla aynıdır (R10.1–R10.2)
    manual: { speedMps: 1, perTourSec: 60, perStopSec: 8, perLineSec: 10, perUnitSec: 2, perCaseSec: 6, cartLines: 40, cartUnits: 200, facesPerSkuA: 3, facesPerSkuBC: 1.25, facesPerAisle: 540, aisleM: 31, aisleModuleM: 5.4, wavesStore: 2, wavesEcom: 8, waveLagMin: 60, replenCartonsH: 50 },
    sort: { wallUnitsH: 220, inductUnitsH: 900, chuteUnitsH: 1500, finishUnitsH: 400, lineUnitsH: SV.HAT_ADET_SAAT, storesAtOnce: SV.ESZAMANLI_MAGAZA, mtbfH: 2, mttrMin: 6 },
    gtp: { exchangeSec: 6, perLineSec: 3, perUnitSec: 1.2, windowStore: 600, windowEcom: 100, aisleTotesH: 500, totesPerSku: 3, decantCartonsH: 70, mtbfH: 12, mttrMin: 30 },
    pack: { ecomOrdersH: 70, cartonsH: 60, unitsPerCarton: 40 },
    // Para birimi kullanıcınındır; örnek değerler avro
    money: { laborYear: 19000, tempFactor: 1.3, areaYear: 60, maintenance: (SV.FIYAT.servis + SV.FIYAT.yedekParca + SV.FIYAT.asinma) / 100, licence: SV.FIYAT.lisansYil, errorCost: 5, errCart: 3, errWall: 2.5, errSorter: 1, errGtp: 0.7, rate: 0.12, horizon: 10, growth: 0.05,
      faceCost: 40, wallCost: 150000, sorterFixed: SV.FIYAT.sabit.CB, sorterMetre: SV.FIYAT.hatM.CB, chuteCost: SV.FIYAT.gozFiyat.CB, extraChutes: 50, conveyorMetre: SV.FIYAT.konvM, gtpAisle: 700000, gtpTote: 45, gtpStation: 150000, gtpFixed: 500000, install: SV.FIYAT.montaj / 100,
      wallArea: 400, toteArea: 0.06, stationArea: 30 }
  };

  /** Konsept = kanal × sınıf → yöntem */
  var CONCEPTS = [
    { id: 'classic', label: __('Klasik: arabayla siparişe göre toplama'), store: ['cart', 'cart'], ecom: ['cart', 'cart'] },
    { id: 'wall', label: __('Dalga toplama + elle ayrıştırma duvarı'), store: ['putwall', 'putwall'], ecom: ['putwall', 'putwall'] },
    { id: 'sorterStore', label: __('Mağaza sorterdan, e-ticaret arabayla'), store: ['sorter', 'sorter'], ecom: ['cart', 'cart'] },
    { id: 'sorterAll', label: __('Dalga toplama + sorter (iki kanal)'), store: ['sorter', 'sorter'], ecom: ['sorter', 'sorter'] },
    { id: 'gtpAll', label: __('Kutu AS/RS + ürün insana (bütün SKU)'), store: ['gtp', 'gtp'], ecom: ['gtp', 'gtp'] },
    { id: 'gtpEcom', label: __('Karma, kanala göre: mağaza sorter, e-ticaret AS/RS'), store: ['sorter', 'sorter'], ecom: ['gtp', 'gtp'] },
    { id: 'hybridAbc', label: __('Karma, hıza göre: A sorter, B/C AS/RS'), store: ['sorter', 'gtp'], ecom: ['sorter', 'gtp'] },
    { id: 'slowGtp', label: __('Karma, hafif: A arabayla, B/C AS/RS'), store: ['cart', 'gtp'], ecom: ['cart', 'gtp'] }
  ];

  function merge(p) {
    var q = {}; p = p || {};
    Object.keys(DEFAULTS).forEach(function (k) { q[k] = Object.assign({}, DEFAULTS[k], p[k] || {}); });
    return q;
  }
  function check(p) {
    var q = merge(p), e = [], d = q.demand;
    if (!(d.skus >= 1)) e.push(__('SKU sayısı en az 1 olmalı.'));
    if (!(d.storeLines >= 0) || !(d.ecomOrders >= 0) || !(d.storeLines + d.ecomOrders > 0)) e.push(__('En az bir kanalda günlük hacim girin.'));
    if (!(d.skuShareA > 0 && d.skuShareA < 1)) e.push(__('A sınıfı SKU payı 0 ile 1 arasında olmalı.'));
    if (!(q.day.close > q.day.open) || q.day.close > 24) e.push(__('Kapanış saati açılıştan sonra ve en çok 24 olmalı.'));
    return e;
  }
  function rng(seed) { var x = seed >>> 0; return function () { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; }

  /** R23.1 SKU olasılıkları (sınıf içinde normalize) ve A'nın satır payı */
  function skuMix(d) {
    var n = Math.round(d.skus), w = [], t = 0; for (var i = 1; i <= n; i++) { var v = Math.pow(i, -d.skew); w.push(v); t += v; }
    var nA = Math.min(n, Math.max(1, Math.round(n * d.skuShareA))), sA = 0; for (i = 0; i < nA; i++) sA += w[i];
    return { A: { skus: nA, share: sA / t, p: w.slice(0, nA).map(function (x) { return x / sA; }) }, BC: { skus: n - nA, share: 1 - sA / t, p: w.slice(nA).map(function (x) { return x / (t - sA || 1); }) },
      all: { skus: n, share: 1, p: w.map(function (x) { return x / t; }) } };
  }
  /** R23.3 W satırda geçen beklenen farklı SKU sayısı */
  function distinct(p, W) { if (W <= 0) return 0; var s = 0; for (var i = 0; i < p.length; i++) s += 1 - Math.pow(1 - p[i], W); return s; }

  /** R23.10 Dalgada tam koli olarak alınabilen adet payı ve koli sayısı (satır başına): SKU'nun dalga adedi koliye bölünür */
  function casesOf(p, W, u, upc) { var full = 0, cs = 0; for (var i = 0; i < p.length; i++) { var c = Math.floor(p[i] * W * u / upc); cs += c; full += c * upc; } return { share: W ? full / (W * u) : 0, perLine: W ? cs / W : 0 }; }

  /** R23.4 Elle toplama alanı ve tur mesafesi */
  function pickArea(q, skusA, skusBC) {
    var m = q.manual, faces = skusA * m.facesPerSkuA + skusBC * m.facesPerSkuBC, aisles = Math.max(1, Math.ceil(faces / m.facesPerAisle));
    return { faces: faces, aisles: aisles, widthM: aisles * m.aisleModuleM, m2: aisles * m.aisleModuleM * m.aisleM };
  }
  function tourM(area, stops, aisleM) { var a = area.aisles; return a * (1 - Math.pow(1 - 1 / a, stops)) * aisleM + area.widthM; }

  /** Bir konseptin akışları: [{channel, cls, lines, route: [{pool, h (kişi-saat/satır), load (makine birimi/satır), lag}]}] ve destek işi */
  function build(concept, q, mix) {
    var d = q.demand, m = q.manual, S = q.sort, G = q.gtp, K = q.pack, flows = [], support = 0, err = 0, picked = 0, uses = {}, faceA = 0, faceBC = 0, gA = 0, gBC = 0;
    ['store', 'ecom'].forEach(function (ch) { concept[ch].forEach(function (meth, i) { uses[meth] = 1; if (meth === 'gtp') { if (i) gBC = mix.BC.skus; else gA = mix.A.skus; } else if (i) faceBC = mix.BC.skus; else faceA = mix.A.skus; }); });
    var area = faceA + faceBC > 0 ? pickArea(q, faceA, faceBC) : null;
    ['store', 'ecom'].forEach(function (ch) {
      var L = ch === 'store' ? d.storeLines : d.ecomOrders * d.ecomLines, u = ch === 'store' ? d.storeUnits : d.ecomUnits; if (!L) return;
      ['A', 'BC'].forEach(function (cls, i) {
        var meth = concept[ch][i], lines = L * mix[cls].share, route = [], both = concept[ch][0] === concept[ch][1], pool = both ? mix.all : mix[cls];
        if (!lines) return;
        if (meth === 'cart') {
          var n = Math.max(1, Math.min(m.cartLines, m.cartUnits / u));
          route.push({ pool: 'pick', h: ((m.perTourSec + tourM(area, n, m.aisleM) / m.speedMps) / n + m.perStopSec + m.perLineSec + u * m.perUnitSec) / 3600, lag: 1 }); err += lines * q.money.errCart;
        } else if (meth === 'gtp') {
          var W = ch === 'store' ? G.windowStore : G.windowEcom, wl = both ? W : W * mix[cls].share, pres = distinct(pool.p, wl) / wl;
          route.push({ pool: 'gtp', h: (pres * G.exchangeSec + G.perLineSec + u * G.perUnitSec) / 3600, load: pres, lag: 1 }); err += lines * q.money.errGtp;
        } else {
          // sorterda dalga, partiden büyük olamaz: 120 mağaza 40'lık partilerle en az 3 dalgadır (R23.13)
          var wv = ch === 'ecom' ? m.wavesEcom : meth === 'sorter' ? Math.max(m.wavesStore, Math.ceil(d.storesPerDay / S.storesAtOnce)) : m.wavesStore;
          var w = (both ? L : lines) / wv, v = distinct(pool.p, w) / w, cs = casesOf(pool.p, w, u, K.unitsPerCarton);   // durak / satır
          var stops = Math.max(1, Math.min(m.cartLines, m.cartUnits / (u / v))), dens = Math.max(1, v * w / area.aisles);  // koridor başına durak: tur komşu koridorlarda kalır
          var walk = Math.min(tourM(area, stops, m.aisleM), Math.ceil(stops / dens) * m.aisleM + area.widthM);
          route.push({ pool: 'pick', h: (((m.perTourSec + walk / m.speedMps) / stops + m.perStopSec + m.perLineSec) * v + u * (1 - cs.share) * m.perUnitSec + cs.perLine * m.perCaseSec) / 3600, lag: Math.max(1, Math.round(m.waveLagMin / q.day.stepMin)) });
          if (meth === 'sorter') {
            route.push({ pool: 'sorter', h: u / S.inductUnitsH + u / S.chuteUnitsH, load: u, lag: 1 }); err += lines * q.money.errSorter;
            if (ch === 'ecom') route.push({ pool: 'finish', h: u / S.finishUnitsH, lag: 1 });   // e-ticarette her siparişe göz yetmez: göz = duvar grubu
          } else { route.push({ pool: 'finish', h: u / S.wallUnitsH, lag: 1 }); err += lines * q.money.errWall; }
        }
        // R23.8 karışık siparişi birleştirme
        if (ch === 'ecom' && !both) { var a = mix.A.share, mixed = 1 - Math.pow(a, d.ecomLines) - Math.pow(1 - a, d.ecomLines); if (mixed > 0) route.push({ pool: 'finish', h: mixed * u / S.finishUnitsH, lag: 1 }); }
        route.push(ch === 'ecom' ? { pool: 'pack', h: 1 / d.ecomLines / K.ecomOrdersH, lag: 0 } : { pool: 'pack', h: u / K.unitsPerCarton / K.cartonsH, lag: 0 });
        support += lines * u / K.unitsPerCarton / (meth === 'gtp' ? G.decantCartonsH : m.replenCartonsH); picked += lines;
        flows.push({ channel: ch, cls: cls, lines: lines, route: route });
      });
    });
    return { flows: flows, supportH: support, errPerDay: err / 1000, uses: uses, area: area, gtpSkus: gA + gBC, lines: picked };
  }

  /** Akışları simülasyon için düz dizilere çevirir (hız: arama ve dayanıklılık binlerce gün koşar) */
  function compile(b, q) {
    var D = q.day, dt = D.stepMin / 60, prof = WDL.opsAnalysis.PROFILES.evening.w, tot = 0, night = 0, h, pools = [], T = [], F = [];
    for (h = 0; h < 24; h++) { tot += prof[h]; if (h >= D.ecomCutoff || h < D.open) night += prof[h]; }
    b.flows.forEach(function (f, i) {
      F.push({ e: f.channel === 'ecom', lines: f.lines, first: T.length });
      f.route.forEach(function (t, k) { var p = pools.indexOf(t.pool); if (p < 0) { p = pools.length; pools.push(t.pool); } T.push({ f: i, p: p, h: t.h, load: t.load || 0, lag: t.lag || 0, last: k === f.route.length - 1, e: f.channel === 'ecom' }); });
    });
    var steps = Math.round((D.close - D.open) / dt), hours = []; for (var s = 0; s < steps; s++) hours.push(D.open + s * dt);
    return { q: q, T: T, F: F, pools: pools, steps: steps, dt: dt, hours: hours, night: night / tot, arr: hours.map(function (x) { return x < D.ecomCutoff ? prof[Math.floor(x)] / tot * dt : 0; }),
      mach: pools.map(function (p) { return p === 'sorter' ? q.sort : p === 'gtp' ? q.gtp : null; }) };
  }

  /** R23.6 Bir gün: 15 dk adımlı kuyruk ağı. staff: {havuz: kişi}, cap: {havuz: makine birimi/saat}, rule: 'level' | 'ecomFirst' */
  function simulateDay(c, staff, cap, vol, seed, rule) {
    var D = c.q.day, dt = c.dt, T = c.T, F = c.F, nT = T.length, nP = c.pools.length, r = rng(seed), s, i, k, p, t;
    var Q = new Float64Array(nT), pipe = new Float64Array(nT * (c.steps + 1)), done = new Float64Array(F.length), due = null, busy = new Float64Array(nP), down = new Float64Array(nP);
    var L = new Float64Array(nP), M = new Float64Array(nP), L0 = new Float64Array(nP), M0 = new Float64Array(nP), need = new Float64Array(nP), W = new Float64Array(nT);
    var st = c.pools.map(function (x) { return staff[x]; }), cp = c.pools.map(function (x) { return cap[x] || 0; });
    // Açılışta bekleyen: mağazanın tamamı; e-ticarette dünkü kesimden açılışa kadar gelenler
    F.forEach(function (f) { Q[f.first] = f.lines * vol * (f.e ? c.night : 1); });
    function pass(first, only, close) {   // only: 1 e-ticaret, 0 mağaza, -1 ikisi
      for (p = 0; p < nP; p++) { L0[p] = L[p]; M0[p] = M[p]; }
      for (i = 0; i < nT; i++) {
        t = T[i]; if (!(Q[i] > 1e-9) || (only >= 0 && t.e !== !!only)) continue; p = t.p;
        var part = first && need[p] > 0 ? W[i] / need[p] : 1, a = first ? Math.min(L[p], L0[p] * part) : L[p], n = Math.min(Q[i], a / t.h);
        if (t.load) n = Math.min(n, (first ? Math.min(M[p], M0[p] * part) : M[p]) / t.load);
        if (!(n > 1e-9)) continue;
        Q[i] -= n; L[p] -= n * t.h; busy[p] += n * t.h; if (t.load) M[p] -= n * t.load;
        if (t.last) done[t.f] += n; else if (t.lag) { var at = s + t.lag; if (at < c.steps) pipe[(i + 1) * (c.steps + 1) + at] += n; } else Q[i + 1] += n;
      }
    }
    function weigh(only) {
      need.fill(0);
      for (i = 0; i < nT; i++) { t = T[i]; if (only >= 0 && t.e !== !!only) { W[i] = 0; continue; } W[i] = Q[i] * t.h / Math.max(dt, (t.e ? D.ecomDue : D.close) - c.hours[s]); need[t.p] += W[i]; }
    }
    for (s = 0; s < c.steps; s++) {
      if (c.arr[s]) for (k = 0; k < F.length; k++) if (F[k].e) Q[F[k].first] += F[k].lines * vol * c.arr[s];
      for (i = 0; i < nT; i++) Q[i] += pipe[i * (c.steps + 1) + s];
      for (p = 0; p < nP; p++) {
        var m = c.mach[p], up = 1;
        if (m) { if (!(down[p] > 0) && r() < 1 - Math.exp(-dt / m.mtbfH)) down[p] = -Math.log(1 - r()) * m.mttrMin / 60; if (down[p] > 0) { var x = Math.min(dt, down[p]); up = 1 - x / dt; down[p] -= x; } }
        L[p] = st[p] * dt * D.utilization * up; M[p] = cp[p] * dt * up;
      }
      // R23.11 İş sırası: 'level' = kapasite, bekleyen iş ÷ kesime kalan süre oranında bütün akışlara dağıtılır (heijunka);
      // 'ecomFirst' = e-ticaret bitmeden mağazaya verilmez. Artan kapasite ikinci geçişte sırayla dağıtılır.
      if (rule === 'ecomFirst') { weigh(1); pass(1, 1); pass(0, 1); weigh(0); pass(1, 0); pass(0, 0); } else { weigh(-1); pass(1, -1); pass(0, -1); }
      if (due === null && c.hours[s] + dt >= D.ecomDue - 1e-9) due = done.slice();
    }
    var on = {}; due = due || done;
    [['store', false], ['ecom', true]].forEach(function (z) { var got = 0, want = 0; F.forEach(function (f, x) { if (f.e === z[1]) { got += z[1] ? due[x] : done[x]; want += f.lines * vol; } }); on[z[0]] = want ? got / want : 1; });
    return { onTime: on, ok: on.store >= D.onTime && on.ecom >= D.onTime, busy: busy };
  }

  /** Aynı rastgele günler her konseptte ve her kadro denemesinde kullanılır (ortak rastgelelik). Hedef tutmayacağı kesinleşince durur. */
  function service(c, staff, cap, level, rule) {
    var D = c.q.day, ok = 0, bad = 0, r = rng(D.seed * 7919 + 1), cv = c.q.demand.dayCv;
    for (var d = 0; d < D.days; d++) {
      var z = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), v = level * Math.exp(cv * z - cv * cv / 2);
      if (simulateDay(c, staff, cap, v, D.seed * 1000 + d, rule).ok) ok++; else if (++bad > D.days * (1 - D.serviceTarget) + 1e-9) return 0;
    }
    return ok / D.days;
  }

  /**
   * Servis hedefini tutan küçük kadro: önce bütün havuzlar aynı katsayıyla büyütülür (ikiye bölme), sonra her havuz ayrı kırpılır.
   * grow: tepe gününde makine modülü eklenebilir (bir modül gereken kadro katsayısını belirgin düşürüyorsa sınır makinedir).
   */
  function staffFor(b, q, cap, level, rule, grow) {
    var c = compile(b, q), D = q.day, H = {}, hrs = (D.close - D.open) * D.utilization;
    b.flows.forEach(function (f) { f.route.forEach(function (t) { H[t.pool] = (H[t.pool] || 0) + f.lines * t.h * level; }); });
    var pools = Object.keys(H);
    function at(f) { var o = {}; pools.forEach(function (p) { o[p] = Math.max(1, Math.ceil(H[p] / hrs * f)); }); return o; }
    function good(o, cp) { return service(c, o, cp, level, rule) >= D.serviceTarget; }
    function factor(cp) { var lo = 1, hi = 1; if (good(at(1), cp)) return 1; do { lo = hi; hi *= 1.4; if (hi > 6) return Infinity; } while (!good(at(hi), cp)); while (hi - lo > 0.03) { var m = (lo + hi) / 2; if (good(at(m), cp)) hi = m; else lo = m; } return hi; }
    var f = factor(cap), guard = 0;
    while (grow && f > 1.15 && guard++ < 12) {
      var bp = null, bf = f; Object.keys(cap).forEach(function (p) { var o = Object.assign({}, cap); o[p] += grow[p]; var x = factor(o); if (x < bf) { bf = x; bp = p; } });
      if (!bp || (isFinite(f) && bf > f * 0.85)) break; cap[bp] += grow[bp]; f = bf;
    }
    if (!isFinite(f)) return { staff: at(3), service: 0, ok: false };
    var staff = at(f);
    [0, 1].forEach(function () { pools.sort(function (x, y) { return staff[y] - staff[x]; }).forEach(function (p) {
      for (var cut = Math.max(1, Math.round(staff[p] * 0.1)); cut >= 1; cut = cut > 1 ? Math.floor(cut / 2) : 0) while (staff[p] - cut >= 1) { var o = Object.assign({}, staff); o[p] -= cut; if (!good(o, cap)) break; staff = o; }
    }); });
    return { staff: staff, service: service(c, staff, cap, level, rule), ok: true };
  }

  /** Tek konsept: boyutlandırma + kadro + maliyet */
  function evaluate(concept, params, mix) {
    var q = merge(params), $ = q.money, D = q.day; mix = mix || skuMix(q.demand);
    var b = build(concept, q, mix), load = { sorter: 0, gtp: 0 }, cap = {}, mod = {}, window = D.close - D.open - 3;
    b.flows.forEach(function (f) { f.route.forEach(function (t) { if (t.load) load[t.pool] += f.lines * t.load; }); });
    // R23.7 makine tepe gününe göre; pay: gün içi dalgalanma ve arıza
    if (load.sorter) { mod.sorterLines = Math.max(1, Math.ceil(load.sorter * q.demand.peakFactor * 1.15 / window / q.sort.lineUnitsH)); cap.sorter = mod.sorterLines * q.sort.lineUnitsH; }
    if (load.gtp) { mod.gtpAisles = Math.max(2, Math.ceil(load.gtp * q.demand.peakFactor * 1.15 / window / q.gtp.aisleTotesH)); cap.gtp = mod.gtpAisles * q.gtp.aisleTotesH; }
    var hrs = (D.close - D.open) * D.utilization, best = null;
    // R23.11: kural 'best' ise ikisi de denenir, tepe ve ortalama kadro toplamı küçük olan alınır
    (D.rule === 'best' ? ['level', 'ecomFirst'] : [D.rule]).forEach(function (rule) {
      var cp = Object.assign({}, cap), pk = staffFor(b, q, cp, q.demand.peakFactor, rule, { sorter: q.sort.lineUnitsH, gtp: q.gtp.aisleTotesH }), av = staffFor(b, q, cp, 1, rule), sum = 0;
      Object.keys(pk.staff).forEach(function (p) { sum += pk.staff[p] + av.staff[p]; }); if (!pk.ok || !av.ok) sum += 1e6;
      if (cp.sorter) sum += cp.sorter / q.sort.lineUnitsH * 10; if (cp.gtp) sum += cp.gtp / q.gtp.aisleTotesH * 10;   // makine de bedava değil
      if (!best || sum < best.sum) best = { sum: sum, rule: rule, peak: pk, avg: av, cap: cp };
    });
    cap = best.cap; var peak = best.peak, avg = best.avg;
    if (cap.sorter) mod.sorterLines = Math.round(cap.sorter / q.sort.lineUnitsH);
    if (cap.gtp) mod.gtpAisles = Math.round(cap.gtp / q.gtp.aisleTotesH);
    if (peak.staff.gtp) mod.gtpStations = peak.staff.gtp;
    function heads(x, level) { return Object.keys(x.staff).reduce(function (s, p) { return s + x.staff[p]; }, 0) + Math.ceil(b.supportH * level / hrs); }
    var posAvg = heads(avg, 1), posPeak = heads(peak, q.demand.peakFactor), shifts = (D.close - D.open) / 8, totes = b.gtpSkus * q.gtp.totesPerSku;
    // R23.13 hat başına şut: partideki mağazalar + (e-ticaret de sorterdaysa) sipariş grupları
    if (mod.sorterLines) { mod.sorterChutes = (concept.store.indexOf('sorter') >= 0 && q.demand.storeLines > 0 ? Math.min(q.demand.storesPerDay, q.sort.storesAtOnce) : 0) + (concept.ecom.indexOf('sorter') >= 0 && q.demand.ecomOrders > 0 ? $.extraChutes : 0); mod.sorterM = SV.hatBoyuM(mod.sorterChutes); }
    var area = (b.area ? b.area.m2 : 0) + (b.uses.putwall ? $.wallArea : 0) + (mod.sorterLines ? mod.sorterLines * SV.alanM2(mod.sorterChutes) : 0) + (load.gtp ? totes * $.toteArea + mod.gtpStations * $.stationArea : 0);
    var eq = { shelf: (b.area ? b.area.faces : 0) * $.faceCost, wall: b.uses.putwall ? $.wallCost : 0,
      sorter: load.sorter ? SV.yatirim(mod.sorterLines, mod.sorterChutes, { sabit: $.sorterFixed, hatM: $.sorterMetre, gozFiyat: $.chuteCost, konvM: $.conveyorMetre }) : 0,
      gtp: load.gtp ? $.gtpFixed + mod.gtpAisles * $.gtpAisle + totes * $.gtpTote + mod.gtpStations * $.gtpStation : 0 };
    var auto = eq.sorter + eq.gtp, capex = eq.shelf + eq.wall + auto * (1 + $.install);
    var opex = { labor: posAvg * shifts * $.laborYear, temp: Math.max(0, posPeak - posAvg) * shifts * $.laborYear / D.workDays * D.peakDays * $.tempFactor, area: area * $.areaYear,
      maintenance: auto * $.maintenance + (eq.sorter ? $.licence : 0) + (eq.gtp ? $.licence : 0), errors: b.errPerDay * D.workDays * $.errorCost };
    var opexT = Object.keys(opex).reduce(function (s, k) { return s + opex[k]; }, 0), lines = b.lines;
    return { id: concept.id, label: concept.label, positions: posAvg, positionsPeak: posPeak, people: Math.ceil(posAvg * shifts), peoplePeak: Math.ceil(posPeak * shifts), rule: best.rule, staff: avg.staff, staffPeak: peak.staff,
      service: avg.service, servicePeak: peak.service, feasible: avg.ok && peak.ok, modules: mod, capacity: cap, areaM2: area, capex: capex, capexParts: eq, opex: opex, opexTotal: opexT,
      linesPerPersonHour: lines / (posAvg * hrs / D.utilization), costPerLine: opexT / (lines * D.workDays), flows: b.flows, uses: b.uses };
  }

  /** Bütün konseptler; taban klasik toplama. rows NPV'ye göre sıralı değildir, best en yüksek NPV'li uygun konsepttir. */
  function compare(params, ids) {
    var e = check(params); if (e.length) throw new Error(e.join(' '));
    var q = merge(params), mix = skuMix(q.demand), $ = q.money, list = CONCEPTS.filter(function (c) { return !ids || c.id === 'classic' || ids.indexOf(c.id) >= 0; });
    var rows = list.map(function (c) { return evaluate(c, q, mix); }), base = rows[0];
    rows.forEach(function (r) {
      var inv = WDL.finance.investment({ items: [{ name: r.label, amount: r.capex - base.capex }], annualSaving: base.opexTotal - r.opexTotal, rate: $.rate, horizon: $.horizon, growth: $.growth });
      r.extraCapex = r.capex - base.capex; r.saving = base.opexTotal - r.opexTotal; r.npv = r === base ? 0 : inv.npv; r.irr = r === base ? null : inv.irr; r.payback = r === base ? null : inv.payback;
    });
    var best = rows.filter(function (r) { return r.feasible; }).sort(function (a, b) { return b.npv - a.npv; })[0] || null;
    return { rows: rows, best: best && best.id, mix: { A: mix.A.share, BC: mix.BC.share }, params: q };
  }

  /** Karar haritası: hacim çarpanı × kişi başı yıllık maliyet → kazanan konsept */
  function decisionMap(params, volumes, labors, ids) {
    var q = merge(params);
    return volumes.map(function (v) { return labors.map(function (l) {
      var r = compare(Object.assign({}, params, { demand: Object.assign({}, q.demand, { storeLines: q.demand.storeLines * v, ecomOrders: q.demand.ecomOrders * v, storesPerDay: q.demand.storesPerDay * Math.min(1, Math.max(0.4, v)) }), money: Object.assign({}, q.money, { laborYear: l }) }), ids);
      var b = r.rows.filter(function (x) { return x.id === r.best; })[0]; return { volume: v, labor: l, best: r.best, npv: b ? b.npv : null, payback: b ? b.payback : null };
    }); });
  }

  /** Dayanıklılık: yatırım, ücret, hacim ve makine/kişi hızları birlikte belirsizken hangi konsept kaç kez kazanıyor */
  function robustness(params, n, ids, seed) {
    var q = merge(params), r = rng(seed || 17), win = {}, npvs = {};
    function u(a) { return 1 - a + 2 * a * r(); }
    for (var i = 0; i < n; i++) {
      var v = u(0.3), sC = u(0.3), gC = u(0.3), w = u(0.25), gR = u(0.2), sR = u(0.2), mR = u(0.15), M = q.money;
      var res = compare({ demand: Object.assign({}, q.demand, { storeLines: q.demand.storeLines * v, ecomOrders: q.demand.ecomOrders * v * u(0.3), skew: q.demand.skew * u(0.2), peakFactor: 1 + (q.demand.peakFactor - 1) * u(0.4) }), day: q.day, pack: q.pack,
        manual: Object.assign({}, q.manual, { perLineSec: q.manual.perLineSec / mR, perStopSec: q.manual.perStopSec / mR, speedMps: q.manual.speedMps * mR }),
        sort: Object.assign({}, q.sort, { inductUnitsH: q.sort.inductUnitsH * sR }), gtp: Object.assign({}, q.gtp, { exchangeSec: q.gtp.exchangeSec / gR, perLineSec: q.gtp.perLineSec / gR, aisleTotesH: q.gtp.aisleTotesH * gR }),
        money: Object.assign({}, M, { laborYear: M.laborYear * w, growth: M.growth * u(0.8), sorterFixed: M.sorterFixed * sC, sorterMetre: M.sorterMetre * sC, chuteCost: M.chuteCost * sC, conveyorMetre: M.conveyorMetre * sC, gtpFixed: M.gtpFixed * gC, gtpAisle: M.gtpAisle * gC, gtpTote: M.gtpTote * gC, gtpStation: M.gtpStation * gC }) }, ids);
      win[res.best] = (win[res.best] || 0) + 1; res.rows.forEach(function (x) { (npvs[x.id] = npvs[x.id] || []).push(x.npv); });
    }
    return { n: n, rows: Object.keys(npvs).map(function (id) { var a = npvs[id].slice().sort(function (x, y) { return x - y; }); return { id: id, win: (win[id] || 0) / n, loss: a.filter(function (x) { return x < 0; }).length / n, p10: a[Math.floor(0.1 * (n - 1))], p50: a[Math.floor(0.5 * (n - 1))], p90: a[Math.floor(0.9 * (n - 1))] }; }) };
  }

  /** R23.12 lines: [{ orderId, sku, qty, date?, channel? }]; fallback: kanalı olmayan satırın kanalı ('store' | 'ecom') */
  function demandFrom(lines, fallback) {
    var sk = {}, days = {}, C = { store: { l: 0, u: 0, o: {} }, ecom: { l: 0, u: 0, o: {} } }, noCh = 0;
    lines.forEach(function (x) {
      var ch = x.channel === 'ecom' || x.channel === 'store' ? x.channel : (noCh++, fallback === 'ecom' ? 'ecom' : 'store'), c = C[ch];
      sk[x.sku] = (sk[x.sku] || 0) + 1; if (x.date) days[x.date] = (days[x.date] || 0) + 1; c.l++; c.u += Number(x.qty) || 0; c.o[x.orderId] = 1;
    });
    var freq = Object.keys(sk).map(function (s) { return sk[s]; }).sort(function (a, b) { return b - a; }), n = freq.length; if (n < 10) throw new Error(__('Talep çıkarmak için en az 10 farklı SKU gerekir.'));
    var G = Math.max(1, Object.keys(days).length), tot = lines.length, k = Math.max(1, Math.round(n * DEFAULTS.demand.skuShareA)), share = freq.slice(0, k).reduce(function (a, b) { return a + b; }, 0) / tot, lo = 0, hi = 2.5;
    for (var i = 0; i < 30; i++) { var e = (lo + hi) / 2, A = 0, B = 0; for (var j = 1; j <= n; j++) { var w = Math.pow(j, -e); B += w; if (j <= k) A += w; } if (A / B < share) lo = e; else hi = e; }
    var dv = Object.keys(days).map(function (d) { return days[d]; }), so = Object.keys(C.store.o).length, eo = Object.keys(C.ecom.o).length, r2 = function (x) { return Math.round(100 * x) / 100; };
    var out = { skus: n, skew: r2(lo), storeLines: Math.round(C.store.l / G), ecomOrders: Math.round(eo / G) };
    if (C.store.l) { out.storeUnits = r2(C.store.u / C.store.l); out.storesPerDay = Math.max(1, Math.round(so / G)); }
    if (C.ecom.l) { out.ecomLines = r2(C.ecom.l / eo); out.ecomUnits = r2(C.ecom.u / C.ecom.l); }
    if (dv.length >= 5) out.peakFactor = Math.max(1, r2(Math.max.apply(null, dv) / (tot / G)));
    return { demand: out, days: G, lines: tot, shareA: share, noChannel: noCh };
  }

  WDL.concepts = { demandFrom: demandFrom, DEFAULTS: DEFAULTS, CONCEPTS: CONCEPTS, merge: merge, check: check, skuMix: skuMix, distinct: distinct, casesOf: casesOf, pickArea: pickArea, tourM: tourM, build: build, compile: compile, simulateDay: simulateDay, service: service, staffFor: staffFor, evaluate: evaluate, compare: compare, decisionMap: decisionMap, robustness: robustness };
})(globalThis.WDL = globalThis.WDL || {});
