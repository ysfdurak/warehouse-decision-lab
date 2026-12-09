# 12 — 3B Görünüm

Bu belge 3B ekranının ne yaptığını, içeride nasıl çalıştığını, hangi kararın neye yol açtığını ve bilinen sınırlarını anlatır.

![3B görünüm](img/3b-gorunum.png)

## 1. Ne işe yarar

- Depo Yerleşimi'nde çizilen planı (raf, koridor, duvar, kolon, kapı, alan, engel, kat geçişi) üç boyutlu gösterir.
- Kirişlerdeki etiketler adres katmanından, paletler ve koliler stok setinden gelir.
- Toplama Simülasyonu'nda hesaplanan bir turu oynatır: toplayıcı rotayı yürür, arabadaki yük toplanan hacim kadar artar.
- Plana ait olmayan şeyler (forklift, reach truck, VNA, transpalet, toplama arabaları, konveyör, desi, sorter, paketleme, ofis, sosyal alan, tel fens, personel) 3B'de **Düzenle** ile eklenir.

## 2. Kullanım

| İş | Nasıl |
|---|---|
| Planı 3B görmek | Menü → **3B Görünüm**. İlk açılışta modeller birkaç saniyede yüklenir. |
| Stoklu görmek | Adres Yönetimi → Stok sekmesinde stok seti açık olmalı. Stok yoksa raflar boş çizilir ve çubukta yazar. |
| Tek tur oynatmak | Toplama Simülasyonu → simülasyonu çalıştır → turlar tablosunda **▶ 3B**. Ya da 3B ekranındaki *Oynat* listesinden seç. |
| Vardiyayı oynatmak | Turlar tablosunun altında **▶ Vardiyayı 3B oynat** ya da *Oynat → Vardiya*. *Toplayıcı* kutusu kişi sayısıdır (1–12). |
| Doluluğu ya da ısıyı görmek | 3B çubuğunda **Renk**: Normal · Doluluk · Isı (toplama). Isı için önce simülasyon çalışmış olmalı. |
| Katları görmek | Çok katlı planda **Kat**: tek kat ya da *Tüm katlar*. |
| Ekipman, hat, personel eklemek | 3B ekranında **✎ Düzenle** → alttaki şeritten paketi seç → sürükle, döndür, ayarla. |
| Plan değişince | Ekran açıkken kendiliğinden yeniden çizilir; **⟳ Yenile** elle tetikler. |

Raf, koridor, duvar gibi plan nesneleri 3B'de taşınamaz. Yerleri plandır; değişiklik Depo Yerleşimi ekranında yapılır (R22.1).

## 3. İçeride ne oluyor

```
plan + stok seti                      toplama sonucu (tur)
      │                                      │
      ▼                                      ▼
core/scene3d.js  build()              core/scene3d.js  tourVolume(), tourFrame()
      │  { w, d, h, nesne[] }                │  { x, z, ry, dolu, durak }
      ▼                                      ▼
ui/view3d.js  ── postMessage ──►  3b/index.html (three.js sahnesi, çerçeve içinde)
      ▲                                      │
      └──────── postMessage: eklenen paketler ◄┘
      │
      ▼
IndexedDB  ayar: view3d:<plan soy kimliği>
```

- **`src/core/scene3d.js`** çizim yapmaz. Plandan ve stoktan bir *çizim listesi* üretir. DOM'a bağımlı olmadığı için Node testlerinde ve MCP sunucusunda aynı kod çalışır.
- **`src/ui/view3d.js`** ekranı kurar, listeyi 3B sayfasına yollar, tur oynatıcının saatini tutar, 3B'de eklenen paketleri saklar.
- **`src/3b/index.html` + `src/3b/sahne.js`** three.js sahnesidir (betik ayrı dosyadadır, çünkü sayfanın güvenlik kuralı satır içi betiğe izin vermez). Her çizim bir *paket*tir: `kur(o)` bir grup döndürür. Sahne `{tip, x, z, ry, o}` kayıtlarından kurulur.

### Koordinat dönüşümü (R22.2)

| | Plan (2B) | Sahne (3B) |
|---|---|---|
| Başlangıç | sol üst köşe (0,0) | bina merkezi (0,0) |
| Eksenler | x sağa, y aşağı | X sağa, Z öne, Y yukarı |
| Nesne konumu | `x, y` = döndürülmemiş kutunun sol üst köşesi | merkez: `X = x + boy/2 − genişlik/2`, `Z = y + en/2 − derinlik/2` |
| Dönüş | derece, saat yönü | radyan, `ry = −açı` |

### Raf hücreleri (R22.3, R22.4)

Her aktif adres bir hücredir: `[göz, pozisyon, bölme, kat sırası, yüz, kısa kod, durum, koli adedi, koli en, boy, yükseklik, renk]`.
Durum: 0 boş · 1 sıfır stok (boş palet çizilir) · 2 stoklu. Etikette depo kodu atılmış kısa kod yazar (`001-A01-005-02` → `A01-005-02`).

