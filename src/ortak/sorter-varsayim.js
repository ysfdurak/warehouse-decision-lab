// Sorter varsayımları: fiyat, hız ve hat boyu. İKİ ARAÇ AYNI DOSYAYI OKUR:
//   warehouse-decision-lab  src/ortak/sorter-varsayim.js  (kaynak burası)
//   sorter-studio           src/ortak/sorter-varsayim.js  (birebir kopya)
// 24 Aralık 2026 (denetim WDL-03): aynı depoya biri 931 bin €, öbürü 2.276 bin € sorter yatırımı diyordu; WDL hattı sabit
// 250 m ve 170 şut sayıyordu. Bir değeri değiştirirsen iki depoda da değiştir: her deponun testi dosyanın özetini denetler.
// Bütün sayılar ÖRNEKTİR, tedarikçi teklifi değildir. Tutarlar avro.
(function (kok) {
  'use strict';
  var V = {
    SURUM: 1,
    // hiz m/sn, adim taşıyıcı aralığı m, D dönüş çapı m, ölçüler cm, besLimit istasyon başına yükleme/sa
    PROFIL: {
      CB: { id: 'CB', ad: 'Cross-belt çevrim', tip: 'loop', hiz: 2.5, adim: 1.0, minGozAralik: 0.8, D: 3.0, sorterGen: 1.2, besMax: 8, besLimit: 2400, besAralik: 2.5, min: [10, 8, 1], max: [80, 60, 60], maxKg: 35, minYukseklik: 3.0 },
      TT: { id: 'TT', ad: 'Tilt-tray çevrim', tip: 'loop', hiz: 2.0, adim: 1.2, minGozAralik: 1.2, D: 4.0, sorterGen: 1.4, besMax: 6, besLimit: 1800, besAralik: 3.0, min: [15, 10, 2], max: [100, 80, 70], maxKg: 50, minYukseklik: 3.2 },
      SS: { id: 'SS', ad: 'Sliding-shoe doğrusal hat', tip: 'linear', hiz: 2.0, bosluk: 0.3, minGozAralik: 1.5, D: 0, sorterGen: 1.0, besMax: 3, besLimit: 3000, besAralik: 3.0, min: [20, 15, 5], max: [150, 100, 80], maxKg: 60, minYukseklik: 3.0, donusHiz: 1.0 }
    },
    // sabit: kontrol, tarayıcı, entegrasyon (hat başına); hatM: ana hat €/m; gozFiyat: şut başına; konvM: besleme ve çıkış konveyörü €/m;
    // montaj ve bakım kalemleri ekipmanın yüzdesi
    FIYAT: { sabit: { CB: 450000, TT: 400000, SS: 300000 }, hatM: { CB: 5000, TT: 4500, SS: 2500 }, gozFiyat: { CB: 1800, TT: 2200, SS: 2500 }, konvM: 900, dikeyM: 15000, mezaninM2: 350, montaj: 15, servis: 2, yedekParca: 1.5, asinma: 0.5, lisansYil: 25000 },
    // Aynı anda (bir partide) dağıtılan mağaza: her mağazaya bir şut; kalan mağazalar sonraki partide
    ESZAMANLI_MAGAZA: 40,
    // Cross-belt bir hattın pratik hızı, adet/sa (taşıyıcı sayısı 9.000/sa, boş geçen taşıyıcı payı düşülür)
    HAT_ADET_SAAT: 8000,
    // Ön eleme için: Sorter Studio'nun tek katlı cross-belt planlarına oturan doğrular (21-88 şut; test ±%15 içinde tutar)
    hatBoyuM: function (sut) { return 16 + 0.86 * sut; },
    konveyorM: function (sut) { return 40 + 0.95 * sut; },
    alanM2: function (sut) { return 250 + 7.3 * sut; },
    /** Tek katlı cross-belt yatırımı, montaj hariç: { hat: hat sayısı, sut: hat başına şut } */
    yatirim: function (hat, sut, f) {
      f = f || {}; var F = V.FIYAT, al = function (k, d) { return f[k] > 0 ? f[k] : d; };
      return hat * (al('sabit', F.sabit.CB) + al('hatBoyu', V.hatBoyuM(sut)) * al('hatM', F.hatM.CB) + sut * al('gozFiyat', F.gozFiyat.CB) + V.konveyorM(sut) * al('konvM', F.konvM));
    }
  };
  kok.SorterVarsayim = V;
  if (typeof module === 'object' && module.exports) module.exports = V;
})(globalThis);
