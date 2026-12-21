/*
 * İlk ekran erken çizilir (Aralık 2026, açılış süresi). Tek dosya sürümünde (dist/wdl.html, ~1,1 MB) bütün betikler satır
 * içidir; karşılama kartı eskiden hepsi inip çalıştıktan sonra çiziliyordu (web sunucusundan yavaş bağlantıda telefonda ~6 sn).
 * Bu küçük betik çevirmenden hemen sonra, büyük sözlük ve uygulama kodundan önce gelir: tarayıcıda yerel veritabanı hiç
 * yoksa (ilk açılış; uygulama o durumda her zaman karşılama kartını gösterir) aynı kartı hemen çizer. Uygulama açılınca kartı
 * aynı HTML ile yeniden yazar; kayıtlı planı olan kullanıcıda hiçbir şey çizilmez (karar yine uygulamanındır).
 * Kart açılmadan basılan düğme unutulmaz: uygulama hazır olunca o iş yapılır.
 */
(function (G) {
  'use strict';
  var WDL = G.WDL = G.WDL || {};
  // Derleme (tools/build.js) İngilizce sözlükten yalnız bu karttaki iletileri buraya yazar: tek dosyada büyük sözlük
  // bu betikten sonra iner. Kaynak sürümde (ayrı dosyalar) boştur; o zaman İngilizcede erken çizim yapılmaz.
  var EN_ACILIS = null;
  if (G.DIL === 'en' && !G.I18N_EN && EN_ACILIS) G.I18N_EN = EN_ACILIS;

  function html() {
    return '<div class="card"><h3>' + __('Warehouse Decision Lab\'e hoş geldiniz') + '</h3><p>' + __('Bu tarayıcıda kayıtlı bir plan yok. Başlamak için bir seçenek seçin. Tüm veriler bu cihazda kalır.') + '</p><div class="actions"><button class="btn primary" data-w="example">' + __('Örnek veriyle dene') + '</button><button class="btn" data-w="sample">' + __('Yalnız örnek plan (adressiz)') + '</button><button class="btn" data-w="new">' + __('Boş plan oluştur') + '</button><button class="btn" data-w="import">' + __('JSON yedeği yükle') + '</button></div><p class="hint" style="margin-top:10px">' + __('{0}Örnek veriyle dene{1} örnek depo planını adresleri, sentetik stoğu ve sipariş setiyle birlikte kurar; doğrudan simülasyona geçersiniz. Hiçbiri gerçek veri değildir.', ['<b>', '</b>']) + '</p></div>';
  }

  var A = WDL.acilis = { html: html, basladi: false, bekleyen: null };

  function ciz() {
    var w = document.getElementById('welcome'), v = document.getElementById('view-layout'), lb = document.getElementById('langBtn');
    if (A.basladi || !w || !v) return;
    v.classList.add('active');
    w.innerHTML = html();
    w.classList.remove('hidden');
    w.onclick = function (e) { var b = e.target.closest('[data-w]'); if (b) A.bekleyen = b.getAttribute('data-w'); };
    if (lb && !lb.textContent) { lb.textContent = G.DIL === 'en' ? 'Türkçe' : 'English'; lb.setAttribute('lang', G.DIL === 'en' ? 'tr' : 'en'); }
  }

  if (G.DIL === 'en' && !G.I18N_EN) return;   // kaynak sürüm: sözlük henüz yok, Türkçe kart çizilmez
  try {
    if (!G.indexedDB || typeof G.indexedDB.databases !== 'function') return;
    G.indexedDB.databases().then(function (l) {
      if (!l.some(function (d) { return d.name === 'wdl-local'; })) ciz();
    }, function () { /* bilinmiyor: uygulama karar verir */ });
  } catch (e) { /* gizli kip ya da erişim yok: uygulama karar verir */ }
})(globalThis);
