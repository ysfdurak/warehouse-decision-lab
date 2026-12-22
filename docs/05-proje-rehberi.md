# 5. Proje Rehberi — Kodu Anlamak ve Soruları Yanıtlamak

Bu belge, kodu kendiniz yazmamış olsanız da projeye hâkim olmanız ve "bu nasıl çalışıyor?" sorularına cevap verebilmeniz için hazırlandı.

## 5.1 Önce bu sırayla okuyun (≈1 saat)

1. `src/core/model.js` — plan ve nesneler neye benziyor? (60 satırlık şema)
2. `src/core/history.js` — geri al/yinele nasıl çalışıyor? (`execute`, `undo`, `jumpTo`)
3. `src/core/ops.js` — `duplicate` ve `deleteObjects` fonksiyonları: iş kuralları komuta nasıl dönüşüyor?
4. `src/ui/store.js` — `exec` fonksiyonu: arayüz ile çekirdek arasındaki tek kapı.
5. `src/core/templates.js` — `sequence` fonksiyonu: R K R | R K R dizisi nasıl üretiliyor?
6. `src/core/validation.js` — kural listesi dosyanın başında.
7. `src/core/addressing.js` — kurallar dosyanın başında; `generate` (üret), `prepare` (mevcutla karşılaştır), `planImport` (CSV eşleştir).
8. `src/core/capacity.js` — `effective` fonksiyonu: 4 seviyeli devralma tek döngüde.
9. `src/core/stock.js` — `occupancy` (adres durumu) ve `validate` (stok kuralları).
10. `src/core/network.js` → `slotting.js` → `picking.js` — simülasyon zinciri. Kurallar her dosyanın başında R5–R7 numaralarıyla yazılı.
11. `docs/06-kural-setleri.md` — bütün kuralların tek listesi.

## 5.2 Bir tıklamanın yolculuğu: "rafı sürükledim"

```
interaction.onDown      → nesne bulunur, seçilir, önceki hali (snapshot) saklanır
interaction.onMove      → doMove: fare farkı + yapışma → nesne x/y geçici değişir → renderer.updateObjects
interaction.onUp        → ops.fromSnapshots: önce/sonra farkından komut
store.exec(komut)       → history.execute (geçmişe düğüm) → validation.validatePlan → 600 ms sonra db.savePlan
store.emit('change')    → renderer.render, panels (Özellikler/Adımlar/Doğrulama), araç çubuğu güncellenir
```
Ctrl+Z → `store.undo` → `history.undo` yamaları `before` değerleriyle geri yazar → aynı `change` döngüsü.

## 5.3 Sık sorulabilecek sorular ve kısa cevapları

**Neden React/Vue gibi bir kütüphane yok?**
Prompt çevrimdışı çalışma, CDN yasağı ve gereksiz bağımlılık eklememe istiyor. Saf JavaScript + SVG ile tek dosyaya paketlenebilen, kurulumsuz bir uygulama oldu. Çekirdek DOM'dan bağımsız olduğu için ileride arayüz değişse de iş kuralları korunur.

**Neden Canvas değil SVG?**
Nesne seçimi (hangi şekle tıklandı) SVG'de doğrudan; ölçekli çizim `viewBox` ile kolay. Performans için görünüm dışı nesneler çizilmiyor ve yakınlaştırmaya göre detay azaltılıyor. Çok daha büyük depolarda Canvas'a geçiş yalnızca `renderer.js`'i etkiler.

**Raf ile adres neden ayrı?**
Raf taşındığında adres kimliği değişmemeli (§8.18). Fiziksel nesne yalnızca konum ve yapı tutar; adres ileride rafa `rackId` ile bağlanır.

**Sırt sırta iki raf farklı koridorlardan nasıl erişiliyor?**
Her rafın A ve B yüzü var; her yüz ayrı bir `aisleId` tutar. Şablon, rafın hangi yüzünün koridora baktığını geometriyle hesaplar (`geometry.sideToward`). Doğrulama da bağlı yüzün gerçekten koridora bitişik olduğunu yüzden 25 cm dışarıdaki üç noktayı yoklayarak kontrol eder.

