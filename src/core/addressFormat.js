/*
 * WDL — Adres biçimi (parametrik)
 *
 * Kararlaştırılan yapı:  Adres kodu – Koridor – Sıra – Raf katı      ör. 001-A01-500-01
 *   Adres kodu : depo veya depo içindeki fiziksel kat/bölge kodu (her biri farklı kod)
 *   Koridor    : koridor kodu, hane sayısına dolgulanır (A1 → A01)
 *   Sıra       : palet pozisyonu numarası. Minirack'te bir paletlik alandaki bölmeler
 *                ARDIŞIK sıra numarası alır (ör. 500, 501, 502) — ek alan yoktur.
 *   Raf katı   : 01 = zemin
 * Hane sayıları ve ayraç plan ayarlarından değiştirilebilir; sabit kural değildir.
 *
 * Bu dosya yalnızca BİÇİMLENDİRME yapar. Adres üretimi (numaralandırma yönü, tek/çift,
 * başlangıç ucu) Aşama 2'de ayrı modülde olacaktır.
 */
(function (WDL) {
  'use strict';

  var DEFAULT = { siteCode: '001', separator: '-', widths: { site: 3, aisle: 3, position: 3, level: 2 } };

  function padNum(v, w) { var s = String(v); while (s.length < w) s = '0' + s; return s; }

  /** Koridor kodunu hane sayısına getirir: sondaki sayı kısmı sıfırla doldurulur. A1→A01, A10→A10, AB1→AB1 (3 hane). */
  function padAisle(code, width) {
    var c = String(code || '').trim();
    var m = /^(.*?)(\d+)$/.exec(c);
    if (!m) return c;
    var digits = Math.max(m[2].length, width - m[1].length);
    return m[1] + padNum(parseInt(m[2], 10), digits);
  }

  /** Kod hane sayısına sığıyor mu? (dolgudan sonra) */
  function aisleFits(code, width) { return padAisle(code, width).length <= width; }

  function normalize(fmt) {
    fmt = fmt || {};
    var w = fmt.widths || {};
    return {
      siteCode: fmt.siteCode !== undefined ? String(fmt.siteCode) : DEFAULT.siteCode,
      floorMode: fmt.floorMode || 'none',   // R21.6: none | site (kat başına depo kodu) | segment (ayrı kat hanesi)
      separator: fmt.separator !== undefined ? String(fmt.separator) : DEFAULT.separator,
      widths: {
        site: w.site || DEFAULT.widths.site, aisle: w.aisle || DEFAULT.widths.aisle,
        position: w.position || DEFAULT.widths.position, level: w.level || DEFAULT.widths.level
      }
    };
  }

  /** parts: { siteCode?, aisle, position, level } → "001-A01-500-01" */
  function format(parts, fmt) {
    var f = normalize(fmt);
    var site = parts.siteCode !== undefined ? parts.siteCode : f.siteCode;
    var siteStr = /^\d+$/.test(String(site)) ? padNum(site, f.widths.site) : String(site);
    var segs = [siteStr, padAisle(parts.aisle, f.widths.aisle), padNum(parts.position, f.widths.position), padNum(parts.level, f.widths.level)];
    // R21.6 Kat bilgisi ayrı hane: depo kodundan sonra kat kodu (ör. 001-K1-A01-003-01)
    if (f.floorMode === 'segment' && parts.floor !== undefined && parts.floor !== null && parts.floor !== '') segs.splice(1, 0, String(parts.floor));
    return segs.join(f.separator);
  }

  /** Biçim ayarlarının kontrolü — hata mesajları listesi */
  function check(fmt) {
    var f = normalize(fmt), errs = [];
    ['site', 'aisle', 'position', 'level'].forEach(function (k) {
      var v = f.widths[k];
      if (!(v >= 1 && v <= 10 && Math.round(v) === v)) errs.push(__('Hane sayısı 1–10 arası tam sayı olmalı ({0}).', [k]));
    });
    if (!f.siteCode.trim()) errs.push(__('Adres kodu boş olamaz.'));
    if (f.siteCode.length > f.widths.site) errs.push(__('Adres kodu ({0}) {1} haneyi aşıyor.', [f.siteCode, f.widths.site]));
    if (f.separator.length > 3) errs.push(__('Ayraç en fazla 3 karakter olmalı.'));
    return errs;
  }

  WDL.addressFormat = { DEFAULT: DEFAULT, padAisle: padAisle, aisleFits: aisleFits, format: format, normalize: normalize, check: check };
})(globalThis.WDL = globalThis.WDL || {});
