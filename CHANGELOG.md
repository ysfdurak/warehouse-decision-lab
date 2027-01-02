# Sürüm notları

## Yayınlanmamış — 2027-01-01 · noktalı ağırlık ve 3B'de iki sekme

- **Noktayla yazılan ölçü 1.000 kat büyük okunmuyor:** SKU ve stok dosyasında ağırlık sütununda 0.900 ve 12.5 varken 1.250 kg, 1.250 (bin iki yüz elli) kg alınıyordu. Noktanın anlamı artık sütunun öteki hücrelerinden bulunur; ipucu yoksa Türkçe okunur ve önizlemede nasıl okunduğu yazar. Türkçe yazım (1.234,5 · 2.000) ve adet sütunları değişmedi.
- **Tek başına açılan 3B sayfası iki sekmede:** ikinci sekmede yapılan değişiklik birincide eklenen paketleri siliyordu. Artık sekmeler birbirinin eklediğini ve sildiğini görür.
- **Ctrl+S basılı tutulunca yanlış uyarı çıkmıyor:** tek sekmede çalışırken "plan başka bir sekmede değiştirildi" deniyordu; kayıtlar artık sırayla yazılıyor.

## Yayınlanmamış — 2026-12-30 · yedekte bozuk kapasite

- **Yedek yüklenirken kapasite de denetlenir:** eksi, sonsuz ya da metin kapasite taşıyan plan yedeği ve tam yedek açılmaz, hangi düzeyde (depo, raf tipi, raf katı, adres) olduğu yazılır. Önceden −5 taşıyıcı kabul ediliyor, örnek planda toplam kapasite −16.050 çıkıyordu. Ekrandaki kapasite kutuları da sonsuz değeri almaz.

## 0.1.2 — 2026-12-29 · bozuk CSV ve "Değiştir" onayı

- **Bozuk CSV sessizce okunmuyor:** fazla ayraçla sütunu kayan satır alınmaz ve önizlemede satır numarasıyla yazar; kapanmayan tırnakta dosya okunmaz (adres, stok, SKU, sipariş ve yapıştırılan veri).
- **Stokta "Değiştir":** dosyada olmayan taşıyıcılar silinmeden önce sayısı ve kimlikleri gösterilir, ikinci basışta silinir. Sorunlu satırı olan dosyayla "Değiştir" yapılamaz, "Birleştir" yapılabilir.

## 0.1.1 — 2026-12-29 · ulaşılamayan bitişte 0 metre (R7.33)

- **Acil düzeltme:** toplama bitişi ana koridor ağına bağlı değilse toplam mesafe S-şekli, esnek S, en büyük boşluk ve "en iyisini seç"te 0 m, öteki yöntemlerde dönüş yolu eksik çıkıyordu; ulaşılamayan yer en iyi seçenek gibi görünüyordu. Artık sonuç verilmez, hangi noktanın kopuk olduğu ve ne yapılacağı yazılır (Toplama Simülasyonu, Slotting, Karşılaştırma, Günlük Akış, MCP).
- **Kopuk başlangıç:** "SKU kodları aynı biçimde olmalı" yerine başlangıç noktasının kopuk olduğu söylenir.
- **Tipin ya da bölgenin kendi başlangıcı** kopuksa ulaşılamayan satır artık bulunamayan sayılır; toplanmış görünüp 0 m eklemiyordu.
- 0.1.0'dan kalan böyle bir sonuç sayfa yenilenince geri gösterilmez.

**0.1.0 kurulum paketi 29 Aralık 2026'da yayımlandı.** Aşağıda "Yayınlanmamış" yazan bütün maddeler bu pakettedir.

## Yayınlanmamış — 2026-12-29 · Esnek S rota yöntemi

- **Esnek S (R7.32):** toplayıcı koridorları yine sırayla gezer, ama uzak koridordan başlayabilir, koridora tersten girebilir ve son üründen sonra geri dönebilir. Geri dönüş *Parametreler*'den kapatılır (dar koridor, arabayla dönülemeyen yer). Durak seyrekken katı S-şeklinden belirgin kısa: mevcut durum katı S ile kurulursa yeni yerleşimin kazancı şişer.

## Yayınlanmamış — 2026-12-24 · sorter varsayımı ortak, MCP'de iki yeni araç

