/*
 * WDL — Günlük Akış sayfası (R24): bütün operasyonlar aynı saatte. Hesap src/core/dayFlow.js.
 * Girdiler öteki ekranlardan gelir (sipariş ve rota: Toplama; araç: Mal Kabul; dalga ve kapı: Sevkiyat); burada yalnız
 * kaynak sayıları ve kurallar seçilir. Boş kutu öteki ekrandaki değeri kullanır, değer kutunun içinde soluk yazar.
 */
(function (WDL) {
  'use strict';
  var store = WDL.store, FL = WDL.flows, DF = WDL.dayFlow, TM = WDL.timeModel, U = WDL.util;
  var D = { date: '', pickers: '', forklifts: '', inDocks: '', outDocks: '', packers: '', packSec: DF.DEFAULTS.packSec, pickRule: 'due', forkRule: 'ready', replRule: 'demand', spread: false, res: null, bn: null, rules: null, d: null, r: null, msg: '', open: false, at: null };
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function n1(x) { return x === null || x === undefined || !isFinite(x) ? '—' : U.round(x, 1).toLocaleString('tr-TR'); }
  function n0(x) { return Math.round(x).toLocaleString('tr-TR'); }
  function hm(h) { if (h === null || h === undefined || !isFinite(h)) return '—'; var m = Math.round(h * 60), g = Math.floor(m / 1440), t = String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); return g ? __('{0} (+{1} gün)', [t, g]) : t; }
  function S() { return WDL.simViews.state; }
  function api() { return WDL.simViews.api; }

  function dates() { var m = {}; api().orders().lines.forEach(function (l) { if (l.date) m[l.date] = 1; }); return Object.keys(m).sort(); }
  function outOpts() {
    var O = WDL.flowViews.state.out, s = S(), v = function (x) { return x === '' || x === null ? null : x; };
    var waves = String(O.waves).split(/[,; ]+/).filter(Boolean).map(FL.hourOf);
    if (!waves.length || waves.some(function (x) { return !(x >= 0 && x <= 24); })) throw new Error(__('Çıkış saatleri 0–24 arası olmalı (ör. 12, 14:30, 18).'));
    return { waves: waves, shiftStart: O.shiftStart, pickers: v(D.pickers) || s.time.pickers || 4, perOrderSec: v(O.perOrderSec) || 90, palletFill: O.palletFill || 0.8, linesPerPallet: O.linesPerPallet || 40, loadMin: O.loadMin,
      docks: v(D.outDocks) || v(O.docks), waveCapPallets: v(O.waveCap), maxWaitWaves: v(O.maxWait) === null ? FL.DEFAULTS.outbound.maxWaitWaves : O.maxWait };
  }
  function auto() {
    var p = store.plan, I = WDL.flowViews.state.inb, O = WDL.flowViews.state.out, recv = FL.areaOf(p, 'receiving')[0], ship = FL.areaOf(p, 'shipping')[0];
    return { pickers: S().time.pickers || null, forklifts: I.forklifts || 1, inDocks: I.docks || Math.max(1, FL.doorsNear(p, recv)), outDocks: O.docks || Math.max(1, FL.doorsNear(p, ship)) };
  }

  // ---------------- form ----------------
  function num(id, label, v, ph, step) { return '<div class="field"><label for="df_' + id + '">' + label + '</label><input type="number" id="df_' + id + '" data-df="' + id + '" min="0" step="' + (step || 1) + '" value="' + esc(v) + '" placeholder="' + esc(ph) + '"></div>'; }
  function sel(id, label, opts, v) { return '<div class="field"><label for="df_' + id + '">' + label + '</label><select id="df_' + id + '" data-df="' + id + '">' + Object.keys(opts).map(function (k) { return '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + esc(opts[k]) + '</option>'; }).join('') + '</select></div>'; }

  function render(el) {
    if (S().busy) { el.innerHTML = '<div class="page"><h1>' + __('Hesaplanıyor…') + '</h1><p>' + esc(S().busy) + '</p></div>'; return; }
    var h = '<div class="page"><h1>' + __('Günlük Akış') + '</h1><p class="lead">' + __('Mal kabul, yerleştirme, ikmal, toplama, paketleme ve yükleme aynı saatte çalışır; bir adımın gecikmesi sonrakine geçer. Darboğazı ve zamanın nereye gittiğini gösterir.') + '</p>';
    var miss = WDL.flowViews.prereq(true);
    if (miss.length) { el.innerHTML = h + WDL.flowViews.missBox(miss) + '</div>'; return; }
    var a = auto(), ds = dates(), I = WDL.flowViews.state.inb, trucks = I.rows ? new Set(I.rows.map(function (x) { return x.truck; })).size : 0;
    var custom = D.packSec !== DF.DEFAULTS.packSec || D.pickRule !== 'due' || D.forkRule !== 'ready' || D.replRule !== 'demand' || D.spread;
    h += '<div class="card"><div class="form" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">' + (ds.length ? '<div class="field"><label for="df_date">' + __('Gün') + '</label><select id="df_date" data-df="date"><option value="">' + __('En yoğun gün') + '</option>' + ds.map(function (d) { return '<option' + (d === D.date ? ' selected' : '') + '>' + d + '</option>'; }).join('') + '</select></div>' : '')
      + num('pickers', __('Toplamacı'), D.pickers, a.pickers || __('boş = iş yükünden')) + num('forklifts', __('Forklift'), D.forklifts, a.forklifts) + num('inDocks', __('Mal kabul kapısı'), D.inDocks, a.inDocks) + num('outDocks', __('Yükleme kapısı'), D.outDocks, a.outDocks) + num('packers', __('Paketleyici'), D.packers, __('boş = yok')) + '</div>'
      + '<p class="hint" data-df-inb="1">' + (trucks ? __('Mal kabul: {0} araç, {1} palet ({2}).', [trucks, I.rows.length, esc(I.name)]) : __('Mal kabul verisi yok: gün yalnız sevkiyat tarafıyla hesaplanır.')) + ' <button type="button" class="btn" data-dfb="syn">' + (trucks ? __('Yeniden sentetik üret') : __('Sentetik araç üret')) + '</button> <a href="#" data-go="inbound">' + __('Mal Kabul ekranı') + '</a></p>'
      + '<details' + (D.open || custom ? ' open' : '') + ' data-df-more="1"><summary><b>' + __('Kurallar') + '</b> <span class="hint">' + __('sıralama, öncelik, ikmal ve paketleme süresi') + '</span></summary><div class="form" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr));margin-top:8px">'
      + sel('pickRule', __('Toplama sırası'), DF.RULES.pick, D.pickRule) + sel('forkRule', __('Forklift önceliği'), DF.RULES.fork, D.forkRule) + sel('replRule', __('İkmal ne zaman'), DF.RULES.repl, D.replRule) + num('packSec', __('Sipariş başı paketleme (sn)'), D.packSec, DF.DEFAULTS.packSec) + '</div><label class="check" style="margin-top:6px"><input type="checkbox" data-df="spread"' + (D.spread ? ' checked' : '') + '> ' + __('Siparişler gün içinde dalga dalga gelsin (kapalı: hepsi vardiya başında hazır)') + '</label></details>'
      + '<div class="btnrow"><button type="button" class="btn primary" data-dfb="run">' + __('Günü çalıştır') + '</button></div></div>';
    if (D.res) h += result();
    var t = D.msg; D.msg = ''; if (t) WDL.ui.notice(t);
    el.innerHTML = h + (t ? '<div class="info">' + esc(t) + '</div>' : '') + '</div>';
  }

  // ---------------- sonuç ----------------
  var PART = [['stock', __('Ürün bekleme (ikmal, mal kabul)'), 'w'], ['picker', __('Toplamacı bekleme'), 'w'], ['walk', __('Yürüme'), 'm'], ['handle', __('Ürünü alma'), 'v'], ['loss', __('Mola ve kayıp (verimlilik payı)'), 'w'], ['packWait', __('Paketleyici bekleme'), 'w'], ['pack', __('Paketleme'), 'v'], ['truck', __('Araç saatini bekleme'), 'w'], ['load', __('Yükleme'), 'm']];
  var KIND = { v: [__('değer katan'), '#067647'], m: [__('gerekli hareket'), '#256abf'], w: [__('bekleme / kayıp'), '#d06a1b'] };

  /** Yalın bakış: en büyük kayıp ve makine/kişi eklemeden denenecek şey. Alma ve paketleme değer katar, burada aranmaz. */
  var LEVER = {
    stock: __('ikmali vardiya başına almak, gözü günlük ihtiyaca göre büyütmek'), picker: __('siparişi gün içine yaymak ya da toplama sırasını değiştirmek'), walk: __('çok istenen ürünü çıkışa yaklaştırmak (Adresleme Simülasyonu) ve siparişleri partilemek'),
    loss: __('mola ve bekleme nedenlerini sahada ölçmek'), packWait: __('paketlemeyi toplamayla aynı hıza getirmek'), truck: __('toplamayı çıkış saatine yaklaştırmak ya da daha sık araç çıkarmak'), load: __('paletleri yükleme sırasına göre dizmek')
  };
  function waste() {
    var x = D.res, best = null; PART.forEach(function (p) { if (p[2] !== 'v' && LEVER[p[0]] && (!best || x.parts[p[0]] > x.parts[best[0]])) best = p; });
    return x.done && best && x.parts[best[0]] > 0 ? { key: best[0], label: best[1], share: x.avgLeadH ? x.parts[best[0]] / x.avgLeadH : 0, lever: LEVER[best[0]] } : null;
  }

  /** Tek cümlelik sonuç: gün yetişti mi, neyi değiştirmek işe yarar */
  function verdict() {
    var x = D.res, b = D.bn, bad = x.unfinished || x.lateMin > 0.5;
    var t = x.unfinished ? __('{0} sipariş vardiyaya sığmadı.', [x.unfinished]) : x.lateMin > 0.5 ? __('Bütün siparişler bitti, ama {0} dalga toplam {1} dk geç çıktı.', [x.lateWaves, n0(x.lateMin)]) : __('Bütün siparişler zamanında çıktı.');
    var k = b.key ? b.rows[0] : null, g = '';
    if (k && bad) g = __('Darboğaz: {0}. Bir tane daha ({1} → {2}) olursa', [k.label, k.from, k.from + 1]) + ' ' + (k.unfinished ? __('bitmeyen sipariş {0} azalır.', [-k.unfinished]) : k.lateMin < -0.5 ? __('gecikme {0} dk azalır.', [n0(-k.lateMin)]) : __('ortalama akış süresi {0} dk kısalır.', [n0(-k.leadMin)]));
    else if (bad) g = __('Tek bir kaynak eklemek bunu düzeltmiyor; kuralları, vardiya süresini ya da çıkış saatlerini deneyin.');
    else if (k) g = __('Kaynak eklemeye gerek yok. En çok kısaltan yer: {0} (akış süresi {1} dk azalır).', [k.label, n0(-k.leadMin)]);
    return { bad: bad, text: t, more: g };
  }

  /** Günü etkileyen ama toplama damgasında olmayan ayarlar: süre ve kaynak değerleri, mal kabul ve sevkiyat ekranı */
  function setKey() { var I = WDL.flowViews.state.inb, O = WDL.flowViews.state.out, f = function (o) { var q = {}; Object.keys(o).forEach(function (k) { if (['rows', 'res', 'days', 'day', 'dayOpen'].indexOf(k) < 0) q[k] = o[k]; }); return q; }; return JSON.stringify([S().time, f(I), I.rows ? I.rows.length : 0, f(O), S().batchSize, S().batching, S().strategy, S().pickSource, ['date', 'pickers', 'forklifts', 'inDocks', 'outDocks', 'packers', 'packSec', 'pickRule', 'forkRule', 'replRule', 'spread'].map(function (k) { return D[k]; })]); }
  function staleBox() { var t = api().staleNote(D.st); return t || (D.key !== setKey() ? '<div class="info warn" data-stale="1" style="margin:8px 0">' + __('{0}Bu sonuç güncel değil:{1} süre, kaynak ya da kural ayarları değişti. Yeniden çalıştırın.', ['<b>', '</b>']) + '</div>' : ''); }

  function kpi(b, s, c, id) { return '<div><b' + (id ? ' data-dfk="' + id + '"' : '') + (c ? ' style="color:' + c + '"' : '') + '>' + b + '</b><span>' + s + '</span></div>'; }
  function result() {
    var x = D.res, d = D.d, v = verdict(), lead = x.avgLeadH || 1, from = Math.floor(x.open), to = Math.min(24, Math.ceil(Math.max(x.finish || 0, x.r.end)));
    var h = '<h3 style="margin-top:20px" data-result="day" tabindex="-1">' + (d.date ? __('Sonuç — {0}', [d.date]) : __('Sonuç')) + '</h3>' + staleBox() + '<div class="info' + (v.bad ? ' warn' : '') + '" data-dfv="1"><b>' + v.text + '</b> ' + v.more + '</div>';
    h += '<div class="kpi">' + kpi(x.done + ' / ' + (x.orders + d.noStockOrders), __('biten / toplam sipariş'), x.unfinished || d.noStockOrders ? 'var(--danger)' : '', 'done') + kpi(hm(x.finish), __('son yüklemenin bitişi')) + kpi(n0(x.lateMin) + ' ' + __('dk'), __('toplam gecikme ({0} dalga)', [x.lateWaves]), x.lateMin > 0.5 ? 'var(--danger)' : '', 'late') + kpi(TM.fmtDuration(x.avgLeadH * 3600), __('sipariş akış süresi (gelişten yüklemeye)')) + kpi(U.pctText(x.valueShare), __('değer katan zaman'), '', 'value') + kpi(x.r.pickers, D.autoPick ? __('toplamacı (iş yükünden hesaplandı)') : __('toplamacı')) + '</div>';
    var w = [];
    if (d.noStockOrders) w.push(__('{0} siparişin ürünü stokta yok; güne alınmadı.', [d.noStockOrders]));
    if (d.unfoundLines) w.push(__('{0} satırın ürünü hiçbir adreste yok.', [d.unfoundLines]) + (d.unfoundToday ? ' ' + __('Bunların {0} tanesi bugün gelen araçlarda var, ama toplama adresi tanımlı değil.', [d.unfoundToday]) : ''));
    if (x.shortUnits) w.push(__('{0} adet eksik toplandı: gözde, yedekte ve gelen araçlarda yeterli ürün yok.', [n0(x.shortUnits)]));
    if (x.putawayLeft) w.push(__('{0} palet vardiya sonunda hâlâ yerleştirilmedi.', [x.putawayLeft]));
    if (x.noSpace) w.push(__('{0} palete boş adres yok.', [x.noSpace]));
    if (w.length) h += '<div class="info warn"><ul style="margin:0 0 0 18px">' + w.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul></div>';
    // Darboğaz tablosu
    h += '<h3 style="margin-top:16px">' + __('Darboğaz: bir tane daha eklersem ne değişir?') + '</h3><div style="overflow:auto"><table class="simple" data-dft="bn"><tr><th>' + __('Kaynak') + '</th><th>' + __('Şimdi') + '</th><th>' + __('Doluluk') + '</th><th>' + __('Ortalama bekleyen iş süresi') + '</th><th>' + __('Bitmeyen sipariş') + '</th><th>' + __('Gecikme') + '</th><th>' + __('Akış süresi') + '</th></tr>' + D.bn.rows.map(function (r, i) {
      var st = x.stages.filter(function (q) { return q.key === r.key; })[0], hit = r.key === D.bn.key;
      return '<tr' + (hit ? ' style="background:var(--warn-weak)"' : '') + '><td><b>' + esc(r.label) + '</b>' + (hit ? ' <span class="badge">' + (v.bad ? __('darboğaz') : __('en etkili')) + '</span>' : '') + '</td><td>' + r.from + ' → ' + (r.from + 1) + '</td><td>' + U.pctText(st.util) + '</td><td>' + n0(st.avgWaitMin) + ' ' + __('dk') + '</td><td>' + signed(r.unfinished, '') + '</td><td>' + signed(r.lateMin, ' ' + __('dk')) + '</td><td>' + signed(r.leadMin, ' ' + __('dk')) + '</td></tr>';
    }).join('') + '</table></div><p class="hint">' + __('Her satır günün yeniden çalıştırılmış hâlidir. Dolu görünen kaynak her zaman darboğaz değildir; ölçü, ekleyince sonucun değişip değişmediğidir (R24.9).') + '</p>';
    // Saatlik doluluk
    h += '<h3 style="margin-top:16px">' + __('Saat saat doluluk') + '</h3><div style="overflow:auto"><table class="simple dayheat"><tr><th></th>'; for (var i = from; i < to; i++) h += '<th style="text-align:center;padding:4px 2px">' + i + '</th>'; h += '</tr>' + x.stages.map(function (q) {
      var c = ''; for (var i = from; i < to; i++) { var u = q.hours[i] || 0; c += '<td style="text-align:center;padding:6px 2px;background:rgba(37,106,191,' + U.round(0.06 + 0.8 * Math.min(1, u), 2) + ');color:' + (u > 0.55 ? '#fff' : 'inherit') + '" title="' + __a('{0} · {1}:00 · doluluk {2}', [q.label, i, U.pctText(u)]) + '">' + (u > 0.005 ? Math.round(100 * u) : '') + '</td>'; } return '<tr><td><b>' + esc(q.label) + '</b></td>' + c + '</tr>'; }).join('') + '</table></div><p class="hint">' + __('Hücre: o saatte kaynağın yüzde kaçı çalışıyor.') + '</p>';
    // Akış süresi
    h += '<h3 style="margin-top:16px">' + __('Bir siparişin zamanı nereye gidiyor?') + '</h3><div style="display:flex;height:22px;border-radius:4px;overflow:hidden" role="img" aria-label="' + __a('Akış süresi dağılımı') + '">' + PART.map(function (p) { return '<span title="' + esc(p[1]) + '" style="width:' + (100 * x.parts[p[0]] / lead).toFixed(2) + '%;background:' + KIND[p[2]][1] + ';box-shadow:inset -1px 0 #fff"></span>'; }).join('') + '</div><table class="simple" data-dft="parts"><tr><th>' + __('Adım') + '</th><th>' + __('Tür') + '</th><th>' + __('Ortalama') + '</th><th>' + __('Pay') + '</th></tr>' + PART.filter(function (p) { return x.parts[p[0]] > 1e-4; }).map(function (p) { return '<tr><td>' + p[1] + '</td><td style="color:' + KIND[p[2]][1] + '">' + KIND[p[2]][0] + '</td><td>' + TM.fmtDuration(x.parts[p[0]] * 3600) + '</td><td>' + U.pctText(x.parts[p[0]] / lead) + '</td></tr>'; }).join('') + '</table>';
    var ws = waste(); if (ws) h += '<div class="info" data-dfw="1">' + __('{0}En büyük kayıp: {1}{2} (sürenin {3} kadarı). Denenebilir: {4}.', ['<b>', ws.label, '</b>', U.pctText(ws.share), ws.lever]) + '</div>';
    var L = x.labor, cap = L.walkH + L.handleH + L.lossH + L.idleH || 1;
    h += '<p class="hint" data-dft="labor">' + __('Toplamacı zamanı: %{0} yürüme, %{1} alma, %{2} mola ve kayıp, %{3} boş. Forklift: {4} sa yerleştirme, {5} sa ikmal ({6} görev).', [Math.round(100 * L.walkH / cap), Math.round(100 * L.handleH / cap), Math.round(100 * L.lossH / cap), Math.round(100 * L.idleH / cap), n1(L.putH), n1(L.replH), x.replTasks]) + '</p>';
    h += '<details class="card"><summary><b>' + __('Dalgalar') + '</b></summary><table class="simple"><tr><th>' + __('Çıkış') + '</th><th>' + __('Sipariş') + '</th><th>' + __('Palet') + '</th><th>' + __('Hazır') + '</th><th>' + __('Yükleme') + '</th><th>' + __('Durum') + '</th></tr>' + x.waves.map(function (q) { return '<tr><td><b>' + hm(q.departure) + '</b></td><td>' + q.orders + (q.left ? ' <span style="color:var(--danger)">' + __('({0} bitmedi)', [q.left]) + '</span>' : '') + '</td><td>' + q.pallets + '</td><td>' + hm(q.ready) + '</td><td>' + (q.loadEnd === undefined ? '—' : hm(q.loadStart) + '–' + hm(q.loadEnd)) + '</td><td>' + (q.lateMin > 0.5 ? '<b style="color:var(--danger)">' + __('{0} dk gecikme', [n0(q.lateMin)]) + '</b>' : q.orders ? __('zamanında') : '—') + '</td></tr>'; }).join('') + '</table></details>';
    h += '<h3 style="margin-top:16px">' + __('Kaynak eklemeden: kuralları dene') + '</h3>' + (D.rules ? rulesTable() : '<p class="hint">' + __('Toplama sırası, forklift önceliği ve ikmal zamanının 18 birleşimi aynı günde denenir.') + '</p>') + '<div class="btnrow"><button type="button" class="btn" data-dfb="rules">' + (D.rules ? __('Yeniden dene') : __('18 kuralı dene')) + '</button></div>';
    return h;
  }
  function signed(v, unit) { return Math.abs(v) < 0.5 ? '<span class="hint">' + __('değişmez') + '</span>' : '<b style="color:' + (v < 0 ? 'var(--ok)' : 'var(--danger)') + '">' + (v > 0 ? '+' : '−') + n0(Math.abs(v)) + unit + '</b>'; }
  function rulesTable() {
    var T = D.rules, cur = T.filter(function (t) { return t.current; })[0], gain = DF.compare(T[0], cur) < 0, R = DF.RULES, list = T.slice(0, 5); if (list.indexOf(cur) < 0) list.push(cur);
    return '<div class="info" data-dfr="1">' + (gain ? __('En iyi birleşim: {0}, {1}, {2}.', [R.pick[T[0].pickRule], R.fork[T[0].forkRule], R.repl[T[0].replRule]].map(function (t) { return t.toLocaleLowerCase(window.DIL === 'en' ? 'en' : 'tr'); })) : __('Şimdiki kurallar bu gün için zaten en iyisi.')) + '</div><div style="overflow:auto"><table class="simple"><tr><th>' + __('Toplama sırası') + '</th><th>' + __('Forklift önceliği') + '</th><th>' + __('İkmal ne zaman') + '</th><th>' + __('Bitmeyen sipariş') + '</th><th>' + __('Gecikme') + '</th><th>' + __('Akış süresi') + '</th><th></th></tr>' + list.map(function (t) {
      return '<tr' + (t.current ? ' style="background:var(--accent-weak)"' : '') + '><td>' + R.pick[t.pickRule] + '</td><td>' + R.fork[t.forkRule] + '</td><td>' + R.repl[t.replRule] + '</td><td>' + t.unfinished + '</td><td>' + n0(t.lateMin) + ' ' + __('dk') + '</td><td>' + TM.fmtDuration(t.avgLeadH * 3600) + '</td><td>' + (t.current ? __('şimdiki') : '<button type="button" class="btn" data-dfb="use" data-rule="' + [t.pickRule, t.forkRule, t.replRule].join(',') + '">' + __('Kullan') + '</button>') + '</td></tr>'; }).join('') + '</table></div>';
  }

  // ---------------- çalıştırma ----------------
  function read() { document.querySelectorAll('[data-df]').forEach(function (i) { var k = i.getAttribute('data-df'); D[k] = i.type === 'checkbox' ? i.checked : i.type === 'number' ? (i.value === '' ? '' : Number(i.value)) : i.value; }); var m = document.querySelector('[data-df-more]'); if (m) D.open = m.open; }
  function need(v, label, min, max, whole) { if (v === '') return; if (!(v >= min && v <= max) || (whole && !Number.isInteger(v))) throw new Error(whole ? __('{0} {1}–{2} arasında tam sayı olmalı.', [label, min, max]) : __('{0} {1} ile {2} arasında olmalı.', [label, min, max])); }

  function compute() {
    var s = S(), A = api(), a = auto(), t = s.time, I = WDL.flowViews.state.inb;
    D.res = D.bn = D.rules = null;   // hatalı girişte eski sonuç ekranda kalmasın
    need(D.pickers, __('Toplamacı'), 1, 500, true); need(D.forklifts, __('Forklift'), 1, 200, true); need(D.inDocks, __('Mal kabul kapısı'), 1, 200, true); need(D.outDocks, __('Yükleme kapısı'), 1, 200, true); need(D.packers, __('Paketleyici'), 0, 500, true); need(D.packSec, __('Sipariş başı paketleme (sn)'), 0, 3600);
    var ctx = Object.assign({ assignment: A.assignmentFor(s.pickSource).assignment }, A.baseCtx()), op = outOpts(), days = FL.outboundDays(ctx, op);
    if (!days.days.length) throw new Error(__('Seçilen dönemde sipariş yok.'));
    var day = D.date && days.days.filter(function (x) { return x.date === D.date; })[0];
    if (!day) day = days.days.slice().sort(function (x, y) { return y.res.pallets - x.res.pallets || y.res.orders - x.res.orders; })[0];
    var d = DF.prepare(ctx, day, { rows: I.rows, inbound: { docks: D.inDocks || a.inDocks, unloadMin: I.unloadMin, checkMin: I.checkMin, forklifts: D.forklifts || a.forklifts, speedMps: I.speedMps || 2.2, handleSec: I.handleSec, liftSecPerLevel: I.liftSecPerLevel, rule: I.rule },
      pickLevels: WDL.labViews.state.rep.pickLevels, simOpts: A.simOpts({ heat: false }), time: t, spread: D.spread });
    var start = op.shiftStart, len = t.shiftHours * t.shiftsPerDay, end = Math.min(start + len, 30), autoN = Math.max(1, Math.ceil(d.workH / len));
    D.autoPick = !(D.pickers || a.pickers);
    var r = { inDocks: D.inDocks || a.inDocks, forklifts: D.forklifts || a.forklifts, pickers: D.pickers || a.pickers || autoN, packers: D.packers || 0, outDocks: D.outDocks || a.outDocks, start: start, end: end,
      unloadH: (Number(I.unloadMin) + Number(I.checkMin)) / 60, replH: t.moveMin / 60, packH: (D.packSec === '' ? DF.DEFAULTS.packSec : D.packSec) / 3600, loadH: op.loadMin / 60, pickRule: D.pickRule, forkRule: D.forkRule, replRule: D.replRule };
    D.d = d; D.r = r; D.res = DF.run(d, r); D.bn = DF.bottleneck(d, r, D.res); D.st = A.stamp(); D.key = setKey(); D.at = Date.now(); D.plan = store.plan.id;
  }

  function onClick(e) {
    var b = e.target.closest('[data-dfb]'); if (!b) return; var k = b.getAttribute('data-dfb');
    read();
    if (k === 'syn') { var I = WDL.flowViews.state.inb; I.rows = FL.syntheticInbound(store.stock.plan, { trucks: I.trucks || 12, from: I.from, to: I.to }); I.name = __('sentetik'); I.res = null; D.msg = __('{0} araçlık örnek mal kabul üretildi.', [I.trucks || 12]); WDL.ui.rerenderView(); return; }
    if (k === 'use') { var q = b.getAttribute('data-rule').split(','); D.pickRule = q[0]; D.forkRule = q[1]; D.replRule = q[2]; k = 'run'; }
    api().busy(k === 'rules' ? __('Kurallar deneniyor…') : __('Gün çalışıyor…'), function () { try { if (k === 'rules') D.rules = DF.tryRules(D.d, D.r); else compute(); } catch (err) { D.msg = __('Hata: {0}', [err.message]); D.failed = true; } }, k === 'rules' ? null : 'day');
  }
  /** Genel Bakış ve rapor için: geçerli planın son günü (yoksa null) */
  function last() { return D.res && store.plan && D.plan === store.plan.id ? { res: D.res, bn: D.bn, d: D.d, st: D.st, stale: staleBox(), verdict: verdict(), waste: waste() } : null; }

  WDL.dayViews = { IDS: ['dayflow'], render: function (id, el) { WDL.simViews.ensure().then(function () { render(el); }); }, onClick: onClick, state: D, last: last, PART: PART, KIND: KIND };
})(globalThis.WDL = globalThis.WDL || {});
