# 08 — Görselleştirme, kaynak parametreleri ve toplama tipleri

Bu belge bu turda eklenenleri kullanım, iç işleyiş ve "kendine sor" soruları olarak anlatır.

## 1. Isı haritası

**Nerede açılır**
- Toplama Simülasyonu → simülasyonu çalıştır.
- "Planda göster" bölümünde dört ölçü vardır.
- Lejanttaki × düğmesi ısı haritasını kapatır.

| Ölçü | Ne sayar | Ne zaman kullanılır |
|---|---|---|
| Sipariş satırı (varsayılan) | Adresten toplanan satır | Slotting / ABC kararı. Sınıflandırma da satır sayısına göre yapılıyor. |
| Ziyaret (durak) | Bir turda adrese ilk uğrama = 1 | Parti toplamada aynı adrese tek uğrama etkisini görmek |
| Toplanan adet | Toplanan miktar | Ağır elle taşıma, ikmal sıklığı |
| Koridor trafiği | Koridorda yürünen metre / koridor uzunluğu ≈ geçiş sayısı | Sıkışma riski, tek yön kararı |

**Görünüm**
- Plan uzaktan görülürken (< 16 px/m) her raf, raftaki toplamın rengini alır.
- Yakınlaşınca her göz (raf yüzü + göz + sıra) ayrı renklenir. Katlar toplanır.
- Kat ayrıntısını görmek için rafı seçin ve "Ön görünüm"e basın.

**Renk**
- Tek renk ölçeği kullanılır: açık turuncudan koyu turuncuya. Doluluk zaten mavi olduğu için karışmaz.
- Ölçek karekök ölçektir. Sipariş verisi Pareto dağılımlı olduğundan doğrusal ölçekte birkaç adres koyu, geri kalanı beyaz görünürdü. Karekök ölçek orta değerleri de görünür kılar. Gerçek değer, üzerine gelince yazar.

**Kod**
- `src/core/heat.js`: `fromPick` (simülasyondan), `demand` (simülasyonsuz talep dağılımı), `color`, `norm`.
- Çizim: `renderer.js` içinde `heatCellsSvg` ve `renderLegend`.

## 2. Tur animasyonu

**Kullanım**
- Toplama sonucu → turlar tablosu → **▶ Oynat**.
- Denetimler: ⏮ ⏭ durak atlama, ×1–×60 hız, zaman çubuğu ile kaydırma.

**Süre hesabı**
- Tur süresi, süre modeliyle aynı bileşenlerden oluşur: yürüme × mesafe katsayısı, yanal yürüme, tur/durak/satır/adet/kat süreleri.
- Birim test, animasyonun toplam süresinin aynı turun süre modeli hesabıyla eşit olduğunu doğrular.

**Kod**
- `picking.tourTimeline`: olaylar listesi (`start`, `walk`, `stop`).
- `picking.timelineAt`: t anındaki konum.
- `src/ui/anim.js`: oynatıcı.

## 3. Raf ön görünümü (kat × göz)

**Açma:** Rafı seçin → Özellikler → **Ön görünüm (kat × göz)**.

**Görünüm**
- Her erişim yüzü için ayrı bir ızgara çizilir.
- Satırlar raf katlarıdır; en üst kat en üstte durur.
- Sütunlar göz → palet pozisyonu → bölmedir.
- Renk seçenekleri: doluluk durumu, ağırlık kullanımı (ağırlık sınırı tanımlıysa) veya ısı haritası.
- Bir hücrenin üzerine gelince taşıyıcılar, SKU, miktar ve ağırlık görünür.

## 4. Senaryo yan yana

**Yer:** Sonuçlar ve Karşılaştırma → Karşılaştır → "Yan yana (aynı ölçek)".

**Görünüm**
- Sol ve sağ yerleşim seçilir.
- İki plan aynı bakış açısında ve **ortak renk ölçeğinde** çizilir. Böylece renk farkı gerçek bir farkı gösterir.
- Taşınan taşıyıcılar soldaki adresten sağdaki adrese okla gösterilir (en fazla 300 ok).
- "En yoğun %20 rafın satır payı" yoğunlaşmanın tek sayılık özetidir: slotting işe yaradıysa bu oran artar.

