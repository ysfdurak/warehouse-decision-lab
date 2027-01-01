# WDL (Warehouse Decision Lab) · Proje rehberi

Yaşayan belge: kod değişince aynı commit'te güncellenir. Kuralların tek tek listesi [06-kural-setleri.md](06-kural-setleri.md)'dedir; burada uygulamanın nasıl çalıştığı, neden böyle kurulduğu ve sorulara nasıl cevap verileceği var. Ortak altyapı (GitHub, yayın, güvenlik temeli) ysfdurak.com deposundaki el kitabındadır.

**Nasıl okunur.** 15 dakikan varsa 1 ve 2. bölüm yeter. Bir saatte 3–5'i de oku. Mülakattan önce 9 ve 10'a çalış.

## 1. Bir bakışta

| | |
| --- | --- |
| **Ne** | Depo yerleşimini metreyle çizen, adresleri üreten, stoğu yerleştiren; toplama, mal kabul, sevkiyat ve bütün günü simüle eden çevrimdışı karar aracı |
| **Kimin için** | Depo yöneticisi, süreç geliştirme, yerleşim ya da yatırım kararı hazırlayan kişi |
| **Biçim** | Tek dosya (`dist/wdl.html`), yanında 3B görünüm için `3b/` klasörü; Türkçe ve İngilizce |
| **Canlı adres** | Yok. Paket: Actions → Testler → `wdl-dagitim` ([DURUM.md](../DURUM.md)) |
| **Sürüm** | 0.1.1 (29 Aralık 2026) |
| **Kural sayısı** | 230: 43'ü kararlaştırıldı, 170'i geçici varsayılan, 17'si açık (docs/06'daki satırlar sayıldı) |
| **Kardeş proje** | Sorter Studio: sorterın şut, besleme ve kat ayrıntısı orada; WDL ön eleme yapar (hız, şut, hat boyu); iki araç fiyat ve hızı aynı dosyadan okur (`src/ortak/sorter-varsayim.js`) |

## 2. Sorun ve kararlar

**Sorun.** "Hızlı ürünleri öne alsak kaç kişi kazanırız?" sorusu genelde tahminle cevaplanır. Excel rafların arasındaki gerçek yolu bilmez. Hazır simülasyon programları pahalıdır ve uzman ister. Denemeyi sahada yapmak da yüzlerce palet taşımak demektir.

**İddia.** Aynı siparişi iki yerleşimde yürütüp farkı ölç; tek palet taşımadan karar ver.

