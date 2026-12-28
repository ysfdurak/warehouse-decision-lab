# 09 — Algoritmalar ve analizler

Bu turda eklenenler: rota yöntemleri, partileme, takas ve birliktelik ile 9 analiz aracı. Her başlıkta önce
nerede olduğu, sonra nasıl çalıştığı, en sonda kod yeri ve testler anlatılıyor.

## A. Rota yöntemleri (R7.17–R7.21) — `src/core/routing.js`

Toplama Simülasyonu → Rota yöntemi listesinde seçilir.

**Ortak kural:** Mesafe her yöntemde koridor ağındaki en kısa yoldur. Ortak kenarı olan paralel iki koridor (ör. ara koridor + ana koridor) kenar boyunca bağlıdır. Yöntemler yalnızca *ziyaret sırasını* belirler.

| Yöntem | Fikir | Ne zaman iyi |
|---|---|---|
| En yakın sonraki | Her adımda en yakın durak | Genel taban |
| En yakın + 2-opt | Önce en yakın sıra, sonra kesişen iki kenar değiştirilerek kısaltılır | Neredeyse her zaman en yakından iyi veya eşit |
| S-şekli | Toplama olan her koridor baştan sona yürünür | Koridor başına çok toplama (yüksek yoğunluk) |
| Esnek S | S-şekli, ama toplayıcı uzak koridordan başlayabilir, koridora tersten girebilir, son üründen sonra dönebilir (R7.32) | Deneyimli toplayıcının S yürüyüşü; mevcut durumu kurmak için |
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

**Sipariş yaşı ağırlığı (R7.30, 14 Aralık 2026):** Benzerlik partilemesi koridoru kimseyle paylaşmayan siparişi
sona iter; sahada bu "unutulan sipariş" demektir ve kesim saatini kaçırır (Grosz ve Schnaars 2026). Ağırlık 0'dan
büyükse tohum en eski siparişdir ve aday puanı = Jaccard + ağırlık × yaş payı (en eski 1, en yeni 0). Ağırlık 0 eski
davranışın birebir aynısıdır (birim testi). Sonuçta iki gösterge: **en çok bekleyen sipariş** (geliş sırasına göre
kaç parti geç toplandı) ve bölge varsa **bölge boşalma dengesi** (en az / en çok yürüme, R7.31). Bedeli: biraz daha
uzun yürüme. Hangisinin ağır bastığını Kural kıyası (aşağıda) söyler.

**Sevkiyatta katı yaş sınırı (R20.6–R20.7, 21 Aralık 2026):** R7.30 makalenin *yumuşak* yaş yaklaşımıdır (eski siparişe
öncelik, üst sınır yok). Aynı makalenin *katı* yaklaşımı (FDGA-Cutoff: belli yaştan eski sipariş o fazda zorunlu seçilir)
Sevkiyat ekranına alındı. Siparişler dalgalara eşit gelir; dalga en çok kapasitesi kadar palet götürür (boşsa kapı ×
dalga aralığı / palet başı yükleme). Bekleyen önce, sonra geliş sırasıyla sığan seçilir; sığmayan devreder. k dalgadır
(varsayılan 2) bekleyen sipariş kapasiteye bakılmadan seçilir; kapasite aşılırsa ekran "Kapasite yetmedi" der ve aşılan
palet ile sipariş sayısını yazar. Sonuç: en uzun bekleme (dalga) ve geciken sipariş. Yaş iki kuralda da aynı anahtarla
(tarih, sonra sipariş no; `picking.fifoKey`) ölçülür. Varsayılanın gerekçesi: docs/06, R20 bölümü.

## C. Slotting takas + birliktelik (R6.13–R6.16)

**Nerede:** Adresleme Simülasyonu → Yöntem → "Takas + birliktelik (mevcuttan)".

**Nasıl çalışır:**
- Mevcut yerleşimden başlar ve iki taşıyıcının yerini değiştirir.
- Yalnızca amacı düşüren değişim kabul edilir.
- λ = 0 ise yalnızca hızlı ürünler yakına gelir. λ büyüdükçe aynı siparişte geçen ürünler birbirine yaklaşır.