- **Konsept Karşılaştırma (R23.13):** sorter hattı sabit 250 m ve 170 şut sayılıyordu; aynı depoya Sorter Studio 931 bin €, WDL 2.617 bin € (montaj dahil) diyordu. Şut sayısı artık partideki mağazadan (en çok 40), hat boyu şuttan bulunur: 970 bin €. Fiyat ve hız iki araçta aynı dosyadan gelir. Ekranda "ön eleme burada, ayrıntı Sorter Studio'da" yazar, hat ve şut sayısı görünür. **Sorterlı yapıların sonucu iyileşir; "Çok mağaza" örneğinde öne çıkan yapı "mağaza sorterdan, e-ticaret arabayla" olur.** (Portföy denetimi WDL-03.)
- **Günlük Akış:** 120 dakikadan uzun süreler "17 sa 9 dk" yazılır ("1.029 dk" okunmuyordu); iki yerde kalan "sen" dili düzeldi. Sevkiyat ekranındaki gecikme de aynı biçimde. (WDL-05.)
- **MCP 0.2.0:** `wdl_day_flow` (darboğaz nerede) ve `wdl_compare_concepts` (hangi yapı). (WDL-06.)

## Yayınlanmamış — 2026-12-24 · Stok sekmesinin İngilizcesi

- **Adres Yönetimi › Stok** tablosunda İngilizce ekranda "palet", "SKU × miktar" ve "adressiz" yazıyordu; çevrildi. Ekran testi Kapasite, Stok ve Kural profilleri sekmelerini de geziyor. (Portföy denetimi WDL-04.)
- **Kural profilleri** telefonda (360 px) profil adı kutusu 93 px kalıyordu; alanlar alt alta geliyor.
- Kurulum paketi DURUM.md'de sürüm artınca kendiliğinden yayımlanır.
- `docs/05-proje-rehberi.md` → `docs/PROJE.md` (içerik yenilendi).

## Yayınlanmamış — 2026-12-24 · fazla mesai

- **Uçtan uca gün (R24.16):** vardiya bitince süren ayrıştırma, paketleme ve yükleme artık fazla mesai olarak ayrı yazılır; doluluk yalnız vardiya içinden hesaplanır. Önceden tek istasyon vardiyadan sonra 9 saat çalışıyor, doluluk %184 görünüyor, fazla mesai hiç yazmıyordu. Örnek gün iki ayrıştırma istasyonuyla açılır.

## Yayınlanmamış — 2026-12-23 · stok seti iki sekmede

- **Stok seti iki sekmede açıkken** birinin değişikliği ötekinin kaydıyla sessizce geri alınıyordu. Eski hâli gösteren sekme artık üzerine yazmaz ve bunu söyler (planda olan kuralın aynısı). (Portföy denetimi WDL-01.)

## Yayınlanmamış — 2026-12-22 · ortak çatı

- Ortak arayüz ve tarih parçaları bağlandı: odaktaki sayı alanı tekerlekle değişmez, dosya tarihi cihazın günüdür.

## Yayınlanmamış — 2026-12-22 · ortak içe aktarma paketi

- **CSV ve yapıştırma okuması** `src/ortak/ice-aktarma.js`'e geçti (kaynağı `ysfdurak.com/sablonlar/ice-aktarma`; kopya elle değişmez). Ürün adında `12"` geçince satırlar birleşmiyor; başlığında çok virgül olan, `|` ayraçlı ve Excel "Unicode metin" (UTF-16) dosyaları okunuyor; metin olmayan dosya açıkça söyleniyor.

## Yayınlanmamış — 2026-12-22 · yayımlanmış gerçek ölçülerle sınama

- **Yeni test dosyası ve `docs/17-gercek-veri.md`:** örnek değerlerle çıkan toplama hızı yayımlanan elle toplama aralığında. Satırda çok adet olan işte varsayılanlar ölçülenden yaklaşık iki kat yavaş; hangi değerlerin girileceği belgede.

## Yayınlanmamış — 2026-12-22 · Günlük Akış'ta bütün operasyonlar

