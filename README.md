# Warehouse Decision Lab (WDL) — Tam yapı: Fiziksel Editör, Adres, Kapasite/Stok, Simülasyon

Depo fiziksel yerleşimini **metre cinsinden**, şablonla hızlı ve sonradan tek tek düzenlenebilir biçimde kurmak için çevrimdışı tarayıcı uygulaması.
**Adres Yönetimi** fiziksel raflardan kurala göre adres üretir (Model A tek/çift, Model B yüz başına kod), CSV ile içe/dışa aktarır ve adresleri raflara kimlikle bağlar. **Kapasite** depo → raf tipi → raf katı → adres hiyerarşisiyle tanımlanır; **stok** plandan bağımsız stok setlerinde (palet/kutu, SKU, miktar) tutulur, doluluk ve kapasite aşımı doğrulanır. **Simülasyon:** sipariş satır adedine göre ABC sınıflandırması ve adresleme senaryosu, koridor ağı üzerinde gerçek yürüme mesafesiyle toplama simülasyonu (en yakın sonraki lokasyon), senaryo karşılaştırması ve rota çizimi. **Python + SQLite:** JSON yedeklerini ilişkisel veritabanına aktaran dönüştürücü.

Tüm iş kuralları ve durumları: **[docs/06-kural-setleri.md](docs/06-kural-setleri.md)**.

## Çalıştırma

Kurulum gerekmez, internet gerekmez.

| Yol | Ne zaman |
|---|---|
| `dist/wdl.html` dosyasına çift tıkla | Kullanmak / başkasına vermek için. Tek dosya, tüm kod içinde. **3B Görünüm** için yanındaki `dist/3b` klasörü de gerekir (≈16 MB, yalnız o ekran açılınca yüklenir). |
| `index.html` dosyasına çift tıkla | Geliştirme sırasında; kaynak dosyaları ayrı ayrı yükler. |

Önerilen tarayıcı: güncel **Chrome veya Edge** (testler Chrome ile yapıldı). İlk açılışta **Örnek veriyle dene** ile başlayın.

**Dil / Language:** Türkçe ve İngilizce. Üst çubuktaki **English** düğmesi ya da adresin sonuna `?lang=en` (`wdl.html?lang=en`).
Ayrıntı: [docs/15-ingilizce-surum.md](docs/15-ingilizce-surum.md).

> **English:** WDL is an offline, single-file warehouse layout, location addressing and picking simulation tool.
> Open `wdl.html` (keep the `3b` folder next to it for the 3D view) and press **English** in the top bar, or open
> `wdl.html?lang=en`. All data stays in your browser. Start with **Try with sample data**.

Kaynağı değiştirdikten sonra tek dosyayı yeniden üretmek için: `node tools/build.js`

`dist/` klasörü depoda tutulmaz (derleme çıktısıdır). Hazır paketi almak için: GitHub'da **Actions → Testler → son başarılı çalışma → Artifacts → `wdl-dagitim`**. İçinde `wdl.html` ve yanında durması gereken `3b/` klasörü vardır.

## Testler

```bash
node --test tests/unit.test.js tests/mcp.test.js tests/referans.test.js    # 150 çekirdek + 2 MCP testi + 8 referans senaryosu (cevabı elle bilinen; bağımlılıksız)
python3 tests/ekran/ekran_testleri.py --adres http://127.0.0.1:8097/ --ayar tests/ekran/ekran.json   # ekran denetimleri: aynı sayı, dil, geçersiz değer, düzen (önce: python3 -m http.server -d dist 8097)
python3 tests/ui_smoke.py                            # 270 tarayıcı etkileşim kontrolü (Türkçe ve İngilizce) (Playwright + Chrome gerekir)
python3 -m unittest tests/test_python_sqlite.py      # Python: dönüştürücü, JS ile ortak sözleşme, JSON şemaları
node tools/make-fixtures.js                          # örnekleri ve sözleşme dosyasını yeniden üret
python3 tests/ui_smoke.py --file dist/wdl.html       # aynı testler tek dosya sürümüne karşı
```
Elle kabul senaryoları: [docs/03-manuel-kabul-testleri.md](docs/03-manuel-kabul-testleri.md)

