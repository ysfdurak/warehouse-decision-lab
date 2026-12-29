# 6. Kural Setleri — Adım Adım Gözden Geçirme Listesi

Uygulamadaki her iş kuralı burada tek satırdır. Bu belge, kuralları sırayla netleştirmek için kullanılacak.

**Durum işaretleri**
- ✅ **Kararlaştırıldı**: sizin onayınızla sabitlendi.
- 🟡 **Geçici varsayılan**: çalışıyor ve ekrandan değiştirilebiliyor, ama onay bekliyor.
- ⬜ **Açık**: henüz uygulanmadı ya da karar gerekiyor.

**Önerilen gözden geçirme sırası:** R2 → R3 → R4 → R10 → R5 → R6 → R7 → R12 → R1 → R8 → R11 → R9. Adres ve kapasite kuralları sonraki bütün simülasyon sonuçlarını etkilediği için önce gelir.

---

## Durum özeti (2026-12-07, belge kodla eşitlendi)

Toplam **233** kural: ✅ 44 · 🟡 172 · ⬜ 17.

**Etki sütunu** her kuralın neyi değiştirdiğini söyler:
- **Sonuç**: mesafe, süre, kişi-saat, maliyet, kapasite ya da önerilen yerleşim bu kurala göre değişir. Onaylanmadan çıkan sayı karar dayanağı olmaz.
- **Doğrulama**: neyin hata ya da uyarı sayılacağını belirler; sayıları değiştirmez.
- **Kod/görünüm**: adres kodu, veri biçimi, saklama ya da ekran davranışı.

| Etki | ✅ | 🟡 | ⬜ |
|---|---|---|---|
| Sonuç | 15 | 122 | 11 |
| Doğrulama | 2 | 17 | 0 |
| Kod/görünüm | 27 | 32 | 6 |

**Değerler kullanıcıdan gelir (2026-12-07).** Hiçbir sayı bir depoya özgü kabul edilmez; koddaki sayılar yalnız örnek varsayılandır.
- **⚙ Parametre**: değer *Parametreler* ekranından girilir, dosya olarak dışa/içe aktarılır (`core/params.js`). Onay gerekmez; her kullanıcı kendi değerini girer.
- **⌨ Ekranda girilir**: değer ilgili ekranda plan ya da çalışma bazında girilir (toplama tipleri, bölgeler, kapasite, mal kabul kuralı vb.).
- İşaretsiz 🟡 kural bir **davranıştır** (hesabın nasıl yapıldığı). Bunlar seçenek olarak sunulmadıkça kodda tek biçimde çalışır; karar gerektirenler yalnız bunlardır.

Sonucu değiştiren 123 geçici kuralın 13'ü R23'te ve 15'i R24'te (yeni hesaplar). Kalan 95 kuralın dağılımı: ⚙ parametre **45** · ⌨ ekranda girilir **19** · davranış **31**.

Davranış kuralları (seçenek ya da karar bekleyenler): R5.3, R6.6, R6.9, R6.11, R6.13, R6.17, R6.18, R7.7, R7.8, R7.10, R7.12, R7.13, R7.17, R7.18, R7.20, R7.21, R7.28, R7.29, R7.31, R8.2, R13.2, R14.1, R14.2, R14.4, R16.2, R17.1, R20.8, R21.7, R21.8, R12.6, R11.5

**Onay sırası (sonucu değiştiren 🟡 kurallar, R23 ve R24 hariç 95 adet):**

| Blok | Kural sayısı | Kurallar |
|---|---|---|
| R10 | 9 | R10.1, R10.2, R10.3, R10.4, R10.5, R10.6, R10.7, R10.8, R10.10 |
| R12 | 6 | R12.1, R12.2, R12.3, R12.4, R12.5, R12.6 |
| R7 | 25 | R7.2, R7.7, R7.8, R7.9, R7.10, R7.12, R7.15, R7.16, R7.13, R7.17, R7.18, R7.19, R7.20, R7.21, R7.22, R7.23, R7.24, R7.25, R7.26, R7.27, R7.28, R7.29, R7.30, R7.31, R7.32 |
| R5 | 3 | R5.2, R5.3, R5.4 |
| R6 | 13 | R6.1, R6.3, R6.6, R6.9, R6.10, R6.11, R6.12, R6.13, R6.14, R6.15, R6.16, R6.17, R6.18 |
| R3 | 3 | R3.3, R3.4, R3.6 |
| R13 | 3 | R13.1, R13.2, R13.3 |
| R14 | 4 | R14.1, R14.2, R14.3, R14.4 |
| R15 | 3 | R15.1, R15.2, R15.3 |
| R16 | 5 | R16.1, R16.2, R16.3, R16.4, R16.6 |
| R19 | 4 | R19.1, R19.2, R19.3, R19.4 |
| R20 | 8 | R20.1, R20.2, R20.3, R20.4, R20.5, R20.6, R20.7, R20.8 |
| R17 | 2 | R17.1, R17.2 |
| R18 | 1 | R18.1 |
| R21 | 3 | R21.4, R21.7, R21.8 |
| R8 | 2 | R8.2, R8.8 |
| R11 | 1 | R11.5 |

Sıra, bir bloğun çıktısının sonraki bloğun girdisi olmasına göredir: süre ve kaynak (R10, R12) → toplama (R7) → ABC ve slotting (R5, R6) → kapasite (R3) → ikmal, sıkışma, vardiya (R13–R15) → kalibrasyon (R16) → mal kabul, sevkiyat (R19, R20) → yatırım (R17–R18) → çok kat (R21).

---

## R1 — Fiziksel yerleşim ve doğrulama
Kod: `src/core/validation.js`, `templates.js`

| Kod | Kural | Şu anki davranış | Durum | Etki |
|---|---|---|---|---|
| R1.1 | Ölçü birimi | Metre; ekranda da metre | ✅ (prompt §4) | Kod/görünüm |
| R1.2 | Çakışma toleransı | 1 cm altı örtüşme "temas" sayılır | 🟡 ⚙ | Doğrulama |
| R1.3 | Koridor bağlantı toleransı | 5 cm'ye kadar boşluk bağlı sayılır | 🟡 ⚙ | Doğrulama |
| R1.4 | Raf yüzü–koridor bitişikliği | Yüzden 25 cm dışarıdaki üç noktadan en az biri koridorda olmalı | 🟡 ⚙ | Doğrulama |
| R1.5 | Ana koridor ağı | Kapıya değen bileşen; kapı yoksa en büyük bileşen | 🟡 | Doğrulama |
| R1.6 | Koridoru daraltan kolon/engel/duvar | Uyarı (hata değil) | 🟡 | Doğrulama |
| R1.7 | Raf operasyon alanı içinde | Uyarı | 🟡 | Doğrulama |
| R1.8 | Güvenli koridor genişliği | Sabit değer yok; ekipman notu alanı var | ⬜ (prompt §19.4) | Sonuç |
| R1.9 | Varsayılan şablon ölçüleri | 27 m raf, 1,1 m derinlik, 3,2 m koridor, 10 göz (yalnız form başlangıcı) | 🟡 (prompt §19.3) ⚙ | Kod/görünüm |
| R1.10 | Depo sınırı biçimi | Yalnız dikdörtgen | ⬜ | Kod/görünüm |

## R2 — Adres biçimi ve numaralandırma
Kod: `addressFormat.js`, `addressing.js`