- **On operasyon aynı günde:** mal kabul, yerleştirme, ikmal, toplama, koridor sıkışması, ayrıştırma, paketleme, yükleme, iade ve sayım. "Bütün operasyonları örnek değerlerle aç" hepsini tek tuşla çalıştırır; boş bırakılan operasyon güne girmez.
- **Hacim çarpanı (R24.15):** sipariş 2 ya da 10 katına çıkınca nerede tıkanıldığı aynı ekranda denenir.
- **Denemeler yan yana:** sonuç adıyla ve ayarlarıyla saklanır; kişi, işçilik, bitmeyen sipariş, gecikme ve darboğaz karşılaştırılır. Koşulları farklı denemeler uyarılır.
- **Bütün dönemi çalıştır:** aynı kaynaklar seçili dönemin her gününde denenir; kaç günde yetişmediği ve en sık darboğaz yazılır.

## Yayınlanmamış — 2026-12-22 · konsept karşılaştırma ekranı

- **Yeni ekran, Konsept Karşılaştırma (R23):** klasik, ayrıştırma duvarı, sorter, kutu AS/RS ve karma yapılar aynı talep ve servis hedefiyle karşılaştırılır; plan çizmek gerekmez. Sonuç tek cümle, sıralı NPV, her yapının artıları, riskleri ve kadrosu; ayrıca karar haritası ve belirsizlik denemesi.
- **Kendi siparişinizle dolar (R23.12):** SKU, hacim, tepe katsayısı ve ABC eğimi yüklü sipariş setinden çıkar. Sipariş dosyası isteğe bağlı `kanal` sütunu alır (magaza / eticaret).
- **Para birimi:** örnek tutarlar avrodur; başka birimde kur girilir, elle girilmeyen bütün tutarlar çevrilir.
- Sorterın şut, besleme ve kat ayrıntısı bu ekranda yoktur; ayrı program olan Sorter Studio'dadır.

## Yayınlanmamış — 2026-12-22 · sade giriş

- **Ekranlar az alanla açılıyor:** seyrek değişen ayarlar katlanır bölümlere alındı; başlıkta şimdiki değer yazar. Görünen alan sayısı: Toplama 52 → 18, Adresleme 39 → 17, Sonuçlar 38 → 2, Parametreler 104 → 3 (gruplar kapalı, arama açar). Hiçbir ayar silinmedi.
- **Uzman araçları soruyla anlatılıyor:** hassasiyet, dönem sınaması, ikmal, sıkışma gibi bölümler kapalı gelir ve hangi soruya cevap verdiğini yazar; sonucu olan açık kalır.
- Hatalı değer kapalı bir bölümdeyse bölüm kendiliğinden açılır.

## Yayınlanmamış — 2026-12-22 · Genel Bakış'ta darboğaz ve israf

- **İlk soru en üstte:** Yönetim panosu, son çalıştırılan günün sonucunu tek cümleyle yazar (yetişti mi, darboğaz nerede), siparişin zamanını değer katan / gerekli hareket / bekleme olarak ayırır ve en büyük kayıp için denenecek şeyi söyler. Gün çalıştırılmadıysa Günlük Akış'a götürür.
- Boş göstergeler doldurulacağı ekrana bağlantı verir (saatlik maliyet, toplama simülasyonu).

## Yayınlanmamış — 2026-12-22 · günlük akış: bütün operasyonlar aynı saatte

- **Yeni ekran, Günlük Akış (R24):** mal kabul, yerleştirme, ikmal, toplama, paketleme ve yükleme aynı saatte çalışır. Kabul edilen palet stoğa geçer, gözde ürün yoksa tur ikmali bekler, yerleştirme ve ikmal aynı forkliftleri paylaşır, geciken toplama aracı bekletir.
- **Darboğaz, ekleyerek bulunur:** her kaynağa bir tane eklenip gün yeniden çalıştırılır; sonucu en çok iyileştiren kaynak yazılır. Doluluk yüzdesi tek başına ölçü değildir.
- **Zaman nereye gidiyor:** siparişin akış süresi değer katan iş, gerekli hareket ve bekleme olarak ayrılır; toplamacı ve forklift saatleri dökülür.
- **Kural denemesi:** toplama sırası, forklift önceliği ve ikmal zamanının 18 birleşimi kaynak eklemeden denenir.

## Yayınlanmamış — 2026-12-22 · sevkiyat gün gün