**Hesap:** Talep dağılımı rota simülasyonu değildir. Her SKU'nun satırları o yerleşimde SKU'yu taşıyan adreslere eşit bölünür. Bu yüzden hızlıdır.

## 5. Kaynak parametreleri (R10.8–R10.9)

**Girdiler**
- Toplamacı sayısı (vardiya başı)
- Vardiya süresi
- Günlük vardiya sayısı
- Verimlilik %
- Gözlenen performans: satır / kişi / vardiya

**Formüller**

```
kişi başı verimli saat  = vardiya süresi × verimlilik
gereken toplamacı / vardiya = günlük iş yükü (kişi-saat) / (verimli saat × vardiya sayısı)
kapasite (kişi-saat)    = toplamacı × verimli saat × vardiya sayısı
yük                     = günlük iş yükü / kapasite
model performansı       = bulunan satır / toplam model süresi (sa) × verimli saat
```

**Gözlenen performans girilirse**
- Model performansıyla karşılaştırılır.
- Fark %15'ten büyükse uyarı çıkar ve hangi parametrelere bakılacağını söyler.
- **Parametreler kendiliğinden değiştirilmez.** Kalibrasyon kullanıcı kararıdır.

## 6. Toplama tipleri (R12)

**Tanım:** Tip tanımlanmazsa her şey eskisi gibi çalışır, yani tek tip ve genel parametreler. Tip tanımlanırsa:
- Her adres, kapsamı uyan **ilk** tipe aittir.
- Kapsam şunlardan oluşur: raf tipi, kat sırası aralığı, koridorlar.
- Her tip kendi ekipmanını, hızını, sürelerini, partisini ve (varsa) toplamacısını kullanır.
- Sipariş, tiplere göre alt turlara bölünür (bölgesel toplama).

**Sonuç ekranı:** Tip kırılım tablosu her tip için şunları gösterir:
- tur, satır, yürüme;
- süre payı, kişi-saat;
- satır/saat, gereken kişi;
- (tanımlıysa) yük.

**Tanımsız tip:** Hiçbir tipe uymayan adreslerden toplanan satırlar "tanımsız" satırında, uyarıyla gösterilir.

## Kendine sor (eğitim)

1. *Isı haritasında bir raf koyu ama ziyaret haritasında açık. Ne anlama gelir?*
   Az sayıda turda çok satır alınıyordur, yani parti toplama aynı adrese tek uğramada çok satır topluyordur.
2. *Neden karekök ölçek?*
   Pareto dağılımında doğrusal ölçek birkaç adres dışında her şeyi beyaz gösterir.
3. *Yan yana görünümde neden ortak ölçek?*
   Her plan kendi maksimumuna göre boyansaydı, iki plan farklı yoğunlukta olsa bile aynı görünebilirdi.
4. *Gözlenen 150 satır/vardiya, model 260 diyor. Ne yaparım?*
   Önce mesafe kalibrasyonu (ölçülen bir rota) yapılır. Sonra satır ve durak süreleri zaman etüdüyle kontrol edilir, ardından verimlilik %. Program bunları kendisi değiştirmez.
5. *Aynı SKU hem palet zeminde hem minirackte. Hangisinden toplanır?*
   Toplama yolu tanımlıysa yolda önce gelen adresten (R7.14). Yol tanımlı değilse o an en yakın adresten.
6. *Animasyonun süresi neden tablodaki süreyle aynı?*
   İkisi de aynı süre modeli bileşenlerini kullanır ve bu birim testle doğrulanır.

## 7. Toplama yolu (R7.14–R7.16)

**Yer:** Toplama Simülasyonu → **Toplama yolu**.

**Yazım**
- `A01>, A02<, A03>` biçiminde yazılır.
- `>` koridorun başlangıç ucundan (●) bitişine, `<` tersine demektir.
- Aralık (`A01..A08>`) ve joker (`B*`) kullanılabilir.

**Otomatik öneri**
- "Serpantin" koridorlar arasında yönü değiştirir.
- "Tek yön" her koridoru aynı yönde yürür.
- "Planda göster" yolu numaralı çizer.

**Etkisi**
- Yol tanımlıysa her adresin bir yol sırası olur.
- Bir SKU birden çok adreste bulunuyorsa (ör. minirack eki ve palet zemini) **yolda önce gelen adresten** toplanır.
- Yolda adresi olmayan SKU'lar sonuçta uyarıyla sayılır.
- Rota yönteminden "Toplama yolu sırası" seçilirse duraklar yol sırasıyla ziyaret edilir.

