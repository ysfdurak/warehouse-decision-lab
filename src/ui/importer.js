/*
 * WDL — İçe aktarma sihirbazı (P2.6): CSV / Excel dosyası → sütun eşleştirme → önizleme
 * Hangi sütunun hangi alana karşılık geldiğini kullanıcı seçer; başlık adları otomatik tahmin edilir.
 * Sonuç, ilgili içe aktarıcıya kanonik başlıklarla (ör. siparis_no;sku;miktar;tarih) verilir.
 */
(function (WDL) {
  'use strict';
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function norm(s) { return String(s || '').toLowerCase().replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/[^a-z0-9]/g, ''); }

  var FIELDS = {
    orders: [
      { key: 'siparis_no', label: __('Sipariş no'), required: true, aliases: ['siparis', 'siparisno', 'order', 'orderid', 'orderno', 'belgeno', 'ordernumber'] },
      { key: 'sku', label: __('SKU / ürün kodu'), required: true, aliases: ['urun', 'urunkodu', 'malzeme', 'malzemekodu', 'item', 'stokkodu', 'itemcode', 'productcode', 'article'] },
      { key: 'miktar', label: __('Miktar'), aliases: ['adet', 'qty', 'quantity', 'siparismiktari', 'units'] },
      { key: 'tarih', label: __('Tarih'), aliases: ['date', 'siparistarihi', 'belgetarihi', 'orderdate'] },
      { key: 'kanal', label: __('Kanal (mağaza / e-ticaret)'), aliases: ['channel', 'satiskanali', 'saleschannel'] }
    ],
    stock: [
      { key: 'palet_id', label: __('Palet / taşıyıcı kimliği'), required: true, aliases: ['palet', 'paletno', 'lpn', 'sscc', 'tasiyici', 'tasiyiciid', 'hu', 'palletid', 'pallet', 'carrierid', 'licenseplate'] },
      { key: 'adres', label: __('Adres kodu'), aliases: ['lokasyon', 'location', 'raf', 'adreskodu', 'locationcode', 'bin', 'binlocation'] },
      { key: 'sku', label: __('SKU / ürün kodu'), aliases: ['urun', 'urunkodu', 'malzeme', 'item', 'stokkodu', 'itemcode', 'productcode', 'article'] },
      { key: 'miktar', label: __('Miktar'), aliases: ['adet', 'qty', 'quantity', 'stok', 'units'] },
      { key: 'tip', label: __('Taşıyıcı tipi (palet/kutu)'), aliases: ['type', 'tasiyicitipi', 'carriertype'] },
      { key: 'agirlik_kg', label: __('Birim ağırlık (kg)'), aliases: ['agirlik', 'weight', 'kg', 'weightkg', 'unitweight', 'unitweightkg'] },
      { key: 'koli_ici_adet', label: __('Koli içi adet'), aliases: ['koliici', 'koliiciadet', 'casequantity', 'caseqty', 'pack', 'innerpack', 'unitspercarton', 'casepack', 'unitspercase'] },
      { key: 'yukseklik_m', label: __('Yükseklik (m)'), aliases: ['yukseklik', 'height', 'heightm'] }
    ],
    addresses: [
      { key: 'adres', label: __('Adres kodu'), required: true, aliases: ['lokasyon', 'location', 'adreskodu', 'kod', 'code', 'locationcode', 'bin', 'binlocation'] }
    ],
    skus: [
      { key: 'sku', label: __('SKU / ürün kodu'), required: true, aliases: ['urun', 'urunkodu', 'malzeme', 'item', 'stokkodu', 'itemcode', 'productcode', 'article'] },
      { key: 'ad', label: __('Ürün adı'), aliases: ['urunadi', 'name', 'tanim', 'aciklama', 'productname', 'description', 'itemname'] },
      { key: 'birim', label: __('Birim'), aliases: ['unit', 'olcubirimi', 'uom', 'unitofmeasure'] },
      { key: 'uzunluk_cm', label: __('Uzunluk (cm)'), aliases: ['uzunluk', 'length', 'boy', 'lengthcm'] },
      { key: 'genislik_cm', label: __('Genişlik (cm)'), aliases: ['genislik', 'width', 'en', 'widthcm'] },
      { key: 'yukseklik_cm', label: __('Yükseklik (cm)'), aliases: ['yukseklik', 'height', 'heightcm'] },
      { key: 'agirlik_kg', label: __('Birim ağırlık (kg)'), aliases: ['agirlik', 'weight', 'kg', 'weightkg', 'unitweight', 'unitweightkg'] },
      { key: 'koli_ici_adet', label: __('Koli içi adet'), aliases: ['koliici', 'koliiciadet', 'casequantity', 'caseqty', 'pack', 'innerpack', 'unitspercarton', 'casepack', 'unitspercase'] },
      { key: 'kategori', label: __('Kategori'), aliases: ['category', 'grup', 'urungrubu'] }
    ]
  };

  /** Başlığa göre alan tahmini: { alanAnahtarı: sütunIndeksi } */
  function guess(header, fields) {
    var h = header.map(norm), map = {};
    fields.forEach(function (f) {
      var names = [norm(f.key), norm(f.label)].concat(f.aliases.map(norm));
      var idx = h.findIndex(function (x) { return names.indexOf(x) >= 0; });
      if (idx < 0) idx = h.findIndex(function (x) { return x && names.some(function (n) { return n.length > 3 && x.indexOf(n) >= 0; }); });
      map[f.key] = idx;
    });
    return map;
  }

  function mapRows(rows, fields, map, hasHeader) {
    var data = hasHeader ? rows.slice(1) : rows;
    return [fields.map(function (f) { return f.key; })].concat(data.map(function (r) { return fields.map(function (f) { return map[f.key] >= 0 ? (r[map[f.key]] === undefined ? '' : r[map[f.key]]) : ''; }); }));
  }

  /** Kanonik satırlar (ilk satır alan anahtarları) → nesne listesi */
  function toObjects(rows) { return rows.slice(1).map(function (r) { var o = {}; rows[0].forEach(function (k, i) { o[k] = r[i]; }); return o; }); }

  /** Reddedilen satırlar: dosyadaki satır numarası ve neden (ilk 5'i) */
  function rejectedText(rej) {
    return __('Reddedilen: {0}.', [rej.slice(0, 5).map(function (x) { return __('satır {0}: {1}', [x.row, x.reason]); }).join('; ') + (rej.length > 5 ? ' ' + __('… ve {0} satır daha', [rej.length - 5]) : '')]);
  }

  /** Karar 19 Aralık 2026: 1.000.000 üstü miktar reddedilmez, önizlemede ve iletide söylenir. u: [{row, qty}] */
  /** Çok büyük miktar (1e308) yüzlerce haneyle yazılmasın: 10^12 ve üstü üstel gösterilir. */
  function qtyText(q) { return q >= 1e12 ? q.toExponential(2).replace('e+', 'e') : q.toLocaleString(globalThis.DIL === 'en' ? 'en-GB' : 'tr-TR'); }
  /** İki türlü okunabilen ölçü ("1.250"): dosyada yazımı söyleyen başka hücre yok; nasıl okunduğu aktarmadan önce söylenir (ask: util.columnLangs) */
  function askText(ask) {
    if (!ask) return '';
    var bin = WDL.util.parseNum(ask), en = globalThis.DIL === 'en';
    return __('"{0}" iki türlü okunabilir; {1} olarak aktarılır. {2} demekse sayıyı "{2}" diye yazıp yeniden yükleyin.', [ask, bin, en ? String(bin / 1000) : String(bin / 1000).replace('.', ',')]);
  }
  function unusualText(u) {
    if (!u || !u.length) return '';
    return __('Olağan dışı miktar (1.000.000 üstü): {0} satır ({1}). Satırlar aktarılır; değeri kontrol edin.', [u.length,
      u.slice(0, 3).map(function (x) { return __('satır {0}: {1}', [x.row, qtyText(x.qty)]); }).join('; ') + (u.length > 3 ? ' …' : '')]);
  }

  function readFileRows(file) {
    if (/\.xlsx$/i.test(file.name)) return file.arrayBuffer().then(function (b) { return WDL.xlsx.open(b); }).then(function (wb) { return { workbook: wb }; });
    if (/\.xls$/i.test(file.name)) return Promise.reject(new Error(__('Eski .xls biçimi desteklenmiyor; Excel\'de .xlsx veya CSV olarak kaydedin.')));
    // file.text() değil: Türkçe Excel CSV'si Windows-1254'tür, UTF-8 sanılırsa Türkçe harfler bozulur (util.decodeText)
    return file.arrayBuffer().then(function (b) { return { rows: WDL.addressing.parseCsv(WDL.util.decodeText(b)) }; });
  }

  var dlg;
  function ensureDialog() {
    dlg = document.getElementById('dlgImport');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlgImport'; document.body.appendChild(dlg); }
    return dlg;
  }

  /** opts: { title, fields, onDone(rows, fileName), check(rows) → [{row, reason}] (isteğe bağlı: önizlemede reddedilecek satırlar),
   *  warn(rows) → metin (isteğe bağlı: önizlemede uyarı; satırlar yine aktarılır) } */
  function open(opts) {
    var d = ensureDialog(), rows = null, wb = null, fname = '', map = {};
    d.innerHTML = '<div class="dlg"><header><h2>' + esc(opts.title) + '</h2><button class="btn" data-x aria-label="' + __a('Kapat') + '">✕</button></header><div class="body single"><div class="form" style="grid-template-columns:2fr 1fr 1fr"><div class="field"><label>' + __('Dosya (.csv, .txt veya .xlsx)') + '</label><input type="file" id="imFile" accept=".csv,.txt,.tsv,.xlsx,text/csv"></div><div class="field"><label>' + __('Sayfa') + '</label><select id="imSheet" disabled><option>—</option></select></div><div class="field"><label>&nbsp;</label><label class="check"><input type="checkbox" id="imHead" checked> ' + __('İlk satır başlık') + '</label></div></div><div id="imMap"></div><div id="imPrev"></div></div><footer><span class="msg" id="imMsg">' + __('Dosya seçin. Veriler bilgisayarınızdan çıkmaz.') + '</span><button class="btn" data-x>' + __('Vazgeç') + '</button><button class="btn primary" id="imOk" disabled>' + __('Devam') + '</button></footer></div>';
    d.querySelectorAll('[data-x]').forEach(function (b) { b.onclick = function () { d.close(); }; });
    if (!d.open) d.showModal();
    var root = d.firstChild;
    function draw() {
      if (!rows) return;
      var hasHead = root.querySelector('#imHead').checked, header = hasHead ? rows[0] : rows[0].map(function (_, i) { return __('Sütun {0}', [i + 1]); });
      if (!Object.keys(map).length) map = hasHead ? guess(rows[0], opts.fields) : {};
      var colOpts = function (sel) { return '<option value="-1">' + __('— yok —') + '</option>' + header.map(function (h, i) { return '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + esc(h || __('Sütun {0}', [i + 1])) + '</option>'; }).join(''); };
      root.querySelector('#imMap').innerHTML = '<div class="sec">' + __('Sütun eşleştirme') + '</div><div class="form" style="grid-template-columns:repeat(2,1fr)">' + opts.fields.map(function (f) {
        return '<div class="field"><label>' + esc(f.label) + (f.required ? ' *' : '') + '</label><select data-map="' + f.key + '">' + colOpts(map[f.key] === undefined ? -1 : map[f.key]) + '</select></div>'; }).join('') + '</div>';
      var missing = opts.fields.filter(function (f) { return f.required && !(map[f.key] >= 0); });
      var out = mapRows(rows, opts.fields, map, hasHead);
      root.querySelector('#imPrev').innerHTML = '<div class="sec">' + __('Önizleme (ilk 5 satır / toplam {0})', [out.length - 1]) + '</div><table class="simple"><tr>' + opts.fields.map(function (f) { return '<th>' + esc(f.label) + '</th>'; }).join('') + '</tr>' + out.slice(1, 6).map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
      root.querySelector('#imOk').disabled = !!missing.length || out.length < 2;
      var rej = !missing.length && opts.check && out.length > 1 ? opts.check(out) : [], ok = out.length - 1 - rej.length;
      if (rej.length) {
        root.querySelector('#imPrev').insertAdjacentHTML('beforeend', '<div class="info warn" style="margin-top:8px">' + esc(rejectedText(rej)) + '</div>');
        if (!ok) root.querySelector('#imOk').disabled = true;
      }
      (rows.uyarilar || []).forEach(function (u) { root.querySelector('#imPrev').insertAdjacentHTML('beforeend', '<div class="info warn im-okuma" style="margin-top:8px">' + esc(u) + '</div>'); });
      var uy = !missing.length && opts.warn && out.length > 1 ? opts.warn(out) : '';
      if (uy) root.querySelector('#imPrev').insertAdjacentHTML('beforeend', '<div class="info warn" id="imUnusual" style="margin-top:8px">' + esc(uy) + '</div>');
      root.querySelector('#imMsg').textContent = rej.length ? __('{0} satır aktarılacak, {1} satır reddedilecek.', [ok, rej.length]) : missing.length ? __('Zorunlu alan eşleştirilmedi: {0}', [missing.map(function (f) { return f.label; }).join(', ')]) : __('{0} satır aktarılmaya hazır.', [out.length - 1]);
    }
    // Süren okumanın sırası: okuma bitmeden başka dosya ya da sayfa seçilirse geç biten eskisi yazılmaz.
    // Okurken eski satırlar da bırakılır: yoksa eski dosyanın satırları yeni dosyanın adıyla aktarılabiliyordu.
    var okuma = 0;
    function yeniOkuma() { rows = null; root.querySelector('#imOk').disabled = true; root.querySelector('#imPrev').innerHTML = ''; root.querySelector('#imMsg').textContent = ''; return ++okuma; }
    function loadSheet(name) { var benim = yeniOkuma(); return wb.read(name).then(function (r) { if (benim !== okuma) return; rows = r; map = {}; draw(); }); }
    root.querySelector('#imFile').addEventListener('change', function () {
      var f = this.files[0]; if (!f) return; fname = f.name;
      var benim = yeniOkuma();
      readFileRows(f).then(function (res) {
        if (benim !== okuma) return;
        if (res.workbook) {
          wb = res.workbook; var s = root.querySelector('#imSheet');
          s.innerHTML = wb.sheets.map(function (n) { return '<option>' + esc(n) + '</option>'; }).join(''); s.disabled = false;
          var ilk = loadSheet(wb.sheets[0]); benim = okuma; return ilk;
        }
        wb = null; map = {};
        if (!res.rows.length) { rows = null; root.querySelector('#imMsg').textContent = __('Dosya boş: okunacak satır yok.'); root.querySelector('#imOk').disabled = true; return; }
        rows = res.rows; draw();
      }).catch(function (e) { if (benim === okuma) root.querySelector('#imMsg').textContent = __('Okunamadı: {0}', [e.message]); });
    });
    root.querySelector('#imSheet').addEventListener('change', function () { if (wb) loadSheet(this.value); });
    root.querySelector('#imHead').addEventListener('change', function () { map = {}; draw(); });
    root.addEventListener('change', function (e) { var k = e.target.getAttribute('data-map'); if (k) { map[k] = +e.target.value; draw(); } });
    root.querySelector('#imOk').addEventListener('click', function () {
      var out = mapRows(rows, opts.fields, map, root.querySelector('#imHead').checked);
      out.eksikOlabilir = !!rows.eksikOlabilir;   // "setin yerine koy" gibi silen işlem bu dosyayla yapılmaz
      d.close(); opts.onDone(out, fname);
    });
    return { loadRows: function (r, name) { okuma++; rows = r; fname = name || 'veri'; map = {}; draw(); } };
  }

  WDL.importer = { FIELDS: FIELDS, open: open, guess: guess, mapRows: mapRows, toObjects: toObjects, rejectedText: rejectedText, unusualText: unusualText, askText: askText, qtyText: qtyText, norm: norm };
})(globalThis.WDL = globalThis.WDL || {});