| Karar | Neden | Bedeli |
| --- | --- | --- |
| **Kural kodda, değer kullanıcıda** ([13](13-parametreler.md)) | Bir deponun süresi koda yazılırsa başka depoda sonuç sessizce yanlış çıkar | Kullanıcı ölçmeden mutlak sayıya güvenemez; ekran "Kalibre edilmedi" der |
| Raf, adres ve stok **ayrı katman** | Raf taşınınca adres kimliği değişmemeli; stok her gün, plan ayda bir değişir | Üç katmanın bağını doğrulayan kurallar gerekir (`ADDR_ORPHAN` gibi) |
| Onaylı plan **kilitli** | Karara dayanak olan plan sessizce değişmesin | Değişiklik için taslak kopya açılır |
| Mesafe **koridor ağında** ölçülür | Kuş uçuşu mesafe rafın içinden geçer, kazancı şişirir | Koridoru bağlı olmayan raf toplanamaz; ekran bunu "bulunamayan satır" diye yazar |
| Saatlik maliyet girilmeden **TL yazılmaz** (#13) | Uydurma maliyet, uydurma tasarruf demektir | Pano maliyet kutusunu boş gösterir |
| Darboğaz **bir tane ekleyip deneyerek** bulunur (R24.9) | %100 dolu kaynak darboğaz olmayabilir | Gün her kaynak için bir kez daha çalıştırılır |
| Vardiya sonrası iş **fazla mesai** olarak ayrı yazılır (R24.16, kullanıcı kararı, 23 Aralık 2026) | Eskiden doluluk %184 görünüyordu | Tabloda bir sütun daha |
| Sorter ayrıntısı **WDL'ye alınmaz** (22 Aralık 2026, [16](16-konsept-karsilastirma.md)) | Saniyede bir kutu akan sistem başka bir motor ister | Kullanıcı iki araç açar |

## 3. Mimari ve veri akışı

```mermaid
flowchart TB
  K[Kullanıcı: çizim, dosya, düğme] --> UI[src/ui<br/>ekranlar, SVG çizim]
  UI -->|store.exec komut| S[src/ui/store.js<br/>tek kapı]
  S --> H[history.js<br/>dallanan geçmiş]
  S --> V[validation.js<br/>kurallar]
  S --> DB[(IndexedDB<br/>yalnız bu tarayıcı)]
  UI -->|hesapla| C[src/core<br/>ağ, adresleme, toplama, gün]
  UI -->|postMessage| D3[3b/ three.js sahnesi]
  MCP[tools/mcp/wdl-mcp.js<br/>salt okuma] --> C
  MCP --> Y[Tam yedek .json]
```

**Tek kural:** ekran planı doğrudan değiştirmez. Değişiklik bir komuttur (`{type, label, patches}`) ve `store.exec`'ten geçer. Böylece her iş geri alınabilir, denetlenir ve kaydedilir.

**Bir sorunun yolculuğu: "A08'i öne alsam ne olur?"**

```
Örnek veriyle dene          → plan + 3.210 adres + stok + 500 sipariş
Toplama Simülasyonu         → network.build (koridorlardan ağ) → picking.simulate → 60.349 m, sipariş başı 4,8 dk
Adresleme Simülasyonu       → slotting: skor = yürüme + kat cezası → yeni yerleşim senaryosu (stok değişmez)
Sonuçlar → Karşılaştır      → aynı sipariş iki yerleşimde → fark
Beğenildi → hareket iş emri → slotting.sequenceMoves: hedefi dolu olan adım sıraya girmez
```

`src/core` ekranı bilmez (DOM yok). Bu yüzden aynı dosyalar tarayıcıda, Node testlerinde ve MCP sunucusunda çalışır.

### 3a. Veri modeli

```mermaid
erDiagram
  PLAN ||--o{ NESNE : "raf, koridor, kapı"
  PLAN ||--o{ ADRES : kod
  NESNE ||--o{ ADRES : rackId
  STOK_SETI ||--o{ TASIYICI : palet
  TASIYICI }o--|| ADRES : addressId
  SIPARIS_SETI ||--o{ SATIR : "sku, adet"
  SENARYO }o--|| PLAN : planId
```

| Kayıt | Örnek | Neden ayrı |
| --- | --- | --- |
| Adres | `001-A01-003-02`, `rackId`, yüz, göz, kat | Konum tutmaz; raftan hesaplanır. Raf taşınınca kod ve kimlik durur |
| Taşıyıcı (palet, kutu) | kimlik, `addressId`, `[{sku, qty}]`, kg | Onaylı planda da stok güncellenebilsin |
| Senaryo | `assignment: {taşıyıcı → adres}` | Öneri gerçek stoğu ezmesin |

Plan şema sürümü taşır; bugün 6 (`model.js › SCHEMA_VERSION`, ayrıntı: [01](01-mimari-ve-veri-modeli.md)). Eski yedek açılırken `model.migratePlan` adım adım yükseltir.

## 4. Teknoloji seçimleri

| Seçim | Neden | Elenen |
| --- | --- | --- |
| Saf JavaScript, derleme yok denecek kadar az | Çift tıkla açılan tek dosya; kurum bilgisayarında kurulum izni gerekmez | React/Vue (paketleyici ve bağımlılık), masaüstü program (kurulum izni) |
| SVG çizim | Tıklanan şekil doğrudan bulunur, yazı net kalır | Canvas (seçimi elle hesaplamak gerekir); çok büyük planda yalnız `renderer.js` değişir |
| IndexedDB | Sunucusuz kalıcı kayıt, onlarca MB | localStorage (küçük), sunucu veritabanı (veri dışarı çıkar) |
| `connect-src 'none'` güvenlik kuralı | "Veri dışarı gitmez" sözünü tarayıcı uygular | Yalnız söz vermek |
| three.js ayrı klasörde | 3B modeller büyük; yalnız o ekran açılınca yüklenir | Tek dosyaya gömmek |
| Yapay zekâ yok | Rota ve yerleşim kuralla çözülür, aynı girdi aynı sonucu verir; nedeni açıklanabilir | Dil modeli (tekrarlanamaz, veri dışarı çıkar) |

**Ya şöyle olsaydı?** Aynı stok setini beş kişi güncelleyecekse ya da WMS'ten veri akacaksa tarayıcı yetmez: kendi sunucunda çalışan bir servis ve SQLite/PostgreSQL gerekir. README bunu "karar verilmedi" diye yazar.

## 5. Kod turu

Okuma sırası: `model.js` (veri), `history.js` (geri al), `ui/store.js` (tek kapı), `network.js` → `slotting.js` → `picking.js` (simülasyon zinciri), `dayFlow.js` (gün).

### 5.1 Bir tıklamanın yolculuğu: "rafı sürükledim"

```
interaction.onDown   → nesne bulunur, seçilir, önceki hâli saklanır
interaction.onMove   → fare farkı + yapışma → x/y geçici değişir → çizim
interaction.onUp     → ops.fromSnapshots: önce/sonra farkından TEK komut
store.exec(komut)    → history.execute → validation → birazdan IndexedDB'ye kayıt
store.emit('change') → çizim ve paneller yenilenir
```

Tek kapının kodu (`src/ui/store.js`):

```js
exec: function (cmd, opts) {
  …
  if (this.isLocked() && !opts.allowLocked) {
    this.emit('toast', { text: __('Onaylı plan kilitli. …') });
    return null;                      // kilit tek yerde: ekranlar unutsa da plan değişmez
  }
  var node = H.execute(this.state, cmd);   // geçmişe düğüm
  …
  this.afterChange('exec', node);          // doğrula, kaydet, haber ver
```

**Yanlış / doğru.** Ekranda `plan.objects[id].x = 12` yazmak çalışır gibi görünür, ama geri alınamaz, denetlenmez ve kilidi deler. Doğrusu yama üretip `store.exec`'e vermektir.

### 5.2 En yakın sonraki durak (`src/core/picking.js`)

```js
while (remaining.length) {
  var d = N.dijkstra(g, cur).dist, best = null;      // bulunduğum yerden herkese en kısa yol
  remaining.forEach(function (s) { skuNodes[s].forEach(function (n) {
    if (isFinite(d[n]) && (!best || d[n] < best.d)) best = { s: s, n: n, d: d[n] }; }); });
  if (!best) break;                                  // yol yoksa dur
  total += best.d; seq.push({ sku: best.s, node: best.n }); cur = best.n;
  …                                                  // aynı durakta duran öteki ürünler de alınır
}
```

Toplayıcının sahada yaptığı da budur: en yakın göze git, sonra yine en yakına. Her zaman en kısa turu vermez; "En yakın + 2-opt" kesişen yolları düzeltir ([09](09-algoritmalar-ve-analizler.md)). `dijkstra` sonucu başlangıç düğümüne göre saklanır; aynı yer ikinci kez hesaplanmaz.

### 5.3 Darboğaz (`src/core/dayFlow.js`)

```js
var q = Object.assign({}, r); q[k] = r[k] + 1;   // bu kaynaktan bir tane daha
var x = run(d, q);                               // günü baştan çalıştır
… lateMin: x.lateMin - base.lateMin              // gecikme ne kadar değişti
```

Örnek günde (12 kat hacim, bütün operasyonlar açık) yükleme kapısının doluluğu yalnız %57'dir ama 2'den 3'e çıkınca gecikme 106 dakikadan 102 dakika azalır. Toplamacı %96 doludur, bir kişi daha 45 dakika kazandırır. Doluluğa bakan yanlış yere para harcar.

**Şöyle daha iyi olur:** Karar haritası ve belirsizlik denemesi ana iş parçacığında parça parça koşar. Güvenlik kuralı arka plan betiğine (Worker) izin verecek biçimde ayarlanırsa ekran hiç beklemez.

### 5.4 "Şunu değiştirmek istersem"

| İstek | Dokunulacak yer, sırasıyla |
|---|---|
| Yeni nesne tipi (ör. şarj istasyonu) | `model.js` TYPES → `renderer.js` objectSvg → `app.js` TOOLS → `validation.js` |
| Yeni denetim (ör. dar koridor uyarısı) | `validation.js › validatePlan` → `tests/unit.test.js` |
| Yeni süre ya da eşik | Modülün varsayılan nesnesi → `params.js` satırı → docs/06'da ⚙ |
| Yeni rota yöntemi | `routing.js` → `picking.STRATEGIES` → referans testi |
| Yeni ekran yazısı | `__('…')` ile yaz → `src/i18n/i18n-en.js` → `python3 tools/i18n/i18n_kontrol.py` |
| Yeni sekme ya da ekran | `ui/views.js` → `tests/ekran/ekran.json › duzen` (eklenmezse çeviri ve taşma testi görmez) |

## 6. Yayın

- **Derleme:** `node tools/build.js` → `dist/wdl.html` ve `dist/3b`. Betiklerin özeti (SHA-256) güvenlik kuralına yazılır; `unsafe-inline` yoktur.
- **Deneme paketi:** her gönderimde Actions → Testler → `wdl-dagitim`.
- **Kurum paketi:** `.github/workflows/kurulum-kiti.yml`. `DURUM.md` main'de değişince çalışır; oradaki sürüm için Release yoksa yayımlar, varsa sessizce geçer. Elle de başlatılır.
- **Kurulum:** iki parçayı (`wdl.html` + `3b/`) ağ klasörüne kopyalamak yeter ([kurulum/KURULUM.md](../kurulum/KURULUM.md)).

## 7. Testler ve ölçümler

| Test | Neyi korur |
|---|---|
| `tests/unit.test.js` (150) | Çekirdek kurallar, süreler, uçtan uca gün, belgedeki sayılar |
| `tests/referans.test.js` (8) | Cevabı kâğıtta bulunan küçük durumlar |
| `tests/mcp.test.js` (2) | MCP sunucusu gerçek süreç olarak açılır, araçları çağrılır |
| `tests/gercek-veri.test.js` (2) | Yayımlanmış toplama hızlarıyla kıyas |
| `tests/test_python_sqlite.py` | Python dönüştürücü ve ortak sözleşme |
| `tests/ui_smoke.py` | Tarayıcıda tıklama akışları, iki dilde; kaynak ve tek dosya |
| `tests/ekran/` | Aynı sayı her ekranda aynı mı, İngilizcede Türkçe kalmış mı, 360 px'te taşma var mı |

`npm test` 24 Aralık 2026'da yerelde 159 test, 0 hata verdi (49 sn).

**Ölçülmüş sayılar** ([07](07-performans.md)): 54 bin adresli planda basit düzenleme 742 → 60 ms, stok doğrulama 549 → 82 ms. Yayımlanmış ölçülerle kıyasta ([17](17-gercek-veri.md)) örnek plan kişi-saatte 66 satır verdi; e-ticarette yayımlanan aralık 80–120, tekstilde 60–110. Satırda çok adet olan işte varsayılanlar ölçülenden 2,2 kat yavaş.

**Burada bir test daha yapalım:** Bir deponun gerçek sipariş ve süre kaydı uçtan uca hiç çalıştırılmadı. Bir haftalık el terminali kaydı bulunursa ilk iş kalibrasyon sihirbazıdır.

### Sorun giderme

| Belirti | Olası neden | Ne yap |
|---|---|---|
| 3B ekranı boş | `3b/` klasörü `wdl.html`'in yanında değil | Klasörü yanına koy |
| "Bulunamayan satır" var | SKU stokta yok ya da rafın koridoru ağa bağlı değil | Doğrulama sekmesi; koridorları değdir |
| Kayıtlı plan kayboldu | Tarayıcı verisi temizlendi ya da başka tarayıcı açıldı | JSON yedeğini yükle |
| Süreyi değiştirdim, sonuç değişmedi | Açık planın kendi ayarı var | Parametreler → *Bu plana uygula* |
| "Başka sekmede kaydedilmiş" uyarısı | Aynı plan ya da stok iki sekmede açık | Yenile, eski sekmeyi kapat |

## 8. Hatalardan öğrendiklerimiz

### Çok gözlü tarama (Aralık 2026)

Birim testleri yeşilken ekranlar arasında çıkan hatalar. Her biri `tests/unit.test.js`, `tests/ui_smoke.py` (`tarama`) ya da `tests/ekran/ekran.json` ile korunur.

| Bulgu | Kök neden | Ne yapıldı |
|---|---|---|
| Sevkiyat'a en yakın A08 rafı A01'den uzak hesaplanıyordu (226 m'ye 147 m); adresleme hızlı ürünü uzağa taşıyordu | Ana koridorla yan yana duran ara koridor, koridor ağında tek noktadan (batı uçtan) bağlıydı | `network.js › linkParallel`: ortak kenarı olan paralel koridorlar, kenar üzerindeki her duraktan birbirine bağlanır. Örnek depoda yürüme 106.909 → 60.349 m |
| Türkçe ve İngilizce ekranda farklı sonuç | Varsayılan başlangıç, etiketin Türkçe metniyle aranıyordu | `network.defaultAnchor` nesnenin tipine bakar |
| Takas iş emri sahada uygulanamıyordu (1.845 adımın 922'sinde hedef dolu) | Liste eski adrese göre sıralanıyordu, doluluk hesaba katılmıyordu | `slotting.sequenceMoves` (R6.19): hedef boşalmadan adım yazılmaz, döngü geçici alanla açılır |
| Raf ya da stok değişince eski sonuç uyarısız duruyordu; rapor "tüm senaryolar güncel" diyordu | Güncellik yalnız kayıtlı senaryoda denetleniyordu | Her sonuç üretildiği verinin damgasını taşır (`simViews.stamp / staleNow`); pano, toplama, karşılaştırma, analiz kartları, sevkiyat ve rapor aynı denetimi kullanır |
| Bulunamayan satırlar süreden düşünce maliyet %53 azalmış görünüyordu | Eksik satır yalnız Toplama ekranında yazıyordu | Pano eksik satırı yazar, kapsamı farklı çalıştırmalar arasında yüzde vermez; rapor eksik satırı çok olan yerleşimi "en iyi" seçmez |
| "1.000" adet 1 okunuyordu | Her okuyucu kendi sayı çevirisini yapıyordu | Tek okuyucu: `util.parseNum` (dile göre binlik/ondalık; Excel sayısı olduğu gibi). SKU ve stok ölçülerinde noktanın anlamı sütundan bulunur (`util.columnLangs`); ipucu yoksa önizlemede söylenir |

### Kullanıcı gözüyle denetim (9 Aralık 2026)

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

## 9. Sorular ve kısa cevapları

**Neden React/Vue gibi bir kütüphane yok?**
İstenen şey çevrimdışı çalışma, dış adres kullanmama ve gereksiz bağımlılık eklememeydi. Saf JavaScript + SVG ile tek dosyaya paketlenebilen, kurulumsuz bir uygulama oldu. Çekirdek DOM'dan bağımsız olduğu için ileride arayüz değişse de iş kuralları korunur.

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
Hayır. Plan şema sürümü taşır (şu an 6). Eski yedek veya tarayıcı kaydı açılırken `model.migratePlan` eksik alanları ekler. Yeni bir alan eklerken: `SCHEMA_VERSION`'ı artır, `migratePlan`'a bir adım yaz, `tests/unit.test.js`'e geçiş testi ekle.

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

## 10. Zor sorular, sınırlar ve kendini test et

Cevaplar örnektir; söylemeden önce kendi deneyimine göre düzelt.

**"Kodu yapay zekâ yazdıysa sen ne yaptın?"** Neyin hesaplanacağını ve kuralın sahada nasıl işlediğini ben söyledim. Kurallar 230 satırlık bir listede; hangisinin onaylandığı, hangisinin varsayılan olduğu yazıyor. Vardiya sonrası işin fazla mesai sayılması kararını ben verdim.

**"Sayılarına güvenebilir miyim?"** İki yerleşimin farkına evet, mutlak süreye kalibrasyondan önce hayır. Ekran da bunu yazar: "Model güveni: Kalibre edilmedi".

**"Baştan yapsan neyi değiştirirdin?"** Gerçek bir depo kaydını en başta bulurdum. Ekran sayısı 13'e çıkmadan önce hangi iki soruya cevap verdiğini seçerdim.

**Sınırlar.** Tek kullanıcılıdır, veri tarayıcıda şifresiz durur. Asansör kuyruğu ve ekipman bazında kat kısıtı yoktur (R21.9, R21.10). MCP cevapları ve belgeler Türkçedir. Gerçek telefonda ve gerçek saha verisiyle denenmedi (DURUM.md).

<details><summary>Raf taşındı, adres kodu neden aynı kaldı?</summary>
Adres konum tutmaz, rafın kimliğini ve gözünü tutar. Konum her seferinde raftan hesaplanır.
</details>
<details><summary>%96 dolu toplamacı varken darboğaz neden yükleme kapısı?</summary>
Ölçü doluluk değil, bir tane ekleyince gecikmenin ne kadar azaldığıdır. Kapı 102 dakika, toplamacı 45 dakika kazandırıyor.
</details>
<details><summary>Takas iş emrinde hedef doluysa ne olur?</summary>
<code>sequenceMoves</code> o hareketi hedef boşalana kadar bekletir. A↔B döngüsünde bir palet geçici alana alınır. Yapılamayan hareket nedeniyle ayrı yazılır.
</details>

**Bozarak öğren (yerel kopyada).** `src/ui/stockViews.js`'te `__('SKU × miktar')` yerine düz `SKU × miktar` yaz, `node tools/build.js` çalıştır, sonra ekran testini `--yalniz turkce` ile koş. Beklenen satır: `BULGU [turkce] address-stock · th: “miktar”`. Geri al, 0 bulgu gör.

**5 dakikalık anlatım:** Örnek veriyle dene → toplama sonucu (yürüme payı %46) → ısı haritası (iş nerede yoğun) → Günlük Akış'ta bütün operasyonlar, darboğaz tablosu → kapanış: "farka güven, mutlak süreyi ölç".

## 11. Kavram sözlüğü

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
| Koridor ağı (graf) | Koridor orta hatlarından kurulan yol haritası; navigasyonun sokak haritası gibi |
| Kalibrasyon | Modelin sürelerini gerçek kayıtla ayarlamak; tartının ayarı gibi |
| MCP | Yapay zekâ istemcisinin programın araçlarını çağırma yolu; burada yalnız okur |

## 12. Değişiklik günlüğü

Ayrıntı: [CHANGELOG.md](../CHANGELOG.md).

| Tarih | Ne oldu |
|---|---|
| 2026-12-24 | Sorter fiyatı, hızı ve hat boyu Sorter Studio ile ortak dosyadan (R23.13). MCP'ye `wdl_day_flow` ve `wdl_compare_concepts`. Günlük Akış'ta uzun süre "17 sa 9 dk" yazılır |
| 2026-12-24 | Belge `05-proje-rehberi.md`'den `PROJE.md`'ye taşındı ve bugünkü koda göre yenilendi. Stok sekmesinin İngilizcesi tamamlandı; kurulum paketi sürüm artınca kendiliğinden çıkar. Fazla mesai ayrı yazılır (R24.16). Stok seti iki sekmede ezilmez |
| 2026-12-22 | Günlük Akış (R24), Konsept Karşılaştırma (R23), ortak CSV okuyucu, yayımlanmış ölçülerle sınama |
| 2026-12-16 | Çok gözlü tarama: koridor ağı, iş emri sırası, güncellik damgası |
| 2026-12-14 | Sipariş yaşı ağırlığı, kural kıyası, referans senaryolar |
| 2026-12-09 | 16 bakışlı denetim ([14](14-denetim-kaydi.md)) |
