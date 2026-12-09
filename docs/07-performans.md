# 07 — Performans (Hızlandırma)

Ölçüm araçları:
- `node tools/bench.js [S|M|L]`: Node üzerinde çekirdek hesaplamaları ölçer.
- Tarayıcıda Playwright ile `dist/wdl.html` ölçümü.

Ölçüm boyutları:

| Boyut | Adres sayısı |
|---|---|
| S | ≈ 3 bin |
| M | ≈ 15 bin |
| L | 54 bin (553 nesne, %70 dolu sentetik stok) |

## L boyutunda önce / sonra

| Ölçüm | Önce | Sonra | Ne yapıldı |
|---|---|---|---|
| Basit düzenleme (kolon ekleme, store.exec) | 742 ms | **60 ms** | Artımlı doğrulama: adres ve stok katmanı önbellekten gelir. |
| Geri al (adresi etkilemeyen adım) | ≈ 740 ms | **55 ms** | Aynı mekanizma. |
| Raf düzenleme (adres katmanını etkiler) | ≈ 740 ms | **304 ms** | Tam yeniden hesap, ama hızlandırılmış parçalarla. |
| Stok doğrulama | 549 ms | **82 ms** | Doluluk yeniden hesaplanmıyor. SKU listesi kontrolü döngü dışına alındı (O(n²) → O(n)). |
| Doluluk | 173 ms | 125 ms | Kapasite çözücü önbelleği. |
| Raf doluluğu | 70 ms | 47 ms | Kapasite çözücü önbelleği. |
| Fiziksel doğrulama (adres katmanı hariç) | 156 ms | 11 ms | Adres katmanı yalnız gerektiğinde çalışır. |
| Çizim (render) | 16 ms | 17 ms | Zaten hızlıydı (görünür alan kırpma, etiket sınırı 800). |
| Kayıt (plan + geçmiş ≈ 46 MB) | 485 ms | 585 ms | Değişmedi. Bunun yerine kayıt gecikmesi büyüdü: >20 bin adreste 4 sn, >5 bin adreste 1,5 sn. |

## Mekanizmalar

1. **Kapasite çözücü** (`capacity.resolver(plan)`)
   - Raf tipi, raf katı ve kat yüksekliği aynı olan adreslerin sonucunu bir kez hesaplar.
   - Adres istisnası olan adresler her zaman ayrıca hesaplanır.
   - Kullanıldığı yerler: doluluk, stok doğrulama, raf doluluğu, slotting, toplamlar.
   - Birim testi: her adreste `effective` ile birebir aynı sonucu verir.

2. **Artımlı doğrulama** (`store.revalidate`)
   - Fiziksel kurallar her düğümde çalışır.
   - Adres katmanı ve stok katmanı, yalnız şu yamalarda yeniden hesaplanır:
     - `addresses` yamaları;
     - `plan` yamaları;
     - raf veya koridor nesnesi yamaları;
     - stok değişikliği.
   - Plan yükleme ve geçmişte atlama her zaman tam hesaplar.
   - Testler:
     - Birim testi: ayrık hesap ile tam hesap aynı bulguları verir.
     - Arayüz testi: düzenleme, raf taşıma ve geri al sonrası artımlı sonuç, tam doğrulamayla aynı.

3. **Boyut bazlı geçmiş sıkıştırma** (`history.compactBySize`, sınır 150 bin yama)
   - Düğüm sınırı (400) korunur.
   - Ek olarak toplam yama sayısı sınırı aşarsa en eski adımlar özetlenir.
   - Son 5 adım her zaman geri alınabilir.
   - Hata düzeltmesi: `compact(h, 0, …)` çağrısında 0, varsayılan 400'e dönüşüyordu.

4. **Uyarlanır kayıt gecikmesi**
   - Büyük planda art arda düzenlemelerde her adımda kayıt yapılmaz.
   - Plan değiştirme ve dışa aktarma gibi kritik anlarda kayıt hemen yapılır (`saveNow`).

## Bilinçli olarak yapılmayanlar

- **Web Worker:** simülasyonlar L boyutunda 100–300 ms.
  - Worker, `file://` altında geliştirme modunda ayrı dosya olarak açılamaz.
  - Tek dosyalık dağıtımda Blob ile açılabilir, ama veri kopyalama maliyeti kazancı büyük ölçüde siler.
  - Simülasyon sırasında arayüz kısa süre bekliyor. Bu kabul edilebilir bulundu.
  - 100 bin+ adres veya 50 bin+ sipariş gelirse yeniden değerlendirilecek.
- **Kayıt boyutu:** 54 bin adreslik tek bir "adres üret" adımı geri alınabilir olmak için tüm adresleri geçmişte taşır. Kayıtta ≈ 20 MB bu yüzdendir.
  - Seçenek: büyük adımlar onaylandıktan sonra "geri alınamaz" işaretlenip geçmişten düşürülebilir.
  - Bu bir kullanıcı kararıdır, sessizce uygulanmadı.
