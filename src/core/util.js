/*
 * WDL — Ortak yardımcılar
 * Kimlik üretimi, derin kopya, kod aralığı çözümleme.
 * Bu dosya DOM'a bağımlı değildir; tarayıcıda ve Node testlerinde aynı şekilde çalışır.
 */
(function (WDL) {
  'use strict';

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
  WDL.util = { headerKey: headerKey, newId: newId, clone: clone, round: round, isNum: isNum, codeRange: codeRange };
})(globalThis.WDL = globalThis.WDL || {});