## Klasör yapısı

```
wdl/
├─ index.html                 Uygulama kabuğu (geliştirme girişi)
├─ dist/wdl.html              Tek dosya dağıtım (build çıktısı)
├─ src/
│  ├─ core/                   İŞ KURALLARI — DOM'a bağımsız, Node'da test edilir
│  │  ├─ util.js              kimlik, kopya, kod aralığı (A1–A10)
│  │  ├─ geometry.js          döndürülmüş dikdörtgen, çakışma (SAT), raf yüzleri
│  │  ├─ addressFormat.js     parametrik adres biçimi (001-A01-500-01)
│  │  ├─ model.js             veri şeması: plan, nesne tipleri, varsayılanlar
│  │  ├─ history.js           dallanan işlem geçmişi (geri al / yinele / adıma dön)
│  │  ├─ ops.js               komut üreten işlemler (ekle, sil, çoğalt, hizala, bağla…)
│  │  ├─ addressing.js        adres üretimi (Model A/B), eşleştirme, adres doğrulama, CSV
│  │  ├─ capacity.js          kapasite hiyerarşisi (depo → raf tipi → raf katı → adres)
│  │  ├─ stock.js             stok seti: taşıyıcı/SKU, doluluk, stok doğrulama, CSV, sentetik stok
│  │  ├─ network.js           yürünebilir koridor ağı (graf), en kısa yol (Dijkstra)
│  │  ├─ orders.js            sipariş seti, sentetik sipariş, CSV
│  │  ├─ slotting.js          ABC sınıflandırma, adres skoru, slotting senaryosu
│  │  ├─ picking.js           toplama simülasyonu (en yakın sonraki lokasyon), rota çizgisi
│  │  ├─ timeModel.js         süre ve maliyet modeli (ekipman profili, kişi-saat, TL)
│  │  ├─ xlsx.js              bağımlılıksız Excel (.xlsx) okuyucu
│  │  ├─ templates.js         şablonla toplu raf–koridor üretimi
│  │  ├─ validation.js        fiziksel doğrulama kuralları
│  │  ├─ dayFlow.js           uçtan uca gün (R24): bütün operasyonlar aynı saatte, darboğaz ve akış süresi
│  │  ├─ concepts.js          konsept karşılaştırması (R23): klasik / sorter / AS/RS / karma; talepten kadro, yatırım, NPV
│  │  ├─ params.js            parametre seti: kural değerlerinin tek kaydı, dışa/içe aktarım
│  │  ├─ scene3d.js           3B sahne listesi: plan + stok → çizim kayıtları, koli ölçüsü, tur karesi
│  │  ├─ serialization.js     JSON yedek sözleşmesi + şema sürümü
│  │  └─ sample.js            sentetik örnek depo
│  ├─ storage/db.js           IndexedDB (yerel kalıcılık, otomatik taslak)
│  ├─ ui/                     ARAYÜZ
│  │  ├─ store.js             uygulama durumu; tüm değişiklikler buradan geçer
│  │  ├─ renderer.js          SVG çizim, yakınlaştırmaya göre detay, görünüm dışı kırpma
│  │  ├─ interaction.js       fare / dokunma / klavye, yapışma, kılavuz çizgileri
│  │  ├─ panels.js            sağ panel: Özellikler · İşlem Adımları · Doğrulama
│  │  ├─ dialogs.js           şablon, toplu koridor, plan ayarları, plan listesi
│  │  ├─ views.js             Genel Bakış, Veri Yönetimi, Adres Yönetimi, geliştirilmemiş modüller
│  │  ├─ stockViews.js        Kapasite ve Stok sekmeleri
│  │  ├─ simViews.js          Adresleme / Toplama Simülasyonu, Sonuçlar, kalibrasyon
│  │  ├─ profileViews.js      adres kural profilleri (bölgesel kurallar)
│  │  ├─ importer.js          CSV/Excel içe aktarma ve sütun eşleştirme sihirbazı
│  │  ├─ dataLab.js           Veri atölyesi (elle SKU / sipariş girişi)
│  │  ├─ report.js            karar raporu (HTML → PDF)
│  │  ├─ paramViews.js        Parametreler ekranı
│  │  ├─ view3d.js            3B Görünüm ekranı: çerçeve, tur oynatıcı, eklenen paketlerin saklanması
│  │  ├─ workspace.js         tam çalışma alanı yedeği
│  │  └─ app.js               açılış, menü, araç çubuğu, dosya işlemleri
│  ├─ 3b/                     3B sayfası (three.js sahnesi, modeller); wdl.html'e gömülmez
│  └─ styles/app.css
├─ samples/                  sentetik örnekler: plan (adressiz/adresli), stok (JSON/CSV), adres CSV, sipariş CSV
├─ tests/  unit.test.js · ui_smoke.py
├─ schemas/                  JSON şemaları (plan, stok, sipariş, tam yedek)
├─ tools/build.js · tools/make-fixtures.js · tools/python/wdl_to_sqlite.py
└─ docs/   mimari, editör tasarımı, kabul testleri, eksikler, proje rehberi
```

