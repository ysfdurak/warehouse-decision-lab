/*
 * WDL — Ortak yardımcılar
 * Kimlik üretimi, derin kopya, kod aralığı çözümleme.
 * Bu dosya DOM'a bağımlı değildir; tarayıcıda ve Node testlerinde aynı şekilde çalışır.
 */
(function (WDL) {
  'use strict';

  // Ortak içe aktarma paketi (kaynağı ysfdurak.com/sablonlar/ice-aktarma): sayfada util.js'ten önce yüklenir, Node'da burada
  var IA = globalThis.IceAktarma || require('../ortak/ice-aktarma.js');

  var counter = 0;

  /** Kalıcı, çakışmaz nesne kimliği üretir. Örn: "rack_lq2k3m_7f3a1c" */
  function newId(prefix) {
    counter = (counter + 1) % 1679616;
    var rnd = '';
    try {
      if (globalThis.crypto && globalThis.crypto.getRandomValues) {
        var a = new Uint32Array(2);
        globalThis.crypto.getRandomValues(a);
        rnd = a[0].toString(36) + a[1].toString(36).slice(0, 3);
      }
    } catch (e) { /* yoksay */ }
    if (!rnd) rnd = Math.random().toString(36).slice(2, 10);
    return (prefix || 'obj') + '_' + Date.now().toString(36) + counter.toString(36) + '_' + rnd;
  }

  function clone(v) {
    if (v === undefined) return undefined;
    if (typeof structuredClone === 'function') return structuredClone(v);
    return JSON.parse(JSON.stringify(v));
  }

  function round(v, digits) {
    var f = Math.pow(10, digits === undefined ? 3 : digits);
    return Math.round(v * f) / f;
  }

  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  /**
   * Kod aralığı çözümleme: "A1"–"A10" → ["A1", ..., "A10"].
   * - Önek aynı olmalı (A ile A).
   * - Başlangıçta baştaki sıfırlar varsa dolgu korunur: "A01"–"A10" → A01..A10.
   * - Bitiş başlangıçtan küçükse azalan sıra üretilir: "A10"–"A1".
   * - Güvenlik için tek işlemde en fazla `limit` kod (varsayılan 500).
   */
  function codeRange(start, end, limit) {
    limit = limit || 500;
    var re = /^(.*?)(\d+)$/;
    var s = String(start || '').trim();
    var e = String(end || '').trim();
    var ms = re.exec(s);
    var me = re.exec(e);
    if (!ms) throw new Error(__('Başlangıç kodu bir sayı ile bitmeli (örn. A1).'));
    if (!me) throw new Error(__('Bitiş kodu bir sayı ile bitmeli (örn. A10).'));
    if (ms[1] !== me[1]) throw new Error(__('Başlangıç ve bitiş kodlarının öneki aynı olmalı ("{0}" ≠ "{1}").', [ms[1], me[1]]));
    var a = parseInt(ms[2], 10);
    var b = parseInt(me[2], 10);
    var pad = ms[2].length > 1 && ms[2][0] === '0' ? ms[2].length : 0;
    var count = Math.abs(b - a) + 1;
    if (count > limit) throw new Error(__('Tek işlemde en fazla {0} kod oluşturulabilir (istenen: {1}).', [limit, count]));
    var step = b >= a ? 1 : -1;
    var out = [];
    for (var n = a; step > 0 ? n <= b : n >= b; n += step) {
      var num = String(n);
      while (pad && num.length < pad) num = '0' + num;
      out.push(ms[1] + num);
    }
    return out;
  }

  /**
   * CSV başlığını karşılaştırılabilir anahtara çevirir: BOM ve boşluk atılır, Türkçe harfler sadeleşir, ayraçlar '_' olur.
   * "SİPARİŞ_NO", "Sipariş No", "\uFEFFsiparis_no" → "siparis_no"; "Ürün" → "urun"; "ID" → "id".
   * toLocaleLowerCase('tr') kullanılmaz: İngilizce "ID" başlığını "ıd" yapar. 'İ'.toLowerCase() ise "i" + birleşik nokta verir.
   */
  function headerKey(s) {
    return String(s === undefined || s === null ? '' : s).replace(/^\uFEFF/, '').trim().replace(/İ/g, 'i').toLowerCase().replace(/\u0307/g, '')
      .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/[\s\-.]+/g, '_');
  }
  /**
   * Dosyadan ya da serbest metinden sayı. Türkçede nokta binlik, virgül ondalıktır: "1.000" → 1000, "1.250,5" → 1250,5, "7,42" → 7,42.
   * İngilizce kipte tersi: "1,000" → 1000, "1.000" → 1. Binlik kalıbına uymayan tek nokta her iki dilde ondalıktır ("1.5", "0.125").
   * Excel'den gelen sayı zaten Number'dır ve olduğu gibi döner. Okunamazsa NaN.
   */
  function parseNum(v, lang) {
    if (typeof v === 'number') return v;
    var s = String(v === undefined || v === null ? '' : v).replace(/[\s\u00a0\u202f]/g, '');
    if (!s) return NaN;
    if (/^[+-]?\d+$/.test(s) || /^[+-]?\d+(\.\d+)?e[+-]?\d+$/i.test(s)) return Number(s);
    if (!/^[+-]?[\d.,]+$/.test(s)) return NaN;
    var dot = s.lastIndexOf('.'), com = s.lastIndexOf(','), bin = (lang || globalThis.DIL) === 'en' ? ',' : '.';
    if (dot >= 0 && com >= 0) bin = dot < com ? '.' : ',';   // iki işaret birden varsa sondaki ondalıktır
    var dec = bin === '.' ? ',' : '.', b = bin === '.' ? '\\.' : ',', o = bin === '.' ? ',' : '\\.';
    if (new RegExp('^[+-]?[1-9]\\d{0,2}(' + b + '\\d{3})+(' + o + '\\d+)?$').test(s)) return Number(s.split(bin).join('').replace(dec, '.'));
    // Binlik değil: tek işaret varsa ondalıktır; "1,000,000" Türkçede de ancak binlik olabilir
    if (new RegExp('^[+-]?[1-9]\\d{0,2}(' + o + '\\d{3}){2,}$').test(s)) return Number(s.split(dec).join(''));
    return (s.match(/[.,]/g) || []).length === 1 && /\d/.test(s) ? Number(s.replace(',', '.')) : NaN;
  }

  /**
   * Ölçü sütunları hangi yazımla dolu? "1.250" tek başına iki türlü okunur; sütunun öteki hücreleri ("0.900", "12.5" ya da "0,9",
   * "1.234,5"), orada ipucu yoksa öteki ölçü sütunları söyler (1 Ocak 2027: 0.900 ve 12.5'in yanındaki 1.250 kg, 1250 kg okunuyordu).
   * Döner: { lang: [her sütun için parseNum dili], ask: ipucu olmadığından uygulama diline göre binlik okunan ilk hücre ya da '' }.
   */
  function columnLangs(rows, cols) {
    var def = globalThis.DIL === 'en' ? 'en' : 'tr', ask = '', all = {};
    var own = cols.map(function (c) {
      var v = rows.slice(1).map(function (r) { return r[c]; }), t = IA.sutunuCoz(v.concat(['1.111', '1,111'])).slice(-2);   // iki soru: bu sütunda "1.111" ve "1,111" kaç?
      var en = t[0].deger === 1.111 || t[1].deger === 1111, tr = t[0].deger === 1111 || t[1].deger === 1.111;
      if (en) all.en = 1; if (tr) all.tr = 1;
      return { lang: en !== tr ? (en ? 'en' : 'tr') : null, mixed: en && tr, v: v };
    });
    var file = all.en && !all.tr ? 'en' : all.tr && !all.en ? 'tr' : null;
    return { lang: own.map(function (o) {
      var l = o.lang || (o.mixed ? null : file); if (l) return l;
      if (!ask) ask = o.v.find(function (x) { return typeof x === 'string' && (def === 'en' ? /^\s*[1-9]\d{0,2},\d{3}\s*$/ : /^\s*[1-9]\d{0,2}\.\d{3}\s*$/).test(x); }) || '';
      return def;
    }), ask: String(ask).trim() };
  }

  /** CSV hücresi: sayı ondalık virgülle yazılır (ayraç ';', Türkçe Excel). İngilizce kipte indirme sırasında noktaya döner (app.js csvIngilizce). */
  function csvNum(v) { return typeof v === 'number' && isFinite(v) ? String(v).replace('.', ',') : v; }

  /** Kullanıcının dosyası (bayt) → metin. Kodlama kuralı ortak paketten (src/ortak/ice-aktarma.js): Türkçe Excel'in Windows-1254 ve
   *  "Unicode metin" (UTF-16) kaydı da okunur; metin olmayan dosyada hata atar. */
  function decodeText(buf) {
    try { return IA.metinCoz(buf).metin; }
    catch (e) {
      if (e.kod === 'bos') return '';   // boş dosya iletisini içe aktarma penceresi verir
      if (e.kod === 'xlsx') throw new Error(__('Bu dosya bir Excel çalışma kitabı; uzantısını .xlsx yapıp yeniden seçin.'));
      throw new Error(__('Dosya okunamadı: metin dosyası değil ya da bozuk.'));
    }
  }

  /**
   * CSV hücresi (ayraç ';'): ayraç, tırnak ya da satır sonu içeren metin tırnaklanır; =, +, -, @, sekme ile başlayan metin
   * Excel'de formül olarak çalışmasın diye önüne kesme işareti alır (CSV/formül enjeksiyonu). Sayılar (-5, 1.250,75) aynen kalır.
   * WDL kendi dosyasını geri okurken bu kesme işaretini kaldırır (addressing.parseCsv), yani gidiş-dönüş değeri değiştirmez.
   */
  function csvCell(v) {
    var s = v === null || v === undefined ? '' : String(csvNum(v));
    if (/^[=+\-@\t\r]/.test(s) && !/^[-+]?\d[\d.,]*%?$/.test(s)) s = "'" + s;
    return /[";\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  /** Satırlar → BOM'lu, ';' ayraçlı CSV metni (her hücre csvCell'den geçer) */
  function csvText(rows) { return '\uFEFF' + rows.map(function (r) { return r.map(csvCell).join(';'); }).join('\r\n'); }

  /** 'YYYY-MM-DD' takvimde var mı (2026-02-31 ve 2026-13-01 yoktur) */
  function isDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s)), d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return !!m && d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  }

  /** Oran → yüzde metni, dile göre: Türkçe "%69", "+%11", "-%11,2"; İngilizce "69%", "+11%". signed: artıda da işaret yazılır. */
  function pctText(x, digits, signed) {
    if (x === null || x === undefined || !isFinite(x)) return '—';
    var v = round(100 * x, digits || 0), n = Math.abs(v).toLocaleString('tr-TR', { maximumFractionDigits: digits || 0 }), s = v < 0 ? '-' : signed && v > 0 ? '+' : '';
    return globalThis.DIL === 'en' ? s + n + '%' : s + '%' + n;
  }

  WDL.util = { decodeText: decodeText, csvCell: csvCell, csvText: csvText, pctText: pctText, parseNum: parseNum, columnLangs: columnLangs, csvNum: csvNum, isDate: isDate, headerKey: headerKey, newId: newId, clone: clone, round: round, isNum: isNum, codeRange: codeRange };
})(globalThis.WDL = globalThis.WDL || {});