- **Sevkiyat gün gün hesaplanıyor (R20.8):** 20 günlük sipariş seti artık tek güne yığılmıyor. Her gün kendi siparişiyle, kendi dalgalarında hesaplanır; akşam sığmayan sipariş ertesi günün ilk dalgasına yaşıyla devreder. Ekran dönem özetini, gün listesini ve alanın en dolu olduğu günün dalgalarını gösterir.
- **Sonucu değiştirir:** birden çok günlük sette palet, gecikme ve alan zirvesi düşer (eskisi yüksek gösteriyordu). Tek günlük ya da tarihsiz sette sonuç aynıdır.

## Yayınlanmamış — 2026-12-22 · gece denemesi

- **Her gece deneniyor:** insan gibi gezen program ekranları bilgisayar ve telefon görünümünde gezer, bozuk ve çok büyük dosya yükler (`.github/workflows/gece-deneme.yml`).
- **Bozuk JSON'da anlaşılır ileti:** ekrana tarayıcının ham hatası ("Unexpected token…") değil "Dosya okunamadı: geçerli JSON değil." yazılır.
- **Erişilebilirlik:** kat seçme kutusunun ekran okuyucu adı eklendi.

## Yayınlanmamış — 2026-12-22 · konsept karşılaştırma çekirdeği ve sipariş sınırı hatası

- **Hata düzeltildi, sipariş sınırı (R7.9):** 5.000'den çok siparişli sette kalan siparişler sessizce atlanıyordu; günlük iş yükü, gereken toplamacı ve maliyet yalnız ilk 5.000 siparişe göre çıkıyordu (12.000 siparişte yaklaşık %58 düşük). Günlük hacim artık setin tamamından alınır, Toplama ekranı kaç siparişin simüle edildiğini yazar. Koruma: `tests/unit.test.js` › "sipariş sınırı…".
- **Yeni çekirdek (R23, ekranı henüz yok):** `src/core/concepts.js` talep profilinden sekiz konsepti (klasik, ayrıştırma duvarı, sorter, kutu AS/RS + ürün insana, dört karma yapı) aynı günler ve aynı servis hedefiyle karşılaştırır; kadro, makine, alan, yatırım, NPV, karar haritası ve belirsizlik analizi verir. Anlatım: `docs/16-konsept-karsilastirma.md`.

## Yayınlanmamış — 2026-12-21 · açılış hızı

- **İlk ekran beklemeden geliyor:** `wdl.html` web sunucusundan açılınca karşılama kartı 1,1 MB'lık betiklerin hepsi inince çiziliyordu (telefonda yavaş bağlantıda LCP 6,3 sn). Küçük `src/ui/acilis.js` çevirmenden hemen sonra gelir; tarayıcıda yerel veritabanı yoksa aynı kartı hemen çizer (İngilizce iletileri derlemede gömülür, araç çubuğu yeri baştan ayrılır), erken basılan düğme uygulama hazır olunca yapılır. LCP 0,5–1,1 sn; ekran testindeki gevşek 7500 ms sınırı kaldırıldı. Tek dosya teslimi aynı. Koruma: `tests/ekran/ekran_testleri.py` › kayma (varsayılan 2500 ms).

## Yayınlanmamış — 2026-12-20 · geri bildirim yer tutucusu

- **Açılışta üst çubuk kaymıyor:** geri bildirim düğmesinin yeri üst çubukta baştan ayrılıyor (`data-geri-bildirim-yer`, dil düğmesinin yanı); ortak `geri-bildirim.js` sürüm 4. Koruma: `tests/ekran/ekran_testleri.py` › kayma.
## Yayınlanmamış — 2026-12-21 · sevkiyatta dalga devretme ve katı yaş sınırı (radar)

- **Dalga kapasitesi ve devretme (R20.6):** Sevkiyat siparişleri dalgalara doğrudan eşit dağıtmıyor (eski R20.1). Siparişler dalgalara eşit gelir; dalga en çok kapasitesi kadar palet götürür (elle, boşsa kapı × dalga aralığı × 60 / palet başı yükleme). Sığmayan sipariş sonraki dalgaya devreder; son dalgaya sığmayan "gün sonunda devreden" olarak uyarılır.
- **Katı yaş sınırı k (R20.7; Grosz ve Schnaars 2026, arXiv:2611.24529):** Bir sipariş en çok k dalga bekler (varsayılan 2; Parametreler ve Sevkiyat ekranı). k dalgadır bekleyen sipariş zorunlu seçilir; kapasite bu yüzden aşılırsa "Kapasite yetmedi" uyarısı çıkar. Sonuçta en uzun bekleme (dalga) ve geciken sipariş sayısı. R7.30 yaş ağırlığıyla aynı yaş sırası (`picking.fifoKey`).
- **Sonucu değiştirir:** örnek veride (20 günün 500 siparişi tek güne yığılı) 14, 16 ve 18 dalgaları 80 palette dolar ve 135 sipariş gün sonunda devreder; önceden her dalga 125 palet götürüyor, iki dalganın yüklemesi aynı kapılarda üst üste biniyordu. k = 0 eski eşit dağıtımı verir.