**Çakışma nasıl hesaplanıyor?**
Döndürülmüş dikdörtgenler için Ayırıcı Eksen Teoremi (SAT): iki dikdörtgenin 4 eksene izdüşümü örtüşüyorsa çakışırlar. 1 cm altındaki örtüşme "temas" sayılır. Binlerce nesnede hız için 10 m'lik uzamsal ızgara kullanılır; yalnızca aynı hücredeki nesneler karşılaştırılır.

**"Kopuk koridor" nasıl bulunuyor?**
Birbirine değen (5 cm tolerans) koridorlar birleştirilir (union-find). Birden fazla küme çıkarsa kapıya değen ya da en büyük küme "ana ağ" sayılır, diğerleri uyarı olur.

**Geri al neden toplu oluşturmayı tek adımda geri alıyor?**
Şablon 30 nesne üretse bile tek komut olarak (`ops.addObjects`) gönderiliyor; komutun içinde 30 yama var. Geri alma komut düzeyinde çalışır.

**Geçmişte geri gidip yeni işlem yapınca ne oluyor?**
Geçmiş bir ağaçtır. Yeni işlem, bulunduğunuz düğümün yeni çocuğu olur (dal). Eski dal silinmez; İşlem Adımları'ndan tıklanarak geri dönülebilir (`history.jumpTo`).

**Onaylı plan neden düzenlenemiyor?**
§10.8–9: onaylı plan korunmalı, sessizce değişmemeli. `store.exec` kilitli planda komutu reddeder. Değişiklik için yeni sürüm (taslak kopya) açılır, nesne kimlikleri korunur.

**Veriler nerede, kim görebilir?**
Tarayıcının IndexedDB'sinde, yalnızca o bilgisayarda. Şifreli değil. Uygulama hiçbir ağ isteği yapmıyor; `index.html` içindeki güvenlik kuralı (`connect-src 'none'`) tarayıcıya ağ isteğini yasaklatıyor.

**Adres sayısı nasıl hesaplanıyor?**
Her aktif göz için: raf katı × gözdeki palet pozisyonu × palet alanı başına bölme. Palet rafında bölme 1, minirack'te 3. Örnek planda A bloğu 16 × 10 × 5 × 3 = 2.400, minirack B bloğu 3 × 10 × 3 × 3 × 3 = 810 → 3.210.

**Eski kayıtlarım yeni sürümde bozulur mu?**
Hayır. Plan şema sürümü taşır (şu an 2). Eski yedek veya tarayıcı kaydı açılırken `model.migratePlan` eksik alanları ekler. Yeni bir alan eklerken: `SCHEMA_VERSION`'ı artır, `migratePlan`'a bir adım yaz, `tests/unit.test.js`'e geçiş testi ekle.

**Sol yüz / sağ yüz nasıl belirleniyor?**
Koridorun adres başlangıç ucundan diğer ucuna giden yön vektörü `d` alınır. Raf yüzünün orta noktasından koridor merkezine vektör `v` ile `d.x·v.y − d.y·v.x` hesaplanır. Ekran koordinatlarında (Y aşağı) sonuç pozitifse yüz sağda, negatifse solda. Koridorun "adres numaralandırma başlangıcı" ucunu değiştirmek sol ile sağı da değiştirir.

**Raf taşınınca adres neden değişmiyor?**
Adres kaydı konum tutmaz; yalnızca `rackId` + yuva indisleri (yüz, göz, palet pozisyonu, bölme, kat) tutar. Konum her ihtiyaçta raftan hesaplanır. Kodun değişmesi için kullanıcının bilinçli olarak "yeniden numaralandır" çalıştırması gerekir; o da kimliği korur.

**CSV içe aktarım nasıl eşleştiriyor?**
Seçilen kurallarla tüm fiziksel yuvaların olması gereken kodu hesaplanır (`generate`), dosyadaki her kod bu listede aranır. Bulunursa o yuvaya bağlanır. Kurallar dosyadaki düzenle uyuşmazsa hiç eşleşme çıkmaz; ekran bunu söyler.