### Koli ölçüsü sabit değil (R22.5 — geçici kural)

Koli **otomatik 32 desi kabul edilmez**. Sırayla:

1. SKU'da birim ölçü ve koli içi adet varsa: koli hacmi = birim hacim × koli içi adet; koli adedi = ⌈miktar / koli içi adet⌉.
2. Birim ölçü var, koli içi adet yoksa: toplam hacim varsayılan koliye (60×40×40 cm = 96 L = 32 desi) bölünür.
3. Ölçü yoksa hacim bilinmez; palet varsayılan koliyle dolu çizilir ve çubukta "ölçüsüz palet" sayısı yazar.

Koli **biçimi** hacimden türetilir (boy : en : yükseklik = 3 : 2 : 2), çünkü veride koli ölçüsü alanı yok. Koli palete sığdığı kadar yan yana, kat yüksekliğine kadar üst üste dizilir. 16 koliyi aşan ya da sığmayan yük tek blok (streçli palet) olarak çizilir.

> **Daha iyi olur:** SKU ana verisine koli ölçüsü (koli boy/en/yükseklik) alanı eklenirse 3:2:2 türetmesi kalkar ve karışık kolili paletler gerçek ölçüsüyle çizilir. Karar sizde; kural setlerinde R22.5 🟡.

### Tur ve araba doluluğu (R22.6)

- Konum ve süre, 2B tur animasyonuyla aynı zaman çizelgesinden gelir (`picking.tourTimeline`). İki animasyon aynı anda aynı noktayı gösterir.
- Her durak bitince o durağın hacmi arabaya eklenir: Σ (adet × ürün birim hacmi).
- Doluluk = toplanan hacim / araç hacim kapasitesi (`capVolumeL`, Toplama Simülasyonu → süre ve kaynak parametreleri).
- Kapasite tanımlı değilse doluluk turun toplam hacmine oranlanır ve çubukta "araç hacim kapasitesi tanımlı değil" yazar.

### Durakta ne olur (R22.12)

Durağın koridor düğümündeki adreslerden, toplanan SKU'yu taşıyan adres bulunur (`scene3d.tourStops`). Toplayıcı o adresin raf yüzüne döner, adres etiketini okutur, ürüne uzanır, ürünü okutur, arabaya dönüp bırakır. Balonda adres kodu, SKU ve adet yazar. Hareketin süresi süre modelindeki durak süresidir; 3B ayrıca süre eklemez.

> **Bu yapı uygun olmayabilir:** 2. kattan yukarıdaki adresler elle toplanamaz. Şu an kol en üst açıda kalıyor; reach truck ya da man-up ile toplama canlandırılmıyor. Toplama tiplerinde ekipman seçimi netleşince (R12) bağlanmalı.

### Vardiya oynatma (R22.13)

Simülasyonun sakladığı turlar (ilk 40) sırayla, o an en erken boşalacak toplayıcıya verilir (`scene3d.shiftPlan`). Her toplayıcı kendi turlarını art arda yürür. Toplayıcılar birbirini beklemez, yan yana geçebilir; koridor sıkışması (R14) 3B'de canlandırılmaz.

> **Burada bir karar gerekiyor:** Turların toplayıcılara dağıtımı gerçek sahada dalga, bölge ya da öncelik kuralına bağlıdır. Şu anki "en erken boşalan alır" kuralı yalnız görselleştirme içindir; kişi-saat hesabı süre modelinden gelir ve bu kuraldan etkilenmez.

### Renk kipleri (R22.10)

| Kip | Renk | Kaynak |
|---|---|---|
| Doluluk | gri sıfır stok · açık mavi stoklu · koyu mavi dolu · kırmızı kapasite aşımı | `stock.occupancy` (2B doluluk görünümüyle aynı durumlar) |
| Isı | açık → koyu turuncu, karekök ölçek | `heat.fromPick(…, 'lines')` (2B ısı haritasıyla aynı veri) |

Renk, adresin raf yüzündeki yarı saydam paneldir; koliler görünür kalır. Boş adres renklenmez.

### Çok kat (R22.11)

*Tüm katlar* seçilince her nesne katının kotunda (`floor.elevation`) çizilir. Kotu 0'dan büyük katlara, sınırı varsa sınırı kadar, yoksa tüm bina kadar yarı saydam döşeme eklenir. Tur oynatılırken toplayıcı bulunduğu katın kotundadır; tek kat görünümünde başka kattaki toplayıcı gizlenir.

### Eklenen paketler nerede durur (R22.7)

3B'de eklenen ekipman ve hat **plana yazılmaz**. `view3d:<plan soy kimliği>` ayarında durur; planın yeni sürümleri aynı paketleri görür. Tam yedek (wdl-workspace-bundle) ayarları içerdiği için yedekle birlikte taşınır. Tek plan JSON yedeği bu paketleri içermez.

## 4. Neden çerçeve (iframe) ve ayrı klasör