| Kod | Kural | Şu anki davranış | Durum | Etki |
|---|---|---|---|---|
| R2.1 | Biçim | Adres kodu–Koridor–Sıra–Raf katı, `001-A01-500-01` | ✅ | Kod/görünüm |
| R2.2 | Hane sayıları | Parametrik; varsayılan 3-3-3-2; koridor A1 → A01 | ✅ | Kod/görünüm |
| R2.3 | Adres kodu anlamı | Depo veya depo içi fiziksel kat; plan başına bir kod | ✅ | Kod/görünüm |
| R2.4 | Kat | Raf katı; palet rafında 01'den başlar | ✅ | Kod/görünüm |
| R2.5 | Sıra | Palet pozisyonu | ✅ | Kod/görünüm |
| R2.6 | Minirack | 3 kat, kat kodları 11/12/13; bir paletlik alanda 3 bölme, ardışık sıra numarası alır | ✅ | Kod/görünüm |
| R2.7 | Model A (varsayılan) | Yürüme yönüne göre sol yüz tek, sağ yüz çift; 1'in karşısı 2 | ✅ | Kod/görünüm |
| R2.8 | Model B | Her yüz ayrı kod (A01/A02, A03/A04 otomatik), paralel numara | ✅ | Kod/görünüm |
| R2.9 | Model seçimi | Adres oluşturma sırasında seçilir | ✅ | Kod/görünüm |
| R2.10 | Başlangıç ucu | Koridorun "adres başlangıcı" ayarı (çizim başlangıcından ayrı) | 🟡 ⌨ | Kod/görünüm |
| R2.11 | Başlangıç numarası / yön / adım | 1 / artan / 1 | 🟡 ⌨ | Kod/görünüm |
| R2.12 | Koridordan koridora devam | Her koridor baştan başlar | 🟡 | Kod/görünüm |
| R2.13 | Blok bazında yılan düzeni | Yok | ⬜ | Kod/görünüm |
| R2.14 | Kapalı göz | Numara ayrılır, adres pasif | 🟡 ⌨ | Kod/görünüm |
| R2.15 | Aynı yüzde ardışık raflar | Numara devam eder | 🟡 ⌨ | Kod/görünüm |
| R2.16 | Tek taraflı koridor (Model A) | Parite korunur (yalnız tek veya yalnız çift) | 🟡 | Kod/görünüm |
| R2.17 | Sıra hanesi aşımı | Üretim engellenir | 🟡 | Doğrulama |
| R2.18 | Model A eşleşmesi | Sıra indeksine göre; yuva sayıları farklıysa fiziksel karşılık kayabilir | 🟡 | Kod/görünüm |
| R2.19 | Ara ve ana koridorlar | Adres taşımaz, hane kontrolüne girmez | 🟡 | Kod/görünüm |
| R2.20 | Raf taşınınca | Adres kimliği ve kodu değişmez, konum raftan hesaplanır | ✅ (prompt §8.18) | Kod/görünüm |
| R2.21 | Yeniden numaralandırma | Kimlik korunur, kod değişir; stok bağı kimlikle korunur | 🟡 | Kod/görünüm |
| R2.22 | Kuralların uygulama alanı | **Kural profilleri**: her koridor grubunun kendi modeli ve numara kuralları; profili olmayan koridor "profillere göre" üretimde adreslenmez | ✅ (istek: "her yere uygulamaya gerek yok") | Kod/görünüm |
| R2.23 | Profil çakışması | Bir koridor yalnız bir profilde olabilir | 🟡 | Doğrulama |
| R2.24 | Minirack eki (palet pozisyonu içinde) | Palet rafında bir palet adresinin yerine minirack konabilir (göz, yüz, pozisyon, kat; varsayılan 3 bölme × 3 alt kat). Aynı sütundaki diğer palet katları kalır | ✅ (istek: "iki palet rafının arasına da konabilir") | Kod/görünüm |
| R2.25 | Ek numaralandırma | Ek bölmeleri **ardışık sıra numarası** alır; ilk bölme sütunun numarasını, üst palet katları da bu numarayı kullanır; aynı yüzdeki sonraki sütunlar kayar | 🟡 | Kod/görünüm |
| R2.26 | Ek kat kodu | Ev sahibi kat kodu × 10 + alt kat (kat 1 → 11, 12, 13; kat 2 → 21, 22, 23) | 🟡 | Kod/görünüm |
| R2.27 | Ek ve Model A eşleşmesi | Ek yalnız bir yüzde ise o yüzün numaraları kayar; karşı yüzle 1↔2 eşleşmesi o noktadan sonra fiziksel olarak kayabilir | ⬜ karar bekliyor | Kod/görünüm |
| R2.28 | Ek eklenince eski palet adresi | Geçersiz (ADDR_SLOT_MISSING) olarak raporlanır, sessizce silinmez. Yeniden numaralandırma + geçersizleri temizle ile güncellenir | ✅ | Doğrulama |

## R3 — Kapasite
Kod: `capacity.js`

| Kod | Kural | Şu anki davranış | Durum | Etki |
|---|---|---|---|---|
| R3.1 | Hiyerarşi | depo → raf tipi → raf katı → adres; boş olan alan üstten devralınır | ✅ (prompt §9.2–3) | Sonuç |
| R3.2 | Standart palet adresi | 1 taşıyıcı | ✅ (prompt §9.4) ⚙ | Sonuç |
| R3.3 | Minirack adres kapasitesi | 1 taşıyıcı (kutu) | 🟡 ⌨ | Sonuç |
| R3.4 | Ağırlık sınırı | Boş = sınırsız; adresteki taşıyıcıların toplamıyla karşılaştırılır | 🟡 ⌨ | Sonuç |
| R3.5 | Göz/kiriş toplam yükü | Yok | ⬜ | Sonuç |
| R3.6 | Yükseklik sınırı | Boş = raf kat yüksekliği (emniyet payı yok) | 🟡 ⌨ | Sonuç |
| R3.7 | Fiziksel ≠ adres kapasitesi | Ayrı gösterilir | ✅ (prompt §9.1) | Kod/görünüm |

## R4 — Stok
Kod: `stock.js`

| Kod | Kural | Şu anki davranış | Durum | Etki |
|---|---|---|---|---|
| R4.1 | Saklama | Plandan bağımsız stok seti; onaylı planda da güncellenebilir | 🟡 (prompt §9.10 yorumu) | Kod/görünüm |
| R4.2 | Palet kimliği | Zorunlu; stok seti içinde benzersiz | 🟡 (setler arası benzersizlik?) | Kod/görünüm |
| R4.3 | Palette birden çok SKU | Ayarlanabilir; varsayılan kapalı | ✅ (prompt §9.6) | Sonuç |
| R4.4 | Sıfır stok ≠ boş adres | Taşıyıcısı olan adres miktar 0 olsa da dolu sayılır | ✅ (prompt §9.7) | Sonuç |
| R4.5 | Minirack taşıyıcısı | "Kutu" tipi | 🟡 | Kod/görünüm |
| R4.6 | Stok–adres bağı | Adres kimliğiyle; kimlik yoksa kodla | 🟡 | Kod/görünüm |
| R4.7 | Kapasite / ağırlık aşımı | Stok hatası; plan onayını engellemez | 🟡 | Doğrulama |
| R4.8 | Erişim engeli | Yüz bağlantısı yok / raf kullanım dışı / fiziksel hata → uyarı | 🟡 | Doğrulama |
| R4.9 | Lot, son kullanma tarihi, rezervasyon | Yok | ⬜ | Sonuç |

## R5 — ABC sınıflandırma
Kod: `slotting.js` (`abc`)

| Kod | Kural | Şu anki davranış | Durum | Etki |
|---|---|---|---|---|
| R5.1 | Aktivite ölçütü | Sipariş satır adedi | ✅ (prompt §12.2) | Sonuç |
| R5.2 | Sınıf eşikleri | Kümülatif satır payı: A %80, A+B %95 | 🟡 (ekrandan değişir) ⚙ | Sonuç |
| R5.3 | Hareketsiz SKU | Ayrı "-" sınıfı, en sona yerleşir | 🟡 | Sonuç |
| R5.4 | Dönem / tarih filtresi | Başlangıç–bitiş tarihi seçilebilir; boşsa tüm sipariş seti. ABC, slotting ve toplama aynı dönemi kullanır | 🟡 ⌨ | Sonuç |
| R5.5 | XYZ veya hacim ölçütü | Yok | ⬜ | Sonuç |

## R6 — Adresleme (slotting) simülasyonu
Kod: `slotting.js` (`run`)