**Stok neden planın içinde değil?**
Plan onaylanınca kilitlenir ve sürümlenir; stok ise her gün değişir. Stok plana gömülseydi her stok hareketi yeni plan sürümü gerektirirdi. Bu yüzden stok ayrı bir "stok setinde", ayrı geçmişle tutulur ve plana adres kimliğiyle bağlanır (§9.10).

**Sıfır stok ile boş adres farkı kodda nerede?**
`stock.occupancy`: adreste taşıyıcı yoksa `empty`; taşıyıcı var ama satır miktarları toplamı 0 ise `zero`. `zero` kapasiteden düşer (taşıyıcı fiziksel olarak orada).

**Kapasite değeri nereden geliyor, nasıl anlarım?**
`capacity.effective(plan, adres).sources` her alan için seviyeyi verir ("depo", "raf tipi", "raf katı", "adres" veya "raf kat yüksekliği"). Kapasite ekranındaki yer tutucular da devralınan değeri gösterir.

**Stok hataları neden plan onayını engellemiyor?**
Onay fiziksel planın geçerliliği içindir (§9.9). Stok hataları `layer: 'stock'` ile işaretlenir; `store.physicalIssues()` bunları dışarıda bırakır.

**Yürüme mesafesi nasıl hesaplanıyor?**
Koridorların orta hatları bir grafa çevrilir. Değen iki koridor, orta hatlarının en yakın noktalarından bağlanır. Her adresin erişim noktası, yuvasının koridor orta hattına izdüşümüdür. İki nokta arasındaki mesafe grafta Dijkstra ile bulunan en kısa yoldur. Bu yüzden rota hiçbir zaman rafın içinden geçmez.

**Slotting nasıl çalışıyor?**
1. SKU'lar sipariş satır adedine göre sıralanır ve A/B/C sınıfına ayrılır.
2. Her adrese bir skor verilir: başlangıçtan yürüme mesafesi + kat cezası.
3. En aktif SKU'nun taşıyıcıları, en düşük skorlu ve kapasitesi/tipi/ağırlığı uygun boş adreslere sırayla yerleştirilir.

Sonuç ayrı bir senaryo olarak saklanır; gerçek stok değişmez.

**En yakın sonraki lokasyon nedir?**
Toplayıcı bulunduğu noktadan, henüz toplamadığı ürünlerin bulunduğu en yakın adrese gider. Tüm ürünleri topladıktan sonra bitiş noktasına döner. Hesaplaması basit ve hızlıdır, ama her zaman en kısa turu vermez. Daha gelişmiş yöntemler `picking.STRATEGIES` içine eklenebilir.

**Süre nasıl hesaplanıyor?**
Sipariş başı süre iki parçanın toplamıdır:
- **Yürüme:** (model mesafesi × kalibrasyon katsayısı + yanal mesafe) ÷ ekipman hızı.
- **Elleçleme:** tur, durak, satır ve adet başına sabit süreler, artı kat sırası × kat başı ek süre.

Günlük kişi-saat = sipariş başı süre × günlük sipariş ÷ 3600. Bütün katsayılar `timeModel.js` dosyasının başında R10 numaralarıyla yazılıdır.

**Artımlı slotting neden tam yerleşimden daha gerçekçi?**
Tam yerleşim binlerce hareket önerir. Artımlı yöntem mevcut yerleşimden başlar ve her adımda en çok kazandıran tek hareketi seçer; bunu N kez tekrarlar. Böylece "50 hareketle günde X kişi-saat" gibi uygulanabilir bir öneri çıkar. Hareket emeği ve geri dönüş süresi de hesaplanır.

**Senaryonun eskidiğini nasıl anlıyor?**
Senaryo kaydedilirken plan yerleşiminin, adreslerin ve kapasitenin özet değerleri (hash), stok setinin güncellenme zamanı ve sipariş seti kimliği saklanır. Sonradan bunlardan biri değişirse senaryo "güncel değil" olarak işaretlenir (`slotting.staleReasons`).

