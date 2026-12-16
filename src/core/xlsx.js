/*
 * WDL — Bağımlılıksız Excel (.xlsx) okuyucu (P2.6)
 *
 * .xlsx bir ZIP arşividir; içindeki XML'ler okunur. Sıkıştırma çözümü tarayıcının yerleşik
 * DecompressionStream('deflate-raw') API'siyle yapılır (Chrome/Edge 80+, Firefox 113+, Safari 16.4+;
 * Node 18+). Harici kütüphane ve internet gerekmez.
 * Kapsam: değerler, paylaşılan metinler, satır içi metinler, mantıksal değerler. Formül sonuçları
 * kayıtlı değer olarak okunur. Tarih hücreleri Excel seri günü (sayı) olarak gelir.
 */
(function (WDL) {
  'use strict';

  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  var dec = new TextDecoder('utf-8');

  function entries(buf) {
    var b = new Uint8Array(buf), eocd = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error(__('Dosya geçerli bir .xlsx (ZIP) değil.'));
    var n = u16(b, eocd + 10), off = u32(b, eocd + 16), out = {};
    for (var k = 0; k < n; k++) {
      if (u32(b, off) !== 0x02014b50) throw new Error(__('ZIP dizini bozuk.'));
      var method = u16(b, off + 10), csize = u32(b, off + 20), nlen = u16(b, off + 28), elen = u16(b, off + 30), clen = u16(b, off + 32), lho = u32(b, off + 42);
      var name = dec.decode(b.subarray(off + 46, off + 46 + nlen));
      out[name] = { method: method, csize: csize, lho: lho };
      off += 46 + nlen + elen + clen;
    }
    return { bytes: b, files: out };
  }

  function inflate(data) {
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error(__('Bu tarayıcı .xlsx açmayı desteklemiyor (DecompressionStream yok). Dosyayı CSV olarak kaydedin.')));
    var ds = new DecompressionStream('deflate-raw');
    var stream = new Blob([data]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
  }

  function readFile(z, name) {
    var e = z.files[name]; if (!e) return Promise.resolve(null);
    var b = z.bytes, o = e.lho;
    var start = o + 30 + u16(b, o + 26) + u16(b, o + 28), data = b.subarray(start, start + e.csize);
    var p = e.method === 0 ? Promise.resolve(data) : e.method === 8 ? inflate(data) : Promise.reject(new Error(__('Desteklenmeyen sıkıştırma: {0}', [e.method])));
    return p.then(function (u) { return dec.decode(u); });
  }

  function unxml(s) { return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(+n); }).replace(/&amp;/g, '&'); }
  function texts(xml) { var out = '', re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, m; while ((m = re.exec(xml))) out += m[1]; return unxml(out); }
  function colIndex(ref) { var m = /^([A-Z]+)/.exec(ref), n = 0; for (var i = 0; i < m[1].length; i++) n = n * 26 + (m[1].charCodeAt(i) - 64); return n - 1; }

  function parseSheet(xml, shared) {
    var rows = [], rre = /<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g, rm;
    while ((rm = rre.exec(xml))) {
      var row = [], cre = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, cm, body = rm[1] || '';
      while ((cm = cre.exec(body))) {
        var attrs = cm[1], inner = cm[2] || '';
        var ref = /\br="([A-Z]+\d+)"/.exec(attrs), t = /\bt="(\w+)"/.exec(attrs);
        var vm = /<v>([\s\S]*?)<\/v>/.exec(inner), v = vm ? unxml(vm[1]) : '';
        var type = t ? t[1] : 'n', val;
        if (type === 's') val = shared[+v] || '';
        else if (type === 'inlineStr') val = texts(inner);
        else if (type === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
        else val = type === 'n' && /[.eE]/.test(v) && isFinite(Number(v)) ? Number(v) : v;   // ondalıklı hücre sayı olarak taşınır: "2.125" metin kalırsa binlik sanılır
        row[ref ? colIndex(ref[1]) : row.length] = val;
      }
      for (var i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = '';
      rows.push(row);
    }
    return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
  }

  /** ArrayBuffer → Promise<{ sheets: [ad], read(ad) → Promise<satırlar> }> */
  function open(buf) {
    var z;
    try { z = entries(buf); } catch (e) { return Promise.reject(e); }
    return Promise.all([readFile(z, 'xl/workbook.xml'), readFile(z, 'xl/_rels/workbook.xml.rels'), readFile(z, 'xl/sharedStrings.xml')]).then(function (r) {
      if (!r[0]) throw new Error(__('Excel çalışma kitabı bulunamadı (xl/workbook.xml).'));
      var rels = {}, rm, rre = /<Relationship\b[^>]*?Id="([^"]+)"[^>]*?Target="([^"]+)"/g;
      while ((rm = rre.exec(r[1] || ''))) rels[rm[1]] = rm[2];
      var rre2 = /<Relationship\b[^>]*?Target="([^"]+)"[^>]*?Id="([^"]+)"/g; while ((rm = rre2.exec(r[1] || ''))) rels[rm[2]] = rm[1];
      var sheets = [], sm, sre = /<sheet\b[^>]*?name="([^"]+)"[^>]*?r:id="([^"]+)"/g;
      while ((sm = sre.exec(r[0]))) {
        var tgt = rels[sm[2]] || ''; tgt = tgt.replace(/^\/?xl\//, '').replace(/^\//, '');
        sheets.push({ name: unxml(sm[1]), path: 'xl/' + tgt });
      }
      var shared = [], sim, sire = /<si>([\s\S]*?)<\/si>/g;
      while ((sim = sire.exec(r[2] || ''))) shared.push(texts(sim[1]));
      return {
        sheets: sheets.map(function (s) { return s.name; }),
        read: function (name) {
          var s = sheets.filter(function (x) { return x.name === name; })[0] || sheets[0];
          return readFile(z, s.path).then(function (xml) { if (!xml) throw new Error(__('Sayfa okunamadı: {0}', [s.name])); return parseSheet(xml, shared); });
        }
      };
    });
  }

  WDL.xlsx = { open: open, parseSheet: parseSheet };
})(globalThis.WDL = globalThis.WDL || {});
