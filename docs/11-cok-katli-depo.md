# 11 — Çok katlı depo (R21)

Her şey isteğe bağlıdır. Tek kat varsayılandır ve mevcut planlar değişmeden açılır (şema v6, otomatik geçiş).

## Kurulum

1. Depo Yerleşimi → **Katlar**: bina katı veya asma kat ekleyin. Her katın şu alanları var:
   - ad;
   - kat kodu (adres hanesi için);
   - adres kodu (kat başına kod modu için);
   - yükseklik;
   - asma kat sınırı (x, y, en, boy) — isteğe bağlı.
2. Araç çubuğundaki **kat seçiciyle** etkin katı seçin.
   - Yeni nesneler o kata eklenir.
   - Diğer katlar soluk görünür ve tıklanamaz. ◌ düğmesi soluk görünümü açıp kapatır.
3. **Kat geçişi** ekleyin. Özellik panelinde ayarlanır:
   - tür: asansör, rampa, VRC, konveyör/spiral veya merdiven;
   - bekleme süresi ve kat başı süre;
   - "toplayıcı yükle geçebilir mi";
   - bağlı katlar.
4. Plan → **Adres biçimi → Kat bilgisi**:
   - **Yok:** kodlar katlar arasında tekil olmalı, çakışma "aynı kod" hatası verir.
   - **Kat başına adres kodu:** örneğin 001 / 002.
   - **Ayrı kat hanesi:** örneğin 001-K1-A01-003-01.

## Hesap nasıl değişir

**Koridor ağı**
- Her katın ağı ayrıdır.
- Katlar yalnız toplayıcının geçebildiği kat geçişleriyle bağlanır.
- Geçişin süresi: bekleme + kat başı süre × kat farkı.

**Toplama**
- Raporlanan mesafe yalnız yatay metredir.
- Dikey süre ayrıca toplanır ve süre modelinde yürüme süresine eklenir.
- Kat değişim sayısı raporlanır.
- Tur animasyonu da dikey süreyi içerir. Birim test, animasyon süresinin modelle aynı olduğunu doğrular.

**Kat bazında bölge (konveyörlü depo)**
- Toplama tipine "Depo katı" ve "Başlangıç/bitiş = o kattaki konveyör/asansör noktası" verilir.
- O katın toplayıcısı katından çıkmaz; dikey süre sıfırdır, ürün geçişle iner.

**Denetimler**
- Çakışma kat bazındadır: üst üste katlar birbirine çakışmaz.
- Toplayıcının geçemediği kat uyarılır (FLOOR_UNREACHABLE).
- Asma kat sınırı dışındaki nesne uyarılır.

## Açık konular (konuşulacak)

- **R21.9 Ekipman bazında geçiş:** ör. forklift rampadan geçer ama asansöre giremez. Şu an tek bir "toplayıcı geçer mi" ayarı var.
- **R21.10 Asansör kuyruğu:** aynı anda çok toplayıcı asansörü beklediğinde bekleme birikir. Şu an sabit bekleme varsayılıyor.
- **Mal kabul ve sevkiyatın kat geçişi kullanması:** üst kata yerleştirme, asansör kapasitesi.
- **Katlar arası ikmal:** üst kattaki toplama gözünü alttaki yedekten besleme.

## Kendine sor

1. *Dikey süre neden mesafeye eklenmiyor?*
   Asansörde geçen süre yürüme hızına bağlı değildir. Mesafeye eklenseydi forklift ile yaya için yanlış sonuç çıkardı.
2. *Asma katta toplama yapan kişi zemine hiç inmeyecekse ne yaparım?*
   O kat için bir toplama tipi tanımlarsın: kat = asma kat, başlangıç/bitiş = konveyör noktası.
3. *Adres kodunda kat bilgisi seçmezsem ne olur?*
   İki katta aynı koridor kodu varsa adres kodları çakışır ve doğrulama hata verir. Ya koridor kodlarını ayır ya da bir kat modu seç.
