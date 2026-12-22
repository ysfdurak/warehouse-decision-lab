# 10 — Öncelik listesi (5 madde) — ne yapıldı, nasıl kullanılır

## 1. Gerçek veriyle kalibrasyon ve doğrulama (R16.4–R16.5)

**Yer:** Toplama → Kalibrasyon sihirbazı.

**Doğrulama:** Kayıttan önce mevcut parametrelerin hatası ölçülür. Ardından turların üçte biri ayrılır: model kalan turlarla öğrenir, ayrılan turlarda sınanır. En çok sapan turlar listelenir (kayıt temizliği için).

**Model güveni:** Rozet toplama sonucunda, karar raporunda ve yönetim panosunda görünür:
- **Kalibre edilmedi:** varsayılan değerler kullanılıyor.
- **Sentetik:** sentetik kayıtla denendi. Gerçek doğrulama sayılmaz.
- **Güvenilir / orta / zayıf:** gerçek kayıtla kalibre edildi. Eşikler ayrılmış turlardaki hataya göre: ≤ %15 güvenilir, ≤ %30 orta, üstü zayıf.

**Sahada yapılacaklar:**
1. Bir haftalık el terminali kaydını alın. Gerekli sütunlar: kullanıcı, zaman, adres, adet, tur no.
2. İçe aktarın, kalibre edin, ayrılmış sınama hatasına bakın.
3. Hata %15'in altındaysa uygulayın.

## 2. Ürün ölçüleri ve araç kapasitesi (R7.23–R7.24, R10.10)

**SKU ana verisi:** Birim boy, en ve yükseklik (cm), birim ağırlık ve **koli içi adet**. Hepsi içe aktarılabilir ve elle girilebilir.

**Araç kapasitesi:** Kg ve litre olarak, genelde veya toplama tipine özel tanımlanır. Sınır aşılınca parti ek turlara bölünür. Ölçüsü eksik ürün sayılır ve uyarı verilir.

**Koli / adet:** Tam koli koli süresiyle, kalan adet adet süresiyle hesaplanır.

## 3. Yatırım ve büyüme (R17–R18)

**Yer:** Sonuçlar → Yatırım ve büyüme. Önce karşılaştırma çalıştırılmalı.

**Girdiler:**
- taban ve yeni yerleşim seçimi;
- yatırım kalemleri ("ad;tutar;ömür");
- iskonto oranı, ufuk;
- sipariş ve stok büyümesi, tepe günü katsayısı.

**Çıktılar:**
- yıllık nakit tablosu;
- NPV, IRR, geri ödeme;
- yıl yıl toplamacı ihtiyacı (ortalama ve tepe) ve depolama doluluğu;
- ilk "yetmez" yılı.

## 4. Mal kabul ve sevkiyat (R19–R20)

### Mal Kabul

**Veri:** Gelen araç verisi içe aktarılır veya sentetik üretilir.

**Ayarlar:** Kapı sayısı, boşaltma ve kontrol süresi, forklift sayısı, hızı ve süreleri, yerleştirme kuralı.

**Sonuçlar:**
- araç bekleme süresi;
- yerleştirilen palet;
- **yer yok** sayısı;
- palet başı mesafe;
- forklift iş yükü;
- saatlik kapı kullanımı.

### Sevkiyat

**Ayarlar:** Çıkış dalgaları, dalga kapasitesi (palet; boşsa kapı ve dalga aralığından), en çok bekleme k (dalga), toplamacı, sipariş başı süre (son toplama simülasyonundan), palet hesabı, yükleme süresi, kapı, sevkiyat alanı kapasitesi.

**Sonuçlar:**
- dönem özeti ve gün listesi: her gün ayrı hesaplanır, akşam sığmayan ertesi güne devreder (R20.8);
- dalga bazında gelen, devralınan, çıkan ve devreden sipariş, palet / kapasite (R20.6);
- en uzun bekleme (dalga) ve geciken sipariş; k sınırı kapasiteyi aşınca "Kapasite yetmedi" uyarısı (R20.7);
- dalga bazında toplama bitişi;
- yükleme penceresi;
- gecikme;
- sevkiyat alanı zirvesi.

## 5. Yönetim panosu ve MCP

**Pano (Genel Bakış):**
- 8 gösterge: adres ve doluluk, sipariş başı süre, satır/saat, gereken toplamacı, yıllık maliyet, ikmal, senaryo, model güveni.
- Her toplama simülasyonu bir eğilim noktası ekler (son 60).

**MCP:** `tools/mcp/wdl-mcp.js`. Ayrıntı ve kurulum: `tools/mcp/README.md`.

## Kendine sor

1. *Model güveni "kalibre edilmedi" iken yönetime ne sunarım?*
   Göreli farkları sun ("A yerleşimi B'den %12 kısa"). Mutlak kişi-saat ve TL değerlerini sunma.
2. *Kapasite neden tur sayısını artırdı ama satır sayısını değiştirmedi?*
   Aynı siparişler, daha çok sayıda ve daha küçük yüklerle toplanıyor.
3. *Mal kabulde "yer yok" çıktı. İlk bakılacak yer?*
   Boş palet adresi sayısı (sonuçta görünür), minirack/palet tip ayrımı ve büyüme kartındaki depolama yılı.
4. *Sevkiyatta dalga gecikiyor. Hangi kaldıraçlar var?*
   Toplamacı sayısı, toplamanın başlama saati, dalga saatleri, yükleme kapısı sayısı. Hepsi sayfada ayarlanabilir.
5. *MCP ile veri dışarı çıkar mı?*
   Sunucunun kendisi dışarı veri göndermez. Ama istemci bir bulut yapay zekâsıysa araç sonuçları o servise gider.
