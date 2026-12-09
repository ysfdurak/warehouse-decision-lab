# 09 — Algoritmalar ve analizler

Bu turda eklenenler: rota yöntemleri, partileme, takas ve birliktelik ile 9 analiz aracı. Her başlıkta önce
nerede olduğu, sonra nasıl çalıştığı, en sonda kod yeri ve testler anlatılıyor.

## A. Rota yöntemleri (R7.17–R7.21) — `src/core/routing.js`

Toplama Simülasyonu → Rota yöntemi listesinde seçilir.

**Ortak kural:** Mesafe her yöntemde koridor ağındaki en kısa yoldur. Yöntemler yalnızca *ziyaret sırasını* belirler.

| Yöntem | Fikir | Ne zaman iyi |
|---|---|---|
| En yakın sonraki | Her adımda en yakın durak | Genel taban |
| En yakın + 2-opt | Önce en yakın sıra, sonra kesişen iki kenar değiştirilerek kısaltılır | Neredeyse her zaman en yakından iyi veya eşit |
| S-şekli | Toplama olan her koridor baştan sona yürünür | Koridor başına çok toplama (yüksek yoğunluk) |
| En büyük boşluk | Koridordaki en büyük boşluk hiç geçilmez | Koridor başına az toplama, uzun koridor |
| Toplama yolu sırası | Tanımlı yol sırası (R7.16) | Sahada sabit yol uygulanıyorsa |
| En iyisini seç | Her tur için ilk üç yöntemden en kısası | Senin "toplama rota seçimi" fikrinin çekirdeği |

**Örnek sonuç:** Sentetik örnek depoda en yakın + 2-opt %1–3 kısalttı. S-şekli ve en büyük boşluk bu yerleşimde daha uzun çıktı: koridorlar kısa ve başlangıç noktası köşede.

**Performans:** 54 bin adreste "en iyisini seç" yaklaşık 4 sn sürüyor. Bu yüzden toplu deneyin seçeneklerinde yer almıyor.

## B. Benzer sipariş partileme (R7.22)

**Nerede:** Toplama Simülasyonu → Partileme → "Benzer siparişler".

**Nasıl çalışır:**
1. Kalan ilk sipariş partinin tohumu olur.
2. Partiye, koridor kümesi partinin koridorlarına en çok benzeyen sipariş eklenir (Jaccard).
3. Sıralı partilemeye göre aynı tur sayısında daha kısa mesafe hedeflenir. Birim test bunu doğrular.

## C. Slotting takas + birliktelik (R6.13–R6.16)

**Nerede:** Adresleme Simülasyonu → Yöntem → "Takas + birliktelik (mevcuttan)".

**Nasıl çalışır:**
- Mevcut yerleşimden başlar ve iki taşıyıcının yerini değiştirir.
- Yalnızca amacı düşüren değişim kabul edilir.
- λ = 0 ise yalnızca hızlı ürünler yakına gelir. λ büyüdükçe aynı siparişte geçen ürünler birbirine yaklaşır.

**Sonuç:** Hareket listesi artımlı slotting'deki gibi çıkar. Senaryo olarak kaydedilir ve karşılaştırmaya girer.

## D. Analizler

| # | Araç | Yer | Ne söyler |
|---|---|---|---|
| 1 | Toplu deney | Sonuçlar | Yerleşim × yöntem × parti × partileme ızgarasında en iyi kombinasyon ve tabana göre fark |
| 2 | Hassasiyet | Sonuçlar (karşılaştırmadan sonra) | Hangi parametre sonucu en çok etkiliyor, ±%20'de en iyi yerleşim değişiyor mu |
| 3 | Dönem sınaması | Sonuçlar | Bir dönemin siparişine göre kurulan yerleşim, başka dönemde kazancının ne kadarını koruyor; A sınıfı kayması |
| 4 | İkmal | Toplama | Günlük ikmal görevi ve kişi-saat; gözde olmayan ya da yedeği olmayan SKU'lar |
| 5 | Sıkışma | Toplama | N toplayıcıda koridor çakışması, en sıkışık koridorlar, tahmini bekleme payı |
| 6 | Vardiya akışı | Toplama | Saatlik gelen / işlenen / birikim, kesim saatindeki bekleyen sipariş |
| 7 | Kalibrasyon | Toplama | Gerçek toplama kaydından hız, durak, satır ve adet süresi önerisi (R², hata) |
| 8 | Sürüm farkı | Veri Yönetimi | İki plan sürümü arasında taşınan / eklenen / silinen nesneler, adres kodu değişiklikleri, etkilenen stok |
| 9 | Çıktılar | Toplama | Adres etiketi, hareket iş emri (toplama yolu sırasıyla), toplama listesi (HTML, yazdırılır) |

**Kod:**
- `src/core/analysis.js` (1–3)
- `src/core/opsAnalysis.js` (4–6)
- `src/core/toolsKit.js` (7–9)
- Arayüz: `src/ui/labViews.js`

## Kendine sor

1. *Hassasiyet tablosunda "değişebilir" ne demek?*
   O parametre ±%20 kayınca en iyi yerleşim başka bir yerleşime geçiyor. Bu parametreyi sahada ölçmeden karar verme.
2. *Dönem sınamasında korunan kazanç %40 çıktı. Ne yaparım?*
   Yerleşim mevsimseldir. Tam yeniden yerleşim yerine daha sık ve küçük artımlı hareketler veya dönem başına slotting düşünülür.
3. *Kalibrasyon neden tur hazırlığını vermiyor?*
   Kayıt ilk satırla başlar. Hazırlık süresi ilk satırdan önce geçer ve görünmez.
4. *En iyisini seç neden toplu deneyde yok?*
   Her tur üç kez hesaplandığı için büyük depoda yavaş. Tek simülasyonda kullan.
5. *Sıkışmadaki bekleme payı (%50) nereden geliyor?*
   Geçici bir varsayımdır (R14.3). Saha gözlemiyle ayarlanmalı.

## Açık konular
- Barkodlu etiket: okuyucuyla sınanmadan eklenmeyecek.
- R2.27: ek konmuş yüzde Model A eşleşmesi.
- R14.3: bekleme payı.
- Birliktelikte mesafe düz çizgi; ağ mesafesi daha doğru ama yavaş.