| Kod | Kural | Şu anki davranış | Durum | Etki |
|---|---|---|---|---|
| R6.1 | Adres skoru | Başlangıçtan yürüme mesafesi + kat cezası × kat sırası (2 m/kat) | 🟡 ⚙ | Sonuç |
| R6.2 | Altın bölge / ergonomi | Yalnız kat cezası | ⬜ | Sonuç |
| R6.3 | Tip uygunluğu | Palet → palet rafı, kutu → minirack | 🟡 (kapatılabilir) ⚙ | Sonuç |
| R6.4 | Kapasite, ağırlık, yükseklik | Her zaman uygulanır | ✅ (prompt §12.3) | Sonuç |
| R6.5 | Uygun adres yoksa | Taşıyıcı yerleştirilmez, raporlanır | ✅ (prompt §12.4, "engelle" seçeneği) | Sonuç |
| R6.6 | Yerleştirme yöntemi | Açgözlü: en aktif SKU'nun taşıyıcıları en iyi adreslere | 🟡 | Sonuç |
| R6.7 | Gerçek stoğa etkisi | Yok; senaryo ayrı saklanır | ✅ (prompt §12.7–8) | Kod/görünüm |
| R6.8 | Aynı SKU'nun taşıyıcılarını yan yana tutma | Yok | ⬜ | Sonuç |
| R6.9 | Yer değiştirme (hareket) maliyeti | Hareket başı süre (R10.7) × saatlik maliyet; geri dönüş = hareket emeği / günlük kazanç | 🟡 | Sonuç |
| R6.10 | Artımlı slotting (varsayılan yöntem) | En çok kazandıran N hareket; yalnız boş uygun adrese; boşalan adres sonraki harekete açılır | 🟡 ⚙ | Sonuç |
| R6.11 | Hareket kazancı | SKU satır sıklığı ÷ SKU'nun taşıyıcı sayısı × (eski skor − yeni skor) | 🟡 | Sonuç |
| R6.12 | Asgari kazanç | Toplama başına 5 m altı kazançta hareket önerilmez | 🟡 ⚙ | Sonuç |
| R6.13 | Takas iyileştirmesi | Başlangıç yerleşiminde iki taşıyıcı yer değiştirir; doluluk değişmez; iki yönde ağırlık/yükseklik/tip uygunluğu | 🟡 | Sonuç |
| R6.14 | Takas amacı | Σ sıklık × adres skoru + λ × Σ birliktelik × mesafe (λ varsayılan 0,5; mesafe düz çizgi, yaklaşık) | 🟡 ⚙ | Sonuç |
| R6.15 | Kabul | Yalnız amacı düşüren takas (açgözlü); 20.000 deneme; tohumlu rastgele | 🟡 ⚙ | Sonuç |
| R6.16 | Birliktelik | Aynı siparişte geçen SKU çiftleri (sipariş başına en çok 30 SKU, en çok 60.000 çift); önerilerin yarısı en sık birlikte geçen SKU'nun yakınına | 🟡 ⚙ | Sonuç |
| R6.17 | Kullanılmayan adres | Pasif adres ve koridor ağına bağlı olmayan (erişilemeyen) adres yerleşime alınmaz | 🟡 | Sonuç |
| R6.18 | Birlikte sipariş kıyası | Yalnız sıklık (ABC, λ = 0) ile sıklık + birliktelik (λ > 0) yerleşimi aynı siparişlerle toplam yürümede kıyaslanır; en sık 5 çift listelenir (Yamashita ve ark., karışık raf) | 🟡 | Sonuç |
| R6.19 | Hareket iş emri sırası | Her adımda hedef adres boştur; kapalı takas döngüsü bir taşıyıcının geçici alana alınmasıyla açılır; bugünkü stokla yapılamayan hareket nedeniyle ayrı listelenir | 🟡 | Kod/görünüm |

## R7 — Toplama simülasyonu
Kod: `network.js`, `picking.js`

| Kod | Kural | Şu anki davranış | Durum | Etki |
|---|---|---|---|---|
| R7.1 | Mesafe | Koridor ağı orta hatları üzerinden en kısa yol; ortak kenarı olan paralel iki koridor arasında kenar boyunca her duraktan karşıya geçilir | ✅ (prompt §7.12, §13.5) | Sonuç |
| R7.2 | Yanal mesafe | Her durakta koridor genişliği kadar (ayarla açılıp kapanır) | 🟡 ⌨ | Sonuç |
| R7.3 | Tek yön / geçiş kısıtı | Yok: koridorun "giriş" ayarı rotada kullanılmıyor. Toplama yolunda tek yön önerisi var (R7.15) ama ağ iki yönlü kalır | ⬜ | Sonuç |
| R7.4 | Rota yöntemi | Varsayılan: en yakın sonraki lokasyon. Ekrandan başka yöntem seçilebilir (R7.16–R7.20); karar raporu seçilen yöntemi yazar | ✅ varsayılan (prompt §13.3) | Sonuç |
| R7.6 | Başlangıç / bitiş | Kapı veya alan; varsayılan sevkiyat alanı | ✅ (prompt §13.4) | Sonuç |
| R7.7 | SKU birden çok adreste | O an en yakın adres | 🟡 | Sonuç |
| R7.8 | Sıfır stoklu adres | Toplama lokasyonu sayılmaz | 🟡 | Sonuç |
| R7.9 | Parti toplama | Parti büyüklüğü ayarlanabilir (varsayılan 1) | 🟡 ⚙ | Sonuç |
| R7.10 | Kat yüksekliği / alma süresi | Kat başı ek süre (R10.3) | 🟡 | Sonuç |
| R7.12 | Toplama tipleri — adres ataması | Her adres, kapsamı (raf tipi, kat sırası aralığı, koridor listesi) uyan **ilk** tipe aittir; liste sırası öncelik. Minirack eki adresleri raf tipi "minirack" sayılır. Hiçbir tipe uymayan adres "tanımsız" olarak ayrıca raporlanır, genel parametrelerle hesaplanır | 🟡 | Sonuç |
| R7.14 | Toplama yolu — lokasyon seçimi | Toplama yolu tanımlıysa SKU birden çok adreste (minirack / palet zemini) bulunduğunda **yolda önce gelen adresten** toplanır (tek lokasyon). Yolda adresi olmayan SKU yol dışı adreslerden en yakın kuralıyla toplanır ve sayısı uyarıyla gösterilir. Yol tanımsızsa R7.7 (en yakın) geçerli | ✅ (istek) | Sonuç |
| R7.15 | Toplama yolu — tanım | Koridor sırası ve yönü: `A01>, A02<` (> başlangıç ucundan); aralık/joker; serpantin ve tek yön önerisi. Koridor içinde iki yüz konuma göre birlikte, sonra kat, alt kat, bölme | 🟡 ⌨ | Sonuç |
| R7.16 | Toplama yolu sırası rotası | Rota yöntemi olarak seçilebilir: duraklar yol sırasıyla, aralar en kısa yol | 🟡 ⌨ | Sonuç |
| R7.13 | Bölgesel toplama | Her toplama tipi kendi turlarını oluşturur; sipariş tiplere göre alt turlara bölünür; parti büyüklüğü tipe özel olabilir | 🟡 | Sonuç |
| R7.17 | S-şekli | Toplamalı koridor baştan sona; tek sayıda koridorda sonuncusu geri dönüşlü | 🟡 | Sonuç |
| R7.18 | En büyük boşluk | İlk ve son koridor tam; aradakilerde en büyük boşluk geçilmez (arka kısım arka, ön kısım ön ara koridordan) | 🟡 | Sonuç |
| R7.19 | 2-opt | En yakın komşu sırası, kısalmadıkça iki kenar değişimiyle iyileştirilir (en çok 50 tur) | 🟡 ⚙ | Sonuç |
| R7.20 | En iyisini seç | Her tur için en yakın+2-opt / S-şekli / en büyük boşluk denenir, en kısası; seçilen yöntem sayılır | 🟡 | Sonuç |
| R7.21 | Paralel olmayan koridordaki duraklar | S-şekli ve en büyük boşlukta başta, en yakın komşu sırasıyla; çok lokasyonlu SKU'da başlangıca en yakın lokasyon | 🟡 | Sonuç |
| R7.22 | Benzer sipariş partileme | Tohum sipariş + koridor kümesi en benzer (Jaccard) siparişler; arama sıradaki 400 siparişle sınırlı | 🟡 ⚙ | Sonuç |
| R7.23 | Araç kapasitesi | Parti, araç ağırlık/hacim sınırını aşınca ek tura bölünür (genel veya tipe özel; boş = sınırsız). Tek satır sınırı aşarsa tek başına tur + uyarı | 🟡 ⚙ | Sonuç |
| R7.24 | Ürün ölçüleri | Birim ağırlık, birim hacim (boy×en×yükseklik), koli içi adet; eksik ölçü kapasite hesabında 0 sayılır ve sayısı gösterilir | 🟡 ⌨ | Sonuç |
| R7.25 | Bölgeler | İsteğe bağlı; bölge = koridor listesi ve/veya depo katı; adres listede önce gelen bölgeye ait; kapsamsız bölge adres almaz; hiçbir bölgeye girmeyen adres "Bölge dışı" (uyarı) | 🟡 ⌨ | Sonuç |
| R7.26 | Tur oluşturma | Bölge × tip (varsayılan; aynı tip farklı bölgelerde ayrı tur) · yalnız bölge (süreler bölgenin tipinden; tip yoksa genel) · yalnız tip (bölgeler raporlanır) | 🟡 ⌨ | Sonuç |
| R7.27 | Bölge ayarları | Başlangıç/bitiş (kapı, alan, kat geçişi), parti, toplamacı (bölge bazında yük) — boş = tipin/genel değer | 🟡 ⌨ | Sonuç |
| R7.28 | SKU'nun bölgesi | Önce tip (R7.12), sonra o tipin adreslerinden listede önce gelen bölge; toplama yolu tanımlıysa tek adres (R7.14) | 🟡 GEÇİCİ | Sonuç |
| R7.29 | Bulunamayan satır | Lokasyonu olmayan (stokta bulunmayan) satır "bulunamadı" sayılır; mesafeye ve süreye katılmaz, sayısı raporlanır | 🟡 | Sonuç |
| R7.30 | Sipariş yaşı ağırlığı | Benzer partilemede tohum en eski sipariş, aday puanı = Jaccard + ağırlık × yaş payı (0 = kapalı, eski davranış); bekleme = partinin FIFO sırasına göre kaç parti geride kaldığı (Grosz ve Schnaars 2026) | 🟡 ⚙ | Sonuç |
| R7.32 | Esnek S | Koridorlar sırayla, ama tur yakın ya da uzak koridordan başlayabilir ve koridora iki uçtan girilebilir; ayar açıksa son üründen sonra girilen uçtan dönülür (varsayılan açık; kapalıysa R7.17 gibi yalnız son koridorda). Boş koridor atlanır. En kısa birleşim seçilir | 🟡 ⚙ | Sonuç |
| R7.33 | Ulaşılamayan başlangıç / bitiş | Başlangıçtan hiçbir adrese ya da son duraktan bitişe koridor ağından yol yoksa sonuç verilmez; hangi noktanın kopuk olduğu ve ne yapılacağı yazılır. Tipin ya da bölgenin kendi başlangıcından ulaşılamayan satır R7.29'daki gibi bulunamayan sayılır | ✅ (29 Aralık 2026) | Sonuç |
| R7.31 | Bölge boşalma dengesi | Bölgelerin yürüme yükü en az / en çok (1 = dengeli); tek bölgede gösterilmez | 🟡 | Sonuç |