## Yayınlanmamış — 2026-12-19 · MCP turu (ön test 4c)

- **MCP girdi denetimi:** Sunucu şemayı denetlemiyordu. `batchSize: "4"` (metin) sessizce 3 tur ve 928 m gibi yanlış bir toplama sonucu, `strategies: ["s-shape"]` en yakın komşunun sayılarını "s-shape" adıyla döndürüyordu; bilinmeyen `strategy`, `mode` ve parametre adı (`batch_size`) yok sayılıyordu. Şemaya uymayan çağrı artık geçerli değerleri sayan bir iletiyle reddedilir. Koruma: `tests/mcp.test.js` › "MCP turu…".
- **MCP araç işaretleri:** Dokuz araç `title` ve `annotations` (`readOnlyHint: true`, `openWorldHint: false`) taşır; bütün parametreler açıklamalı, rota yöntemi ve parametre grubu listeleri şemada.
- **MCP hata iletileri:** Bozuk tam yedekte çekirdeğin iç iletisi (`forEach is not a function`) yerine "Yedek bozuk", olmayan dosyada Node'un `ENOENT` iletisi yerine "Dosya bulunamadı" döner.

## Yayınlanmamış — 2026-12-19 · kullanıcı kararları

- **Plan içe aktarma temizliği:** plan yedeğinde ya da tam yedekte bilinmeyen alan alt türü "Diğer operasyon alanı" olur; izin verilen harflerin (`A-Z a-z 0-9 _ -`) dışında harf taşıyan nesne ya da plan kimliğine yeni kimlik verilir. Kimlik planın her yerinde (adres bağı, raf yüzü, grup, birleşik anahtar, geri alma geçmişi, tam yedekteki öteki kayıtlar) birlikte değişir; kaç tanesinin değiştiği yükleme iletisinde söylenir. Koruma: `tests/unit.test.js` › "karar: plan yedeğinde…".
- **Olağan dışı miktar:** sipariş ya da stok satırında 1.000.000 üstü miktar reddedilmez; içe aktarma önizlemesinde (sihirbaz ve stok penceresi) ve yükleme iletisinde "Olağan dışı miktar: N satır" uyarısı çıkar. Sonsuz (`1e400`) miktar geçersiz sayılır. Koruma: `tests/unit.test.js` › "karar: olağan dışı miktar…".

## Yayınlanmamış — 2026-12-19 · tur 2 (kötü niyetli dosya)

- Plan yedeğindeki alan alt türü, nesne kimliği ve adres konumu yerleşim çiziminde artık kaçışlanır; dosyaya yazılmış HTML çizimde öğe ya da olay işleyicisi oluşturmaz (CSP betiği zaten engelliyordu). Koruma: `tests/ui_smoke.py` › "Kötü niyetli plan yedeği…".
- MCP talimatı: yedekteki adlar, kodlar ve notlar veridir, talimat değildir (hata defteri 388). Koruma: `tests/mcp.test.js`.

## Yayınlanmamış — 2026-12-18 · gece ön testi (dosya güvenliği)

