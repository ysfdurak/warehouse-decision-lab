# 3. Manuel Kabul Testi Senaryoları

Her senaryo promptun **§17 İlk Sürüm Kabul Kriterleri** maddesine bağlıdır. Sentetik veriyle yapılır.
Otomatik karşılığı olan maddeler `tests/ui_smoke.py` içinde de denenir (212 kontrol; İngilizce kip dahil); burada elle, gerçek cihazda doğrulama içindir.

Hazırlık: Tarayıcı verisini temizleyin veya gizli olmayan yeni bir profil açın → `dist/wdl.html`.

| # | Kriter | Adımlar | Beklenen |
|---|---|---|---|
| K1 | Depo ölçüsü tanımlama | Karşılama → *Boş plan oluştur* → 70 × 45 m, h 10 → Oluştur. Sonra araç çubuğu *Plan* → genişliği 80 yap → Uygula. | Plan 70×45 açılır, çevre duvarları gelir. 80'e çıkınca grid ve sınır güncellenir; İşlem Adımları'nda "Plan ayarları değiştirildi". Genişliğe 0 girince hata mesajı, değişiklik yok. |
| K2 | Ölçülü raf ve koridor | *Raf* → plana tıkla. Özellikler'de uzunluk 13,5, derinlik 1,1, X 5, Y 5 gir. *Koridor* → tıkla, uzunluk 13,5, genişlik 3,2, X 5, Y 6,1. | Raf ve koridor girilen metre değerlerinde; grid etiketleriyle tutarlı. |
| K3 | Tekli / karşılıklı / sırt sırta şablon | *Şablon* → üç düzeni sırayla seç, önizlemeyi incele; Sırt sırta, A1–A4 ile oluştur. | Önizleme düzeni doğru çizer (R K R \| R K R). Oluşunca 8 raf + 4 koridor + 2 ara koridor; sırt sırta raflar farklı koridorlara bağlı (rafı seç → A/B yüzü). |
| K4 | Çoklu oluşturma | *Toplu koridor* → A1–A10 (önceki adımda A kullanıldıysa B1–B10). | "10 koridor" bildirimi; oluşturunca 10 ayrı koridor. Kod tekrarında oluşturma engellenir ve neden yazılır. |
| K5 | Seç, taşı, sil | Bir rafa tıkla (grup seçilir), tekrar tıkla (tek raf). Sürükle. Delete. | Seçim çerçevesi ve tutamaçlar; taşırken kılavuz çizgileri; silince bildirim + *Geri al*. |
| K6 | Çoğalt, özellik değiştir | Rafı seç → Ctrl+D (veya *Çoğalt*). Kopyada kat sayısını 6 yap. Birden çok raf seç → *Raf grubu parametreleri*'nde göz sayısını 12 yap. | Kopya yeni ID'li, adres bağlantısı yok. Değişiklikler tüm seçili raflara uygulanır. |
| K7 | Geri al / yinele | Son 5 işlemi Ctrl+Z ile geri al, Ctrl+Y ile yinele. Şablonla oluşturulan bloğu tek Ctrl+Z ile geri al. | Her adım doğru geri gelir; toplu oluşturma tek adımda kaybolur/gelir. |
| K8 | İşlem geçmişi | *İşlem Adımları* sekmesi → eski bir adıma tıkla → yeni bir kolon yerleştir. | Plan o adıma döner; yeni işlem **dal** etiketiyle eklenir; eski adımlar soluk "diğer dal" olarak durur ve tıklanınca geri gelir. |
| K9 | Yerel kaydet / tekrar aç | Değişiklik yap, üst çubukta "Kaydedildi" görünsün. Sekmeyi kapat, dosyayı tekrar aç. | Aynı plan ve aynı işlem geçmişi açılır. *Veri Yönetimi → Planları listele* tüm planları gösterir. |
| K10 | JSON yedek / geri yükle | *Yedek* → dosya iner. *Veri Yönetimi → İçe aktar* ile aynı dosyayı seç. Bozuk bir .json dene. | İçe aktarılan plan yeni kopya olarak açılır (mevcut ezilmez). Bozuk dosya açıklamalı hatayla reddedilir, açık plan değişmez. `samples/ornek-depo-sentetik.json` de yüklenebilir. |
| K11 | Çakışma ve sınır ihlali | Bir rafı kolonun üstüne, bir başkasını depo dışına sürükle. *Doğrulama* sekmesi. | Kırmızı kenarlı nesneler; rozet hata sayısı; maddeye tıklayınca nesne seçilip vurgulanır, düzeltme önerisi yazılı. Geri alınca hata kaybolur. |
| K12 | Mobil ve masaüstü | Telefonda aç: örnek plan → nesneye dokun → X değerini değiştir → Geri al → *Şablon* aç. İki parmakla yakınlaştır. *Çoklu* ile iki nesne seç. | Alt panel açılır/kapanır; dokunma ile seçim; sayısal düzenleme; boş alanda sürükleme kaydırır. |
| K13 | İnternetsiz çalışma | Uçak modu / ağ kablosu çıkar → dosyayı aç ve K2–K9'u tekrarla. | Her şey çalışır. |
| K14 | Harici veri aktarımı yok | Tarayıcı Geliştirici Araçları → Ağ (Network) sekmesi açıkken uygulamayı kullan. | `file:`/`blob:` dışında hiçbir istek yok. |
| K15 | Sentetik veriyle test | Karşılama → *Sentetik örnek planı aç*. | 80×50 m, 19 raf sırası (16 palet rafı + 3 minirack), 16 koridor, 3.480 adres birimi; Doğrulama: hata yok. |
| E1 | Onay ve sürüm koruma (ek) | Örnek planda *Plan → Planı onayla*. Bir nesneyi silmeyi dene. Kilit çubuğundan *Taslak kopya oluştur*. | Onaylı plan kilitli; v2 taslak açılır; *Planları listele*'de v1 "Onaylı" olarak durur ve silinemez. Hatalı planda onay düğmesi pasif. |
| E3 | Adres biçimi ve raf tipi (ek) | *Plan* → koridor hanesini 4, adres kodunu 002 yap. Sonra bir rafı seç → Raf tipi *Minirack*. | Örnek adres `002-A001-500-01` olur. Minirack seçilince palet alanı başına adres 3 olur, adres birimi sayısı üç katına çıkar. A100 gibi 3 haneye sığmayan kodda uyarı çıkar. |
| E2 | Erişim yüzü (ek) | Bir rafı koridordan 2 m uzaklaştır. | "Raf yüzü bağlı koridora bitişik değil" hatası. Geri koyup *Otomatik bağla* → hata gider. |