## R8 — Senaryo ve karşılaştırma
Kod: `ui/simViews.js`

| Kod | Kural | Şu anki davranış | Durum | Etki |
|---|---|---|---|---|
| R8.1 | Karşılaştırma tabanı | Aynı sipariş seti, başlangıç/bitiş ve yöntem | ✅ | Sonuç |
| R8.2 | Referans | Mevcut stok yerleşimi | 🟡 | Sonuç |
| R8.3 | Senaryo–stok bağı | Senaryo, üretildiği stok setine bağlı; başka sette kullanılamaz | 🟡 | Kod/görünüm |
| R8.4 | Senaryoyu gerçeğe uygulama | Yok (bilinçli olarak) | ⬜ | Sonuç |
| R8.5 | Ölçütler | Yürüme, sipariş başı süre, kişi-saat/gün, yıllık maliyet, hareket, geri dönüş, bulunamayan satır | 🟡 | Kod/görünüm |
| R8.6 | Senaryo güncelliği | Parmak izi: yerleşim, adres, kapasite, stok seti/güncelleme, sipariş seti; değişince "güncel değil" | 🟡 | Doğrulama |
| R8.7 | Karar raporu | Özet, karşılaştırma, plan görseli, varsayımlar, veri/doğrulama durumu (HTML → PDF) | 🟡 | Kod/görünüm |
| R8.8 | Kural kıyası (güven aralığı) | İki kural aynı sipariş bloklarında (5+ farklı gün varsa gün, yoksa 50'lik dilim) eşleştirilmiş; ölçü sipariş başı saniye; fark %95 güven aralığıyla; yarı genişlik A kuralının %5'ine inince (en az 5 blok) durur; aralık 0'ı içeriyorsa "anlamlı değil" (Guerrazzi ve Vandin 2026) | 🟡 ⚙ | Sonuç |

## R10 — Süre ve maliyet modeli
Kod: `timeModel.js` — tüm değerler **birlikte değerlendirilecek**

| Kod | Kural | Şu anki varsayılan | Durum | Etki |
|---|---|---|---|---|
| R10.1 | Ekipman profilleri ve hız | Yaya 1,0 · akülü transpalet 1,8 · forklift/reach 2,2 m/sn | 🟡 ⚙ | Sonuç |
| R10.2 | Sabit süreler | Tur 60 sn · durak 8 sn · satır 10 sn · adet 2 sn (tek adetli satırlar için; satırda çok adet varsa yavaş kalır, bkz. `17-gercek-veri.md`) | 🟡 ⚙ | Sonuç |
| R10.3 | Kat başı ek süre | 6 sn × raf katı sırası (zemin 0) | 🟡 ⚙ | Sonuç |
| R10.4 | Yanal mesafe | Durak başına koridor genişliği | 🟡 ⚙ | Sonuç |
| R10.5 | Mesafe katsayısı | 1,0 — kalibrasyonla ayarlanır (Toplama → Model doğrulama) | 🟡 ⚙ | Sonuç |
| R10.6 | Yıllıklaştırma | Günlük sipariş = veriden (tarihli siparişlerde gün ortalaması); 300 iş günü; 250 TL/saat | 🟡 ⚙ | Sonuç |
| R10.7 | Palet hareketi süresi | 4 dk | 🟡 ⚙ | Sonuç |
| R10.8 | Kaynak ve kapasite | Toplamacı sayısı (vardiya başı), vardiya 8 sa, 1 vardiya/gün, verimlilik %85. Kapasite = kişi × vardiya × vardiya sayısı × verimlilik; yük = model iş yükü / kapasite; gereken toplamacı = iş yükü / (vardiya × verimlilik × vardiya sayısı) | 🟡 ⚙ | Sonuç |
| R10.9 | Gözlenen performans | Satır / kişi / vardiya (sahadan). Model performansıyla karşılaştırılır; fark > %15 ise uyarı. Parametreler kendiliğinden değiştirilmez | 🟡 ⚙ | Doğrulama |
| R10.10 | Koli / adet | Koli içi adet tanımlıysa tam koliler koli süresiyle (6 sn), kalan adet adet süresiyle | 🟡 ⚙ | Sonuç |
| R10.11 | Yorgunluk | Yok | ⬜ | Sonuç |
| R10.12 | Duyarlılık | Toplama sonucunda her süre/hız değeri tek başına %20 artırılır; günlük iş yüküne etkisi büyükten küçüğe gösterilir (önce ölçülmesi gereken değer). Değer değiştirmez, yalnız gösterir | 🟡 | Doğrulama |

## R13 — İkmal

| # | Kural | Varsayılan | Durum | Etki |
|---|---|---|---|---|
| R13.1 | Toplama gözü | İlk 1 kat + tüm minirack (ek dahil) | 🟡 ⚙ | Sonuç |
| R13.2 | Bir ikmal | Bir yedek taşıyıcının indirilmesi; birim = ortalama yedek taşıyıcı miktarı | 🟡 | Sonuç |
| R13.3 | Görev süresi | Palet hareketi süresi (R10.7, 4 dk) | 🟡 ⚙ | Sonuç |
| R13.4 | Uyarılar | Gözde yok · yedek yok ve karşılama < 2 gün · günlük talep gözü aşıyor | 🟡 ⚙ | Doğrulama |

## R14 — Koridor sıkışması

| # | Kural | Varsayılan | Durum | Etki |
|---|---|---|---|---|
| R14.1 | Tur dağıtımı | Sıradaki tur ilk boşalan toplamacıya | 🟡 | Sonuç |
| R14.2 | Çakışma | Aynı koridorda aynı anda ≥ 2 toplamacı | 🟡 | Sonuç |
| R14.3 | Bekleme | Dar koridorda (< 2,5 m) çakışma süresinin %50'si; geniş koridorda 0 | 🟡 saha verisiyle ayarlanmalı ⚙ | Sonuç |
| R14.4 | Yük adaleti | Jain endeksi (Σx)² / (n·Σx²) toplamacı başına iş süresiyle; 1 eşit, 1/n tek kişide | 🟡 | Sonuç |
| R14.5 | Olay günlüğü | Her tur bir vaka; tur başlangıcı, yürüme, toplama durağı olayları; kaynak = toplamacı (R14.1 dağıtımı); CSV süreç madenciliği araçları (Disco, ProM, pm4py) için | 🟡 | Kod/görünüm |

## R15 — Vardiya akışı

| # | Kural | Varsayılan | Durum | Etki |
|---|---|---|---|---|
| R15.1 | Geliş profili | Düz / sabah yoğun / akşamdan biriken / özel 24 değer | 🟡 ⌨ | Sonuç |
| R15.2 | Kapasite | Aktif toplamacı × 15 dk × verimlilik / sipariş başı süre | 🟡 ⚙ | Sonuç |
| R15.3 | Sıra | İlk gelen ilk işlenir; kesim saatindeki birikim raporlanır | 🟡 ⚙ | Sonuç |

## R16 — Kalibrasyon (toplama kaydından)

| # | Kural | Varsayılan | Durum | Etki |
|---|---|---|---|---|
| R16.1 | Tur ayırma | Tur no varsa ona göre; yoksa aynı kullanıcıda > 10 dk boşluk | 🟡 ⚙ | Sonuç |
| R16.2 | Model | süre = mesafe/hız + durak × d + satır × s + adet × a (ilk durak sonrası); negatif olmayan en küçük kareler | 🟡 | Sonuç |
| R16.3 | Kullanım | En az 5 tur; > 240 dk turlar atılır; sonuç öneri, "uygula" ile genel profile yazılır | 🟡 ⚙ | Sonuç |
| R16.4 | Doğrulama | En az 10 tur varsa her 3. tur öğrenmeye girmez; hata ayrılmış turlarda ölçülür; mevcut parametrelerin hatası da gösterilir | 🟡 ⚙ | Sonuç |
| R16.5 | Model güveni | Kalibrasyon yok → "kalibre edilmedi"; sentetik kayıt → "sentetik"; gerçek kayıt: ayrılmış turlarda hata ≤ %15 güvenilir, ≤ %30 orta, üstü zayıf. Rapor ve panoda görünür | 🟡 ⚙ | Kod/görünüm |
| R16.6 | Durak–satır ayrıştırılabilirliği | Durak ve satır sayısı turdan tura birlikte değişiyorsa (ilişki ≥ 0,97) iki süre ayrı güvenilmez; yalnız toplamları kullanılır, ekranda uyarı çıkar | 🟡 ⚙ | Sonuç |

## R17–R18 — Yatırım ve büyüme

| # | Kural | Varsayılan | Durum | Etki |
|---|---|---|---|---|
| R17.1 | Tasarruf | (taban − yeni kişi-saat/gün) × saatlik maliyet × iş günü; sipariş büyümesiyle artar | 🟡 | Sonuç |
| R17.2 | Değerleme | NPV (%30 iskonto), IRR, geri ödeme; ömrü dolan kalem yenilenir; vergi/enflasyon yok | 🟡 ⚙ | Sonuç |
| R18.1 | Büyüme | Sipariş ve stok yıllık % (ayrı); tepe günü katsayısı 1,3 | 🟡 ⚙ | Sonuç |
| R18.2 | Uyarılar | Tepe günü toplamacı yetmezliği yılı; depolama %90 ve %100 yılı | 🟡 | Doğrulama |

## R19 — Mal kabul

| # | Kural | Varsayılan | Durum | Etki |
|---|---|---|---|---|
| R19.1 | Kapı kuyruğu | İlk gelen ilk; kapı sayısı = mal kabul alanına yakın kapılar (elle değişir) | 🟡 ⌨ | Sonuç |
| R19.2 | Boşaltma | 2 dk/palet + 1 dk kontrol | 🟡 ⚙ | Sonuç |
| R19.3 | Yerleştirme kuralı | En yakın boş / ABC / aynı SKU yanına; yalnız palet adresleri | 🟡 ⌨ | Sonuç |
| R19.4 | Forklift | 2,2 m/sn; 40 sn alma+bırakma; kat başı 6 sn; 2 forklift | 🟡 ⚙ | Sonuç |
| R19.5 | Yer yok | Boş adres yoksa palet "yer yok" sayılır | ✅ | Sonuç |

## R20 — Sevkiyat

| # | Kural | Varsayılan | Durum | Etki |
|---|---|---|---|---|
| R20.1 | Dalgalar ve geliş | 12, 14, 16, 18; siparişler geliş sırasıyla (tarih, sonra sipariş no: R7.30'un FIFO anahtarı) dalgalara eşit sayıda gelir ve geldiği dalgada çıkmaya adaydır. 21 Aralık 2026'ya kadar doğrudan eşit dağıtılırdı; seçim artık R20.6–R20.7 ile | 🟡 ⚙ | Sonuç |
| R20.2 | Palet sayısı | Hacim / (1,44 m³ × 0,8); hacim yoksa 40 satır/palet | 🟡 ⚙ | Sonuç |
| R20.3 | Toplama | Dalga sırasıyla, toplamacı × 3600 / sipariş başı sn hızla | 🟡 ⚙ | Sonuç |
| R20.4 | Yükleme ve gecikme | 3 dk/palet ÷ kapı; hazır + yükleme > çıkış = gecikme | 🟡 ⚙ | Sonuç |
| R20.5 | Sevkiyat alanı | m² × 0,6 / 0,96 m² palet tabanı (elle değişir) | 🟡 ⚙ | Sonuç |
| R20.6 | Dalga kapasitesi ve devretme | Dalga en çok kapasite kadar palet götürür; boş = kapı × (önceki çıkıştan, ilk dalgada toplama başlangıcından bu çıkışa saat) × 60 / palet başı yükleme dk. Aday siparişler en eskiden başlayarak (bekleyen önce, sonra FIFO) kalan kapasiteye sığıyorsa seçilir; sığmayan sonraki dalgaya devreder, arkadaki küçük sipariş boşluğu doldurabilir. Son dalgaya da sığmayan "gün sonunda devreden" sayılır ve uyarılır | 🟡 ⚙ | Sonuç |
| R20.7 | Katı yaş sınırı (k) | k = 2 dalga. Bir sipariş en çok k dalga bekler; k dalgadır bekleyen sipariş kapasiteye bakılmadan zorunlu seçilir. Kapasite bu yüzden aşılırsa sessiz geçilmez: "Kapasite yetmedi" uyarısı dalga, sipariş ve aşılan palet sayısını yazar. k = 0 devretmeyi kapatır (eski eşit dağıtım). Sonuç ekranı en uzun beklemeyi (dalga) ve geciken siparişi (geldiği dalgada çıkmayan + gün sonunda devreden) yazar. Grosz ve Schnaars 2026, FDGA-Cutoff | 🟡 ⚙ | Sonuç |
| R20.8 | Gün gün hesap | Tarihli sette her gün yalnız kendi siparişiyle hesaplanır (sipariş günü = en erken satır tarihi). Son dalgaya sığmayan sipariş verideki bir sonraki günün ilk dalgasına yaşıyla geçer; R20.7 yaşı gün atlayınca sıfırlanmaz. Tarihsiz sipariş karışık sette hesaba girmez, sayısı yazılır. Ekran alanın en dolu olduğu günü açar, başka gün seçilebilir | 🟡 | Sonuç |

**R20.7 varsayılanı neden k = 2 (21 Aralık 2026).** Kaynak: Grosz ve Schnaars, *New Heuristics for Large-Scale Joint Order
Selection, Allocation, Batching, and Picking*, arXiv:2611.24529 (18 Kasım 2026, CC BY 4.0), bölüm 5.3 ve ek A.2. Makale iki
yaş yaklaşımını ayırır: **yumuşak** (FDGA-Soft(γ): sipariş maliyeti yaşı *t* faz iken γ^t ile indirilir, eski sipariş öne
geçer ama üst sınır yoktur) ve **katı** (FDGA-Cutoff(m): yaş başına devredebilecek sipariş kotası, b_m = 0; m fazdan eski
sipariş o fazda *zorunlu* seçilir, gerekirse fazın ürün hedefi aşılır). Yaş, siparişin geldiğinden beri geçen faz sayısıdır.
WDL'de yumuşak karşılık R7.30 (toplama partisinde yaş ağırlığı), katı karşılık R20.7'dir; ikisi yaşı aynı sıradan (tarih,
sonra sipariş no) ve aynı birimden (kaç parti / dalga geride) ölçer. Makalenin denediği sınırlar 5–30 fazdır; en sıkısı
Cutoff(5) maliyeti %25,2, Cutoff(10) %18,6, Cutoff(30) %6,8 artırır (orta boy örnek, tablo 6). Makalede bir faz "birkaç
dakikadan bir saate" kadardır; WDL'nin örnek dalgaları iki saat arayla (12, 14, 16, 18). k = 2 dalga ≈ 4 saat, makalenin en sıkı
sınırının (5 faz ≤ 5 saat) saat karşılığına yakındır ve günde dört dalgada öğlene kadar gelen siparişin, kapasite yetiyorsa,
aynı gün çıkmasını garanti eder. Daha gevşek sınır (k = 3–4) günde dört dalgada "aynı gün" sözünü bozar; k = 1 kapasiteyi her
dalgada zorlar. Makaleden kod alınmadı (yöntem WDL'ye özgü ilk sığan seçimidir; makalenin kodu MIT lisanslı:
github.com/puenka/multiphase-batching-heuristics). Değer bir depoya özgü değildir: Parametreler → R20.7 ya da Sevkiyat ekranı.

## R21 — Çok katlı depo (tamamı isteğe bağlı)

| # | Kural | Varsayılan | Durum | Etki |
|---|---|---|---|---|
| R21.1 | Kat listesi | Tek kat "Zemin kat"; bina katı veya asma kat eklenebilir; sıra yüksekliğe göre | ✅ | Kod/görünüm |
| R21.2 | Görünüm | Tek planda katmanlar: yalnız etkin kat seçilir/çizilir, diğerleri soluk (kapatılabilir). Ayrı planlar da kullanılabilir | ✅ | Kod/görünüm |
| R21.3 | Asma kat sınırı | İsteğe bağlı dikdörtgen; dışındaki nesne uyarı (MEZZ_OUTSIDE) | 🟡 | Doğrulama |
| R21.4 | Kat geçişi | Asansör (60 sn bekleme + 20 sn/kat), rampa (45 sn/kat), VRC (40 + 15), konveyör/spiral ve merdiven (toplayıcı yüküyle geçemez) — süreler geçici | 🟡 ⚙ | Sonuç |
| R21.5 | Denetimler | Çakışma ve koridor ağı kat bazında; toplayıcının geçemediği kat FLOOR_UNREACHABLE; tek kata bağlı geçiş uyarı | ✅ | Doğrulama |
| R21.6 | Adres kodunda kat | Yok (kodlar katlar arası tekil olmalı) / kat başına adres kodu / ayrı kat hanesi (001-K1-A01-003-01) | ✅ seçilebilir | Kod/görünüm |
| R21.7 | Dikey süre | Yol seçiminde 1 sn = 1 m; raporlanan mesafe yalnız yatay; dikey süre yürüme süresine ayrıca eklenir; kat değişimi sayılır | 🟡 | Sonuç |
| R21.8 | Kat bazında bölge | Toplama tipine kat ve başlangıç/bitiş (kat geçişi noktası) verilebilir: o katın toplayıcısı katından çıkmaz, ürün konveyör/asansörle iner | 🟡 | Sonuç |
| R21.9 | Ekipman kısıtı | Yalnız "toplayıcı geçebilir mi" (evet/hayır); ekipman bazında (forklift rampa evet, asansör hayır) ayrım yok | ⬜ sonraki adım | Sonuç |
| R21.10 | Asansör kapasitesi ve kuyruk | Kapasite alanı var, kuyruk/bekleme birikimi modellenmiyor | ⬜ sonraki adım | Sonuç |

## R22 — 3B görünüm
| Kod | Kural | Şu anki davranış | Durum | Etki |
|---|---|---|---|---|
| R22.1 | Plan nesnelerinin yeri | 3B'de taşınamaz; yalnız Depo Yerleşimi'nde değişir | ✅ | Kod/görünüm |
| R22.2 | Koordinat dönüşümü | Bina merkezi 0,0; dönüş = −plan açısı | ✅ | Kod/görünüm |
| R22.3 | Raf hücreleri | Adres katmanından; adresi olmayan raf boş iskelet | ✅ | Kod/görünüm |
| R22.4 | Palet çizimi | Taşıyıcı varsa palet; sıfır stok = boş palet | 🟡 | Kod/görünüm |
| R22.5 | Koli ölçüsü | Sabit 32 desi DEĞİL: koli içi adet × birim hacim; yoksa hacim 96 L'lik varsayılan koliye bölünür; ölçü yoksa "ölçüsüz". Koli biçimi hacimden 3:2:2 türetilir | 🟡 (koli ölçüsü alanı birlikte değerlendirilecek) ⚙ | Kod/görünüm |
| R22.6 | Araba doluluğu | Toplanan hacim / araç hacim kapasitesi; kapasite yoksa tur hacmine oran | ✅ (istek) | Kod/görünüm |
| R22.7 | 3B'de eklenen paketler | Plana yazılmaz; plan soyuna bağlı ayarda saklanır, tam yedekle taşınır | 🟡 | Kod/görünüm |
| R22.8 | 16 koli sınırı | 16'dan çok ya da palete sığmayan yük tek blok çizilir | 🟡 ⚙ | Kod/görünüm |
| R22.9 | Etiket sınırı | 12.000 adresten çoksa etiket çizilmez | 🟡 ⚙ | Kod/görünüm |
| R22.10 | Görünüm rengi | Normal · doluluk (gri sıfır stok, açık mavi stoklu, koyu mavi dolu, kırmızı aşım) · ısı (toplanan sipariş satırı, 2B ile aynı ölçek) | ✅ | Kod/görünüm |
| R22.11 | Çok katlı çizim | Etkin kat ya da tüm katlar; üst kat kendi kotunda, yarı saydam döşemeyle | 🟡 | Kod/görünüm |
| R22.12 | Durak hareketi | Toplayıcı adresin raf yüzüne döner; uzanma adresin raf katına göre (zeminde eğilir, üstte kol kalkar) | 🟡 (2. kattan yukarısı elle toplanmaz; ekipmanla toplama canlandırılmıyor) | Kod/görünüm |
| R22.13 | Vardiya oynatma | Turlar sırayla en erken boşalan toplayıcıya; toplayıcılar birbirini beklemez; yalnız saklanan turlar (ilk 40) | 🟡 (atama kuralı birlikte değerlendirilecek) ⚙ | Kod/görünüm |

## R24 — Uçtan uca gün (Günlük Akış)

Çekirdek `src/core/dayFlow.js`, ekran `src/ui/dayViews.js`. Olay tabanlıdır ve rastgelelik içermez; elle hesaplanan küçük günlerle sınanır.

| # | Kural | Varsayılan | Durum | Etki |
|---|---|---|---|---|
| R24.1 | Tek saat | Mal kabul kapısı, forklift, toplamacı, paketleyici ve yükleme kapısı aynı günde çalışır; biri gecikince sonraki bekler | 🟡 ⌨ | Sonuç |
| R24.2 | Stok gün içinde değişir | Yerleştirilen palet, konduğu yer toplama gözüyse (R13.1) göze, değilse yedeğe eklenir; gözü olmayan SKU bulunduğu yerden toplanır | 🟡 | Sonuç |
| R24.3 | Ortak forklift | Yerleştirme (R19.4 süresi) ve ikmal (R10.7 süresi) aynı forkliftleri bekler; öncelik seçilir | 🟡 ⌨ | Sonuç |
| R24.4 | İkmal zamanı | Göz yetmeyince ya da vardiya başında günün ihtiyacı kadar | 🟡 ⌨ | Sonuç |
| R24.5 | Toplama turu | Dalga başına gerçek rota (R7, R10) ÷ verimlilik; ürün yoksa tur bekler, toplamacı sıradaki tura geçer; hiçbir yerde kalmayan ürün eksik toplanır ve sayılır | 🟡 | Sonuç |
| R24.6 | Tur sırası | Çıkışı yakın olan önce; ya da kısa tur, ya da önce gelen | 🟡 ⌨ | Sonuç |
| R24.7 | Paketleme | İsteğe bağlı; sipariş başı 45 sn | 🟡 ⚙ | Sonuç |
| R24.8 | Yükleme ve vardiya sonu | Dalganın son siparişi hazır olunca, en geç çıkışta bitecek biçimde; vardiya bitince başlamamış tur kalır, sipariş "bitmeyen" sayılır | 🟡 | Sonuç |
| R24.9 | Darboğaz | Her kaynağa +1 eklenip gün yeniden çalıştırılır: önce bitmeyen sipariş, sonra gecikme, sonra akış süresi | 🟡 | Sonuç |
| R24.10 | Akış süresi | Gelişten yükleme bitişine; siparişin en son biten turu üzerinden parçalanır; değer katan = alma + paketleme | 🟡 | Sonuç |
| R24.11 | Ayrıştırma | İsteğe bağlı; istasyon × adet/saat (örnek 220). Elle duvar ya da sorter aynı kutuya hızıyla girer; sorterın iç davranışı Sorter Studio'nundur | 🟡 ⚙ | Sonuç |
| R24.12 | İade | Vardiyaya eşit yayılır; görevli yoksa boşta kalan toplamacı işler (3 dk). Satılabilir pay (%80) gözden aynı gün toplanabilir; tur iadeyi beklemez | 🟡 ⚙ | Sonuç |
| R24.13 | Sayım | En çok istenen SKU'dan başlar, göz başı 2 dk; sayılan gözden o sırada ürün alınmaz; boşta kalınca ya da vardiya başında | 🟡 ⚙ | Sonuç |
| R24.14 | Sıkışma | İstenirse R14 bekleme payı günün turları ve toplamacı sayısıyla hesaplanıp tur süresine eklenir | 🟡 ⌨ | Sonuç |
| R24.15 | Hacim çarpanı | Siparişler kopyalanarak k katına çıkar; stok, araç, iade ve sayım değişmez, bu yüzden yüksek katta ürün eksiği de görünür | 🟡 ⌨ | Sonuç |
| R24.16 | Fazla mesai | Toplanan siparişin ayrıştırma, paketleme ve yüklemesi vardiya bitince sürer; bu süre fazla mesai olarak ayrı yazılır. Doluluk yalnız vardiya içi çalışmadan hesaplanır (kullanıcı kararı, 23 Aralık 2026) | ✅ | Sonuç |

**Dönem denemesi:** bütün günler (en çok 60) aynı kaynaklarla çalışır; her gün aynı stok ve araç listesiyle başlar. **Denemeler:** sonuç ayarlarıyla saklanır, yan yana karşılaştırılır.

**Dışarıda kalanlar:** çapraz sevkiyat, katma değerli işler (etiketleme, set yapma), mola saatlerinin kendisi (yalnız verimlilik payı), makine arızası, sorterın iç akışı. Stokta adresi olmayan SKU aynı gün gelse de toplanmaz; sayısı yazılır.

## R23 — Operasyon konsepti karşılaştırması (Konsept Karşılaştırma ekranı)

Talep profilinden çalışır, plan gerektirmez. Kod: `src/core/concepts.js`, anlatım: [16-konsept-karsilastirma.md](16-konsept-karsilastirma.md). Bütün değerler örnektir.

| Kod | Kural | Davranış | Durum | Etki |
|---|---|---|---|---|
| R23.1 | Talep profili | SKU sıklığı sıra^-eğim (varsayılan 0,95 ≈ 80/20); A = en sık SKU'ların %20'si; mağaza ve e-ticaret kanalı | 🟡 | Sonuç |
| R23.2 | Yöntem ataması | Her kanal × sınıf: arabayla sipariş, dalga + elle ayrıştırma, dalga + sorter, kutu AS/RS + ürün insana | 🟡 | Sonuç |
| R23.3 | Dalga durağı | Dalgada geçen farklı SKU sayısı Σ 1 − (1 − p)^W | 🟡 | Sonuç |
| R23.4 | Yürüme | S-şekli beklenen mesafesi; toplama motoruyla karşılaştırıldı (birim testi, ±%25) | 🟡 | Sonuç |
| R23.5 | İstasyon | Bir kutu gelişi, istasyon penceresindeki aynı SKU'lu satırların hepsini karşılar | 🟡 | Sonuç |
| R23.6 | Gün simülasyonu | 15 dk adımlı akış simülasyonu; 40 rastgele gün, makine arızası; günlerin en az %95'inde satırların %98'i kesime yetişmeli | 🟡 | Sonuç |
| R23.7 | Boyutlandırma | Makine tepe gününe, işçilik ortalama güne göre; tepe günlerinde geçici kadro | 🟡 | Sonuç |
| R23.8 | Birleştirme | A ve B/C ayrı sistemdeyse karışık e-ticaret siparişine ek ayrıştırma işi | 🟡 | Sonuç |
| R23.9 | Değerleme | Taban klasik toplama; NPV %12 iskonto (döviz), 10 yıl, tasarruf yılda %5 büyür; vergi yok | 🟡 | Sonuç |
| R23.10 | Tam koli | Dalgada koli dolusu istenen adet koli olarak alınır | 🟡 | Sonuç |
| R23.11 | İş sırası | Dengeli paylaşım (bekleyen iş ÷ kesime kalan süre) ya da önce e-ticaret; 'best' ikisini dener | 🟡 | Sonuç |
| R23.12 | Talebi siparişten çıkarma | Yüklü setten sayılır: SKU, gün başına satır ve sipariş, satır başına adet, tepe katsayısı (en yoğun gün ÷ ortalama; en az 5 gün); ABC eğimi en sık %20'nin payını verecek biçimde bulunur; kanalı yazmayan sipariş seçilen kanala yazılır | 🟡 ⌨ | Sonuç |
| R23.13 | Sorter boyutu | Bir partide en çok 40 mağaza, her birine bir şut; e-ticaret de sorterdaysa 50 sipariş grubu şutu eklenir. Hat boyu, konveyör ve alan şut sayısından; fiyat ve hız Sorter Studio ile ortak dosyadan (`src/ortak/sorter-varsayim.js`). Ön elemedir | 🟡 | Sonuç |

## R12 — Toplama tipleri

Toplama Simülasyonu → Süre ve maliyet parametreleri → **Toplama tipleri** tablosunda tanımlanır. Boş hücre genel değeri kullanır.

| # | Alan | Anlamı | Durum | Etki |
|---|---|---|---|---|
| R12.1 | Ad, ekipman profili, hız | Profil hızı; hız girilirse o tip için profilin yerine geçer | 🟡 ⌨ | Sonuç |
| R12.2 | Süreler | Tur / durak / satır / adet / kat süresi (sn) — tipe özel | 🟡 ⌨ | Sonuç |
| R12.3 | Parti | Bu tipte bir turda toplanan sipariş sayısı | 🟡 ⌨ | Sonuç |
| R12.4 | Kapsam | Raf tipi · kat sırası aralığı (1 = zemin) · koridorlar ("A01..A04, B*") | 🟡 ⌨ | Sonuç |
| R12.5 | Toplamacı | Tipe ayrılmış kişi sayısı (isteğe bağlı) → tip bazında yük | 🟡 ⌨ | Sonuç |
| R12.6 | Örnek tipler | Palet zemin (transpalet) · palet üst katlar (forklift) · minirack adet (yaya, parti 4) — değerler geçici | 🟡 | Sonuç |

**Birlikte karar verilecekler:** tiplerin gerçek listesi ve kapsamı, tip başına süreler (zaman etüdü ile), aynı SKU'nun hem palet hem minirackte durduğu durumda hangi tipten toplanacağı (şu an: listede önce gelen).

## R11 — Veri girişi ve içe aktarma
| Kod | Kural | Şu anki davranış | Durum | Etki |
|---|---|---|---|---|
| R11.1 | Dosya türleri | CSV/TXT ve .xlsx (yerleşik okuyucu); .xls desteklenmez | 🟡 | Kod/görünüm |
| R11.2 | Sütun eşleştirme | Başlıktan otomatik tahmin + elle seçim; zorunlu alan eşleşmeden devam edilmez | ✅ | Kod/görünüm |
| R11.3 | Tarih biçimleri | YYYY-AA-GG, GG.AA.YYYY, GG/AA/YYYY, Excel seri günü | 🟡 | Kod/görünüm |
| R11.4 | Elle veri girişi | Veri atölyesi: SKU ana verisi, sipariş satırları; Excel'den yapıştırma | ✅ (istek) | Kod/görünüm |
| R11.5 | SKU ana verisi kullanımı | Birim ölçü ve ağırlık: araç kapasitesi (R7.23–24), sevkiyat palet sayısı (R20.2), 3B koli ve araba doluluğu (R22.5–6). Slotting SKU ölçüsünü kullanmaz; taşıyıcının ağırlık ve yüksekliğine bakar (R6.4) | 🟡 (slotting'de kullanımı birlikte değerlendirilecek) | Sonuç |

## R9 — Sürüm, onay, yetki, veri
| Kod | Kural | Şu anki davranış | Durum | Etki |
|---|---|---|---|---|
| R9.1 | Onay koşulu | Fiziksel hata yoksa onaylanır; stok hataları engellemez | 🟡 | Doğrulama |
| R9.2 | Senaryo planı onayı | Hatasızsa onaylanabilir | ✅ | Kod/görünüm |
| R9.3 | Onay yetkisi | Herkes | ⬜ (prompt §19.6) | Kod/görünüm |
| R9.4 | Onaylı planı değiştirme | Yalnız taslak kopyayla | ✅ (prompt §10.8–9) | Kod/görünüm |
| R9.5 | Şifreleme / kullanıcı | Yok | ⬜ (prompt §19.7) | Kod/görünüm |
| R9.6 | Python motoru entegrasyonu | JSON → SQLite dönüştürücü var; canlı entegrasyon yok | ⬜ (prompt §19.8) | Kod/görünüm |

---

### Belge–kod eşitleme kaydı

| Tarih | Ne düzeltildi |
|---|---|
| 2026-12-07 | Eskimiş satırlar kaldırıldı: R7.5 (gelişmiş rota yöntemleri → R7.17–R7.20 olarak kodlanmıştı), R7.11 (araç kapasitesi → R7.23), yinelenen R6.13 (takas kodlanmıştı). |
| 2026-12-07 | Durumu güncellenenler: R5.4 dönem filtresi kodlanmış (⬜ → 🟡); R11.5 SKU ölçüleri kullanılıyor (⬜ → 🟡); R14.3 ve R1.9 çalışan varsayılan olduğu için ⬜ → 🟡. |
| 2026-12-07 | Kodda olup belgede olmayan iki kural eklendi: R6.17 (pasif/erişilemeyen adres), R7.29 (bulunamayan satır). |
| 2026-12-07 | `picking.js` ve `slotting.js` başlık yorumlarındaki eski numaralar belge numaralarına çevrildi. |
| 2026-12-07 | Hata düzeltildi: karar raporu rota yöntemini hep "en yakın sonraki lokasyon" yazıyordu; artık karşılaştırmada kullanılan yöntemi yazar. |
| 2026-12-07 | Kural değerleri parametreye taşındı: 96 parametre, *Parametreler* ekranı, dışa/içe aktarım. Sabit yazılmış değerler (2-opt sınırı, benzer sipariş penceresi, takas ve birliktelik sınırları, ikmal/sıkışma/vardiya eşikleri, kalibrasyon ve güven eşikleri, doğrulama toleransları, varsayılan koli, etiket ve koli sınırı) varsayılan nesnelerine alındı. |
| 2026-12-09 | R10.12 (duyarlılık) eklendi. İlk yazılışta R10.11 numarası verilmişti; o numara açık bir kurala (Yorgunluk) aitti, düzeltildi. |
| 2026-12-09 | Sipariş, stok, SKU ve adres CSV başlıkları Türkçe büyük harf, boşluk ve BOM ile de tanınır (`util.headerKey`); "SİPARİŞ_NO" ve "Ürün" başlıkları önceden reddediliyordu. |
| 2026-12-09 | R16.6 eklendi: kalibrasyon, durak ve satır süresini ayrı bulamadığında uyarır. Tarayıcı testindeki ara sıra düşen kalibrasyon kontrolü buna bağlıydı; artık ayrıştırılabilen değeri (durak + satır toplamı) denetliyor. |
| 2026-12-07 | Tutarsızlık düzeltildi: iskonto oranı belgede ve ekranda %30, çekirdekte 0,25'ti; çekirdek %30'a eşitlendi. |
| 2026-12-07 | Her kurala **Etki** sütunu eklendi. `tests/unit.test.js` belgeyi denetler: yinelenen kod, durumsuz ya da etkisiz satır, kodda geçip belgede olmayan kural testi kırar. |
| 2026-12-17 | Hata düzeltildi (R7.1): ara koridorla ana koridor gibi yan yana iki koridor ağda tek noktadan bağlanıyordu; rota koridorun ucuna kadar dolanıyordu. Örnek depoda toplam yürüme 106.909 m → 60.349 m, sipariş başı süre 6,5 → 4,8 dk, yıllık maliyet 201.637 → 148.652 TL oldu; uç uca koridorlar arasındaki 0,5 m'ye kadar boşluk yürünür, başlangıç bağlantısı raf içinden geçmez, yolu olmayan satır bulunamayan sayılır; adresleme önerisi artık sevkiyata yakın koridorları seçer. |
| 2026-12-17 | R6.19 eklendi: takas iş emri basıldığı sırayla uygulanamıyordu (hedef adres doluydu). "Toplama başı kazanç" sütunu takas yönteminde sıklıkla çarpılmış değeri yazıyordu; artık yalnız metredir, sıralama yine sıklık × kazançtır. |
| 2026-12-17 | R20.1 değişmedi; sevkiyat ekranı birden çok günün siparişi seçiliyse bunların tek güne dağıtıldığını, hangi günleri ve kaç siparişi kapsadığını yazar. |
| 2026-12-21 | R20.1 değişti (eşit dağıtım → eşit geliş), R20.6 (dalga kapasitesi ve devretme) ve R20.7 (katı yaş sınırı k) eklendi. Sevkiyat sonucu artık kapasiteye bağlı: örnek depoda 20 günün 500 siparişi tek güne yığılınca 14, 16 ve 18 dalgaları 80 palette dolar, 135 sipariş gün sonunda devreder (önceden her dalga 125 palet götürüyor ve yükleme kapılarının iki dalgayı aynı anda yüklediği görünmüyordu). Tek günlük veride kapasite yetiyorsa sonuç eskisiyle aynıdır. |
| 2026-12-22 | R23 eklendi (konsept karşılaştırması). Hata düzeltildi (R7.9): sipariş seti sınırı (5.000) aşınca kalan siparişler sessizce atlanıyor, günlük iş yükü ve maliyet düşük çıkıyordu. |
| 2026-12-22 | R20.8 eklendi: sevkiyat gün gün hesaplanır. Önceden seçili dönemin bütün siparişleri tek güne yığılıyordu; palet, gecikme ve alan zirvesi gerçek günden yüksek çıkıyordu. |
| 2026-12-22 | R23 ekranı eklendi (Konsept Karşılaştırma) ve R23.12: talep yüklü sipariş setinden çıkar. Sipariş dosyasına isteğe bağlı kanal sütunu geldi. |
| 2026-12-22 | R24.11–R24.14 eklendi: ayrıştırma, iade, sayım ve sıkışma da aynı güne girer; dönem denemesi ve yan yana deneme. |
| 2026-12-22 | R24 eklendi: mal kabul, ikmal, toplama, paketleme ve yükleme aynı saatte (Günlük Akış ekranı). |
| 2026-12-29 | R7.32 Esnek S eklendi: kullanıcının saha gözlemi (koridor atlama, tersten girme, dönme). |
| 2026-12-29 | R7.33 eklendi, hata düzeltildi: bitiş noktası koridor ağından kopuksa toplam mesafe S-şekli, esnek S, en büyük boşluk ve "en iyisini seç"te 0 m, ötekilerde dönüş yolu eksik çıkıyordu. |
| 2026-12-24 | R23.13 eklendi: sorter hattı sabit 250 m ve 170 şut yerine şut sayısından; aynı depoda Sorter Studio ile yatırım farkı 2,4 kattan %5'in altına indi. |

### Bir kuralı değiştirmek için
1. Bu tabloda kuralı ve yeni davranışı belirleyin.
2. Kodda ilgili dosyanın başındaki kural yorumunu ve fonksiyonu güncelleyin.
3. `tests/unit.test.js` içine kuralı doğrulayan bir test ekleyin.
4. Kuralın durumunu ✅ yapın, `docs/04` içindeki kararlar tablosuna tarihini yazın.