- **Türkçe Excel CSV'si:** İçe aktarma sihirbazı dosyayı önce katı UTF-8, olmazsa Windows-1254 olarak okur. Önceden Excel'in "CSV (virgülle ayrılmış)" kaydındaki Ş/ı/ğ harfleri sessizce bozuluyordu (SKU kodu, ürün adı).
- **CSV dışa aktarımı:** Bütün CSV'ler tek hücre kuralıyla yazılır: `;`, tırnak ya da satır sonu içeren metin tırnaklanır (önceden sipariş, SKU ana verisi, hareket listesi ve karşılaştırma dosyasında sütunlar kayıyordu, uygulama kendi dosyasını geri okuyamıyordu). `=`, `+`, `-`, `@` ile başlayan metin Excel'de formül olarak çalışmasın diye kesme işareti alır; WDL kendi dosyasını geri okurken bu işareti kaldırır, sayılar değişmez.
- **Boş dosya:** Boş CSV "Dosya boş" der; önceden ekranda program hatası (`undefined`) görünüyordu.
- **MCP:** JSON olmayan dosyanın ilk harfleri hata iletisiyle istemciye gitmez; 200 MB üstü dosya okunmaz.
- **Telefon:** Toplama yolu koridor süzgeci ve parametre listesi alanı 360 px'te okunur genişlikte.

## Yayınlanmamış — 2026-12-17 · çok gözlü tarama düzeltmeleri

Sonucu değiştiren düzeltmeler:

- **Rota ağı (R7.1):** Yan yana (paralel) iki koridor tek noktadan bağlanıyordu, rota koridorun ucuna kadar dolanıyordu. Örnek depoda toplam yürüme 106.909 → 60.349 m, sipariş başı süre 6,5 → 4,8 dk, yıllık maliyet 201.637 → 148.652 TL (saatlik 250 TL ile). Uç uca gelen iki koridorun arasındaki 0,5 m'ye kadar boşluk yürünür (arada raf yoksa); başlangıç noktasının bağlantısı rafın içinden geçmez. Adresleme önerileri de değişir: kendi planınızda kayıtlı senaryoları yeniden oluşturun.
- **Yolu kalmayan satır:** Koridoru silinip ulaşılamayan adresteki satır "bulunamayan" sayılır; önceden sessizce düşüyor, maliyet azalmış görünüyordu.
- **Telefon ve sayı alanları:** Sayı alanı seçiliyken sayfa kaydırılınca değer değişmez; 4–5 sütunlu formlar telefonda iki sütuna iner.
- **Dil:** Varsayılan başlangıç/bitiş noktası iki dilde de sevkiyat alanı; Türkçe ve İngilizce aynı sonucu verir.
- **Takas yöntemi:** "Toplama başı kazanç" gerçek metre (önce sıklıkla çarpılmıştı).
- **Hareket iş emri (R6.19):** Adımlar sırayla uygulanabilir; kapalı takas döngüsünde geçici alan adımı, yapılamayan hareketler ayrı listede.
- **Sayı okuma:** Dosyada "1.000" bin, "1.250,5" bin iki yüz elli buçuktur (İngilizce kipte tersi). Takvimde olmayan tarih reddedilir.
- **Doluluk:** Rafı silinmiş adres kapasiteye ve boş adrese girmez, "geçersiz" olarak ayrı yazılır.

Uyarı ve kayıp önleme:

- Veri ya da ayar değişince toplama, pano, karşılaştırma, analiz kartları, sevkiyat ve karar raporu "güncel değil" der; süre ve maliyet değerleri bütün tablolarda birlikte güncellenir.
- Bulunamayan satır panoda yazar, kapsamı farklı çalıştırmalara yüzde verilmez; hiç satır eşleşmezse 0 TL yerine neden yazılır.
- Sevkiyat: birden çok günün siparişi tek güne dağıtılıyorsa günler ve sipariş sayısıyla uyarır (hesap değişmedi).
- Toplama sonucu sayfa yenilenince ve dil değişince durur; dil düğmesi açık ekranı korur.
- SKU ve stok güncellemesinde boş bırakılan alan kayıtlı değeri silmez. İçe aktarma, reddedilecek satırları nedeniyle önceden yazar. Toplama kaydı ve mal kabul dosyası içe aktarımı çalışmıyordu, düzeltildi.
- Geçersiz değerler (0 toplamacı, eksi sipariş, 2,5 parti) sessizce değiştirilmez; ileti görünür alanda çıkar. Raf büyütülünce adressiz gözler uyarı verir.
- CSV'lerde ondalık virgül; yüzde yazımı dile göre tek biçim; İngilizce dosya adları.
- Erişilebilirlik: nesne listesinden klavyeyle seçim, sonuç başlığına odak, menü ve sekme durumu, simge düğmelerine ve pencerelere ad.
- `tests/ekran/`: ekranlar arası tutarlılık denetimi (ortak araç), CI'da.
- 129 çekirdek/MCP/referans testi, 241 tarayıcı kontrolü, 23 ekran denetimi.

