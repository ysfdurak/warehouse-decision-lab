# 4. Bilinen Eksikler, Açık Sorular ve Sonraki Adımlar

## 4.1 Neler test edildi, neler edilmedi

| Test edildi | Test edilmedi |
|---|---|
| 53 çekirdek birim testi (Node) + 3 Python testi (dönüştürücü, ortak sözleşme, şema) | Gerçek telefon/tablet (yalnızca Chrome mobil emülasyonu) |
| 120 tarayıcı etkileşim kontrolü, masaüstü + mobil emülasyon, `index.html` ve `dist/wdl.html` | Firefox ve Safari (özellikle `file://` altında IndexedDB davranışı) |
| Çevrimdışı açılış ve ağ isteği olmaması | Çok büyük planlarda (10.000+ nesne) uzun süreli kullanım |
| 2.700 nesnelik sentetik planda çizim süresi | Ekran okuyucu / tam klavye erişilebilirliği |

## 4.2 Bilinen eksikler (Aşama 1 içinde)

1. **Depo sınırı yalnızca dikdörtgen.** L/U biçimli depolar şimdilik duvar + engel ile temsil edilir.
2. **Göz genişlikleri eşit.** Göz bazında kat sayısı ve aktif/pasif düzenlenir; tek gözün genişliği ayrıca değiştirilemez.
3. **Koridor ağı denetimi bileşen düzeyinde.** Kopuk koridorlar bulunur; kesişim düğümleri, tek yön, kapıdan erişim süresi gibi ağ özellikleri yok (Aşama 4'te düğüm–bağlantı grafiği).
4. **Boyutlandırma tutamaçları tek nesnede.** Çoklu seçimde boyut sayısal panelden değişir; çoklu döndürme 90° adımla.
5. **Yön tuşlarıyla her kaydırma ayrı geçmiş adımı.** Birleştirme yok. Yapışma aç/kapa da geçmişe yazılıyor.
6. **Geçmiş tam anlık görüntü saklar.** Çok uzun oturumlarda JSON büyür; budama/sıkıştırma yok.
7. **İç içe grup yok.** Bir nesne tek gruba bağlı olabilir.
8. **Aynı plan iki sekmede açılırsa** son kaydeden kazanır; çakışma uyarısı yok.
9. **Yerel veri şifrelenmez**, kullanıcı/yetki yok (prompt §19.6–7 kararı bekliyor).
10. **Onay geri alınamaz** (bilinçli): değişiklik yalnızca taslak kopya ile.
11. Ölçü yalnızca metre olarak gösterilir (birim dönüştürme yok).

## 4.2a Bilinen eksikler (Aşama 2)

1. **Model A'da eşleşme sıra indeksine göredir.** İki yüzde yuva sayısı veya başlangıç konumu farklıysa 1 ile 2 fiziksel olarak tam karşı karşıya düşmeyebilir.
2. Yeniden numaralandırma, adres kodu değiştiği için ileride stok kayıtlarını etkileyecek; Aşama 3'te stoklu adreslerde ek onay gerekecek.
3. Adres listesi ilk 300 satırı gösterir (arama ile daralt / CSV dışa aktar).
4. Bağlantısız adresi elle bir yuvaya bağlama ekranı yok.
5. Plan üstü etiketler yalnız zemin katı sıra numarasını gösterir.

## 4.2b Aşama 3 — varsayımlar ve eksikler

**Sessizce kural yapmamak için açıkça işaretlenen varsayımlar (onayınızı bekler):**
1. **Minirack taşıyıcısı "kutu"** olarak modellendi ve adres başına varsayılan 1 taşıyıcı alır. Minirack'te palet kimliği yerine kutu/kasa kimliği mi kullanılıyor, adres başına kaç kutu sığıyor?
2. **Palet kimliği benzersizliği stok seti içinde** sağlanıyor (setler arası değil).
3. **Ağırlık sınırı** adres başına toplam taşıyıcı ağırlığıyla karşılaştırılıyor; raf kirişi/göz bazında toplam yük kontrolü yok.
4. **Yükseklik sınırı** boşsa raf kat yüksekliği kullanılıyor (kiriş/emniyet payı düşülmüyor).
5. Stok seti planın **soyuna** bağlanıyor; aynı soyun tüm sürümleri aynı seti görür.

**Eksikler:**
- SKU ana verisi (boyut, ağırlık, ABC) içe aktarma ekranı yok; SKU listesi sentetik üretimde dolar. Aşama 4'te sipariş satırı verisiyle birlikte eklenecek.
- Lot/son kullanma tarihi, rezervasyon, stok hareket geçmişi (giriş/çıkış) yok — yalnızca anlık durum.
- Stok listesi ilk 200 taşıyıcıyı gösterir; toplu taşıma (çoklu seçim) yok.
- Klavye kısayolları (Ctrl+Z) yalnızca Depo Yerleşimi ekranında; stok için ekrandaki "Stok geri al" kullanılır.

## 4.2c Aşama 4 — eksikler

- Yanal yürüme, tek yön, kat yüksekliğine göre alma süresi ve ekipman kapasitesi rotaya katılmıyor (R7.2, R7.3, R7.10, R7.11).
- Slotting açgözlü; aynı SKU taşıyıcılarını gruplama ve yer değiştirme maliyeti yok (R6.8, R6.9).
- Senaryo yalnız üretildiği stok setiyle kullanılabilir; senaryoyu gerçeğe uygulama yok (R8.3, R8.4).
- Hesaplar ana iş parçacığında; 20.000+ siparişte arayüz birkaç saniye bekleyebilir.

## 4.3 Kararlaştırılan kurallar (10.11.2026)

| Konu | Karar | Koda yansıması |
|---|---|---|
| Hane sayıları | Parametrik. Koridor 3 hane = `A01` biçimi | `addressFormat.js`, Plan ayarları → Adres biçimi; şablon varsayılanı A01–A04 |
| Adres kodu | Depo veya depo içindeki farklı fiziksel katlar için farklı kod | `settings.address.siteCode` (plan başına; çok katlı depo = kat başına ayrı plan veya kod) |
| "Kat" | Raf katıdır (01 = zemin) | Arayüzde "Raf katı" |
| Sıra | Palet pozisyonu | Rafta `positionsPerBay` |
| Adres birimi | Palet rafında bir paletlik alan = 1 adres (1 palet). Minirack'te bir paletlik alan 3 adres, 4 kat | `rackType`, `slotsPerPosition`; minirack seçilince 3 bölme + 4 kat önerilir |
| Senaryo planı onayı | Evet, onaylanabilir (hatasızsa) | Mevcut davranış korundu |
| Model A ayrıntısı | Yürüme yönüne göre sol yüz tek, sağ yüz çift (A-1); 1'in karşısı 2 (A-3); varsayılan model | `addressing.generate` varsayılanı; tek tarafı adres oluştururken değiştirilebilir |
| Model B ayrıntısı | Paralel numara (B-1); yüz kodları otomatik A01/A02, A03/A04 (B-3) | Adres oluştururken seçilir |
| Minirack katı | 3 kat; raf katı kodları 11, 12, 13 | `RACK_TYPES.minirack.levels = 3`, `levelStart = 11` |
| Minirack bölme numarası | Ardışık sıra numarası: bir paletlik alandaki 3 bölme 500, 501, 502 gibi ayrı sıra numaraları alır; biçime ek alan girmez | Aşama 2 adres üretiminde uygulanacak; biçim (4 alan) değişmedi |

Hâlâ açık (sonra konuşulacak; şimdilik adres oluşturma ekranında seçilebilir geçici varsayılan):
- Başlangıç ucu (şu an koridorun "adres başlangıcı" ayarı), başlangıç numarası (1), yön (artan), adım (1), koridordan koridora devam etme (her koridor baştan), koridorlar arası yılan düzeni (yok).
- Kapalı göz (numara ayrılır), aynı yüzde ardışık raflar (numara devam eder), tek taraflı koridor (Model A'da parite korunur), sıra hanesi aşımı (engellenir).
- Onay yetkisi (§19.6), varsayılan şablon ölçüleri (§19.3–4).

## 4.4 Sonraki adımlar

**Aşama 1'i kapatmak için**
- Gerçek telefonda ve Edge/Firefox'ta K1–K15 manuel testleri.
- Gerçek bir depo planını (şirket verisi değil, ölçü olarak) baştan sona kurup süre ölçmek; takılan etkileşimleri listelemek.
- Kullanıcı geri bildirimine göre: göz genişliği düzenleme, dikdörtgen olmayan depo sınırı.

**Aşama 2 — Adres Yönetimi: tamamlandı (ilk sürüm).** Kalan işler:
- Geçici varsayılanların kesinleştirilmesi (yukarıdaki liste) ve "koridordan koridora devam" / "blok bazında yılan" seçeneklerinin eklenmesi.
- Doğrudan .xlsx okuma: harici kütüphane gerektirir (yerel olarak paketlenmiş SheetJS gibi); şimdilik Excel'den CSV kaydı kullanılıyor.
- İçe aktarımda kural tahmini: dosyadaki kodlardan modeli/başlangıcı otomatik önermek. Şu an eşleştirme yalnızca seçilen kurallarla birebir aynı kodlar için yapılıyor.
- Koridor bazında kalıcı model ayarı (şu an model her üretimde seçilir; farklı koridorlara farklı model "seçili koridorlar" kapsamıyla uygulanabilir).

**Aşama 3 — Kapasite ve Stok: tamamlandı (ilk sürüm).** 4.2b'deki varsayımların onayı bekleniyor.

**Aşama 4 — Simülasyon: tamamlandı (ilk sürüm).** ABC + slotting senaryosu, koridor ağı, en yakın sonraki lokasyon toplama, rota çizimi, karşılaştırma.

**Aşama 5 — Gelişmiş özellikler (durum):**
- Python + SQLite: JSON → SQLite dönüştürücü hazır (`tools/python/wdl_to_sqlite.py`). Canlı entegrasyon yöntemi (yerel Python servisi mi, masaüstü paketleme mi) açık (§19.8).
- Gelişmiş rota optimizasyonu: yapı hazır (`picking.STRATEGIES`), yöntem eklenmedi.
- 3D görünüm: veri modeli (yükseklik, kat, kat yüksekliği) hazır; görünüm yok.
- Büyük depo: 2.700 nesne / 3.200 adres ile test edildi; 50.000+ adres için Canvas çizim ve Web Worker hesap önerilir.

**İyileştirme turu (P1–P4) — tamamlandı:**
- P1: süre/maliyet katmanı (R10), artımlı slotting + hareket listesi + geri dönüş süresi, senaryo parmak izi ve "güncel değil" uyarısı, tam çalışma alanı yedeği, karar raporu (HTML/PDF).
- P2: plan görseli altlığı + ölçüm aracı + ölçümden ölçekleme; .xlsx okuma ve sütun eşleştirme sihirbazı (adres, stok, sipariş, SKU); SKU ana verisi; tarihli sipariş ve dönem filtresi.
- P3: parametre altyapısı (ekipman profili, yanal mesafe, kat süresi). **Yeni rota/slotting algoritmaları bilinçli olarak eklenmedi — birlikte değerlendirilecek.**
- P4: işlem geçmişi sıkıştırma (400 → 300 adım), JSON şemaları (`schemas/`), JS ve Python'un ortak sözleşme testi (`tests/fixtures/contract.json`).
- Doğrulama: Toplama ekranında kalibrasyon (ölçülen rota ↔ model).
- İstekler: adres kural profilleri (bölgesel uygulama), Veri atölyesi (elle sentetik veri).

**Konuşulacak başlıklar (sıradaki görüşme):**
1. ✅ **Hızlandırma** — tamamlandı (docs/07). Artımlı doğrulama, kapasite önbelleği, boyut bazlı geçmiş sıkıştırma, uyarlanır kayıt. Worker bilinçli olarak yapılmadı. Açık karar: büyük adres adımlarının geçmişten düşürülmesi.
2. ✅ **Görselleştirme** — tamamlandı (docs/08):
   - ısı haritası (satır / ziyaret / adet / koridor trafiği; raf ↔ göz);
   - tur animasyonu;
   - raf ön görünümü;
   - senaryo yan yana (ortak ölçek, taşıma okları).

   3D bilinçli olarak yapılmadı.
   - Ek olarak: kaynak parametreleri (toplamacı, vardiya, verimlilik, gözlenen performans) ve toplama tipleri (R12).
3. ✅ **Algoritmalar ve 9 analiz aracı** — tamamlandı (docs/09). Eski not: S-şekli, en büyük boşluk, 2-opt iyileştirme, parti oluşturma (benzerlik), takas hareketleri (R6.13), birlikte sipariş (affinity) — her biri için girdi ve doğrulama yöntemi.
4. **Simülasyon parametreleri:** R10 tablosu birlikte doldurulacak; gerekirse sentetik veri Veri atölyesinde birlikte girilecek.

**Gelecek modüller (ayrı değerlendirilecek):**
- **Mal kabul:** kapı/rampa planı, araç geliş profili, kabul alanı kapasitesi, yerleştirme (put-away) rotası; mevcut "Mal Kabul Rezervasyon" çalışmasıyla bağlantı.
- **Sevkiyat:** sevk alanı kuyruğu, rampa ataması, toplama–sevk senkronu, kesim saatleri.
- **Otomasyon senaryoları:** AS/RS, shuttle, AMR/AGV, sorter, konveyör — insan toplamadan ayrı bir modelle (kapasite, çevrim süresi, yatırım/geri dönüş) değerlendirilecek; aynı plan ve sipariş verisini kullanır.


## Öncelik listesi (5 madde) — tamamlandı (docs/10)

**Yapılanlar:**
1. Kalibrasyon doğrulaması ve model güveni.
2. Ürün ölçüleri, koli/adet ve araç kapasitesi.
3. Yatırım ve büyüme.
4. Mal kabul ve sevkiyat modülleri.
5. Yönetim panosu ve MCP sunucusu.

**Sıradaki konuşma:**
- **Çok katlı depo:** asma kat, kat arası asansör/rampa ve kat bazında ağ.
- **Operasyon bazında eksikler:**
  - sayım;
  - iade;
  - FEFO/raf ömrü;
  - tehlikeli madde;
  - ikmal–toplama çakışması;
  - el terminali modu;
  - barkod.