## Veri gizliliği

- Uygulama hiçbir ağ isteği yapmaz (sayfada `connect-src 'none'` güvenlik kuralı var; UI testi ağ isteği olmadığını doğrular).
- Veriler (planlar ve ayrı olarak stok setleri) yalnızca bu tarayıcının IndexedDB'sinde tutulur. **Şifreli değildir.** Tarayıcı verisini temizlemek planları siler → düzenli JSON yedek alın.
- Örnek plan ve testler tamamen sentetiktir.
- Bu sürüm tek kullanıcılı ve yereldir; sunucu (VPS) gerekmez. Stok verisi gerçek operasyondan düzenli beslenecekse (WMS aktarımı, birden çok kişinin aynı stok setini güncellemesi) kendi sunucunuzda (VPS veya şirket içi sunucu) çalışan bir servis + SQLite/PostgreSQL daha doğru olur; bu karar henüz verilmedi.

## Belgeler

1. [Mimari ve veri modeli](docs/01-mimari-ve-veri-modeli.md)
2. [Editör ekranı ve etkileşim tasarımı](docs/02-editor-etkilesim-tasarimi.md)
3. [Manuel kabul testleri](docs/03-manuel-kabul-testleri.md)
4. [Bilinen eksikler, açık sorular, yol haritası](docs/04-bilinen-eksikler-ve-yol-haritasi.md)
5. [Proje rehberi — kodu anlamak ve soruları yanıtlamak](docs/PROJE.md)
6. [Kural setleri — adım adım gözden geçirme listesi](docs/06-kural-setleri.md)
7. [Performans — ölçümler ve hızlandırma](docs/07-performans.md)
8. [Görselleştirme, kaynak parametreleri ve toplama tipleri](docs/08-gorsellestirme-ve-kaynak.md)
9. [Algoritmalar ve analizler](docs/09-algoritmalar-ve-analizler.md)
10. [Öncelik listesi: kalibrasyon, ölçüler/kapasite, yatırım/büyüme, mal kabul/sevkiyat, pano ve MCP](docs/10-oncelik-listesi.md)
11. [MCP sunucusu](tools/mcp/README.md)
12. [Çok katlı depo](docs/11-cok-katli-depo.md)
13. [3B Görünüm](docs/12-3b-gorunum.md)
14. [Parametreler: kural değerleri kullanıcıdan gelir](docs/13-parametreler.md)
15. [Üçüncü taraf parçalar ve lisansları](UCUNCU-TARAF.md)
16. [Konsept karşılaştırması: klasik, sorter, AS/RS, karma (çekirdek)](docs/16-konsept-karsilastirma.md)
17. [İngilizce sürüm: nasıl çalışır, nasıl test edilir](docs/15-ingilizce-surum.md)
18. [Denetim kaydı (Aralık 2026)](docs/14-denetim-kaydi.md) · [Durum](DURUM.md) · [Sürüm notları](CHANGELOG.md) · [Güvenlik bildirimi](SECURITY.md) · [Kurumda kurulum](kurulum/KURULUM.md)