**Excel dosyası kütüphanesiz nasıl okunuyor?**
.xlsx aslında bir ZIP dosyasıdır. `xlsx.js` ZIP dizinini okur, sıkıştırmayı tarayıcının yerleşik `DecompressionStream` özelliğiyle açar, sayfa XML'indeki hücreleri ayrıştırır. İnternete veya ek pakete gerek yoktur.

**JS ve Python aynı veriyi nasıl doğruluyor?**
`schemas/` klasöründeki JSON şemaları veri sözleşmesidir. `tests/fixtures/contract.json` dosyasındaki plan ve beklenen adres kodları hem Node testinde hem Python testinde kontrol edilir. Biri değişirse iki taraftan biri hata verir.

**Python'a nasıl geçilir?**
`src/core` dosyaları saf fonksiyon; aynı yapıda Python modüllerine çevrilir. Veri, JSON paketi (`wdl-plan-bundle`) ile taşınır; SQLite tablo önerisi `01-mimari-ve-veri-modeli.md` §1.8'de.

### Günlük Akış (R24): sorulursa

**Neden ayrı ekranların sonucunu toplamak yetmiyor?** Mal kabul, toplama ve sevkiyat ayrı hesaplanınca biri gecikse öteki bunu görmez. Forklift hem palet yerleştirir hem ikmal yapar; ayrı hesapta ikisi de forklifti boş sanır. Günlük Akış'ta tek saat vardır: olaylar (araç geldi, palet hazır, tur bitti) zaman sırasıyla işlenir ve her kaynak tek kuyruktan iş alır.

**Olay tabanlı simülasyon nedir?** Saat saniye saniye ilerletilmez; bir sonraki olaya atlanır. Sıradaki olay öncelik kuyruğundan (yığın) alınır. 5.000 siparişlik gün bu yüzden 0,05 saniyede çalışır.

**Darboğaz neden dolulukla bulunmuyor?** %100 dolu kaynak darboğaz olmayabilir: işi kesime yetişiyorsa eklemek hiçbir şeyi değiştirmez. Biz her kaynağa bir tane ekleyip günü yeniden çalıştırıyoruz ve sonucun değişip değişmediğine bakıyoruz (kısıtlar teorisi).

**Hesabın doğru olduğu nasıl biliniyor?** Kâğıtta elle çözülebilen küçük günlerle (iki sipariş, bir toplamacı, bir ikmal) dakikası dakikasına karşılaştırılıyor; büyük günde de toplama iş yükü süre modeliyle aynı, sipariş ve palet sayısı korunuyor (`tests/unit.test.js`, "uçtan uca gün").

**Bu yapı neye uygun değil?** Sorterda ürün saniyede bir akar; tek tek kutu izlemek ister. O iş Sorter Studio'nundur. Günlük Akış sipariş, tur ve palet düzeyindedir.

**Sevkiyat neden değişti?** 20 günlük sipariş tek güne yığılıyordu; ekran bunu yazıyordu ama düzeltmeyi kullanıcıya bırakıyordu. Uyarı, yanlış sonucu doğru yapmaz: hesap gün gün ayrıldı (R20.8).

## 5.3a Çok gözlü tarama (Aralık 2026)

Birim testleri yeşilken ekranlar arasında çıkan hatalar. Her biri `tests/unit.test.js`, `tests/ui_smoke.py` (`tarama`) ya da `tests/ekran/ekran.json` ile korunur.

