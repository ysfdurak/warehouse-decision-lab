// Ortak anahtar tabanlı çeviri (Aralık 2026). Kaynak: ysfdurak.com/araclar/i18n/i18n.js — projelerdeki kopyayı elle
// değiştirme; esitle.sh ile kopyala. Eğitim notu: docs/ogrenme (i18n bölümü) ve projelerin "İngilizce sürüm" belgesi.
//
// Yöntem (gettext / ICU MessageFormat): metin kodda açıkça işaretlenir, anahtar Türkçe kaynak metnin kendisidir.
//   __('Toplama Simülasyonu')                    → "Picking Simulation"
//   __('{0} adres', [n])                         → "{0, plural, one {# location} other {# locations}}" → "1 location"
//   __a('Seçim modu (V)')                        → HTML nitelik değeri için kaçışlı (title="…")
//   __c('raf', 'Kat')                            → bağlam: aynı Türkçe metnin bağlama göre farklı çevirisi ("raf|Kat" → "Level")
// Katalog: window.I18N_EN = { "Türkçe metin": "English message" } (i18n-en.js). Türkçe kipte katalog kullanılmaz.
// Statik HTML: <x data-i18n>Metin</x>, nitelik için data-i18n-attr="title placeholder".
// Dil: ?lang=en|tr → localStorage "dil" → Türkçe. Çekirdek Node'da da çalışır (DOM yok, dil Türkçe).
(function (G) {
  'use strict';
  var W = typeof window !== 'undefined' ? window : null;
  var dil = 'tr';
  if (W && W.location) {
    try {
      var q = new URLSearchParams(W.location.search).get('lang');
      if (q === 'en' || q === 'tr') W.localStorage.setItem('dil', q);
      dil = q || W.localStorage.getItem('dil') || 'tr';
    } catch (e) {
      var q2 = /[?&]lang=(en|tr)/.exec(W.location.search || '');
      if (q2) dil = q2[1];
    }
  }
  dil = dil === 'en' ? 'en' : 'tr';
  G.DIL = dil;
  if (W && W.document && W.document.documentElement) W.document.documentElement.lang = dil;

  var EN = (G.I18N_EN) || {};
  var eksik = new Set();
  var KURAL = typeof Intl !== 'undefined' && Intl.PluralRules ? new Intl.PluralRules(dil === 'en' ? 'en' : 'tr') : null;

  /** Türkçe ondalık virgül ("6,5") İngilizcede noktaya; binlik (3 basamak) dokunulmaz */
  function deger(v) {
    if (v === undefined || v === null) return '';
    var s = String(v);
    return dil === 'en' && /^-?\d+,\d{1,2}$/.test(s) ? s.replace(',', '.') : s;
  }
  function sayi(v) { var n = Number(String(v).replace(',', '.')); return isFinite(n) ? n : NaN; }

  /** ICU alt kümesi: {0}, {ad}, {0, plural, one {# x} other {# xs}}, {0, select, a {…} other {…}}; '#' = sayı */
  function bicimle(m, a) {
    a = a || [];
    var out = '', i = 0;
    while (i < m.length) {
      var c = m[i];
      if (c !== '{') { out += c; i++; continue; }
      // eşleşen kapanış süslüsünü bul (iç içe)
      var d = 1, j = i + 1;
      while (j < m.length && d) { if (m[j] === '{') d++; else if (m[j] === '}') d--; j++; }
      var ic = m.slice(i + 1, j - 1), virgul = ic.indexOf(',');
      if (virgul < 0) {
        var ad = ic.trim();
        out += Object.prototype.hasOwnProperty.call(a, ad) ? deger(a[ad]) : '{' + ic + '}';
      } else {
        var ad2 = ic.slice(0, virgul).trim(), geri = ic.slice(virgul + 1), virgul2 = geri.indexOf(','),
          tur = geri.slice(0, virgul2).trim(), secenekler = geri.slice(virgul2 + 1), v = a[ad2], secim = {}, k = 0;
        // "one {…} other {…}" ayrıştır
        while (k < secenekler.length) {
          var bas = secenekler.indexOf('{', k); if (bas < 0) break;
          var anahtar = secenekler.slice(k, bas).trim(), dd = 1, e = bas + 1;
          while (e < secenekler.length && dd) { if (secenekler[e] === '{') dd++; else if (secenekler[e] === '}') dd--; e++; }
          secim[anahtar] = secenekler.slice(bas + 1, e - 1); k = e;
        }
        var parca;
        if (tur === 'plural') {
          var n = sayi(v), kat = isFinite(n) && KURAL ? KURAL.select(n) : 'other';
          parca = secim['=' + n] !== undefined ? secim['=' + n] : secim[kat] !== undefined ? secim[kat] : secim.other || '';
          parca = bicimle(parca, a).replace(/#/g, deger(v));
        } else {
          parca = bicimle(secim[String(v)] !== undefined ? secim[String(v)] : secim.other || '', a);
        }
        out += parca;
      }
      i = j;
    }
    return out;
  }

  /** Metni çevirir; Türkçe kipte yalnız biçimlendirir. Katalogda olmayan metin Türkçe kalır ve eksik listesine düşer. */
  function __(metin, a) {
    if (metin === undefined || metin === null) return '';
    var m = String(metin);
    if (dil === 'en') {
      if (Object.prototype.hasOwnProperty.call(EN, m)) m = EN[m];
      else if (/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(m)) eksik.add(m);
    }
    return a ? bicimle(m, a) : m;
  }
  /** Bağlamlı metin: katalog anahtarı "bağlam|Metin"; Türkçede bağlam görünmez */
  function __c(baglam, metin, a) {
    if (dil === 'en' && Object.prototype.hasOwnProperty.call(EN, baglam + '|' + metin)) return bicimle(EN[baglam + '|' + metin], a);
    return __(metin, a);
  }
  /** HTML nitelik değeri için kaçışlı çeviri */
  function __a(metin, a) {
    return __(metin, a).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  G.__ = __; G.__c = __c; G.__a = __a;
  G.i18nEksik = function () { return Array.from(eksik); };
  G.i18nBicimle = bicimle;   // testler için

  if (!W || !W.document) return;

  /** Dili değiştirip sayfayı yeniden yükler (adres korunur) */
  W.dilDegistir = function (yeni) {
    try { W.localStorage.setItem('dil', yeni); } catch (e) { /* yok say */ }
    var u = new URL(W.location.href);
    u.searchParams.set('lang', yeni);
    W.location.replace(u.toString());
  };

  if (dil !== 'en') return;

  // Kodda 'tr-TR' yazılı tarih ve sayı biçimi İngilizcede en-GB olur
  function yerel(l) { return l === undefined || /^tr\b/i.test(String(l)) ? 'en-GB' : l; }
  ['toLocaleDateString', 'toLocaleTimeString', 'toLocaleString'].forEach(function (y) {
    var o = Date.prototype[y];
    Date.prototype[y] = function (l, s) { return o.call(this, yerel(l), s); };
  });
  var sayiO = Number.prototype.toLocaleString;
  Number.prototype.toLocaleString = function (l, s) { return sayiO.call(this, yerel(l), s); };
  ['DateTimeFormat', 'NumberFormat', 'RelativeTimeFormat', 'PluralRules', 'ListFormat'].forEach(function (y) {
    var O = Intl[y];
    if (!O) return;
    var Y = function (l, s) { return new O(yerel(l), s); };
    Y.prototype = O.prototype;
    Y.supportedLocalesOf = O.supportedLocalesOf;
    Intl[y] = Y;
  });

  // Statik HTML: data-i18n (içerik) ve data-i18n-attr (nitelikler)
  // Betik, sayfa yüklenmeden bir öğeye __() ile yazdıysa metin zaten çevrilmiştir: ikinci kez çevrilmez.
  var cevrilmis = null;
  function zatenCevrilmis(v) {
    if (!cevrilmis) { cevrilmis = new Set(); Object.keys(EN).forEach(function (k) { cevrilmis.add(String(EN[k])); }); }
    return cevrilmis.has(v);
  }
  function statik(kok) {
    var en = G.DIL === 'en';
    (kok.querySelectorAll ? kok : W.document).querySelectorAll('[data-i18n],[data-i18n-attr]').forEach(function (e) {
      if (e.__i18n) return; e.__i18n = 1;
      if (e.hasAttribute('data-i18n')) { var t = e.textContent.trim(); if (!(en && zatenCevrilmis(t))) e.textContent = __(t); }
      (e.getAttribute('data-i18n-attr') || '').split(/\s+/).forEach(function (n) {
        var v = n && e.getAttribute(n); if (v && !(en && zatenCevrilmis(v))) e.setAttribute(n, __(v));
      });
    });
    if (W.document.title) W.document.title = __(W.document.title);
  }
  // Sonradan eklenen HTML parçası için: i18nStatik(kapsayici)
  G.i18nStatik = statik;
  if (W.document.readyState === 'loading') W.document.addEventListener('DOMContentLoaded', function () { statik(W.document); });
  else statik(W.document);
})(typeof globalThis !== 'undefined' ? globalThis : this);
