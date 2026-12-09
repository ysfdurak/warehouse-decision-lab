# 2. Editör Ekranı ve Etkileşim Tasarımı

![Seçim, tutamaçlar ve hata vurgusu](img/secim-ve-hata.png)

## 2.1 Ekran düzeni

| Bölge | İçerik |
|---|---|
| Üst çubuk | 7 ana menü · plan türü/durum rozeti · kayıt durumu |
| Araç çubuğu | Seç / Kaydır / Çoklu · Yerleştir (Raf, Koridor, Duvar, Kolon, Kapı, Alan+tip, Engel) · **Şablon** · Toplu koridor · Geri al/Yinele · Çoğalt/Döndür/Sil/Grupla/Çöz · Yapış · Plan · Kaydet · Yedek |
| Çizim alanı | Ölçekli grid (metre etiketli), depo sınırı, nesneler. Sol altta **mod göstergesi** (hangi moddasınız, ne yapabilirsiniz, imleç koordinatı, ölçek, seçim sayısı, yapışma durumu). Sağ altta yakınlaştırma düğmeleri. |
| Sağ panel | **Özellikler · İşlem Adımları · Doğrulama** sekmeleri. Mobilde alttan açılan sayfa (sekmeye tekrar dokununca küçülür). |

Önerilen akış: *Plan ayarları* (depo ölçüsü) → **Şablon** ile blok → tek tek düzeltme → Doğrulama temiz → Onay.

## 2.2 Üç çalışma yöntemi

**A. Şablonla** (önerilen ana yöntem) — `Şablon` diyaloğu: düzen (tekli/karşılıklı/sırt sırta), yön, koridor kod aralığı, raf uzunluk/derinlik/göz/kat, koridor genişliği, sırt boşluğu, ara koridorlar, başlangıç noktası. Sağda canlı **önizleme** ve sayım (raf, koridor, göz, göz-kat, kapladığı alan) + mevcut planla çakışma/sınır kontrolü. Onayda tek geçmiş adımı. Oluşan her nesne ayrı düzenlenebilir; isterseniz raf grubu olarak bağlı kalır.

![Şablon önizlemesi](img/sablon-onizleme.png)

**B. Çizerek**
| İşlem | Masaüstü | Dokunmatik |
|---|---|---|
| Seç | tıkla | dokun |
| Gruptaki tek nesne | Alt+tıkla, ya da seçili gruba tekrar tıkla | seçili gruba tekrar dokun |
| Seçime ekle/çıkar | Shift/Ctrl+tıkla | *Çoklu* düğmesini aç, dokun |
| Alanla çoklu seç | boş alanda sürükle | *Çoklu* açıkken boş alanda sürükle |
| Taşı | sürükle (Alt: yapışmasız) | sürükle |
| Boyutlandır | kenar/köşe tutamacı | (büyütülmüş tutamaç) |
| Döndür | mavi daire tutamacı (15° adım; Shift/Alt serbest), R tuşu 90° | *Döndür* düğmesi |
| Kaydır | Boşluk+sürükle, orta tuş, *Kaydır* modu | boş alanda sürükle |
| Yakınlaştır | tekerlek (imleç merkezli) | iki parmak |
| Yerleştir | araç seç → tıkla | araç seç → dokun |

Akıllı yapışma: sürüklenen seçimin kenarları diğer nesnelerin ve depo sınırının kenarlarına 8 px içinde yapışır, pembe **kılavuz çizgi** gösterilir; kenar yoksa grid adımına yapışır. Hizalama/dağıtma çoklu seçim panelindedir.

**C. Sayısal** — Özellikler sekmesi: merkez X/Y, uzunluk, genişlik/derinlik, yükseklik, dönüş, durum; rafta raf tipi (palet rafı / minirack), göz, raf katı, kat yüksekliği, gözdeki palet pozisyonu, palet alanı başına adres, **A/B yüzü koridor seçimi** ve *Otomatik bağla*; koridorda kod, giriş noktası, adres başlangıç ucu, adres taşıyıp taşımadığı. *Plan ayarları*'nda adres biçimi (adres kodu, ayraç, hane sayıları) ve canlı örnek adres. Çoklu raf seçiminde **raf grubu parametreleri** (kat, göz, kat yüksekliği, yükseklik, derinlik, uzunluk) hepsine birden uygulanır. Geçersiz değer (ör. 0 uzunluk) alanın altında açıklanır ve uygulanmaz.