| Bulgu | Kök neden | Ne yapıldı |
|---|---|---|
| Sevkiyat'a en yakın A08 rafı A01'den uzak hesaplanıyordu (226 m'ye 147 m); adresleme hızlı ürünü uzağa taşıyordu | Ana koridorla yan yana duran ara koridor, koridor ağında tek noktadan (batı uçtan) bağlıydı | `network.js › linkParallel`: ortak kenarı olan paralel koridorlar, kenar üzerindeki her duraktan birbirine bağlanır. Örnek depoda yürüme 106.909 → 60.349 m |
| Türkçe ve İngilizce ekranda farklı sonuç | Varsayılan başlangıç, etiketin Türkçe metniyle aranıyordu | `network.defaultAnchor` nesnenin tipine bakar |
| Takas iş emri sahada uygulanamıyordu (1.845 adımın 922'sinde hedef dolu) | Liste eski adrese göre sıralanıyordu, doluluk hesaba katılmıyordu | `slotting.sequenceMoves` (R6.19): hedef boşalmadan adım yazılmaz, döngü geçici alanla açılır |
| Raf ya da stok değişince eski sonuç uyarısız duruyordu; rapor "tüm senaryolar güncel" diyordu | Güncellik yalnız kayıtlı senaryoda denetleniyordu | Her sonuç üretildiği verinin damgasını taşır (`simViews.stamp / staleNow`); pano, toplama, karşılaştırma, analiz kartları, sevkiyat ve rapor aynı denetimi kullanır |
| Bulunamayan satırlar süreden düşünce maliyet %53 azalmış görünüyordu | Eksik satır yalnız Toplama ekranında yazıyordu | Pano eksik satırı yazar, kapsamı farklı çalıştırmalar arasında yüzde vermez; rapor eksik satırı çok olan yerleşimi "en iyi" seçmez |
| "1.000" adet 1 okunuyordu | Her okuyucu kendi sayı çevirisini yapıyordu | Tek okuyucu: `util.parseNum` (dile göre binlik/ondalık; Excel sayısı olduğu gibi) |

## 5.3b Kullanıcı gözüyle denetim (9 Aralık 2026)

Teknik testler (204 tarayıcı kontrolü) hepsi yeşilken, ekranı kullanıcı ve depo şefi gözüyle gezince şunlar çıktı. **Ders:** "çalışıyor mu" testi bunları göremez; görev odaklı bakış (ilk kez gelen, telefondaki kişi, ekran okuyucu kullanan, CSV yükleyen) gerekir.

| Bulgu (ölçümle) | Karar | Neden |
|---|---|---|
| Menüde 11 kalem; 1350 px'te 8'i, 390 px'te yalnız 1'i görünüyordu | **☰ Menü** düğmesi: kalemler sığmayınca çıkar, ekranları 5 grupta listeler (Başla · Depoyu tanımla · Simüle et · Gör ve karşılaştır · Ayarlar ve veri). Üst çubuk aynı kaldı | Telefonda uygulamanın çoğu erişilemiyordu. Üst menüyü baştan kurmak büyük değişiklik; önce kullanıcıya soruldu |
| İlk kez gelen "Sentetik örnek planı aç"tan sonra adres, stok ve sipariş üretmek için üç ekran dolaşıyordu; Mal Kabul ve Sevkiyat yalnız "Eksik" yazıyordu | **Örnek veriyle dene** (portföyün ortak adı): plan + adres + stok + 500 sipariş birlikte kurulur, toplama ekranı açılır. Eksik uyarılarına "→ ekran adı" düğmeleri | 10 saniyede sonuç görülmeli; uyarı ne yapılacağını söylemeli |
| Erişilebilirlik taraması (axe): 70'ten çok form alanının adı yoktu; sayfa yakınlaştırmayı kapatıyordu (`maximum-scale=1`) | Etiketler alanlara otomatik bağlanır (`app.js › linkLabels`); yakınlaştırma açıldı | Ekran okuyucu "düzenleme alanı" diyordu, ne olduğunu söylemiyordu |
| "SİPARİŞ_NO", "Ürün" başlıklı CSV reddediliyordu | Ortak başlık anahtarı `util.headerKey` (dört okuyucuda) | `'İ'.toLowerCase()` "i" + birleşik nokta verir; Excel'den gelen Türkçe büyük harfli başlık sık görülür |
| Toplama ekranı "en yakın sonraki lokasyon yöntemiyle toplar" diyordu; yöntem seçilebiliyordu | Seçili yöntemin adı yazılıyor | Ekrandaki cümle davranışla aynı olmalı |
| Değerler artık kullanıcıdan geliyor ama hangisini önce ölçmesi gerektiği belli değildi | **Hangi değer sonucu en çok etkiler?** tablosu (R10.12): her değer %20 artınca günlük kişi-saat ne olur | Zaman etüdü pahalı; önce sonucu en çok belirleyen değer ölçülür |

**Burada bir test daha yapalım:** Menü düğmesini ve örnek veriyle başlamayı gerçek bir Android telefonda (büyük yazı açıkken) deneyin.
**Şöyle daha iyi olur:** Üst menü 11 kalemden 5–6 gruba indirilebilir; bu, ekranların adresini bozmadan yapılabilir ama alışılmış düzeni değiştirir, karar sizde.

### Mülakat: "Bir hatanı anlat"
Türkçe başlıklı CSV dosyası "siparis_no sütunu yok" diye reddediliyordu. Kod başlıkları `toLowerCase()` ile küçültüp yalnız `ş` ve `ı` harflerini düzeltiyordu; JavaScript'te `'İ'.toLowerCase()` tek harf değil, "i" + birleşik nokta (U+0307) döndürür, `Ü` ise hiç ele alınmıyordu. Testler hep küçük harfli örnek dosyayla yazıldığı için yakalanmadı; sınır durum bakışı (Türkçe büyük harf, BOM, baştaki sıfır) yakaladı. Düzeltme dört okuyucuyu tek fonksiyona bağladı ve sınır durum testi eklendi. Ders: veri girişinde kullanıcının gerçek dosyasının biçimiyle test et.

## 5.4 Kendi başınıza deneyebileceğiniz küçük değişiklikler

| Görev | Dokunulacak yer |
|---|---|
| Yeni nesne tipi ekle (ör. "şarj istasyonu") | `model.js` TYPES → `renderer.js` objectSvg → `app.js` TOOLS → `validation.js` çakışma kuralı |
| Yeni doğrulama kuralı (ör. koridor < 2 m uyarısı) | `validation.js` → `validatePlan` içine `add('warning', 'AISLE_NARROW', …)` + `tests/unit.test.js`'e test |
| Şablona yeni düzen ekle | `templates.js` → `sequence` fonksiyonu + `dialogs.js` layouts listesi |
| Yapışma mesafesini değiştir | `interaction.js` → `doMove` içindeki `8 / R.view.scale` |

Her değişiklikten sonra: `node --test tests/unit.test.js tests/mcp.test.js` ve `python3 tests/ui_smoke.py`, sonra `node tools/build.js`.

## 5.5 Sözlük

| Terim | Anlam |
|---|---|
| Raf sırası (rack) | Bir koridor boyunca uzanan raf bloğu nesnesi |
| Göz (bay) | Raf sırasının uzunluk boyunca bölümü |
| Raf katı (level) | Gözün dikey bölümü; 01 zemin |
| Palet pozisyonu | Gözdeki bir paletlik alan; adresteki "sıra" |
| Adres birimi | Palet pozisyonu × raf katı × bölme (palet rafı 1, minirack 3) |
| Adres kodu | Depo / depo içi kat kodu (001) |
| Yüz (face) | Rafın uzun kenarı; A üst, B alt (yerel) |
| Sırt boşluğu (flue) | Sırt sırta iki raf arasındaki boşluk |
| Ara koridor | Blok başı/sonunda koridorları birbirine bağlayan çapraz koridor |
| Komut / yama | Geri alınabilir değişiklik birimi / tek nesnenin önce–sonra hali |
| Taşıyıcı | Palet veya kutu; kimliği zorunlu ve benzersiz |
| Stok seti | Plandan bağımsız, adreslere kimlikle bağlı taşıyıcı/SKU kümesi |
| Plan soyu (lineage) | Bir planın tüm sürümlerinin ortak kimliği |
| Dal (branch) | Geçmişte geri gidip yeni işlem yapınca açılan alternatif yol |