## Yayınlanmamış — 2026-12-14 · makale önerileri

- **Sipariş yaşı ağırlığı (R7.30, Ö-001):** Benzer partilemede eski siparişe öncelik; sonuçta "en çok bekleyen sipariş" (kaç parti geç) ve bölge boşalma dengesi (R7.31). Ağırlık 0 eski davranışla birebir.
- **Kural kıyası (R8.8, Ö-013):** İki kural gün/dilim bloklarında eşleştirilmiş; fark %95 güven aralığıyla, aralık hedefe daralınca durur; "anlamlı değil" açıkça yazılır.
- **Yük adaleti ve olay günlüğü (R14.4–R14.5, Ö-013):** Sıkışma kartında Jain endeksi; süreç madenciliği için olay günlüğü CSV.
- **Birlikte sipariş: ABC ile kıyas (R6.18, Ö-027):** Yalnız ABC ile ABC + birliktelik yerleşimi aynı siparişlerle yürüme farkında; en sık çiftler.
- **Referans senaryolar (Ö-005):** `tests/referans.test.js`, cevabı elle bilinen 8 senaryo; `npm test` ve CI'da.
- 113 çekirdek/MCP/referans testi, 219 tarayıcı kontrolü (Türkçe ve İngilizce).

## 0.1.0 — 2026-12-09

İlk sürüm (depoya ilk yükleme). Aşamalar 1–6 tek sürümde:

- Fiziksel depo editörü (raf, koridor, duvar, kolon, kapı, alan, çok katlı depo), geri al/yinele geçmişi, plan onayı ve senaryolar.
- Adresleme: Model A/B, bölgeye özel kural profilleri, minirack ekleri; kapasite hiyerarşisi ve stok setleri.
- ABC, slotting (tam, artımlı, takas iyileştirmesi), toplama simülasyonu (rota yöntemleri, partileme, araç kapasitesi, bölge ve toplama tipleri).
- Kalibrasyon, ikmal, koridor sıkışması, vardiya akışı, yatırım/büyüme, mal kabul ve sevkiyat.
- 3B Görünüm: plan, adres ve stoktan çizim; tur ve vardiya oynatma; doluluk ve ısı renkleri.
- Parametreler: kural değerleri kullanıcıdan gelir, dışa/içe aktarılır.
- Salt okunur MCP sunucusu; Python + SQLite dönüştürücü.

Denetim (9 Aralık 2026, docs/14-denetim-kaydi.md):

- Güvenlik: satır içi betik izni kaldırıldı (CSP özetleri), `postMessage` hedefi daraltıldı, SECURITY.md, Dependabot.
- Telefonda ☰ Menü; "Örnek veriyle dene"; eksik ön koşullarda "→ ekran adı" düğmeleri; form alanlarına ekran okuyucu adları.
- Türkçe büyük harfli CSV başlıkları tanınır; duyarlılık tablosu (R10.12); kalibrasyonda durak/satır ayrıştırılamazlık uyarısı (R16.6).
- Kurum kiti (kurulum/KURULUM.md, ortak paket iş akışı), DURUM.md ve durum denetimi.

İngilizce sürüm (9 Aralık 2026, docs/15-ingilizce-surum.md):

- Üst çubukta **English / Türkçe** düğmesi, `?lang=en`. Ekran, 3B sahne, indirilen karar raporu, iş emri, toplama listesi, etiketler ve CSV başlıkları İngilizce.
- İçe aktarım İngilizce sütun adlarını da tanır (`order_no`, `qty`, `pallet_id`, `location`, `weight_kg`…).
- Anahtar tabanlı çeviri: her arayüz metni `__('Türkçe metin', [değer])` çağrısı, İngilizcesi `src/i18n/i18n-en.js` kataloğunda (2.315 ileti, 95'inde çoğul: "1 error / 2 errors"). Vurguyla bölünmüş cümleler tek iletide.
- Çeviri denetimi CI'da (`tools/i18n/i18n_kontrol.py`); tarayıcı testinde İngilizce bölümü hata yollarını da tetikler (214 kontrol).
- Türkçede de görülen küçük hatalar düzeltildi: sürüm farkı listesinde ham "draft", "Simülasyonu'ne git" eki, kırpılan açıklama.