**Kod:** `src/core/pickPath.js` (`parse`, `suggest`, `sequence`, `polyline`). Picking'de `opts.pickSeq` ve `STRATEGIES.sequence` kullanılır.

## 8. Minirack eki (palet pozisyonu içinde) (R2.24–R2.28)

**Ekleme**
1. Palet rafını seçin.
2. Özellikler → **Minirack eki — palet pozisyonu içinde** bölümünü açın.
3. Göz, yüz, pozisyon ve kat sırasını, bölme ve alt kat sayısını girin.

**Etkisi**
- Ek, o palet adresinin yerine geçer: iki palet arasında minirack durur.
- Üstteki palet katları aynen kalır.

**Numaralandırma**
- Ek bölmeleri ardışık sıra numarası alır.
- Alt kat kodları ev sahibi kat × 10 + alt kat ile oluşur: kat 1 → 11, 12, 13.

**Ekledikten sonra**
- Eski palet adresi "geçersiz" görünür; program onu kendiliğinden silmez.
- Adres Yönetimi'nden yeniden numaralandırın, ardından geçersiz adresleri temizleyin.
- Bu adreslerin raf tipi "minirack" sayılır. Kapasite (`minirack:11` satırı), slotting'deki tip uyumu ve toplama tipi kapsamı buna göre çalışır.

**Görünüm**
- Ön görünümde ek, palet hücresinin içinde küçük bir ızgara (alt kat × bölme) olarak çizilir.
- Isı haritasında ek bölmeleri koridor tarafındaki yarıda, üstteki palet katları arka yarıda gösterilir.

**Kod:** `model.findInsert`, `model.addrRackType`, `addressing.faceSlots`/`generate` (ek dalı) ve `invalidAddresses`.

**Açık karar (R2.27):** Ek yalnız bir yüzde ise o yüzün numaraları kayar ve Model A'daki 1↔2 karşılığı o noktadan sonra kayabilir. Seçenekler:
- (a) böyle kalsın;
- (b) karşı yüzde de aynı sayıda numara atlansın;
- (c) ek bölmeleri ana numarayı paylaşıp ayrı bir hane alsın (biçim değişir).

## 9. Bölge bazlı toplama (R7.25–R7.28)

**Yer:** Toplama Simülasyonu → Süre ve maliyet parametreleri → **Bölgeler**.

**Bölge tanımı**
- Bölge, toplama tiplerinden bağımsızdır. Kapsamı koridor listesi ("A01..A04", "B*") ve/veya depo katıdır.
- Aynı toplama tipi birden çok bölgede kullanılabilir. Örnek: "Tip 1 — palet zemin" hem Sol blokta hem Sağ blokta; iki bölgenin turları ayrıdır.
- "Koridor harflerine göre öner" düğmesi A*, B* gibi öneklerden bölge oluşturur. Çok katlı depoda öneri kat bazındadır.

**Tur oluşturma**

| Seçenek | Ne olur | Ne zaman |
|---|---|---|
| Bölge × toplama tipi | Her bölgede her tip ayrı tur | Bölgeye atanmış personel + tipe göre ekipman |
| Yalnız bölge | Bölgedeki tüm satırlar aynı turda; süreler bölgenin "tip" sütunundan | Bölge toplayıcısı her şeyi kendi alır |
| Yalnız toplama tipi | Bölgeler tur bölmez; yalnız raporlanır | Eski davranış |

**Bölge ayarları**
- Başlangıç/bitiş: bölgenin konsolidasyon noktası; kapı, alan veya kat geçişi olabilir.
- Parti büyüklüğü.
- Toplamacı sayısı: verilirse bölge bazında kapasite yükü hesaplanır.

**Sonuç:** "Bölge / toplama tipi kırılımı" tablosu her bölge ve tip için tur, satır, yürüme, kişi-saat ve gereken kişiyi gösterir.

**Kendine sor:** *Bölge × tip ile turlar artınca yürüme neden azalabilir?*
Her tur küçük bir alanda kalır. Ama sipariş birden çok bölgeye bölündüğü için sevkiyatta birleştirme (konsolidasyon) gerekir. Bu iş henüz modellenmiyor; açık konudur.
