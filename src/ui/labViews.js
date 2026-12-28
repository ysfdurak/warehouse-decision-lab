/*
 * WDL — Analiz kartları (Öneriler 1–9 arayüzü)
 * Sonuçlar: toplu deney, hassasiyet, dönem sınaması · Toplama: ikmal, sıkışma, vardiya akışı, kalibrasyon,
 * yazdırılabilir çıktılar · Veri Yönetimi: sürüm farkı. Hesaplar src/core/analysis.js, opsAnalysis.js, toolsKit.js.
 */
(function (WDL) {
  'use strict';
  var store = WDL.store, PK = WDL.picking, TM = WDL.timeModel, AN = WDL.analysis, OP = WDL.opsAnalysis, TK = WDL.toolsKit, U = WDL.util, OR = WDL.orders, SL = WDL.slotting;
  var L = {
    exp: { strategies: ['nearest', 'nearest2opt', 'sshape', 'flexs', 'largestgap'], bs: '1, 4, 8', bm: ['sequential', 'similar'], res: null },
    sens: null, period: { res: null }, rep: { pickLevels: 1, res: null }, cong: { pickers: null, narrow: 2.5, factor: 0.5, res: null },
    shift: { profile: 'morning', start: 8, cutoff: 16, custom: '', res: null }, calib: { rows: null, name: '', gap: 10, res: null }, rules: { a: 0, b: 1, res: null }, aff: { res: null }, diff: { a: '', b: '', res: null, plans: null }
  };
  function S() { return WDL.simViews.state; }
  function api() { return WDL.simViews.api; }
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function n1(x) { return x === null || x === undefined || !isFinite(x) ? '—' : U.round(x, 1).toLocaleString('tr-TR'); }
  function pct(x) { return U.pctText(x, 0, true); }
  function n2(x) { return x === null || x === undefined || !isFinite(x) ? '—' : U.round(x, 2).toLocaleString('tr-TR'); }
  function pc(x) { return U.pctText(x); }
  /** Kart sonucunun damgası: veri, ayar, süre/maliyet değerleri ya da karşılaştırma değişince kartta "güncel değil" yazar */
  function mark(r, st) { if (r) r._st = { st: st || api().stamp(), time: JSON.stringify(S().time), cmp: S().compare ? S().compare.createdAt : null }; return r; }
  function note(r, usesCompare) {
    if (!r || !r._st) return '';
    var why = api().staleNow(r._st.st);
    if (r._st.time !== JSON.stringify(S().time)) why.push(__('süre ve maliyet değerleri değişti'));
    if (usesCompare && r._st.cmp !== (S().compare ? S().compare.createdAt : null)) why.push(__('karşılaştırma yenilendi'));
    return why.length ? '<div class="info warn" data-stale="1" style="margin:8px 0"><b>' + __('Bu sonuç güncel değil:') + '</b> ' + esc(why.join(', ')) + '. ' + __('Yeniden çalıştırın.') + '</div>' : '';
  }
  function stLabel(k) { return PK.STRATEGIES[k] ? PK.STRATEGIES[k].label : k; }
  /** Uzman araçları kapalı gelir: başlık hangi soruya cevap verdiğini söyler; sonucu olan ya da kullanıcının açtığı açık kalır */
  function card(key, title, hint, body, res) { return api().fold(key, title, hint, body, !!res); }
  function dl(html, name) { WDL.ui.downloadText(html, name, 'text/html'); }
  function csv(rows, name) { WDL.ui.downloadText(U.csvText(rows), name, 'text/csv'); }

  // ================= Sonuçlar =================
  function resultsCards() {
    var s = S(), h = ('<h2 style="margin-top:28px">' + __('Karar kalitesi') + '</h2>');
    // 1 Toplu deney
    var opts = api().sourceOptions();
    var e = L.exp, b = '<p class="hint">' + __('Seçili yerleşimler (yukarıdaki işaretler) × rota yöntemi × parti × partileme ızgarası, aynı sipariş setiyle çalışır. Sıralama günlük kişi-saate göre.') + '</p><div class="form" style="grid-template-columns:2fr 1fr 1fr"><div class="field"><label>' + __('Rota yöntemleri') + '</label>' + Object.keys(PK.STRATEGIES).filter(function (k) { return k !== 'best'; }).map(function (k) { return '<label class="check"><input type="checkbox" class="labSt" value="' + k + '"' + (e.strategies.indexOf(k) >= 0 ? ' checked' : '') + '> ' + esc(stLabel(k)) + '</label>'; }).join('') + '</div><div class="field"><label>' + __('Parti büyüklükleri') + '</label><input type="text" id="labBs" value="' + esc(e.bs) + '"></div><div class="field"><label>' + __('Partileme') + '</label><label class="check"><input type="checkbox" class="labBm" value="sequential"' + (e.bm.indexOf('sequential') >= 0 ? ' checked' : '') + '> ' + __('Sıralı') + '</label><label class="check"><input type="checkbox" class="labBm" value="similar"' + (e.bm.indexOf('similar') >= 0 ? ' checked' : '') + '> ' + __('Benzer') + '</label></div></div><div class="btnrow"><button class="btn primary" data-lab="exprun">' + __('Toplu deneyi çalıştır') + '</button>' + (e.res ? ('<button class="btn" data-lab="expcsv">' + __('CSV indir') + '</button>') : '') + '</div>';
    if (e.res) {
      b += note(e.res) + '<p class="hint">' + __('{0} deney · {1} sn · taban: {2} / {3} / parti {4}', [e.res.rows.length, n1(e.res.ms / 1000), esc(e.res.base.layout), esc(stLabel(e.res.base.strategy)), e.res.base.batchSize]) + '</p><table class="simple"><tr><th>#</th><th>' + __('Yerleşim') + '</th><th>' + __('Rota') + '</th><th>' + __('Parti') + '</th><th>' + __('Partileme') + '</th><th>' + __('Yürüme') + '</th><th>' + __('Sipariş başı') + '</th><th>' + __('Kişi-saat/gün') + '</th><th>' + __('Tabana göre') + '</th><th>' + __('Toplamacı/vardiya') + '</th></tr>' + e.res.rows.slice(0, 40).map(function (r) { return '<tr' + (r.rank === 1 ? ' style="background:#ecfdf3"' : '') + '><td>' + r.rank + '</td><td>' + esc(r.layout) + '</td><td>' + esc(stLabel(r.strategy)) + '</td><td>' + r.batchSize + '</td><td>' + (r.batching === 'similar' ? __('benzer') : __('sıralı')) + '</td><td>' + Math.round(r.distance).toLocaleString('tr-TR') + ' m</td><td>' + TM.fmtDuration(r.perOrderSec) + '</td><td>' + n1(r.hoursPerDay) + '</td><td style="color:' + (r.vsBase < 0 ? 'var(--ok)' : 'inherit') + '">' + pct(r.vsBase) + '</td><td>' + n1(r.needed) + '</td></tr>'; }).join('') + '</table>';
    }
    h += card('exp', __('1 · Toplu deney (yerleşim × yöntem × parti)'), __('bütün yerleşim ve yöntemleri birden dener'), b, e.res);
    // 2 Hassasiyet
    b = '<p class="hint">' + __('Karşılaştırma sonucu üzerinden çalışır (simülasyon tekrarlanmaz). Her parametre ±%10 / ±%20 kaydırılır; ilk satırdaki yerleşimin iş yükü ve {0}en iyi yerleşimin değişip değişmediği{1} gösterilir. Satırlar etki büyüklüğüne göre sıralı.', ['<b>', '</b>']) + '</p><div class="btnrow"><button class="btn primary" data-lab="sensrun"' + (s.compare ? '' : ' disabled') + '>' + __('Hassasiyet analizi') + '</button>' + (s.compare ? '' : (' <small>' + __('Önce "Karşılaştır" çalıştırın.') + '</small>')) + '</div>';
    if (L.sens && s.compare) {
      var z = L.sens = AN.sensitivity(s.compare.rows, s.time, api().daysInData()), many = s.compare.rows.length > 1;   // tabloyla aynı süre değerleri
      if (!many) b += '<div class="info warn">' + __('Karşılaştırmada tek yerleşim var; "en iyi" ve "karar" sütunu için en az iki yerleşim seçin.') + '</div>';
      b += '<p>' + __('Taban:') + ' <b>' + n1(z.base.hours) + '</b> ' + __('kişi-saat/gün · gereken') + ' <b>' + n1(z.base.needed) + '</b> ' + (many ? __('toplamacı/vardiya · en iyi:') + ' <b>' + esc(z.base.best) + '</b>' : __('toplamacı/vardiya')) + '</p><table class="simple"><tr><th>' + __('Parametre') + '</th>' + z.deltas.map(function (d) { return '<th>' + pct(d) + '</th>'; }).join('') + '<th>' + __('Aralık') + '</th><th>' + __('Karar') + '</th></tr>' + z.fields.map(function (f) { return '<tr><td>' + esc(f.label) + '</td>' + f.cells.map(function (c) { return '<td' + (c.flip ? ' style="background:#fef3f2" title="En iyi: ' + esc(c.best) + '"' : '') + '>' + __('{0} sa · {1} kişi', [n1(c.hours), n1(c.needed)]) + '</td>'; }).join('') + '<td>' + __('{0} sa', [n1(f.span)]) + '</td><td>' + (!many ? '—' : f.flips ? ('<b style="color:var(--danger)">' + __('değişebilir') + '</b>') : __('sağlam')) + '</td></tr>'; }).join('') + '</table>';
    }
    h += card('sens', __('2 · Hassasiyet analizi'), __('hangi varsayım kararı değiştirir?'), b, L.sens);
    // 3 Dönem sınaması
    var o = s.orderSet, dr = o ? OR.dateRange(o.lines) : null, P = L.period;
    if (dr && dr.from && !P.trainFrom) { var d0 = new Date(dr.from + 'T00:00:00Z'), d1 = new Date(dr.to + 'T00:00:00Z'), mid = new Date((d0.getTime() + d1.getTime()) / 2); P.trainFrom = dr.from; P.trainTo = mid.toISOString().slice(0, 10); mid.setUTCDate(mid.getUTCDate() + 1); P.testFrom = mid.toISOString().slice(0, 10); P.testTo = dr.to; }
    b = !dr || !dr.from ? ('<div class="empty">' + __('Sipariş setinde tarih yok; dönem sınaması için tarihli sipariş gerekir.') + '</div>') :
      '<p class="hint">' + __('Tam ABC yerleşimi eğitim dönemi siparişleriyle kurulur, sınama dönemi siparişleriyle ölçülür. "Korunan kazanç" düşükse yerleşim dönem değişince eskir (mevsimsellik).') + '</p><div class="form" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr))">' + ['trainFrom', 'trainTo', 'testFrom', 'testTo'].map(function (k, i) { return '<div class="field"><label>' + [__('Eğitim başı'), __('Eğitim sonu'), __('Sınama başı'), __('Sınama sonu')][i] + '</label><input type="date" data-lp="' + k + '" value="' + esc(P[k] || '') + '" min="' + dr.from + '" max="' + dr.to + '"></div>'; }).join('') + '</div><div class="btnrow"><button class="btn primary" data-lab="periodrun">' + __('Dönem sınaması') + '</button></div>';
    if (P.res) {
      var r = P.res;
      b += note(r) + (r.overlap ? ('<div class="info warn">' + __('Eğitim ve sınama dönemleri çakışıyor; sonuç iyimser olur.') + '</div>') : '') + '<table class="simple"><tr><th>' + __('Dönem') + '</th><th>' + __('Satır') + '</th><th>' + __('Mevcut: m/satır') + '</th><th>' + __('Eğitim yerleşimi: m/satır') + '</th><th>' + __('Kazanç') + '</th></tr><tr><td>' + __('Eğitim') + '</td><td>' + r.train.lines + '</td><td>' + n1(r.train.cur.perLine) + '</td><td>' + n1(r.train.lay.perLine) + '</td><td>' + pc(r.train.gain) + '</td></tr><tr><td>' + __('Sınama') + '</td><td>' + r.test.lines + '</td><td>' + n1(r.test.cur.perLine) + '</td><td>' + n1(r.test.lay.perLine) + '</td><td>' + pc(r.test.gain) + '</td></tr></table><div class="kpi"><div><b>' + pc(r.retention) + '</b><span>' + __('sınamada korunan kazanç') + '</span></div><div><b>' + pc(r.aDrift) + '</b><span>' + __('eğitimde A olup sınamada A olmayan SKU') + '</span></div><div><b>' + r.moves + '</b><span>' + __('gereken hareket') + '</span></div></div>';
    }
    h += card('period', __('3 · Dönem sınaması (mevsimsellik)'), __('öneri başka ayda da işe yarar mı?'), b, L.period.res);
    h += rulesCard() + affinityCard();
    h += financeCard();
    void opts;
    return h;
  }

  // ================= Kural kıyası (R8.8) ve birlikte sipariş (R6.18) =================
  var RULES = function () {
    return [
      { label: __('En yakın · tek sipariş'), strategy: 'nearest', batchSize: 1, batching: 'sequential' },
      { label: __('En yakın · parti 4 · sıralı'), strategy: 'nearest', batchSize: 4, batching: 'sequential' },
      { label: __('En yakın · parti 4 · benzer'), strategy: 'nearest', batchSize: 4, batching: 'similar' },
      { label: __('En yakın · parti 4 · benzer + yaş'), strategy: 'nearest', batchSize: 4, batching: 'similar', ageWeight: 0.5 },
      { label: __('S-şekli · parti 4 · sıralı'), strategy: 'sshape', batchSize: 4, batching: 'sequential' },
      { label: __('En iyisini seç · parti 4 · benzer'), strategy: 'best', batchSize: 4, batching: 'similar' }
    ].filter(function (r) { return PK.STRATEGIES[r.strategy]; });
  };
  function rulesCard() {
    var R = L.rules, list = RULES();
    function sel(id, v) { return '<select id="' + id + '">' + list.map(function (r, i) { return '<option value="' + i + '"' + (i === v ? ' selected' : '') + '>' + esc(r.label) + '</option>'; }).join('') + '</select>'; }
    var b = '<p class="hint">' + __('İki kural aynı sipariş bloklarında (gün; tarih yoksa 50 siparişlik dilim) çalışır, fark blok blok eşleştirilir. Aralık A kuralının sipariş başı süresinin ±%5\'ine daralınca durur. Aralık sıfırı içeriyorsa fark rastlantıdan ayırt edilemez.') + '</p><div class="form" style="grid-template-columns:1fr 1fr"><div class="field"><label>' + __('Kural A (taban)') + '</label>' + sel('rlA', R.a) + '</div><div class="field"><label>' + __('Kural B') + '</label>' + sel('rlB', R.b) + '</div></div><div class="btnrow"><button class="btn primary" data-lab="rulerun">' + __('Kıyasla') + '</button></div>';
    if (R.res) {
      var r = R.res, d = r.diff, sn = function (x) { return n1(x) + ' ' + __('sn'); };
      b += note(r) + '<div class="kpi"><div><b>' + sn(r.a.mean) + '</b><span>' + esc(r.labels[0]) + '</span></div><div><b>' + sn(r.b.mean) + '</b><span>' + esc(r.labels[1]) + '</span></div><div><b style="color:' + (!r.significant ? 'inherit' : d.mean < 0 ? 'var(--ok)' : 'var(--danger)') + '">' + (d.mean > 0 ? '+' : '') + sn(d.mean) + '</b><span>' + __('fark (B − A), %95 aralık {0} … {1}', [n1(d.lo), n1(d.hi)]) + '</span></div><div><b>' + r.used + ' / ' + r.blocksAvailable + '</b><span>' + (r.basis === 'day' ? __('gün kullanıldı') : __('sipariş dilimi kullanıldı')) + '</span></div></div>'
        + '<div class="info' + (r.significant ? '' : ' warn') + '">' + (r.significant ? __('Fark anlamlı: B kuralı sipariş başına {0} ({1}) {2}.', [sn(Math.abs(d.mean)), pct(r.rel), d.mean < 0 ? __('daha hızlı') : __('daha yavaş')]) : __('Fark anlamlı değil: aralık sıfırı içeriyor. Bu veriyle iki kural arasında seçim yapmak için daha çok gün ya da sipariş gerekir.')) + (r.stoppedEarly ? ' ' + __('Aralık hedefe daraldığı için {0} blokta durdu.', [r.used]) : '') + '</div>';
    }
    return card('rules', __('Kural kıyası (güven aralığı) — R8.8'), __('fark gerçek mi, rastlantı mı?'), b, L.rules.res);
  }
  function affinityCard() {
    var F = L.aff, b = '<p class="hint">' + __('Yalnız sıklığa göre (ABC, λ = 0) ve sıklık + birlikte sipariş (λ) ile kurulan takas yerleşimi aynı siparişlerle yürütülür. Birlikte sık çıkan ürünler yakın adrese gelince toplam yürüme kısalır mı? λ değeri Parametreler\'den.') + '</p><div class="btnrow"><button class="btn primary" data-lab="affrun">' + __('ABC ile kıyasla') + '</button></div>';
    if (F.res) {
      var r = F.res, ad = { current: __('Mevcut yerleşim'), abc: __('Yalnız ABC (λ = 0)'), affinity: __('ABC + birlikte sipariş (λ = {0})', [r.lambda]) };
      b += note(r) + '<table class="simple"><tr><th>' + __('Yerleşim') + '</th><th>' + __('Toplam yürüme') + '</th><th>' + __('Sipariş başı') + '</th><th>' + __('Hareket') + '</th><th>' + __('ABC\'ye göre') + '</th></tr>' + r.rows.map(function (x) { return '<tr><td>' + ad[x.key] + '</td><td>' + n1(x.distance) + ' m</td><td>' + n1(x.perOrder) + ' m</td><td>' + (x.moves === undefined ? '—' : x.moves) + '</td><td>' + (x.key === 'abc' ? '—' : pct(x.vsAbc)) + '</td></tr>'; }).join('') + '</table>'
        + '<p class="hint">' + __('En sık birlikte çıkan ürün çiftleri ({0} sipariş):', [r.orders]) + ' ' + r.pairs.map(function (p) { return esc(p.a) + ' + ' + esc(p.b) + ' (' + p.orders + ')'; }).join(' · ') + '</p>';
    }
    return card('aff', __('Birlikte sipariş: ABC ile kıyas — R6.18'), __('birlikte istenen ürünleri yan yana koymak kazandırır mı?'), b, L.aff.res);
  }

  // ================= Yatırım ve büyüme (R17–R18) =================
  L.fin = { base: 0, alt: 1, items: __('Raf düzenlemesi;250000;10\nEtiket ve iş gücü (taşıma);40000;10'), rate: 30, horizon: 5, growth: 10, extra: 0, peak: 1.3, stockGrowth: 10, res: null, gr: null };
  function financeCard() {
    var s = S(), F = L.fin, C = s.compare;
    if (!C || C.rows.length < 1) return card('fin', __('Yatırım ve büyüme — R17–R18'), __('yatırım kaç yılda döner, büyümeye yeter mi?'), ('<div class="empty">' + __('Önce yukarıda "Karşılaştır" çalıştırın; tasarruf karşılaştırma satırlarından hesaplanır.') + '</div>'), L.fin.res);
    function sel(id, v) { return '<select id="' + id + '">' + C.rows.map(function (r, i) { return '<option value="' + i + '"' + (i === v ? ' selected' : '') + '>' + esc(r.label) + '</option>'; }).join('') + '</select>'; }
    var b = '<p class="hint">' + __('Yıllık tasarruf = (taban − yeni yerleşim kişi-saat/gün) × saatlik maliyet × iş günü. Kalem: "ad;tutar TL;ömür yıl" (satır başına bir). Vergi ve enflasyon yok (geçici). Büyüme: sipariş ve stok yıllık %; tepe günü katsayısı.') + '</p><div class="form" style="grid-template-columns:repeat(4,1fr)"><div class="field"><label>' + __('Taban') + '</label>' + sel('finBase', F.base) + '</div><div class="field"><label>' + __('Yeni') + '</label>' + sel('finAlt', Math.min(F.alt, C.rows.length - 1)) + '</div><div class="field"><label>' + __('İskonto oranı (%)') + '</label><input type="number" id="finRate" value="' + F.rate + '" min="0" step="1"></div><div class="field"><label>' + __('Ufuk (yıl)') + '</label><input type="number" id="finH" value="' + F.horizon + '" min="1" max="20"></div><div class="field"><label>' + __('Sipariş büyümesi (%/yıl)') + '</label><input type="number" id="finG" value="' + F.growth + '" step="1"></div><div class="field"><label>' + __('Stok büyümesi (%/yıl)') + '</label><input type="number" id="finSG" value="' + F.stockGrowth + '" step="1"></div><div class="field"><label>' + __('Tepe günü katsayısı') + '</label><input type="number" id="finP" value="' + F.peak + '" min="1" step="0.05"></div><div class="field"><label>' + __('Ek yıllık gider (TL)') + '</label><input type="number" id="finX" value="' + F.extra + '" min="0" step="1000"></div><div class="field full"><label>' + __('Yatırım kalemleri') + '</label><textarea id="finItems" rows="3" style="width:100%;border:1px solid var(--line);border-radius:6px;padding:6px">' + esc(F.items) + '</textarea></div></div><div class="btnrow"><button class="btn primary" data-lab="finrun">' + __('Yatırım ve büyümeyi hesapla') + '</button></div>';
    if (F.res) {
      var r = F.res, g = F.gr, tl = function (x) { return Math.round(x).toLocaleString('tr-TR') + ' TL'; };
      b += note(r, true) + '<div class="kpi"><div><b>' + tl(r.params.annualSaving) + '</b><span>' + __('1. yıl tasarrufu') + '</span></div><div><b>' + tl(r.totalCapex) + '</b><span>' + __('toplam yatırım (yenileme dahil)') + '</span></div><div><b style="color:' + (r.npv >= 0 ? 'var(--ok)' : 'var(--danger)') + '">' + tl(r.npv) + '</b><span>' + __('net bugünkü değer') + '</span></div><div><b>' + pc(r.irr) + '</b><span>' + __('iç verim oranı') + '</span></div><div><b>' + (r.payback === null ? __('ufukta yok') : __('{0} yıl', [n1(r.payback)])) + '</b><span>' + __('geri ödeme') + '</span></div></div><table class="simple"><tr><th>' + __('Yıl') + '</th><th>' + __('Yatırım') + '</th><th>' + __('Tasarruf') + '</th><th>' + __('Gider') + '</th><th>' + __('Net') + '</th><th>' + __('Birikimli') + '</th></tr>' + r.rows.map(function (x) { return '<tr><td>' + x.year + '</td><td>' + tl(x.capex) + '</td><td>' + tl(x.saving) + '</td><td>' + tl(x.cost) + '</td><td>' + tl(x.net) + '</td><td style="color:' + (x.cumulative < 0 ? 'var(--danger)' : 'var(--ok)') + '">' + tl(x.cumulative) + '</td></tr>'; }).join('') + '</table><h4 style="margin-top:12px">' + __('Büyüme (yeni yerleşimle)') + '</h4><table class="simple"><tr><th>' + __('Yıl') + '</th><th>' + __('Günlük sipariş') + '</th><th>' + __('Kişi-saat/gün') + '</th><th>' + __('Toplamacı/vardiya (ort.)') + '</th><th>' + __('Tepe günü') + '</th><th>' + __('Depolama doluluğu') + '</th></tr>' + g.rows.map(function (x) { return '<tr><td>' + x.year + '</td><td>' + Math.round(x.dailyOrders) + '</td><td>' + n1(x.hoursPerDay) + '</td><td>' + n1(x.neededPerShift) + '</td><td style="color:' + (x.pickOk === false ? 'var(--danger)' : 'inherit') + '">' + n1(x.neededPeak) + '</td><td style="color:' + (x.occupancy >= 1 ? 'var(--danger)' : x.occupancy >= 0.9 ? 'var(--warn)' : 'inherit') + '">' + pc(x.occupancy) + '</td></tr>'; }).join('') + '</table><p>' + (g.firstPickShortYear !== null ? __('Tepe günü toplamacı yetmezliği: {0}{1}. yıl{2}', ['<b>', g.firstPickShortYear, '</b>']) + '. ' : (s.time.pickers ? (__('Toplamacı ufuk boyunca yetiyor.') + ' ') : (__('Toplamacı sayısı girilmedi (kaynak parametreleri).') + ' '))) + (g.firstStorage90Year !== null ? (g.firstStorageFullYear !== null ? __('Depolama %90: {0}{1}. yıl{2}, dolu: {0}{3}. yıl{2}.', ['<b>', g.firstStorage90Year, '</b>', g.firstStorageFullYear]) : __('Depolama %90: {0}{1}. yıl{2}.', ['<b>', g.firstStorage90Year, '</b>'])) : __('Depolama ufuk boyunca %90 altında.')) + '</p>';
    }
    return card('fin', __('Yatırım ve büyüme — R17–R18'), __('yatırım kaç yılda döner, büyümeye yeter mi?'), b, L.fin.res);
  }

  // ================= Toplama =================
  function pickingCards() {
    var s = S(), h = ('<h2 style="margin-top:28px">' + __('Operasyon') + '</h2>'), t = s.time, b;
    // 4 İkmal
    var R = L.rep;
    b = '<p class="hint">' + __('Toplama gözü = ilk {0} kat + minirack (ek dahil). Bir ikmal = bir yedek taşıyıcının toplama gözüne indirilmesi; görev süresi = palet hareketi süresi ({1} dk). Talep seçili sipariş seti ve dönemden.', [R.pickLevels, t.moveMin]) + '</p><div class="form" style="grid-template-columns:1fr 3fr"><div class="field"><label>' + __('Toplama gözü kat sayısı') + '</label><input type="number" id="labPl" min="1" max="9" value="' + R.pickLevels + '"></div><div></div></div><div class="btnrow"><button class="btn primary" data-lab="reprun">' + __('İkmal ihtiyacını hesapla') + '</button>' + (R.res ? ('<button class="btn" data-lab="repcsv">' + __('CSV indir') + '</button>') : '') + '</div>';
    if (R.res) {
      var x = R.res;
      b += note(x) + '<div class="kpi"><div><b>' + n1(x.tasksPerDay) + '</b><span>' + __('ikmal görevi / gün') + '</span></div><div><b>' + n1(x.hoursPerDay) + '</b><span>' + __('kişi-saat / gün (ikmal)') + '</span></div><div><b style="color:' + (x.noFace ? 'var(--warn)' : 'inherit') + '">' + x.noFace + '</b><span>' + __('talebi olup toplama gözünde olmayan SKU') + '</span></div><div><b style="color:' + (x.risk ? 'var(--danger)' : 'inherit') + '">' + x.risk + '</b><span>' + __('risk işaretli SKU') + '</span></div></div><table class="simple"><tr><th>SKU</th><th>' + __('Günlük talep') + '</th><th>' + __('Gözde') + '</th><th>' + __('Yedek (taşıyıcı)') + '</th><th>' + __('Karşılama (gün)') + '</th><th>' + __('İkmal / gün') + '</th><th>' + __('Uyarı') + '</th></tr>' + x.rows.slice(0, 25).map(function (r) { return '<tr><td>' + esc(r.sku) + '</td><td>' + n1(r.daily) + '</td><td>' + r.pickQty + '</td><td>' + r.resQty + ' (' + r.resCarriers + ')</td><td>' + (isFinite(r.cover) ? n1(r.cover) : '—') + '</td><td>' + n1(r.tasksPerDay) + '</td><td>' + esc(r.flag) + '</td></tr>'; }).join('') + '</table>';
    }
    h += card('rep', __('4 · İkmal (replenishment) — R13'), __('göz günlük talebe yetiyor mu?'), b, L.rep.res);
    // 5 Sıkışma
    var C = L.cong, defP = t.pickers || Math.max(2, Math.ceil(s.lastPick ? 2 : 2));
    b = '<p class="hint">' + __('Son toplama simülasyonunun ayarlarıyla tüm turlar üretilir (en fazla 2000), toplamacılara sırayla dağıtılır. Aynı koridorda aynı anda ≥2 kişi = çakışma; dar koridorda çakışmanın bir payı bekleme sayılır (geçici katsayı).') + '</p><div class="form" style="grid-template-columns:repeat(3,1fr)"><div class="field"><label>' + __('Eşzamanlı toplamacı') + '</label><input type="number" id="labCp" min="1" max="200" value="' + (C.pickers || defP) + '"></div><div class="field"><label>' + __('Dar koridor eşiği (m)') + '</label><input type="number" id="labCn" min="0" step="0.1" value="' + C.narrow + '"></div><div class="field"><label>' + __('Bekleme payı (dar koridorda)') + '</label><input type="number" id="labCf" min="0" max="1" step="0.05" value="' + C.factor + '"></div></div><div class="btnrow"><button class="btn primary" data-lab="congrun">' + __('Sıkışmayı hesapla') + '</button></div>';
    if (C.res) {
      var c = C.res;
      b += note(c) + '<div class="kpi"><div><b>' + c.tours + '</b><span>' + __('tur') + '</span></div><div><b>' + TM.fmtDuration(c.makespanSec) + '</b><span>' + __('bitiş süresi ({0} kişi)', [c.pickers]) + '</span></div><div><b>' + __('{0} sa', [n1(c.overlapSec / 3600)]) + '</b><span>' + __('koridor çakışması') + '</span></div><div><b>' + pc(c.delayShare) + '</b><span>' + __('tahmini bekleme / iş süresi') + '</span></div><div><b style="color:' + (c.jain < 0.8 ? 'var(--warn)' : 'inherit') + '" title="' + __a('1 = herkese eşit iş; 1/kişi = bütün iş tek kişide (R14.4)') + '">' + n2(c.jain) + '</b><span>' + __('yük adaleti (Jain)') + '</span></div></div><div class="btnrow"><button class="btn" data-lab="eventlog">' + __('Olay günlüğünü indir (CSV)') + '</button><span class="hint">' + __('Her tur bir vaka; Disco, ProM ya da pm4py ile süreç haritası çizilir (R14.5).') + '</span></div><table class="simple"><tr><th>' + __('Koridor') + '</th><th>' + __('Genişlik') + '</th><th>' + __('Kullanım') + '</th><th>' + __('Çakışma') + '</th><th>' + __('En çok aynı anda') + '</th><th>' + __('Tahmini bekleme') + '</th></tr>' + c.rows.slice(0, 15).map(function (r) { return '<tr><td>' + esc(r.code) + '</td><td>' + n1(r.width) + ' m' + (r.narrow ? ' ' + __('· dar') : '') + '</td><td>' + TM.fmtDuration(r.busySec) + '</td><td>' + TM.fmtDuration(r.overlapSec) + '</td><td>' + r.peak + '</td><td>' + TM.fmtDuration(r.delaySec) + '</td></tr>'; }).join('') + '</table>';
    }
    h += card('cong', __('5 · Koridor sıkışması — R14'), __('toplayıcılar birbirini bekliyor mu?'), b, L.cong.res);
    // 6 Vardiya akışı
    var F = L.shift;
    b = '<p class="hint">' + __('Sipariş başı süre son toplama simülasyonundan (yoksa çalıştırın). Toplamacı, vardiya ve verimlilik yukarıdaki kaynak parametrelerinden. Özel profil: 24 sayı (saat başı pay), virgülle.') + '</p><div class="form" style="grid-template-columns:repeat(4,1fr)"><div class="field"><label>' + __('Geliş profili') + '</label><select id="labSp">' + Object.keys(OP.PROFILES).map(function (k) { return '<option value="' + k + '"' + (F.profile === k ? ' selected' : '') + '>' + esc(OP.PROFILES[k].label) + '</option>'; }).join('') + '<option value="custom"' + (F.profile === 'custom' ? ' selected' : '') + '>' + __('Özel') + '</option></select></div><div class="field"><label>' + __('Vardiya başlangıcı (saat)') + '</label><input type="number" id="labSs" min="0" max="23" value="' + F.start + '"></div><div class="field"><label>' + __('Kesim saati') + '</label><input type="number" id="labSc" min="0" max="24" step="0.25" value="' + F.cutoff + '"></div><div class="field"><label>' + __('Özel profil (24 değer)') + '</label><input type="text" id="labSx" value="' + esc(F.custom) + '"></div></div><div class="btnrow"><button class="btn primary" data-lab="shiftrun"' + (s.lastPick ? '' : ' disabled') + '>' + __('Vardiya akışını hesapla') + '</button></div>';
    if (F.res) {
      var y = F.res, mx = Math.max.apply(null, y.rows.map(function (r) { return Math.max(r.arrived, r.capacity, r.backlog); }).concat([1]));
      b += note(y) + '<div class="kpi"><div><b>' + Math.round(y.processed) + '</b><span>' + __('işlenen sipariş') + '</span></div><div><b style="color:' + (y.backlogAtCutoff > 0.5 ? 'var(--danger)' : 'inherit') + '">' + Math.round(y.backlogAtCutoff || 0) + '</b><span>' + __('kesimde bekleyen') + '</span></div><div><b style="color:' + (y.endBacklog > 0.5 ? 'var(--danger)' : 'inherit') + '">' + Math.round(y.endBacklog) + '</b><span>' + __('gün sonunda işlenmeden kalan') + '</span></div><div><b>' + Math.round(y.maxBacklog) + '</b><span>' + __('en yüksek birikim') + '</span></div><div><b>' + pc(y.utilization) + '</b><span>' + __('kapasite kullanımı') + ' · ' + __('{0} toplamacı', [y.params.pickers]) + (s.time.pickers ? '' : ' ' + __('(hesaplanan)')) + '</span></div></div>' + (y.endBacklog > 0.5 ? '<div class="info warn">' + __('{0} siparişin {1} tanesi gün bitmeden işlenemiyor: gelenlerin bir kısmı vardiya dışında ya da kapasite yetmiyor. Ertesi güne devreder.', [Math.round(y.params.dailyOrders), Math.round(y.endBacklog)]) + '</div>' : '') + '<svg viewBox="0 0 720 170" style="width:100%;max-width:760px" role="img" aria-label="' + __a('Saatlik akış') + '">' + y.rows.map(function (r, i) {
          var x0 = 20 + i * 29, hA = 120 * r.arrived / mx, hC = 120 * r.capacity / mx, yB = 140 - 120 * r.backlog / mx;
          return '<rect x="' + x0 + '" y="' + (140 - hC) + '" width="12" height="' + hC + '" fill="#d0d5dd" rx="2"><title>' + __('{0}:00 kapasite {1}', [r.hour, Math.round(r.capacity)]) + '</title></rect><rect x="' + (x0 + 13) + '" y="' + (140 - hA) + '" width="12" height="' + hA + '" fill="#256abf" rx="2"><title>' + __('{0}:00 gelen {1}, işlenen {2}', [r.hour, Math.round(r.arrived), Math.round(r.processed)]) + '</title></rect><circle cx="' + (x0 + 12) + '" cy="' + yB + '" r="3" fill="#d92d20"><title>' + __('{0}:00 birikim {1}', [r.hour, Math.round(r.backlog)]) + '</title></circle><text x="' + (x0 + 12) + '" y="156" font-size="9" text-anchor="middle" fill="#475467">' + r.hour + '</text>';
        }).join('') + '</svg><div class="rv-leg"><span><i style="background:#d0d5dd"></i>' + __('Kapasite') + '</span><span><i style="background:#256abf"></i>' + __('Gelen sipariş') + '</span><span><i style="background:#d92d20;border-radius:6px"></i>' + __('Birikim (saat sonu)') + '</span></div>';
    }
    h += card('shift', __('6 · Vardiya akışı ve kesim saati — R15'), __('kesim saatinde ne kadar iş kalır?'), b, L.shift.res);
    // 7 Kalibrasyon
    var K = L.calib;
    b = '<p class="hint">' + __('Gerçek toplama kaydı (kullanıcı, zaman, adres kodu, adet, isteğe bağlı tur no) içe aktarılır; tur içindeki süreler koridor ağı mesafesi, durak, satır ve adetle eşleştirilir (negatif olmayan en küçük kareler). {0}Veri bilgisayarınızdan çıkmaz.{1} Sonuç öneridir; "uygula" demeden parametre değişmez.', ['<b>', '</b>']) + '</p><div class="form" style="grid-template-columns:1fr 3fr"><div class="field"><label>' + __('Tur ayırma boşluğu (dk)') + '</label><input type="number" id="labKg" min="1" value="' + K.gap + '"></div><div></div></div><div class="btnrow"><button class="btn" data-lab="calimp">' + __('Toplama kaydı içe aktar') + '</button><button class="btn" data-lab="calsyn"' + (s.lastPick ? '' : ' disabled') + '>' + __('Sentetik kayıt üret (deneme)') + '</button>' + (K.rows ? '<button class="btn primary" data-lab="calrun2">' + __('Kalibre et ({0} satır)', [K.rows.length]) + '</button>' : '') + '</div>';
    if (K.res) {
      var k = K.res;
      b += '<table class="simple"><tr><th>' + __('Parametre') + '</th><th>' + __('Şu an') + '</th><th>' + __('Kayıttan') + '</th></tr><tr><td>' + __('Hız (m/sn)') + '</td><td>' + n1(t.profiles[t.profile].speedMps) + '</td><td><b>' + n1(k.speedMps) + '</b></td></tr><tr><td>' + __('Durak başı (sn)') + '</td><td>' + n1(t.perStopSec) + '</td><td><b>' + n1(k.perStopSec) + '</b></td></tr><tr><td>' + __('Satır başı (sn)') + '</td><td>' + n1(t.perLineSec) + '</td><td><b>' + n1(k.perLineSec) + '</b></td></tr><tr><td>' + __('Adet başı (sn)') + '</td><td>' + n1(t.perUnitSec) + '</td><td><b>' + n1(k.perUnitSec) + '</b></td></tr></table><table class="simple" style="margin-top:8px"><tr><th>' + __('Doğrulama') + '</th><th>' + __('Tur') + '</th><th>R²</th><th>' + __('Ortalama mutlak hata') + '</th></tr><tr><td>' + __('Mevcut parametreler (tüm turlar)') + '</td><td>' + (k.currentFit ? k.currentFit.n : '—') + '</td><td>' + (k.currentFit ? U.round(k.currentFit.r2, 2) : '—') + '</td><td><b>' + (k.currentFit ? pc(k.currentFit.mape) : '—') + '</b></td></tr><tr><td>' + __('Kalibre — öğrenme turları') + '</td><td>' + (k.n - (k.test ? k.test.n : 0)) + '</td><td>' + U.round(k.r2, 2) + '</td><td>' + pc(k.mape) + '</td></tr><tr><td><b>' + __('Kalibre — ayrılmış sınama turları') + '</b></td><td>' + (k.test ? k.test.n : '—') + '</td><td>' + (k.test ? U.round(k.test.r2, 2) : '—') + '</td><td><b>' + (k.test ? pc(k.test.mape) : '—') + '</b></td></tr></table><details class="help"><summary>' + __('En büyük sapan turlar ({0} tur %50+ sapıyor)', [k.outlierCount]) + '</summary><table class="simple"><tr><th>' + __('Tur') + '</th><th>' + __('Gözlenen') + '</th><th>' + __('Model') + '</th><th>' + __('Sapma') + '</th><th></th></tr>' + k.outliers.map(function (o) { return '<tr><td>' + esc(o.tour) + '</td><td>' + TM.fmtDuration(o.observedSec) + '</td><td>' + TM.fmtDuration(o.predictedSec) + '</td><td>' + pct(o.err) + '</td><td>' + (o.test ? __('sınama') : '') + '</td></tr>'; }).join('') + '</table><p class="hint">' + __('Büyük sapmalar genelde kayıttaki molaları, bekleme veya tur bölme hatalarını gösterir; kayıt temizlenip yeniden denenmeli.') + '</p></details><p>' + __('{0} tur kullanıldı{1}{2}', [k.n, k.badAddr ? ' ' + __('· {0} satırın adresi planda yok', [k.badAddr]) : '', k.badTime ? ' ' + __('· {0} satırın zamanı okunamadı', [k.badTime]) : '']) + '</p>' + (k.stopLineTogether ? '<div class="info warn">' + __('Bu kayıtta durak ve satır sayısı birlikte değişiyor (ilişki {0}): çoğu durakta tek satır var. Durak ve satır süreleri ayrı ayrı güvenilir değil; yalnız toplamları ({1} sn) güvenilir. Ayırmak için bir durakta birden çok satır toplanan turlar içeren bir kayıt gerekir.', [k.stopLineCorr.toFixed(2).replace('.', ','), n1(k.stopPlusLineSec)]) + '</div>' : '') + '<p class="hint">' + esc(k.note) + (k.r2 < 0.6 ? (' ' + __('Uyum zayıf: kayıt kalitesini (tur ayırma, eksik satır) kontrol edin.')) : '') + '</p><div class="btnrow"><button class="btn primary" data-lab="calapply">' + __('Önerilen değerleri uygula (genel profil)') + '</button></div>';
    }
    h += card('calib2', __('7 · Kalibrasyon sihirbazı — R16'), __('gerçek toplama kaydından süreleri öğrenir'), b, L.calib.rows);
    // 9 Yazdırılabilir çıktılar
    var sc = s.scenarios.filter(function (x) { return x.moveList && x.moveList.length; });
    b = '<p class="hint">' + __('Çıktılar kendi içinde HTML dosyası olarak iner; tarayıcıda açıp yazdırın. Barkod basılmaz (okuyucuyla sınanmadan eklenmeyecek).') + '</p><div class="form" style="grid-template-columns:repeat(3,1fr)"><div class="field"><label>' + __('Etiket — koridorlar') + '</label><input type="text" id="labLa" placeholder="' + __a('ör. A01..A02 (boş = hepsi)') + '"></div><div class="field"><label>' + __('İş emri — senaryo') + '</label><select id="labWo">' + (sc.length ? sc.map(function (x) { return '<option value="' + x.id + '">' + esc(x.name) + ' (' + x.moveList.length + ')</option>'; }).join('') : ('<option value="">' + __('hareket listeli senaryo yok') + '</option>')) + '</select></div><div class="field"><label>' + __('Toplama listesi — tur') + '</label><select id="labPt">' + (s.lastPick ? s.lastPick.res.tours.map(function (x, i) { return x.stops ? '<option value="' + i + '">' + __('Tur {0} · {1} durak', [i + 1, x.stops]) + '</option>' : ''; }).join('') : ('<option value="">' + __('önce simülasyon') + '</option>')) + '</select></div></div><div class="btnrow"><button class="btn" data-lab="prlabels">' + __('Adres etiketleri') + '</button><button class="btn" data-lab="prwork"' + (sc.length ? '' : ' disabled') + '>' + __('Hareket iş emri') + '</button><button class="btn" data-lab="prpick"' + (s.lastPick ? '' : ' disabled') + '>' + __('Toplama listesi') + '</button></div>';
    h += card('print', __('8 · Yazdırılabilir çıktılar'), __('toplama listesi ve etiketler'), b, false);
    return h;
  }

  // ================= Veri Yönetimi: sürüm farkı =================
  function renderDiff() {
    var el = document.getElementById('diffLab'); if (!el) return;
    var D = L.diff;
    if (!D.plans) { WDL.db.listPlans().then(function (ls) { D.plans = ls; renderDiff(); }); el.innerHTML = ''; return; }
    var opt = function (v) { return D.plans.map(function (p) { return '<option value="' + p.id + '"' + (p.id === v ? ' selected' : '') + '>' + esc(p.name) + ' · v' + (p.version || 1) + ' · ' + (p.status === 'approved' ? __('Onaylı') : __('Taslak')) + '</option>'; }).join(''); };
    if (!D.a && D.plans[1]) { D.a = D.plans[1].id; D.b = D.plans[0].id; }
    var h = '<h3 style="margin-top:20px">' + __('Sürüm farkı') + '</h3><div class="card"><p class="hint">' + __('İki kayıtlı plan (ör. onaylı v1 ve taslak v2) karşılaştırılır: taşınan/eklenen/silinen nesneler, adres kodu değişiklikleri ve yüklü stok setinde etkilenen taşıyıcılar.') + '</p><div class="form" style="grid-template-columns:1fr 1fr"><div class="field"><label>' + __('Eski') + '</label><select id="dfA">' + opt(D.a) + '</select></div><div class="field"><label>' + __('Yeni') + '</label><select id="dfB">' + opt(D.b) + '</select></div></div><div class="btnrow"><button class="btn primary" data-df="run"' + (D.plans.length > 1 ? '' : ' disabled') + '>' + __('Farkı göster') + '</button>' + (D.res ? ('<button class="btn" data-df="csv">' + __('CSV indir') + '</button>') : '') + '<button class="btn" data-df="refresh">' + __('Listeyi yenile') + '</button></div>';
    if (D.res) {
      var r = D.res;
      h += r.same ? ('<div class="info">' + __('Fark yok.') + '</div>') : '<div class="kpi">' + [[__('eklenen nesne'), r.objects.added.length], [__('silinen nesne'), r.objects.removed.length], [__('taşınan nesne'), r.objects.moved.length], [__('özelliği değişen'), r.objects.changed.length], [__('eklenen adres'), r.addresses.added.length], [__('silinen adres'), r.addresses.removed.length], [__('kodu değişen adres'), r.addresses.recoded.length], [__('etkilenen taşıyıcı'), r.affected.length]].map(function (x) { return '<div><b>' + x[1] + '</b><span>' + x[0] + '</span></div>'; }).join('') + '</div><table class="simple"><tr><th>' + __('Değişiklik') + '</th><th>' + __('Nesne / adres') + '</th><th>' + __('Ayrıntı') + '</th></tr>' + r.objects.moved.slice(0, 20).map(function (x) { return '<tr><td>' + __('taşındı') + '</td><td>' + esc(x.b.code || x.b.name || x.b.type) + '</td><td>' + __('Δx {0} m, Δy {1} m', [U.round(x.dx, 2), U.round(x.dy, 2)]) + '</td></tr>'; }).join('') + r.objects.changed.slice(0, 20).map(function (x) { return '<tr><td>' + __('değişti') + '</td><td>' + esc(x.b.code || x.b.name || x.b.type) + '</td><td>' + esc(x.keys.join(', ')) + '</td></tr>'; }).join('') + r.addresses.recoded.slice(0, 20).map(function (x) { return '<tr><td>' + __('adres kodu') + '</td><td>' + esc(x.a.code) + '</td><td>→ ' + esc(x.b.code) + '</td></tr>'; }).join('') + '</table>';
    }
    el.innerHTML = h + '</div>';
  }

  function onDiffClick(e) {
    var b = e.target.closest('[data-df]'); if (!b) return;
    var D = L.diff, k = b.getAttribute('data-df');
    if (k === 'refresh') { D.plans = null; renderDiff(); return; }
    if (k === 'csv') { WDL.ui.downloadText(TK.diffCsv(D.res), 'wdl-surum-farki.csv', 'text/csv'); return; }
    D.a = document.getElementById('dfA').value; D.b = document.getElementById('dfB').value;
    Promise.all([WDL.db.loadPlan(D.a), WDL.db.loadPlan(D.b)]).then(function (r) {
      var pa = r[0].plan, pb = r[1].plan; WDL.model.migratePlan(pa); WDL.model.migratePlan(pb);
      D.res = TK.planDiff(pa, pb, store.stock && store.stock.plan); renderDiff();
    });
  }

  // ================= olaylar =================
  function onChange(e) {
    var id = e.target.id;
    if (e.target.hasAttribute && e.target.hasAttribute('data-lp')) { L.period[e.target.getAttribute('data-lp')] = e.target.value; return true; }
    if (id === 'labBs') { L.exp.bs = e.target.value; return true; }
    if (e.target.classList && (e.target.classList.contains('labSt') || e.target.classList.contains('labBm'))) { readExp(); return true; }
    return false;
  }
  function readExp() {
    L.exp.strategies = Array.prototype.map.call(document.querySelectorAll('.labSt:checked'), function (x) { return x.value; });
    L.exp.bm = Array.prototype.map.call(document.querySelectorAll('.labBm:checked'), function (x) { return x.value; });
    var bi = document.getElementById('labBs'); if (bi) L.exp.bs = bi.value;
  }

  function onClick(e) {
    var b = e.target.closest('[data-lab]'); if (!b) return false;
    var k = b.getAttribute('data-lab'), s = S(), A = api(), p = store.plan;
    function run(text, fn) { A.busy(text, fn); }
    if (k === 'exprun') {
      readExp(); A.readTime();
      var bss = L.exp.bs.split(/[,; ]+/).map(Number).filter(function (x) { return x >= 1 && x <= 50; });
      var lay = Array.prototype.map.call(document.querySelectorAll('.cmpSel:checked'), function (x) { var a = A.assignmentFor(x.value); return { key: x.value, label: a.label, assignment: a.assignment }; });
      if (!lay.length || !L.exp.strategies.length || !bss.length || !L.exp.bm.length) throw new Error(__('Toplu deney: en az bir yerleşim, yöntem, parti ve partileme seçin.'));
      var nExp = lay.length * L.exp.strategies.length * bss.length * L.exp.bm.length; if (nExp > 200) throw new Error(__('Çok fazla deney ({0}); en fazla 200.', [nExp]));
      run(__('Toplu deney çalışıyor ({0})…', [nExp]), function () { L.exp.res = null; var ctx = A.baseCtx(); L.exp.res = mark(AN.experiment(ctx, lay, { strategies: L.exp.strategies, batchSizes: bss, batchings: L.exp.bm }, A.simOpts({ heat: false }), s.time, A.daysInData())); });
    } else if (k === 'expcsv') {
      csv([['sira', 'yerlesim', 'rota', 'parti', 'partileme', 'yurume_m', 'siparis_basi_sn', 'kisi_saat_gun', 'tabana_gore', 'toplamaci_vardiya']].concat(L.exp.res.rows.map(function (r) { return [r.rank, r.layout, stLabel(r.strategy), r.batchSize, r.batching, Math.round(r.distance), Math.round(r.perOrderSec), U.round(r.hoursPerDay, 2), U.round(100 * r.vsBase, 1), U.round(r.needed, 2)]; })), 'wdl-toplu-deney.csv');
    } else if (k === 'sensrun') {
      L.sens = AN.sensitivity(s.compare.rows, s.time, A.daysInData()); A.rerender();
    } else if (k === 'periodrun') {
      var P = L.period;
      run(__('Dönem sınaması…'), function () { P.res = null; var ctx = A.baseCtx(); ctx.orderSet = s.orderSet; P.res = mark(AN.periodTest(ctx, { from: P.trainFrom, to: P.trainTo }, { from: P.testFrom, to: P.testTo }, Object.assign({}, s.rules), A.simOpts({ heat: false }), s.time)); });
    } else if (k === 'finrun') {
      var Fi = L.fin, C = s.compare; Fi.res = Fi.gr = null;   // hatalı girişte eski tutarlar ekranda kalmasın
      Fi.base = +document.getElementById('finBase').value; Fi.alt = +document.getElementById('finAlt').value;
      Fi.rate = +document.getElementById('finRate').value || 0; Fi.horizon = Math.max(1, Math.min(20, +document.getElementById('finH').value || 5)); Fi.growth = +document.getElementById('finG').value || 0;
      Fi.stockGrowth = +document.getElementById('finSG').value || 0; Fi.peak = Math.max(1, +document.getElementById('finP').value || 1); Fi.extra = +document.getElementById('finX').value || 0; Fi.items = document.getElementById('finItems').value;
      var items = Fi.items.split(/\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (l, i) { var x = l.split(';'); var it = { name: (x[0] || '').trim(), amount: U.parseNum(x[1]), life: Number(x[2] || Fi.horizon) }; if (!it.name || !(it.amount >= 0) || !(it.life >= 1)) throw new Error(__('Yatırım kalemi {0}: "ad;tutar;ömür" biçiminde olmalı.', [i + 1])); return it; });
      var rb = C.rows[Fi.base], ra = C.rows[Fi.alt], tt = s.time; if (tt.hourlyCost === null) throw new Error(__('Önce toplama ekranında saatlik maliyeti girin; tasarruf bu değerle hesaplanır.'));
      var saving = (rb.tm.hoursPerDay - ra.tm.hoursPerDay) * tt.hourlyCost * tt.workDays;
      Fi.res = mark(WDL.finance.investment({ items: items, annualSaving: saving, extraAnnualCost: Fi.extra, rate: Fi.rate / 100, horizon: Fi.horizon, growth: Fi.growth / 100 }));
      var oc = store.occupancy ? store.occupancy.counts : null, active = oc ? oc.empty + oc.zero + oc.stocked + oc.full + oc.over : 0;
      Fi.gr = WDL.finance.growth({ dailyOrders: ra.tm.dailyOrders, hoursPerDay: ra.tm.hoursPerDay, shiftHours: tt.shiftHours, shiftsPerDay: tt.shiftsPerDay, utilization: tt.utilization, pickers: tt.pickers, growth: Fi.growth / 100, years: Fi.horizon, peakFactor: Fi.peak, positions: active || null, occupied: oc ? oc.zero + oc.stocked + oc.full + oc.over : 0, stockGrowth: Fi.stockGrowth / 100 });
      A.rerender();
    } else if (k === 'reprun') {
      L.rep.pickLevels = Math.max(1, +document.getElementById('labPl').value || 1);
      L.rep.res = mark(OP.replenishment(p, store.stock.plan, A.orders().lines, A.daysInData() || 1, { pickLevels: L.rep.pickLevels, taskMin: s.time.moveMin })); A.rerender();
    } else if (k === 'repcsv') {
      csv([['sku', 'gunluk_talep', 'gozde_miktar', 'yedek_miktar', 'yedek_tasiyici', 'karsilama_gun', 'ikmal_gun', 'uyari']].concat(L.rep.res.rows.map(function (r) { return [r.sku, U.round(r.daily, 2), r.pickQty, r.resQty, r.resCarriers, isFinite(r.cover) ? U.round(r.cover, 2) : '', U.round(r.tasksPerDay, 2), r.flag]; })), 'wdl-ikmal.csv');
    } else if (k === 'rulerun') {
      var Rr = L.rules, lst = RULES(); Rr.a = +document.getElementById('rlA').value || 0; Rr.b = +document.getElementById('rlB').value || 0;
      if (Rr.a === Rr.b) throw new Error(__('Kural kıyası: iki farklı kural seçin.'));
      run(__('Kurallar blok blok karşılaştırılıyor…'), function () {
        Rr.res = null; A.readTime(); var asg = A.assignmentFor(s.pickSource).assignment, ctx = A.baseCtx();
        Rr.res = mark(AN.compareRules(ctx, Object.assign({ assignment: asg }, lst[Rr.a]), Object.assign({ assignment: asg }, lst[Rr.b]), A.simOpts({ heat: false }), s.time, {}));
      });
    } else if (k === 'affrun') {
      run(__('İki takas yerleşimi kuruluyor…'), function () {
        L.aff.res = null; var ctx = A.baseCtx(); L.aff.res = mark(AN.affinityCompare(ctx, SL.currentAssignment(p, store.stock.plan), { lambda: s.lambda, iters: s.iters }, A.simOpts({ heat: false }), 5));
      });
    } else if (k === 'eventlog') {
      A.readTime(); var a2 = A.assignmentFor(s.pickSource), res2 = PK.simulate(Object.assign({ assignment: a2.assignment }, A.baseCtx()), A.simOpts({ heat: false, keepRoutes: 2000, maxOrders: 5000 }));
      var ev = OP.eventLog(res2, s.time, L.cong.res ? L.cong.res.pickers : 1);
      csv([['case_id', 'activity', 'resource', 'start_timestamp', 'end_timestamp', 'orders', 'skus']].concat(ev.map(function (e) { return [e.caseId, e.activity, e.resource, e.start, e.end, e.orders, e.stop]; })), 'wdl-olay-gunlugu.csv');
    } else if (k === 'congrun') {
      var C = L.cong; C.pickers = Math.max(1, +document.getElementById('labCp').value || 1); C.narrow = +document.getElementById('labCn').value || 0; C.factor = Math.max(0, Math.min(1, +document.getElementById('labCf').value || 0));
      run(__('Turlar ve koridor çakışmaları hesaplanıyor…'), function () {
        C.res = null; A.readTime(); var a = A.assignmentFor(s.pickSource), res = PK.simulate(Object.assign({ assignment: a.assignment }, A.baseCtx()), A.simOpts({ heat: false, keepRoutes: 2000, maxOrders: 5000 }));
        C.res = mark(OP.congestion(res, s.time, C.pickers, { narrowWidth: C.narrow, blockFactor: C.factor }));
      });
    } else if (k === 'shiftrun') {
      var F = L.shift; F.res = null; F.profile = document.getElementById('labSp').value; F.start = +document.getElementById('labSs').value || 0; F.cutoff = +document.getElementById('labSc').value || 24; F.custom = document.getElementById('labSx').value;
      var cust = F.profile === 'custom' ? F.custom.split(/[,; ]+/).filter(Boolean).map(Number) : null;
      if (cust && (cust.length !== 24 || cust.some(function (x) { return !(x >= 0); }))) throw new Error(__('Özel profil: 24 adet 0 veya pozitif sayı girin.'));
      var tm = TM.compute(s.lastPick.res.totals, s.time, A.daysInData()), pk = s.time.pickers || Math.max(1, Math.ceil(tm.resources.neededPerShift || 1));
      F.res = mark(OP.shiftFlow({ dailyOrders: tm.dailyOrders, perOrderSec: tm.perOrderSec, pickers: pk, shiftStart: F.start, shiftHours: s.time.shiftHours, shiftsPerDay: s.time.shiftsPerDay, utilization: s.time.utilization, profile: F.profile, custom: cust, cutoffHour: F.cutoff }), s.lastPick.st);   // kaynağı toplama sonucu: o eskiyse bu da eskidir
      A.rerender();
    } else if (k === 'calimp') {
      WDL.importer.open({ title: __('Toplama kaydı içe aktar (kalibrasyon)'), fields: [
        { key: 'user', label: __('Kullanıcı / toplayıcı'), required: true, aliases: ['kullanici', 'toplayici', 'personel', 'user', 'operator'] },
        { key: 'time', label: __('Zaman (tarih saat)'), required: true, aliases: ['zaman', 'tarihsaat', 'saat', 'time', 'timestamp', 'islemzamani'] },
        { key: 'address', label: __('Adres kodu'), required: true, aliases: ['adres', 'adreskodu', 'lokasyon', 'location', 'raf'] },
        { key: 'qty', label: __('Adet'), aliases: ['adet', 'miktar', 'qty'] },
        { key: 'tour', label: __('Tur / görev no'), aliases: ['tur', 'turno', 'gorev', 'gorevno', 'task', 'wave'] }],
        onDone: function (arr, name) { var rows = WDL.importer.toObjects(arr); L.calib.rows = rows; L.calib.name = name; L.calib.synthetic = false; L.calib.res = null; s.msg = __('{0} kayıt satırı alındı ({1}).', [rows.length, name]); A.rerender(); } });
    } else if (k === 'calsyn') {
      var res2 = PK.simulate(Object.assign({ assignment: A.assignmentFor(s.pickSource).assignment }, A.baseCtx()), A.simOpts({ heat: false, keepRoutes: 400, maxOrders: 400 }));
      L.calib.rows = TK.syntheticLog(p, res2, { speedMps: 1.1, perStopSec: 9, perLineSec: 14, perUnitSec: 1.5 }, 11); L.calib.res = null; L.calib.synthetic = true; L.calib.name = 'sentetik';
      s.msg = __('Sentetik kayıt üretildi (gerçek değerler: hız 1,1 m/sn · durak 9 sn · satır 14 sn · adet 1,5 sn). Kalibrasyonun bunları bulması beklenir.'); A.rerender();
    } else if (k === 'calrun2') {
      L.calib.gap = Math.max(1, +document.getElementById('labKg').value || 10);
      var tt = s.time; run(__('Kalibre ediliyor…'), function () { L.calib.res = null; L.calib.res = TK.calibrate(p, L.calib.rows, { gapMin: L.calib.gap, graph: A.baseCtx().graph, current: { speedMps: tt.profiles[tt.profile].speedMps, perStopSec: tt.perStopSec, perLineSec: tt.perLineSec, perUnitSec: tt.perUnitSec } }); });
    } else if (k === 'calapply') {
      var c = L.calib.res, t = s.time;
      if (c.speedMps) t.profiles[t.profile].speedMps = U.round(c.speedMps, 2);
      t.perStopSec = U.round(c.perStopSec, 1); t.perLineSec = U.round(c.perLineSec, 1); t.perUnitSec = U.round(c.perUnitSec, 2);
      // R16.5 Kalibrasyon kaydı: model güveni rozetinde ve raporda görünür
      t.calibration = { at: new Date().toISOString(), source: L.calib.synthetic ? 'synthetic' : 'log', name: L.calib.name || '', n: c.n, testMape: c.test ? c.test.mape : c.mape, r2: c.test ? c.test.r2 : c.r2 };
      A.saveCfg(); s.msg = __('Kalibrasyon değerleri genel profile uygulandı. Toplama tiplerindeki özel değerler değişmedi.'); A.rerender();
    } else if (k === 'prlabels') {
      var f = document.getElementById('labLa').value, ids = f.trim() ? WDL.addressing.aislesFromText(p, f).ids : null, set = ids ? {} : null; if (ids) ids.forEach(function (i) { set[i] = 1; });
      var ad = Object.values(p.addresses).filter(function (a) { return a.status !== 'inactive' && (!set || set[a.aisleId]); }).sort(function (a, b) { return a.code.localeCompare(b.code, 'tr', { numeric: true }); });
      if (!ad.length) throw new Error(__('"{0}" ile eşleşen koridorda adres yok; etiket dosyası indirilmedi.', [f.trim() || '—']));
      dl(TK.labelsHtml(p, ad), 'wdl-adres-etiketleri.html');
    } else if (k === 'prwork') {
      var scn = s.scenarios.filter(function (x) { return x.id === document.getElementById('labWo').value; })[0], pp = A.pickPathInfo();
      var mv = scn.moveList.map(function (m) { return Object.assign({ from: m.from || (Object.values(p.addresses).filter(function (a) { return a.code === m.fromCode; })[0] || {}).id }, m); });
      dl(TK.workOrderHtml(scn.name, mv, pp ? pp.seq : null, { plan: p, stockSet: store.stock.plan }), 'wdl-is-emri.html');
    } else if (k === 'prpick') {
      var ti = +document.getElementById('labPt').value, tr = s.lastPick.res.tours[ti];
      dl(TK.pickListHtml(p, s.lastPick.res, tr, __('Tur {0}', [ti + 1])), 'wdl-toplama-listesi-tur-' + (ti + 1) + '.html');
    } else return false;
    return true;
  }

  /** R16.5 Model güveni: kalibrasyon kaydına göre rozet (rapor ve panoda da kullanılır) */
  function confidence(t) {
    var c = t && t.calibration;
    if (!c) return { level: 'none', label: __('Kalibre edilmedi'), text: __('Süre parametreleri varsayılan/geçici değerler; sonuçlar yön göstericidir, mutlak değerleri saha verisiyle doğrulanmadı.') };
    if (c.source === 'synthetic') return { level: 'synthetic', label: __('Sentetik kayıtla denendi'), text: __('Kalibrasyon sentetik kayıtla yapıldı — gerçek saha doğrulaması değildir.') };
    var lv = c.testMape <= WDL.toolsKit.CALIB.good ? 'good' : c.testMape <= WDL.toolsKit.CALIB.fair ? 'fair' : 'poor';
    return { level: lv, label: lv === 'good' ? __('Kalibre — güvenilir') : lv === 'fair' ? __('Kalibre — orta') : __('Kalibre — zayıf'), text: __('{0} gerçek tur, ayrılmış turlarda ortalama hata %{1} ({2}{3}).', [c.n, Math.round(100 * c.testMape), new Date(c.at).toLocaleDateString('tr-TR'), c.name ? ', ' + c.name : '']) };
  }
  function confidenceBadge(t) { var c = confidence(t), col = { none: '#b54708', synthetic: '#b54708', good: '#067647', fair: '#b54708', poor: '#b42318' }[c.level]; return '<div class="info" style="border-left:4px solid ' + col + '"><b>' + __('Model güveni: {0}', [esc(c.label)]) + '</b> — ' + esc(c.text) + '</div>'; }

  WDL.labViews = { confidence: confidence, confidenceBadge: confidenceBadge, resultsCards: resultsCards, pickingCards: pickingCards, renderDiff: renderDiff, onDiffClick: onDiffClick, onClick: onClick, onChange: onChange, state: L };
})(globalThis.WDL = globalThis.WDL || {});
