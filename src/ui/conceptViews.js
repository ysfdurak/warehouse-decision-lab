/*
 * WDL — Konsept Karşılaştırma sayfası (R23). Plan çizilmeden, talep profilinden çalışır; hesap src/core/concepts.js.
 * Soru: "Klasik toplama mı, sorter mı, AS/RS mi, karma mı?" Sorterın ayrıntısı (şut, besleme, kat) ayrı program olan
 * Sorter Studio'dadır; bu ekran yalnız konsept düzeyinde karar verir.
 * Uzun hesaplar (harita, belirsizlik) ana iş parçacığında parça parça koşar: CSP arka plan betiğine izin vermez.
 */
(function (WDL) {
  'use strict';
  var C = WDL.concepts, U = WDL.util, D = C.DEFAULTS;
  var V = { v: {}, cur: '€', kur: 1, fallback: 'store', res: null, sel: null, map: null, rob: null, msg: '', note: '', busy: '', stop: false, loaded: false, open: false };
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function n(x, d) { return x === null || x === undefined || !isFinite(x) ? '—' : Number(x).toLocaleString('tr-TR', { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 }); }
  function M(x) { return n(x / 1e6, 1); }

  /** [anahtar, ad, en az, en çok] */
  var MAIN = [['demand.skus', __('SKU sayısı'), 10, 100000], ['demand.storeLines', __('Mağaza satırı / gün'), 0, 5e6], ['demand.storeUnits', __('Mağaza: adet / satır'), 0.01, 1000], ['demand.ecomOrders', __('E-ticaret siparişi / gün'), 0, 5e6], ['demand.ecomLines', __('E-ticaret: satır / sipariş'), 1, 100], ['demand.peakFactor', __('Tepe günü katsayısı'), 1, 5], ['money.laborYear', __('Kişi başı yıllık maliyet'), 1, 1e9]];
  var MORE = [
    [__('Talep'), [['demand.storesPerDay', __('Günde sevk edilen mağaza'), 1, 5000], ['demand.skew', __('ABC eğimi (0,95 ≈ 80/20)'), 0, 3], ['demand.ecomUnits', __('E-ticaret: adet / satır'), 0.01, 100]]],
    [__('Çalışma düzeni'), [['day.open', __('Açılış saati'), 0, 23], ['day.close', __('Kapanış saati'), 1, 24], ['day.ecomCutoff', __('E-ticaret kesim saati'), 0, 24], ['day.ecomDue', __('E-ticaret çıkış saati'), 0, 24], ['day.workDays', __('Yıllık iş günü'), 1, 366]]],
    [__('Yatırım ve finans'), [['money.sorterFixed', __('Sorter: hat başına sabit'), 0, 1e12], ['money.sorterMetre', __('Sorter: metre başına'), 0, 1e12], ['money.chuteCost', __('Sorter: şut başına'), 0, 1e12], ['money.gtpFixed', __('AS/RS: sabit'), 0, 1e12], ['money.gtpAisle', __('AS/RS: koridor başına'), 0, 1e12], ['money.gtpStation', __('AS/RS: istasyon başına'), 0, 1e12], ['money.areaYear', __('Alan: m² başına yıllık'), 0, 1e9], ['money.rate', __('İskonto oranı (0–1)'), 0, 2], ['money.growth', __('Yıllık büyüme (0–1)'), -0.5, 2], ['money.horizon', __('Değerleme süresi (yıl)'), 1, 30]]]
  ];
  var ALL = MAIN.concat(MORE.reduce(function (a, g) { return a.concat(g[1]); }, []));
  var READY = [[__('8.000 SKU, iki kanal'), {}], [__('E-ticaret ağırlıklı'), { 'demand.storeLines': 10000, 'demand.ecomOrders': 30000 }], [__('Çok mağaza, satırda az adet'), { 'demand.storeLines': 60000, 'demand.storeUnits': 1.5, 'demand.ecomOrders': 6000, 'demand.storesPerDay': 200 }], [__('Yayılmış tepe'), { 'demand.peakFactor': 1.25 }], [__('Yüksek ücret'), { 'money.laborYear': 35000 }], [__('Üç vardiya'), { 'day.open': 0, 'day.close': 24, 'day.ecomDue': 22 }]];
  /** Konsept bilgisi: akış, artılar, riskler */
  var INFO = {
    classic: [[__('Arabayla toplama'), __('Paketleme')], [__('Yatırım küçük, geri dönüşü kolay'), __('Tepe gününe geçici kadroyla uyar'), __('Yeni ürün ve kanal için yeniden kurulum gerekmez')], [__('Kadro bulma ve devir hızı en büyük kırılganlık'), __('Hata oranı en yüksek yöntem'), __('Büyüdükçe koridor sıkışır; bu hesapta sıkışma yok, sonuç iyimserdir')]],
    wall: [[__('Dalga toplama'), __('Ayrıştırma duvarı'), __('Paketleme')], [__('Az yatırımla yürümeyi keser'), __('Az satırlı e-ticaret siparişinde güçlü'), __('Sorterdan önce süreç disiplinini kurar')], [__('Satırda çok adet varsa duvar darboğaz olur'), __('Dalga gecikirse bütün siparişler bekler')]],
    sorterStore: [[__('Dalga toplama'), __('Sorter (mağaza)'), __('Arabayla toplama (e-ticaret)'), __('Paketleme')], [__('Mağaza ve e-ticaret birbirini beklemez'), __('Sorter arızası e-ticareti durdurmaz')], [__('İki ayrı süreç, iki ayrı yetkinlik'), __('Sorter günün bir bölümünde boş kalır')]],
    sorterAll: [[__('Dalga toplama'), __('Sorter'), __('Sipariş duvarı'), __('Paketleme')], [__('Çok mağaza ve satırda az adet varsa en iyi sonucu verir'), __('Tam koli toplama payı yükselir')], [__('Tek hat durursa iki kanal birden durur'), __('Sortere uymayan ürün payı ayrı süreç ister'), __('Mağaza sayısı artınca şut sayısı sınırlar')]],
    gtpAll: [[__('Kutuya aktarma'), __('Kutu AS/RS'), __('İstasyon'), __('Paketleme')], [__('En az kadro ve alan'), __('En düşük hata'), __('Üç vardiyada ve yüksek ücrette hızla değer kazanır')], [__('En yüksek yatırım ve en uzun devreye alma'), __('Kapasite tavanı serttir: tepe günü kişiyle aşılamaz'), __('Tedarikçiye ve yazılıma bağımlılık')]],
    gtpEcom: [[__('Mağaza: dalga + sorter'), __('E-ticaret: AS/RS + istasyon'), __('Paketleme')], [__('Her kanal kendine uygun sistemde'), __('Kanallar birbirinin kesim saatini bozmaz')], [__('Aynı SKU iki yerde tutulur: stok bölünür'), __('İki otomasyon, iki bakım ekibi')]],
    hybridAbc: [[__('A: dalga + sorter'), __('B/C: AS/RS + istasyon'), __('Birleştirme'), __('Paketleme')], [__('Yavaş ürün yoğun depolanır, hızlı ürün akar')], [__('Karışık sipariş birleştirme ister'), __('İki büyük yatırım birden'), __('Ürün sınıf değiştirince sistemler arası taşıma doğar')]],
    slowGtp: [[__('A: arabayla'), __('B/C: küçük AS/RS + istasyon'), __('Birleştirme'), __('Paketleme')], [__('AS/RS yatırımının küçük bir bölümüyle başlar'), __('Aşamalı otomasyonun ilk adımı olabilir')], [__('Karışık sipariş birleştirme ister'), __('Sınıf geçişleri düzenli izlenmeli')]]
  };
  var SHORT = { classic: __('Klasik'), wall: __('Duvar'), sorterStore: __('Sorter, mağaza'), sorterAll: __('Sorter'), gtpAll: 'AS/RS', gtpEcom: __('Karma, kanal'), hybridAbc: __('Karma, hız'), slowGtp: __('Karma, hafif') };
  var POOL = { pick: __('Elle toplama'), pack: __('Paketleme'), finish: __('Ayrıştırma / birleştirme'), sorter: __('Sorter besleme ve şut'), gtp: __('AS/RS istasyonu') };

  /** Örnek tutarlar avrodur; başka para biriminde girilmeyen bütün tutarlar (ekranda görünmeyenler de) kurla çevrilir */
  var AMOUNT = ['laborYear', 'areaYear', 'licence', 'errorCost', 'faceCost', 'wallCost', 'sorterFixed', 'sorterMetre', 'chuteCost', 'conveyorMetre', 'gtpAisle', 'gtpTote', 'gtpStation', 'gtpFixed'];
  function def(k) { var p = k.split('.'), v = D[p[0]][p[1]]; return p[0] === 'money' && AMOUNT.indexOf(p[1]) >= 0 ? U.round(v * V.kur, 2) : v; }
  function val(k) { return k in V.v ? V.v[k] : def(k); }
  function changed(list) { return list.filter(function (f) { return f[0] in V.v && V.v[f[0]] !== def(f[0]); }).length; }
  function save() { return WDL.db.setSetting('konsept', { v: V.v, cur: V.cur, kur: V.kur, fallback: V.fallback }).catch(function (e) { console.error(e); }); }

  // ---------------- form ----------------
  function field(f) { var id = 'cp_' + f[0].replace('.', '_'); return '<div class="field"><label for="' + id + '">' + f[1] + (/^money\.(?!rate|growth|horizon)/.test(f[0]) ? ' (' + esc(V.cur) + ')' : '') + '</label><input type="number" step="any" id="' + id + '" data-cp="' + f[0] + '" value="' + esc(val(f[0])) + '"></div>'; }
  var GRID = '<div class="form" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr))">';

  function render(el) {
    if (!V.loaded) { WDL.db.getSetting('konsept').then(function (r) { if (r) { V.v = r.v || {}; V.cur = r.cur || '€'; V.kur = r.kur > 0 ? r.kur : 1; V.fallback = r.fallback || 'store'; } }).catch(function () { /* saklı değer yok */ }).then(function () { V.loaded = true; if (WDL.ui.activeView === 'concepts') render(el); }); return; }
    if (!WDL.store.plan || !WDL.simViews) return draw(el);
    WDL.simViews.ensure().then(function () { if (WDL.ui.activeView === 'concepts') draw(el); });
  }
  function draw(el) {
    var S = WDL.simViews && WDL.simViews.state, has = WDL.store.plan && S && S.orderSet, more = MORE.reduce(function (a, g) { return a.concat(g[1]); }, []), ch = changed(more);
    var h = '<div class="page"><h1>' + __('Konsept Karşılaştırma') + '</h1><p class="lead">' + __('Klasik toplama mı, sorter mı, AS/RS mi, karma mı? Sekiz yapı aynı talep, aynı günler ve aynı servis hedefiyle hesaplanır. Plan çizmek gerekmez.') + '</p><div class="card">'
      + '<div class="btnrow" style="margin-top:0">' + READY.map(function (r, i) { return '<button type="button" class="btn" data-cb="ready" data-i="' + i + '">' + r[0] + '</button>'; }).join('') + '</div>'
      + '<div style="margin-top:12px">' + GRID + MAIN.map(field).join('') + '<div class="field"><label for="cp_cur">' + __('Para birimi') + '</label><input type="text" id="cp_cur" data-cpt="cur" maxlength="6" value="' + esc(V.cur) + '"></div>' + (V.cur !== '€' ? '<div class="field"><label for="cp_kur">' + __('1 € kaç {0}?', [esc(V.cur)]) + '</label><input type="number" step="any" id="cp_kur" data-cpk="1" value="' + esc(V.kur) + '"></div>' : '') + '</div></div>'
      + '<details class="card fold" data-cp-more="1" style="margin-top:12px"' + (V.open || ch ? ' open' : '') + '><summary><b>' + __('Çalışma düzeni, yatırım ve finans') + '</b> <span class="hint">' + (ch ? __('{0} tanesi varsayılandan farklı', [ch]) : __('{0} değer, hepsi varsayılan', [more.length])) + '</span></summary>' + MORE.map(function (g) { return '<p style="margin:10px 0 4px"><b>' + g[0] + '</b></p>' + GRID + g[1].map(field).join('') + '</div>'; }).join('') + '<p class="hint">' + __('Örnek tutarlar avrodur. Başka para birimi yazınca kur sorulur; elle girmediğiniz bütün tutarlar o kurla çevrilir. İskonto oranını da o para birimine göre girin (TL için ör. 0,30).') + '</p></details>'
      + (has ? '<div class="btnrow"><button type="button" class="btn" data-cb="orders">' + __('Yüklü sipariş setinden doldur ({0})', [esc(S.orderSet.name)]) + '</button><label class="check" for="cp_fb">' + __('kanalı yazmayan sipariş:') + ' <select id="cp_fb" data-cpt="fallback"><option value="store"' + (V.fallback === 'store' ? ' selected' : '') + '>' + __('mağaza') + '</option><option value="ecom"' + (V.fallback === 'ecom' ? ' selected' : '') + '>' + __('e-ticaret') + '</option></select></label></div>' : '<p class="hint">' + __('Kendi siparişinizle doldurmak için Toplama Simülasyonu ekranında bir sipariş seti yükleyin (isteğe bağlı kanal sütunu: magaza / eticaret).') + '</p>')
      + (V.note ? '<div class="info" data-cp-note="1" style="margin-top:8px">' + V.note + '</div>' : '')
      + '<div class="btnrow"><button type="button" class="btn primary" data-cb="run"' + (V.busy ? ' disabled' : '') + '>' + __('Karşılaştır') + '</button><button type="button" class="btn" data-cb="reset">' + __('Örnek değerlere dön') + '</button></div></div>';
    if (V.busy) h += '<div class="info" role="status" id="cpBusy" style="margin-top:12px">' + esc(V.busy) + '</div>';
    if (V.res) h += result();
    var t = V.msg; V.msg = ''; if (t) WDL.ui.notice(t);
    el.innerHTML = h + (t ? '<div class="info" style="margin-top:8px">' + esc(t) + '</div>' : '') + '</div>';
    if (!V.res && !V.busy && !V.tried) { V.tried = true; setTimeout(run, 0); }
  }

  // ---------------- sonuç ----------------
  var ON = __('Sorter için bu ekran ön elemedir: şut sayısı ve hat boyu mağaza sayısından bulunur. Ayrıntı (besleme, kat, yerleşim, karar raporu) Sorter Studio\'dadır; iki araç aynı fiyat ve hız varsayımını kullanır.');
  function ranked() { return V.res.rows.slice().sort(function (a, b) { return (b.feasible ? 1 : 0) - (a.feasible ? 1 : 0) || b.npv - a.npv; }); }
  function by(id) { return V.res.rows.filter(function (r) { return r.id === id; })[0]; }
  function verdict() {
    var R = V.res, b = R.best && by(R.best), y = R.params.money.horizon, second = ranked().filter(function (r) { return r.id !== R.best && r.feasible; })[0];
    if (!b) return [__('Hiçbir yapı servis hedefini tutmuyor.'), __('Kesim saatini, çalışma süresini ya da tepe katsayısını gözden geçirin.')];
    if (b.id === 'classic') return [__('Bu hacimde klasik toplama en iyi değer.'), second ? __('{0} yılda hiçbir yatırım kendini iskontolu olarak geri getirmiyor. En yakın aday "{1}", {2} milyon {3} geride.', [y, esc(second.label), M(-second.npv), esc(V.cur)]) : ''];
    return [__('"{0}" öne çıkıyor.', [esc(b.label)]), __('Klasik toplamaya göre {0} yılda {1} milyon {2} değer; geri ödeme {3}.', [y, M(b.npv), esc(V.cur), b.payback !== null && b.payback !== undefined ? __('{0} yıl', [n(b.payback, 1)]) : __('{0} yıldan uzun', [y])]) + (second ? ' ' + __('İkinci "{0}", {1} milyon {2} geride.', [esc(second.label), M(b.npv - second.npv), esc(V.cur)]) : '')];
  }
  function result() {
    var R = V.res, rs = ranked(), v = verdict(), lo = Math.min.apply(null, rs.map(function (r) { return r.npv; }).concat([0])), hi = Math.max.apply(null, rs.map(function (r) { return r.npv; }).concat([0])), span = (hi - lo) || 1, zero = 16 - lo / span * 68;
    var h = '<h3 style="margin-top:20px" data-result="cp" tabindex="-1">' + __('Sonuç') + '</h3>' + (V.key !== key() ? '<div class="info warn" data-stale="1" style="margin:8px 0">' + __('{0}Bu sonuç güncel değil:{1} girdi değişti. Yeniden karşılaştırın.', ['<b>', '</b>']) + '</div>' : '') + '<div class="info" data-cpv="1"><b>' + v[0] + '</b> ' + v[1] + '</div>';
    h += '<div class="card" style="margin-top:12px"><h3>' + __('{0} yıllık net bugünkü değer, klasik toplamaya göre (milyon {1})', [R.params.money.horizon, esc(V.cur)]) + '</h3>' + rs.map(function (r) {
      var w = Math.abs(r.npv) / span * 68, neg = r.npv < 0, sol = neg || (zero > 60 && w < 4), on = r.id === V.sel;   // sol: yazı çubuğun soluna, dar ekranda sağdan taşmasın
      return '<button type="button" class="cp-row" data-cb="sel" data-id="' + r.id + '" aria-pressed="' + on + '"><span>' + esc(r.label) + '</span><span class="cp-bar"><i style="left:' + (neg ? zero - w : zero).toFixed(2) + '%;width:' + w.toFixed(2) + '%;background:' + (neg ? '#b42318' : '#256abf') + '"></i><u style="left:' + zero.toFixed(2) + '%"></u><em style="' + (sol ? 'right:' + (100 - zero + (neg ? w : 0)).toFixed(2) + '%;padding-right:6px' : 'left:' + (zero + w).toFixed(2) + '%;padding-left:6px') + '">' + (r.id === 'classic' ? __('taban') : r.feasible ? M(r.npv) : __('yetişmiyor')) + '</em></span></button>'; }).join('') + '<p class="hint">' + __('Satıra dokununca ayrıntısı altta açılır.') + '</p></div>' + detail(by(V.sel) || by('classic'));
    h += '<p class="hint" data-cp-on="1">' + ON + '</p>';
    h += '<h3 style="margin-top:20px">' + __('Yan yana') + '</h3><div style="overflow:auto"><table class="simple" data-cpt-all="1"><tr><th>' + __('Yapı') + '</th><th>' + __('Kadro (ortalama / tepe)') + '</th><th>' + __('Yatırım') + '</th><th>' + __('Yıllık gider') + '</th><th>' + __('Alan') + '</th><th>' + __('Geri ödeme (iskontosuz)') + '</th></tr>' + rs.map(function (r) { return '<tr><td><b>' + esc(r.label) + '</b></td><td>' + n(r.people) + ' / ' + n(r.peoplePeak) + '</td><td>' + M(r.capex) + '</td><td>' + M(r.opexTotal) + '</td><td>' + n(r.areaM2) + ' m²</td><td>' + (r.id === 'classic' ? __('taban') : r.payback !== null && r.payback !== undefined && r.payback <= R.params.money.horizon ? __('{0} yıl', [n(r.payback, 1)]) : __('dönmüyor')) + '</td></tr>'; }).join('') + '</table></div><p class="hint">' + __('Tutarlar milyon {0}. En sık istenen %20 SKU, satırların {1} kadarı.', [esc(V.cur), U.pctText(R.mix.A)]) + '</p>';
    h += '<h3 style="margin-top:20px">' + __('Karar ne kadar sağlam?') + '</h3><div class="card"><p>' + __('Harita, hacim ve ücret değişince kazananın değişip değişmediğini gösterir. Belirsizlik denemesi yatırım, ücret, hacim, hız ve tepe değerlerini birlikte oynatır.') + '</p><div class="btnrow"><button type="button" class="btn" data-cb="map"' + (V.busy ? ' disabled' : '') + '>' + __('Karar haritasını çıkar') + '</button><button type="button" class="btn" data-cb="rob"' + (V.busy ? ' disabled' : '') + '>' + __('Belirsizliği dene (60 deneme)') + '</button>' + (V.busy ? '<button type="button" class="btn" data-cb="stop">' + __('Durdur') + '</button>' : '') + '</div>' + mapBlock() + robBlock() + '</div>';
    h += '<details class="card fold" style="margin-top:12px"><summary><b>' + __('Bu hesap neyi görmez?') + '</b></summary><ul style="margin:8px 0 0 18px"><li>' + __('Akış simülasyonudur: tek tek kutu, kişi ve konveyör izlenmez.') + '</li><li>' + __('Sorterın şut, besleme ve kat ayrıntısı ayrı program olan Sorter Studio\'da çalışılır.') + '</li><li>' + __('AS/RS koridoru sabit kapasiteyle hesaplanır; raf boyu ve asansör sayısı girmez.') + '</li><li>' + __('Rezerv depolama, mal kabul, iade, vergi ve kur etkisi yoktur.') + '</li><li>' + __('Fiyatlar örnektir, teklif değildir. Yatırım kararı için en az iki teklif ve kendi ölçtüğünüz süreler gerekir.') + '</li></ul></details>';
    return h;
  }
  function sorterLine(r) { var m = r.modules; return m.sorterLines ? '<p class="hint" data-cp-sorter="1">' + __('Sorter: {0} hat, hat başına {1} şut ve {2} m.', [n(m.sorterLines), n(m.sorterChutes), n(m.sorterM)]) + '</p>' : ''; }
  function ul(a) { return '<ul style="margin:4px 0 0 18px">' + a.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul>'; }
  function detail(r) {
    var y = INFO[r.id], O = [['labor', __('İşçilik')], ['temp', __('Tepe günü geçici kadro')], ['area', __('Alan')], ['maintenance', __('Bakım ve lisans')], ['errors', __('Hata maliyeti')]], P = Object.keys(r.staff), sum = function (o) { return P.reduce(function (a, p) { return a + o[p]; }, 0); };
    return '<div class="card" style="margin-top:12px" data-cpd="' + r.id + '"><h3>' + esc(r.label) + '</h3><p>' + y[0].join(' → ') + '</p><div class="kpi"><div><b>' + n(r.people) + '</b><span>' + __('kişi, ortalama gün') + '</span></div><div><b>' + n(r.peoplePeak) + '</b><span>' + __('kişi, tepe günü') + '</span></div><div><b>' + M(r.capex) + '</b><span>' + __('milyon {0} yatırım', [esc(V.cur)]) + '</span></div><div><b>' + n(r.linesPerPersonHour) + '</b><span>' + __('satır / kişi-saat') + '</span></div></div>' + sorterLine(r) + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:16px;margin-top:12px"><div><b>' + __('Artıları') + '</b>' + ul(y[1]) + '</div><div><b>' + __('Riskleri') + '</b>' + ul(y[2]) + '</div><div><b>' + __('Vardiya başına kadro (ortalama / tepe)') + '</b><table class="simple">' + P.map(function (p) { return '<tr><td>' + POOL[p] + '</td><td>' + r.staff[p] + ' / ' + r.staffPeak[p] + '</td></tr>'; }).join('') + '<tr><td>' + __('İkmal / kutuya aktarma') + '</td><td>' + (r.positions - sum(r.staff)) + ' / ' + (r.positionsPeak - sum(r.staffPeak)) + '</td></tr></table>' + (r.modules.sorterLines ? '<p class="hint">' + __('{0} sorter hattı', [r.modules.sorterLines]) + '</p>' : '') + (r.modules.gtpAisles ? '<p class="hint">' + __('{0} AS/RS koridoru, {1} istasyon', [r.modules.gtpAisles, r.modules.gtpStations]) + '</p>' : '') + '</div><div><b>' + __('Yıllık gider (milyon {0})', [esc(V.cur)]) + '</b><table class="simple">' + O.map(function (o) { return '<tr><td>' + o[1] + '</td><td>' + n(r.opex[o[0]] / 1e6, 2) + '</td></tr>'; }).join('') + '</table></div></div></div>';
  }
  var COL = ['#eaf1fa', '#256abf', '#d06a1b', '#067647', '#6941c6', '#b42318', '#344054', '#0e7490'];
  function mapBlock() {
    var m = V.map; if (!m) return ''; var ids = []; m.rows.forEach(function (r) { r.forEach(function (c) { var k = c.best || '-'; if (ids.indexOf(k) < 0) ids.push(k); }); }); ids.sort(function (a, b) { return (a === 'classic' ? 0 : 1) - (b === 'classic' ? 0 : 1); });
    return '<p style="margin-top:12px"><b>' + __('Kazanan yapı: hacim (satır) × kişi başı yıllık maliyet (sütun)') + '</b></p><div style="overflow:auto"><table class="simple" data-cpmap="1"><tr><th></th>' + m.labors.map(function (l) { return '<th>' + n(l) + ' ' + esc(V.cur) + '</th>'; }).join('') + '</tr>' + m.rows.map(function (r, i) { return '<tr><td><b>' + String(m.volumes[i]).replace('.', window.DIL === 'en' ? '.' : ',') + '×</b></td>' + r.map(function (c) { var k = Math.min(COL.length - 1, ids.indexOf(c.best || '-') + (ids[0] === 'classic' ? 0 : 1)); return '<td style="background:' + COL[k] + ';color:' + (k ? '#fff' : '#1d2430') + '">' + (c.best ? SHORT[c.best] + (c.best !== 'classic' ? '<br>+' + M(c.npv) : '') : __('yetişmiyor')) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>' + (m.done ? '' : '<p class="hint">' + __('Durduruldu; eksik satırlar hesaplanmadı.') + '</p>');
  }
  function robBlock() {
    var b = V.rob; if (!b) return '';
    return '<p style="margin-top:12px"><b>' + __('{0} denemenin kaçında en iyi?', [b.n]) + '</b></p><table class="simple" data-cprob="1"><tr><th>' + __('Yapı') + '</th><th>' + __('En iyi olduğu deneme') + '</th><th>' + __('Zarar ettiği deneme') + '</th></tr>' + b.rows.filter(function (r) { return r.win > 0 || r.loss < b.n; }).map(function (r) { return '<tr><td>' + esc(by(r.id).label) + '</td><td>' + r.win + ' <span aria-hidden="true" style="display:inline-block;height:8px;border-radius:2px;background:#256abf;width:' + Math.round(120 * r.win / b.n) + 'px"></span></td><td>' + (r.id === 'classic' ? '—' : r.loss) + '</td></tr>'; }).join('') + '</table>';
  }

  // ---------------- çalıştırma ----------------
  function read() {
    document.querySelectorAll('[data-cp]').forEach(function (i) { var k = i.getAttribute('data-cp'), v = i.value === '' ? NaN : Number(i.value); if (v === def(k)) delete V.v[k]; else V.v[k] = i.value === '' ? '' : v; });
    document.querySelectorAll('[data-cpt]').forEach(function (i) { V[i.getAttribute('data-cpt')] = i.value.trim() || '€'; });
    if (V.cur === '€') V.kur = 1; else { var q = document.querySelector('[data-cpk]'); if (q) V.kur = Number(q.value) || 0; }
    var m = document.querySelector('[data-cp-more]'); if (m) V.open = m.open;
  }
  function key() { return JSON.stringify([ALL.map(function (f) { return val(f[0]); }), V.cur, V.kur]); }
  function params() {
    if (!(V.kur > 0)) { V.kur = 1; throw new Error(__('Kur 0\'dan büyük olmalı.')); }
    var p = { demand: {}, day: {}, money: {} }; AMOUNT.forEach(function (a) { p.money[a] = def('money.' + a); });
    ALL.forEach(function (f) {
      var k = f[0].split('.'), v = val(f[0]);
      if (v === '' || !(v >= f[2] && v <= f[3])) { if (MAIN.indexOf(f) < 0) V.open = true; throw new Error(__('{0} {1} ile {2} arasında olmalı.', [f[1], n(f[2], f[2] % 1 ? 2 : 0), n(f[3])])); }
      p[k[0]][k[1]] = v;
    });
    var d = p.day, bad = null;
    if (d.open % 1 || d.close % 1 || d.close - d.open < 4) bad = __('Açılış ve kapanış tam saat olmalı, arası en az 4 saat.');
    else if (!(d.ecomCutoff < d.ecomDue && d.ecomDue <= d.close)) bad = __('E-ticarette kesim saati çıkıştan, çıkış kapanıştan önce olmalı.');
    else if (!(p.demand.storeLines + p.demand.ecomOrders > 0)) bad = __('En az bir kanalda günlük hacim girin.');
    if (bad) { V.open = true; throw new Error(bad); }
    return p;
  }
  function again() { if (WDL.ui.activeView === 'concepts') WDL.ui.rerenderView(); }
  function status(t) { V.busy = t; var b = document.getElementById('cpBusy'); if (b) b.textContent = t; }
  function go(sel) { setTimeout(function () { var x = document.querySelector('#view-module ' + sel); if (x) { x.focus({ preventScroll: true }); x.scrollIntoView({ block: 'start' }); } }, 40); }

  function run(focus) {
    var p; try { p = params(); } catch (e) { V.res = V.map = V.rob = null; V.msg = __('Hata: {0}', [e.message]); again(); return; }
    save(); V.busy = __('Sekiz yapı hesaplanıyor…'); again();
    setTimeout(function () {
      try { V.res = C.compare(p); V.key = key(); V.map = V.rob = null; V.sel = V.res.best || 'classic'; } catch (e) { V.res = null; V.msg = __('Hata: {0}', [e.message]); console.warn(e); }
      V.busy = ''; again(); if (focus && V.res) go('[data-result=cp]');
    }, 40);
  }
  /** Parça parça hesap: her adım arasında ekran çizilir, durdurulabilir */
  function steps(list, text, step, done) {
    var i = 0; V.stop = false; V.busy = text(0, list.length); again();
    (function next() {
      if (V.stop || i >= list.length) { V.busy = ''; done(!V.stop); again(); return; }
      setTimeout(function () { try { step(list[i]); i++; status(text(i, list.length)); } catch (e) { V.stop = true; V.msg = __('Hata: {0}', [e.message]); } next(); }, 20);
    })();
  }
  function light(p) { p.day.days = 20; return p; }

  function onClick(e) {
    var b = e.target.closest('[data-cb]'); if (!b || b.disabled) return; var k = b.getAttribute('data-cb');
    if (k === 'stop') { V.stop = true; return; }
    if (k === 'sel') { V.sel = b.getAttribute('data-id'); again(); go('[data-cpd]'); return; }
    if (V.busy) return;
    read();
    if (k === 'run') return run(true);
    if (k === 'reset') { V.v = {}; V.cur = '€'; V.kur = 1; V.note = ''; V.open = false; return run(true); }
    if (k === 'ready') { V.v = Object.assign({}, READY[+b.getAttribute('data-i')][1]); if (V.v['money.laborYear']) V.v['money.laborYear'] *= V.kur; V.note = ''; return run(true); }
    if (k === 'orders') {
      try {
        var o = WDL.simViews.api.orders(), r = C.demandFrom(o.lines, V.fallback); Object.keys(r.demand).forEach(function (x) { V.v['demand.' + x] = r.demand[x]; });
        if (!('ecomLines' in r.demand)) delete V.v['demand.ecomLines'];
        V.note = __('{0} satır, {1} gün okundu. En sık %20 SKU satırların {2} kadarı.', [n(r.lines), r.days, U.pctText(r.shareA)]) + (r.noChannel ? ' ' + __('{0} satırda kanal yok; hepsi {1} sayıldı.', [n(r.noChannel), V.fallback === 'ecom' ? __('e-ticaret') : __('mağaza')]) : '') + (r.days < 5 ? ' ' + __('Tepe katsayısı için en az 5 gün gerekir; varsayılan bırakıldı.') : '');
        return run(true);
      } catch (err) { V.msg = __('Hata: {0}', [err.message]); again(); return; }
    }
    var p; try { p = light(params()); } catch (err2) { V.msg = __('Hata: {0}', [err2.message]); again(); return; }
    if (k === 'map') {
      var vol = [0.25, 0.5, 1, 2], L = [0.6, 1, 1.4, 1.8].map(function (x) { return Math.round(p.money.laborYear * x / 100) * 100 || Math.round(p.money.laborYear * x); }), cells = [], rows = []; vol.forEach(function (v, i) { L.forEach(function (l) { cells.push([i, v, l]); }); });
      V.map = null; steps(cells, function (i, t) { return __('Karar haritası: {0} / {1} hücre', [i, t]); }, function (c) { (rows[c[0]] = rows[c[0]] || []).push(C.decisionMap(p, [c[1]], [c[2]])[0][0]); }, function (ok) { V.map = { volumes: vol, labors: L, rows: rows, done: ok }; });
    }
    if (k === 'rob') {
      var T = {}, N = 0, seeds = []; for (var i = 0; i < 20; i++) seeds.push(17 + i * 101);
      V.rob = null; steps(seeds, function (i, t) { return __('Belirsizlik: {0} / {1} deneme', [i * 3, t * 3]); }, function (s) { N += 3; C.robustness(p, 3, null, s).rows.forEach(function (r) { var t = T[r.id] = T[r.id] || { id: r.id, win: 0, loss: 0 }; t.win += Math.round(r.win * 3); t.loss += Math.round(r.loss * 3); }); }, function () { if (N) V.rob = { n: N, rows: Object.keys(T).map(function (x) { return T[x]; }).sort(function (a, b) { return b.win - a.win || a.loss - b.loss; }) }; });
    }
  }

  WDL.conceptViews = { render: render, onClick: onClick, state: V };
})(globalThis.WDL = globalThis.WDL || {});