## Aşama 2 — Adres Yönetimi

| # | Kriter | Adımlar | Beklenen |
|---|---|---|---|
| AD1 | Model A üretimi | Örnek plan → Adres Yönetimi → *Adres oluştur*. | Önizlemede 3210 yuva; A01 sol yüz 001-A01-001-01, 003…; sağ yüz 002, 004…. Oluştur → 3210 adres. |
| AD2 | Model B üretimi | *Adres oluştur* → Model B, mevcut adresler: *yeniden numaralandır*. | A01 koridoru A01/A02 yüz kodları; iki yüz 1, 2, 3… paralel. Kimlikler aynı kalır (CSV'de `adres_id` sütunu). Geri al → Model A kodları döner. |
| AD3 | Minirack katları | B koridorlarının adreslerini ara (`B01`). | Raf katı 11, 12, 13; palet alanı başına 3 ardışık sıra. |
| AD4 | Yön/başlangıç | Başlangıç 500, yön azalan, Model B. | 500, 499, 498…. Başlangıç 998 → "sıra hanesine sığmıyor" hatası, buton kapalı. |
| AD5 | Fiziksel değişiklik etkisi | Adresli bir rafı taşı; sonra göz sayısını azalt; sonra sil. | Taşımada kod/kimlik değişmez. Göz azalınca ADDR_SLOT_MISSING, silince ADDR_ORPHAN + bildirimde etkilenen adres sayısı. *Geçersiz adresleri temizle* veya geri al. |
| AD6 | CSV döngüsü | *CSV dışa aktar* → Excel'de aç → *Tüm adresleri sil* → *CSV'den içe aktar*. | Excel'de Türkçe karakterler ve sütunlar doğru; içe aktarımda 3210 eşleşen; adresler raflara bağlı. |
| AD7 | Eşleşmeyen içe aktarım | CSV'ye `001-Z09-001-01` satırı ekleyip içe aktar, "eşleşmeyenleri al" işaretli. | 1 eşleşmeyen; içe alınırsa bağlantısız adres + ADDR_UNBOUND uyarısı. |
| AD8 | Plan üstü etiket | Depo Yerleşimi'nde bir rafa iyice yakınlaş. | Raf yüzlerinde sıra numaraları görünür; uzaklaşınca kaybolur. |
| AD9 | Kilit | Planı onayla → Adres Yönetimi. | Oluştur/içe aktar/sil düğmeleri kapalı; dışa aktarma açık. |

## Aşama 3 — Kapasite ve Stok

| # | Kriter | Adımlar | Beklenen |
|---|---|---|---|
| ST1 | Kapasite hiyerarşisi | Kapasite sekmesi → Raf tipi Minirack taşıyıcı = 2 → Kaydet. Sonra `001-A01-001*` önekine 2 taşıyıcı istisnası. | Toplam adres kapasitesi 810 artar; raf katı satırlarında yer tutucu 2 olur; istisna listesi 5 adres. Boşaltınca devralma geri gelir. |
| ST2 | Fiziksel ≠ adres kapasitesi | Kapasite sekmesindeki üç göstergeyi karşılaştır. | Fiziksel yuva sabit kalırken adres kapasitesi ayarla değişir. |
| ST3 | Sentetik stok | Stok sekmesi → %70 → Sentetik stok üret. | ~%70 doluluk; fiziksel boş, sıfır stok, stoklu sayıları ayrı; stok hatası 0. |
| ST4 | Palet kimliği | Kimliği boş taşıyıcı ekle; sonra aynı kimliği iki kez ekle. | Her ikisi açıklamalı hatayla reddedilir, form değerleri korunur. |
| ST5 | Kapasite aşımı | Dolu bir adrese yeni palet ekle. | Doğrulama'da "Stok · Hata · CAPACITY_EXCEEDED", raf seçilebilir; Plan → onay düğmesi yine aktif (stok onayı engellemez). |
| ST6 | Tek SKU kuralı | Çok satırlı bir palet CSV'si içe aktar (aynı palet_id, iki SKU). | Önizlemede "tek SKU kuralına aykırı"; ayar açılınca hata kalkar. |
| ST7 | Bağımsız saklama | Planı onayla → Stok sekmesinde taşıyıcı ekle. | Plan kilitli olduğu halde stok değişir; plan geçmişine adım eklenmez, Stok geri al çalışır. |
| ST8 | Yeniden numaralandırma | Stoklu planda Model B ile yeniden numaralandır. | Taşıyıcılar aynı fiziksel adreste kalır, listede yeni kodları görünür. |
| ST9 | Kalıcılık | Sayfayı kapat-aç; taslak kopya oluştur. | Aynı stok seti açılır (aynı plan soyu). |
| ST10 | Doluluk görünümü | Depo Yerleşimi → Doluluk. | Raflar doluluğa göre renklenir; aşım kırmızı kenar; yakında numaralar durum rengi alır. |
| ST11 | Stok CSV/JSON | CSV dışa → içe (birleştir/değiştir); JSON yedek → başka tarayıcıda yükle. | Sayılar tutar; başka plana ait sette "Kodla yeniden eşleştir" ile bağlanır. |

## Aşama 4 — Simülasyon

| # | Kriter | Adımlar | Beklenen |
|---|---|---|---|
| SM1 | Ön koşullar | Örnek plan + adresler + sentetik stok → Adresleme Simülasyonu. | Ön koşul listesi işaretli; sipariş seti eksik görünür. |
| SM2 | Sipariş seti | 500 sentetik sipariş üret; CSV dışa aktar → yeniden yükle. | Sipariş/satır sayıları aynı. `samples/ornek-siparisler.csv` de yüklenebilir. |
| SM3 | ABC | Senaryo oluştur. | A sınıfı satırların ~%80'i; sınıf tablosu mevcut/senaryo mesafesi; A sınıfında belirgin düşüş. |
| SM4 | Kural etkisi | Kat cezasını 0 ve 10 yap, tekrar üret. | Sınıf mesafeleri değişir; tip eşleşmesi kapatılınca palet minirack'e de yerleşebilir. |
| SM5 | Engelleme | Kapasite sekmesinde azami ağırlığı çok düşük yap → senaryo. | Taşıyıcılar "ağırlık sınırı" nedeniyle yerleştirilmez, rapor edilir. |
| SM6 | Stok korunur | Senaryo kaydettikten sonra Stok sekmesine bak. | Taşıyıcı adresleri değişmemiş. |
| SM7 | Toplama | Toplama Simülasyonu → mevcut, sonra senaryo ile çalıştır. | Toplam/sipariş başı mesafe; senaryoda daha kısa. |
| SM8 | Rota | Bir turda *Planda göster*. | Rota koridorlardan geçer (raf içinden geçmez), duraklar numaralı; Esc temizler. |
| SM9 | Karşılaştırma | Sonuçlar → karşılaştır → CSV. | Referans satırı + % fark; grafik; CSV Excel'de açılır. |
| SM10 | Kopuk koridor | Bir koridoru ağdan ayır → toplama. | Ön koşulda uyarı; o koridordaki SKU'lar "bulunamadı" sayılır. |

## İyileştirme turu

| # | Kriter | Adımlar | Beklenen |
|---|---|---|---|
| IY1 | Süre/maliyet | Karşılaştır → profil "Forklift" seç → tekrar karşılaştır. | Sipariş başı süre ve kişi-saat değişir; tablo TL/yıl gösterir. |
| IY2 | Artımlı slotting | N = 25 → senaryo; hareket listesi CSV. | ≤ 25 hareket, geri dönüş günü; CSV'de eski/yeni adres. |
| IY3 | Güncellik | Senaryoyu kaydet → bir rafı 1 cm kaydır → senaryo listesi. | "güncel değil: fiziksel yerleşim değişti"; geri alınca "güncel". |
| IY4 | Karar raporu | Sonuçlar → Karar raporu → dosyayı aç → Yazdır. | Özet, tablo, plan görseli, varsayımlar; "kalibre edilmedi" uyarısı. |
| IY5 | Tam yedek | Veri Yönetimi → Tam yedek indir → başka tarayıcıda geri yükle. | Planlar, stok, siparişler, senaryolar, altlık gelir; onaylı planlar ezilmez. |
| IY6 | Altlık + ölçek | Altlık → görsel yükle → Ölç ile bilinen uzunluk → Altlık → gerçek uzunluk → Ölçeği uygula. | Altlık oranlı ölçeklenir; tekrar ölçümde gerçek uzunluk çıkar. |
| IY7 | Excel içe aktarma | Siparişler → CSV/Excel yükle → .xlsx seç → sayfa → sütunlar. | Sütunlar otomatik eşleşir; tarih sütunu doğru çevrilir. |
| IY8 | Dönem filtresi | Tarihli sipariş setinde dönem başı/sonu seç. | Ön koşuldaki satır sayısı ve sonuçlar değişir. |
| IY9 | Kural profilleri | A01..A08 → Model A; B* → Model B; aynı koridoru ikinci profile eklemeyi dene. | Çakışma reddedilir; "Profillere göre" üretimde her bölge kendi kuralıyla. |
| IY10 | Veri atölyesi | SKU ekle, sipariş satırı ekle, Excel'den yapıştır. | Kayıtlar listelenir; simülasyonda kullanılır. |
| IY11 | Kalibrasyon | Gerçek bir rota adreslerini ve ölçülen metreyi gir → Uygula. | Sapma %'si; mesafe katsayısı değişir, rapora yansır. |

Sonuç kaydı için her satıra: tarih, cihaz/tarayıcı, Geçti/Kaldı, not.