| Seçenek | Sonuç | Karar |
|---|---|---|
| 3B kodu ve modeller `wdl.html` içine gömülür | Dosya ≈17 MB olur, her açılışta hepsi yüklenir | Seçilmedi |
| **Ayrı `3b/` klasörü, yalnız ekran açılınca yüklenir** | `wdl.html` ≈0,7 MB kalır; 3B için klasörün yanında durması gerekir | **Seçildi** |
| Modeller internetten indirilir | Çevrimdışı çalışmaz; veri dışarı çıkmaz kuralına aykırı | Seçilmedi |

Dikkat edilecekler:

- `dist/wdl.html` tek başına gönderilirse 3B ekranı "3B dosyaları bulunamadı" der; diğer ekranlar çalışır. 3B için `dist/3b` klasörü de gönderilmelidir.
- Çift tıklamayla (`file://`) açılan sayfada `fetch` çalışmaz. Bu yüzden modeller `.js` dosyaları olarak `<script>` ile yüklenir ve dokular dosyaya gömülüdür. Yeni model eklerken aynı yol izlenir (`modeller/*.js`).
- İki sayfanın da içerik güvenlik politikası (CSP) dış kaynağı ve dış bağlantıyı yasaklar. 3B sayfası yalnız kendi klasöründen betik yükler.
- Çerçeve ile ana sayfa `file://` altında farklı köken sayılır; birbirinin değişkenlerine erişemez. Bu yüzden haberleşme yalnız `postMessage` iledir ve gelen mesajın kaynağı denetlenir (`e.source`).

## 5. Sınırlar ve bilinen eksikler

- Kat geçişinde (asansör, rampa) toplayıcı bir kattan diğerine anında geçer; asansör hareketi çizilmez.
- Minirack bölmelerinde ve minirack eklerinde koli ölçüsü kullanılmaz; stoklu bölme tek kutudur.
- 12.000'den çok adres varsa etiketler çizilmez (bellek). Sınır: `scene3d.LABEL_LIMIT`.
- 2. kattan yukarıdaki adreste toplayıcı yalnız kolunu kaldırır; ekipmanla toplama canlandırılmaz.
- Vardiya oynatmada toplayıcılar çarpışmaz ve beklemez; yalnız simülasyonun sakladığı turlar (ilk 40) oynar.
- Koridor trafiği ısısı (R14) 3B'de yok; yalnız adres ısısı var.
- 3B'de eklenen paketler raflarla çakışma denetiminden geçmez.
- Telefon boyutunda ve dokunmatik öykünmeyle denendi (ekran sığıyor, çubuk yana kayıyor). Gerçek telefonda hız ölçülmedi; büyük planda yavaş kalabilir.

## 6. Testler

| Test | Ne doğrular |
|---|---|
| `tests/unit.test.js` → "3B sahne: plan nesneleri…" | Her raf ve koridor sahnede; her aktif adres tam bir hücre; koordinat ve dönüş; stoklu palet sayısı doluluk hesabıyla aynı |
| "3B sahne: koli ölçüsü sabit değil…" | Koli içi adetli, adetsiz ve ölçüsüz üç durum; 96 L → 60×40×40 |
| "3B tur: araba doluluğu…" | Durak hacimleri toplamı; kapasiteli ve kapasitesiz oran; doluluk zamanla azalmaz; konum zaman çizelgesiyle aynı |
| "3B sahne: doluluk ve ısı renkleri, tüm katlar, minirack eki" | Renkli hücre sayısı doluluk ve ısı verisiyle aynı; üst kat nesneleri kotunda, döşeme var; ek adresleri alt kat ve ek ölçüsüyle |
| "3B tur: durak adresi raf yüzündedir…" | Durak adresi durağın yanındaki rafta; bakış yönü adrese doğru; vardiyada her tur tam bir toplayıcıda, parçalar üst üste binmez |
| `tests/ui_smoke.py` → "3B görünüm" | Ekran çevrimdışı ve `file://` altında açılır, plan gönderilir, her raf çizilir, eklenen paket ayarda saklanır ve yeniden çizimde korunur, renk kipi çalışır, ağ isteği ve konsol hatası yok |

## 7. Kendine sor

0. Vardiya oynatmada 4 toplayıcı seçtim; kişi-saat sonucu değişir mi? (Hayır: dağıtım yalnız görsel, R22.13.)
1. Rafı 3B'de neden taşıyamıyorum? (R22.1: tek doğruluk kaynağı plan.)
2. Bir palet neden tek blok görünüyor? (16 koliden çok ya da palete sığmıyor.)
3. Çubukta "ölçüsüz palet" yazıyorsa ne eksik? (SKU birim ölçüleri.)
4. Araba neden hiç dolmuyor? (Ürün ölçüleri eksik; hacim hesaplanamıyor.)
5. `wdl.html` dosyasını e-postayla yolladım, 3B açılmıyor. Neden? (`3b` klasörü yanında değil.)
6. Yeni bir ekipman modeli eklemek için hangi dosyalara dokunulur? (`src/3b/modeller/*.js`, `src/3b/index.html` içinde paket kaydı.)