## Python + SQLite

```bash
python3 tools/python/wdl_to_sqlite.py samples/ornek-depo-adresli.json --stock samples/ornek-stok.json --orders samples/ornek-siparisler.csv --out wdl.sqlite
```
Plan, adres, kapasite kuralı, stok ve sipariş tablolarını oluşturur (yalnız standart kütüphane).

## Lisans

Bu proje [PolyForm Shield 1.0.0](LICENSE.md) lisansıyla yayınlanır. Kaynak kodu açıktır, ancak resmi anlamda bir "açık kaynak" lisansı değildir.

- **Serbest:** Kişiler, okullar ve şirketler kendi işlerinde ücretsiz kullanabilir, değiştirebilir ve kendi bilgisayarlarına kurabilir. İzin almak gerekmez.
- **Yazılı izin gerekir:** Yazılımı satmak, adını değiştirip ürün gibi sunmak ya da bununla (ücretsiz olsa bile) rakip bir ürün veya hizmet sunmak.
- **Garanti yok:** Yazılım olduğu gibi sunulur. Bağlayıcı olan İngilizce lisans metnidir.
- Üçüncü taraf parçalar kendi lisanslarına tabidir: [UCUNCU-TARAF.md](UCUNCU-TARAF.md) (three.js, 3B modeller).

**Kurum içinde kurulum:** [kurulum/KURULUM.md](kurulum/KURULUM.md). Sunucu, veritabanı ya da internet gerekmez. `wdl.html` ve yanındaki `3b/` klasörünü (Actions → `wdl-dagitim`) bir ağ klasörüne ya da her bilgisayara kopyalamak yeterlidir; veriler her kullanıcının tarayıcısında kalır, dışarı gönderilmez. Ekip olarak aynı değerlerle çalışmak için **Parametreler → Dışa aktar** ile bir parametre seti dosyası paylaşılır. Yapay zekâ istemcisiyle kullanmak isteyenler için salt okunur MCP sunucusu: [tools/mcp/README.md](tools/mcp/README.md).

Kurumunuzda kullanıyorsanız haber verirseniz sevinirim: kurulumda yardımcı olabilir, kurumunuza özel ihtiyaçları birlikte değerlendirebiliriz. İletişim: iletisim@ysfdurak.com

### License (English)

Released under [PolyForm Shield 1.0.0](LICENSE.md). The source is available, but this is not an OSI "open source" licence.

- **Free:** individuals, schools and companies may use it in their own work, change it and run it on their own computers. No permission needed.
- **Needs written permission:** selling it, rebranding it as a product, or providing a product or service that competes with it (even free of charge).
- **No warranty:** provided as is. The English licence text is binding.
- Third-party parts keep their own licences: [UCUNCU-TARAF.md](UCUNCU-TARAF.md) (three.js, 3D models).

**Installing it in your organisation:** [kurulum/KURULUM.md](kurulum/KURULUM.md) (English summary at the end). No server, database or internet connection needed. Copy `wdl.html` together with the `3b/` folder next to it (Actions → `wdl-dagitim`) to a network share or to each computer; data stays in each user's browser and is never sent out. To work with the same values as a team, share a parameter-set file via **Parameters → Export**. A read-only MCP server for AI clients: [tools/mcp/README.md](tools/mcp/README.md).

Using it in your organisation? I'd be glad to hear from you: I can help with setup and look at your organisation's needs together. Contact: contact@ysfdurak.com