**Sonuç:** Hareket listesi artımlı slotting'deki gibi çıkar (öncelik sırası: toplama sıklığı × kazanç). Senaryo olarak kaydedilir ve karşılaştırmaya girer.

**ABC ile kıyas (R6.18, 14 Aralık 2026):** Sonuçlar → "Birlikte sipariş: ABC ile kıyas". Aynı başlangıçtan iki takas
yerleşimi kurulur: yalnız sıklık (λ = 0) ve sıklık + birliktelik (Parametreler'deki λ). Üçü (mevcut, yalnız ABC, ABC +
birliktelik) aynı siparişlerle yürütülür; tablo toplam ve sipariş başı yürümeyi, hareket sayısını ve ABC'ye göre farkı
verir. Altında en sık birlikte çıkan 5 ürün çifti. Neden: karışık rafta birlikte çıkan ürünü yakına koymak, yalnız
ABC'nin göremediği kazancı yakalayabilir (Yamashita ve ark.); ama her depoda kazanç çıkmaz, kıyas bunu ölçer.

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
| 9 | Çıktılar | Toplama | Adres etiketi, hareket iş emri (uygulanabilir sırayla: hedef her adımda boş, R6.19), toplama listesi (HTML, yazdırılır) |
| 10 | Kural kıyası (R8.8) | Sonuçlar | İki kural arasında sipariş başı süre farkı, %95 güven aralığı ve "anlamlı mı" |
| 11 | Birlikte sipariş kıyası (R6.18) | Sonuçlar | Yalnız ABC ile ABC + birliktelik yerleşiminin yürüme farkı, en sık çiftler |
| 12 | Yük adaleti ve olay günlüğü (R14.4–R14.5) | Toplama (Sıkışma kartı) | Jain endeksi; Disco/ProM/pm4py için olay günlüğü CSV |

**Kural kıyası nasıl çalışır (Guerrazzi ve Vandin 2026):** Toplu deney tek bir sipariş setinde tek bir sayı verir;
iki kuralın farkı o güne özgü olabilir. Kıyas siparişleri bloklara böler (5+ farklı gün varsa gün, yoksa 50
siparişlik dilim), iki kuralı her blokta çalıştırır ve farkı blok blok eşleştirir (aynı siparişler, aynı gün: gün
etkisi farktan düşer). Fark ortalamasının %95 güven aralığı t dağılımıyla hesaplanır. Aralık, A kuralının sipariş
başı süresinin ±%5'ine daralınca (en az 5 blok) durur; yoksa bütün bloklar kullanılır. **Aralık sıfırı içeriyorsa
fark rastlantıdan ayırt edilemez:** ekran bunu açıkça yazar. Simülasyon kuralları deterministik olduğu için
"tekrar" aynı sonucu verir; belirsizlik sipariş karışımından gelir, bu yüzden tekrar birimi gündür.

**Jain endeksi:** (Σx)² / (n·Σx²), x = toplamacı başına iş süresi. 1 = eşit, 1/n = bütün iş tek kişide. Toplam süre
kısalırken yükün tek kişiye binip binmediğini gösterir.

**Olay günlüğü:** Her tur bir vaka (case_id), olaylar tur başlangıcı, yürüme ve toplama durağı; kaynak = toplamacı
(sıkışma hesabındaki ilk boşalan toplamacı ataması). Süreç haritası uygulamada çizilmez: CSV, süreç madenciliği
araçlarının beklediği sütunlarla iner (case_id, activity, resource, start/end timestamp).

**Referans senaryolar (`tests/referans.test.js`):** Cevabı elle bilinen 8 küçük durum her değişiklikte çalışır: tek
durakta gidiş-dönüş = 2 × en kısa yol, aynı adreste ikinci satır mesafe eklemez, tek turdaki iki sipariş iki ayrı
turdan uzun olamaz, tur süresi = elle hesap, vardiya akışında işlenen = kapasite × saat, Jain'in uç değerleri, güven
aralığının elle hesabı, FIFO beklemesi. Beklenen değer kodun kendi çıktısından değil formülden gelir.

**Kod:**
- `src/core/analysis.js` (1–3, 10–11)
- `src/core/opsAnalysis.js` (4–6, 12)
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