## 2.2a Adres Yönetimi ekranı

![Adres oluşturma önizlemesi](img/adres-olustur.png)

- **Durum kartı:** toplam/aktif/pasif adres, üretilen/içe aktarılan, fiziksel adres birimi (kapasite), koridora bağlı raf, geçersiz ve bağlantısız adres sayısı.
- **Adres oluştur:** Model A / B seçimi, tek numara tarafı, kapsam (tümü / Depo Yerleşimi'nde seçili koridorlar), geçici varsayılanlar (başlangıç, adım, yön, kapalı göz, ardışık raf), mevcut adreslerde koru / yeniden numaralandır. Sağda canlı önizleme: yeni/korunan/güncellenecek sayısı, ilk koridorun sol ve sağ yüzünden örnek kodlar, koridor başına yuva ve sıra aralığı, kural ihlalleri. Hata varken buton kapalıdır.
- **CSV içe aktar:** dosya + aynı kural seçenekleri → eşleşen / zaten var / eşleşmeyen / yuvası dolu / geçersiz / dosyada tekrar sayıları ve örnekler. Eşleşmeyenler istenirse "bağlantısız adres" olarak alınır.
- **CSV dışa aktar:** Excel uyumlu (UTF-8 BOM, `;` ayraç, ondalık virgül); adres, parçalar, raf/yüz/göz/pozisyon/bölme, X-Y konumu.
- **Temizleme:** geçersiz adresler, bağlantısız adresler, tümü (iki adımlı onay). Hepsi geri alınabilir.
- **Liste:** kodla arama, ilk 300 satır; satıra tıklayınca Depo Yerleşimi'nde ilgili raf seçilir ve yakınlaştırılır.
- **Plan üzerinde:** 26 px/m ve üstü yakınlaştırmada raf yüzlerinde zemin katı sıra numaraları görünür (en fazla 800 etiket; pasif adres üstü çizili).

![Raf üstü sıra numaraları](img/adres-etiketleri.png)

## 2.2b Kapasite ve Stok sekmeleri (Adres Yönetimi)

![Kapasite](img/kapasite.png)

- **Kapasite:** fiziksel yuva / aktif adres / toplam adres kapasitesi göstergeleri; depo, raf tipi ve (adres oluşturulduktan sonra) raf katı satırları. Boş alanın yer tutucusu devralınan değeri gösterir. Adres istisnası kodla veya önekle (`001-A01-001*`) uygulanır/kaldırılır. Onaylı planda kilitli.
- **Stok ve doluluk:** stok seti yoksa boş set, sentetik stok (doluluk %), kayıtlı set açma, JSON yükleme. Set açıkken: stok geri al/yinele (plan geçmişinden ayrı), CSV içe/dışa aktar, JSON yedek, kodla yeniden eşleştir; doluluk göstergeleri (fiziksel boş · sıfır stok · stoklu · aşım); taşıyıcı ekle/güncelle/taşı formu (hatada girilen değerler korunur); palet başına çok SKU ayarı; koridor kodu bazında doluluk çubukları; aranabilir taşıyıcı listesi (satıra tıklayınca raf planda açılır).
- **Depo Yerleşimi → Doluluk** düğmesi: raflar doluluk oranına göre açık griden koyu maviye boyanır, kapasite aşımı kırmızı kenar; yakın görünümde sıra numaraları duruma göre renklenir.

![Stok ve doluluk](img/stok-doluluk.png)
![Doluluk görünümü](img/doluluk.png)

Stok kuralları Doğrulama sekmesinde **"Stok ·"** önekiyle görünür ve plan onayını engellemez: `CAPACITY_EXCEEDED`, `WEIGHT_EXCEEDED` (hata), `HEIGHT_EXCEEDED`, `ACCESS_BLOCKED` (raf yüzü koridora bağlı değil, raf kullanım dışı veya fiziksel hata), `STOCK_IN_INACTIVE` (uyarı), `STOCK_ADDRESS_UNKNOWN`, `MULTI_SKU`, `QTY_INVALID` (hata), `SKU_UNKNOWN` (uyarı), `STOCK_UNPLACED` (bilgi).

## 2.2c Simülasyon ekranları (Aşama 4)

- **Adresleme Simülasyonu:** ön koşul listesi (adres, stok seti, sipariş seti, başlangıç noktası), sipariş seti (sentetik üretim: adet, ortalama satır, Pareto üssü; CSV yükle/dışa aktar), başlangıç/bitiş seçimi, kural formu (A ve A+B satır payı, kat cezası, tip eşleşmesi). *Senaryo oluştur* sınıf bazında (A/B/C/hareketsiz) mevcut ve senaryo ortalama mesafesini yan yana gösterir; yerleştirilemeyenler nedenleriyle listelenir. Senaryo adlandırılıp kaydedilir.
- **Toplama Simülasyonu:** yerleşim kaynağı (mevcut stok / kayıtlı senaryo), rota yöntemi, parti büyüklüğü. Sonuçta toplam, sipariş başı ve satır başı mesafe, tur listesi. *Planda göster* turu koridor ağı üzerinde pembe çizgi ve numaralı duraklarla çizer (Esc ile temizlenir).
- **Sonuçlar ve Karşılaştırma:** seçilen yerleşimler aynı koşullarla toplanır; tablo + çubuk grafik + CSV dışa aktarma. Fark mevcut yerleşime göredir.

![Toplama rotası](img/toplama-rotasi.png)
![Karşılaştırma](img/karsilastirma.png)

## 2.2d İyileştirme turu ekranları

- **Altlık (araç çubuğu):** taranmış plan/CAD çıktısı/fotoğraf yükle, konum, genişlik, saydamlık; **Ölç** ile görsel üzerinde bilinen bir uzunluğu ölçüp gerçek değerini girerek ölçekle.
- **Süre ve maliyet parametreleri** (simülasyon ekranlarında): ekipman profili, hız, sabit süreler, kat süresi, yanal mesafe, mesafe katsayısı, günlük sipariş, iş günü, saatlik maliyet, palet hareketi süresi.
- **Artımlı slotting:** en fazla N hareket ve asgari kazanç; sonuçta önerilen hareket, günlük kazanç (kişi-saat), yıllık kazanç (TL), hareket emeği, geri dönüş günü; hareket listesi CSV.
- **Senaryo güncelliği:** kayıtlı senaryoların yanında "güncel" / "güncel değil: neden".
- **Kalibrasyon:** Toplama ekranında ölçülen rota (adresler + metre/saniye) ↔ model.
- **Karar raporu:** Sonuçlar ekranında; tek HTML dosyası, "Yazdır → PDF".
- **Kural profilleri** (Adres Yönetimi): koridor grubu (`A01..A08`, `B*`, seçili koridorlar) + kendi kuralları.
- **İçe aktarma sihirbazı:** CSV veya .xlsx; sayfa seçimi, sütun eşleştirme, önizleme.
- **Veri atölyesi** (Veri Yönetimi): SKU ve sipariş satırlarını elle girme, Excel'den yapıştırma. **Tam yedek**: tek dosya.

![Artımlı slotting](img/artimli-slotting.png)
![Kural profilleri](img/kural-profilleri.png)

## 2.3 Klavye kısayolları

| Tuş | İşlev |
|---|---|
| V / H | Seç / Kaydır modu |
| Esc | Sürüklemeyi iptal · yerleştirmeden çık · seçimi temizle |
| Delete / Backspace | Sil (bildirimde *Geri al*) |
| Ctrl+Z · Ctrl+Y / Ctrl+Shift+Z | Geri al · Yinele |
| Ctrl+D | Çoğalt |
| Ctrl+A | Tümünü seç |
| Ctrl+G · Ctrl+Shift+G | Grupla · Gruptan çıkar |
| R · Shift+R | 90° · −90° döndür |
| Oklar (Shift) | 0,1 m (1 m) kaydır |
| M | Ölçüm aracı (iki tıklama; Shift yatay/dikey kilit) |
| F | Depoyu sığdır |
| Ctrl+S | Hemen kaydet |

## 2.4 Yakınlaştırmaya göre detay

| Ölçek (px/m) | Gösterilen |
|---|---|
| her zaman | nesne gövdesi, raf erişim yüzü şeridi |
| ≥ 1,2 | alan adları |
| ≥ 2,2 | koridor kodu ve başlangıç ucu (●) |
| ≥ 5 | raf göz çizgileri, devre dışı gözler |
| ≥ 16 | raf üzerinde "göz × kat" etiketi |

Görünüm dışındaki nesneler çizilmez; sürüklemede yalnızca hareket eden nesneler yeniden çizilir. 2.700 nesnelik sentetik testte tam çizim ~75 ms.

## 2.5 Doğrulama kuralları

| Kod | Önem | Kontrol |
|---|---|---|
| DIM_INVALID | hata | sıfır/negatif/sayı olmayan ölçü, göz/kat < 1 |
| OUT_OF_BOUNDS | hata | depo sınırı dışı |
| OVERLAP | hata | raf–raf, raf–kolon, raf–duvar, raf–engel, engel–kolon (1 cm tolerans) |
| RACK_IN_AISLE | hata | raf koridora taşıyor |
| AISLE_CODE_DUP | hata | tekrarlanan koridor kodu |
| RACK_FACE_LINK_BAD | hata | yüz silinmiş/koridor olmayan nesneye bağlı |
| RACK_FACE_NOT_ADJ | hata | bağlı yüz koridora bitişik değil |
| BLOCKS_AISLE | uyarı | kolon/engel/duvar koridoru daraltıyor |
| RACK_IN_AREA | uyarı | raf operasyon alanında |
| HEIGHT_EXCEEDS | uyarı | nesne depo iç yüksekliğinden yüksek |
| AISLE_CODE_EMPTY | uyarı | kodsuz koridor |
| AISLE_CODE_WIDTH | uyarı | koridor kodu adres biçimindeki haneye sığmıyor (ör. A100, 3 hane) — ara/ana koridorlar muaf |
| ADDR_ORPHAN | hata | adresin rafı silinmiş |
| ADDR_SLOT_MISSING | hata | raf yapısı değişti, adresin göz/pozisyon/katı yok |
| ADDR_DUP | hata | tekrarlanan adres kodu |
| ADDR_UNBOUND | uyarı | rafa bağlı olmayan (içe aktarımda eşleşmeyen) adres |
| ADDR_FACE_UNLINKED | uyarı | adresli raf yüzünün koridor bağlantısı koptu |
| AISLE_DISCONNECTED | uyarı | ana koridor ağına (kapıya değen veya en büyük bileşen) bağlı olmayan koridorlar |
| RACK_NO_ACCESS | uyarı | hiçbir yüzü koridora bağlı değil |

Her madde ilgili nesneleri listeler; tıklayınca nesneler seçilir, yakınlaştırılır, kesik kırmızı çerçeveyle vurgulanır ve "Nasıl düzeltilir" önerisi gösterilir. Hatalı nesneler planda kırmızı, uyarılı nesneler turuncu kenarlıdır. Doğrulama her değişiklikten sonra otomatik çalışır.

## 2.6 Mod görünürlüğü ve hata affı

- Mod göstergesi sürekli görünür; aktif araç düğmesi vurgulanır.
- Yerleştirme tek nesne koyduktan sonra seçim moduna döner (mobilde yanlışlıkla seri yerleştirmeyi önler).
- Dokunmatikte boş alanda sürüklemek **kaydırır** (yanlışlıkla seçim/taşıma yerine), taşıma eşiği 8 px'tir.
- Silme, toplu oluşturma, otomatik bağlama sonrası bildirimde *Geri al* düğmesi; açılır onay penceresi yok.
