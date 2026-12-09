# WDL (Warehouse Decision Lab): kurumda kurulum

WDL tarayıcıda çalışan bir uygulamadır: sunucu programı, veritabanı, Docker ya da internet bağlantısı gerekmez.
Veriler her kullanıcının kendi tarayıcısında (IndexedDB) kalır; uygulama dışarıya hiçbir şey göndermez
(sayfanın güvenlik kuralı ağ isteğini yasaklar: `connect-src 'none'`).

> **Kısaca:** [Sürümler](https://github.com/ysfdurak/warehouse-decision-lab/releases) sayfasından
> `warehouse-decision-lab-<sürüm>-web.zip` dosyasını indirin, özetini doğrulayın, açın. İki yol var:
> dosyaya çift tıklamak (kişisel kullanım) ya da kurum ağındaki bir web sunucusuna kopyalamak (ekip kullanımı).

## 1. Paketi indirip doğrulayın

```powershell
# Windows (PowerShell): özeti SHA256SUMS.txt'deki satırla karşılaştırın
Get-FileHash .\warehouse-decision-lab-<sürüm>-web.zip -Algorithm SHA256
```
```bash
# Linux / macOS
sha256sum -c SHA256SUMS.txt --ignore-missing
```

## 2. Kurulum yolu

| Yol | Adım | Ne zaman |
|---|---|---|
| **Çift tıklama** | Zip'i açın, `wdl.html` dosyasına çift tıklayın (Chrome ya da Edge). `3b` klasörü `wdl.html` ile aynı yerde kalmalı. | Tek kişi, deneme, internetsiz bilgisayar |
| **Ağ klasörü** | Açılan klasörü bir paylaşımlı klasöre kopyalayın; herkes `wdl.html`'i oradan açar. Her kullanıcının verisi kendi tarayıcısında ayrı tutulur. | Küçük ekip, web sunucusu yok |
| **IIS** (Windows Server) | Klasörü `C:\inetpub\wwwroot\wdl` altına kopyalayın. Pakette gelen `web.config` güvenlik başlıklarını ekler. | Kurum içi adresle açmak |
| **nginx / Apache** | Klasörü sunucu köküne kopyalayın; `nginx-ornek.conf` içindeki `server` bloğunu kendi alan adınızla uyarlayın. | Aynı |

Web sunucusundan açıldığında bile veri sunucuya yazılmaz; sunucu yalnız dosyaları verir.

## 3. BT için: veri nerede, dışarıya ne gider?

| Soru | Cevap |
|---|---|
| Veri nerede tutulur? | Kullanıcının tarayıcısında (IndexedDB). Planlar, stok setleri, siparişler, senaryolar ve parametreler. Tarayıcı verisi silinirse gider: düzenli **tam yedek** (Genel Bakış → tam yedek, `.json`) alınmalı. |
| Sunucuya veri yazılır mı? | Hayır. |
| Dışarıya ne gider? | Hiçbir şey. Ölçüm, sayaç, yazı tipi ya da kütüphane indirme yok; 3B kütüphanesi ve modeller pakettedir. Pakette `DIS-BAGLANTILAR.md` dış adres listesidir (boş olmalı). |
| Güncelleme nasıl gelir? | Kendiliğinden gelmez. Yeni sürüm indirilip klasörün üzerine kopyalanır; tarayıcıdaki veriler korunur (şema geçişi otomatik). |
| Kullanıcı hesabı? | Yok. Erişimi dosya ya da web sunucusu izinleriyle sınırlayın. |
| Yapay zekâ / MCP? | Uygulamada yok. İsteyen için ayrı, salt okunur bir MCP sunucusu var (`tools/mcp`, kaynak paketinde); varsayılan olarak çalışmaz, kullanıcı kendi bilgisayarında açıkça başlatır. |

## 4. Ekip olarak aynı değerlerle çalışmak

Hız, süre, eşik gibi bütün kural değerleri **Parametreler** ekranından girilir. Bir kişi kurumun değerlerini girip
**Dışa aktar (.json)** ile dosyayı paylaşır; diğerleri **İçe aktar** ile yükler. Plan ve stok için tam yedek dosyası
aynı şekilde paylaşılabilir.

**Dil:** Arayüz Türkçe ve İngilizcedir. Üst çubuktaki **English** düğmesi ya da `wdl.html?lang=en`. Ortak sunucudan
verilen bağlantıya `?lang=en` eklenirse açan herkes İngilizce görür; seçim her tarayıcıda ayrı hatırlanır.

## 5. Kullanıyorsanız haber verin (isteğe bağlı)

Kurumunuzda kullanıyorsanız bir e-postayla haber vermeniz bizi sevindirir ve güvenlik güncellemelerinden haberdar
olmanızı sağlar: [Kullanıyoruz (e-posta)](mailto:iletisim@ysfdurak.com?subject=WDL%20kurumda%20kullan%C4%B1l%C4%B1yor).
Uygulama kendiliğinden hiçbir bildirim göndermez.

## 6. Lisans

PolyForm Shield 1.0.0: kişisel, okul ve kurum içi kullanım ücretsizdir ve izin gerektirmez; satış ve rakip ürün yazılı
izne bağlıdır. Ayrıntı: `LICENSE.md`. Üçüncü taraf parçalar (three.js, 3B modeller): `UCUNCU-TARAF.md`.

## Sorun giderme

| Belirti | Neden ve çözüm |
|---|---|
| 3B Görünüm "3B dosyaları bulunamadı" diyor | `3b` klasörü `wdl.html`'in yanında değil. Klasörü birlikte kopyalayın. |
| Veriler başka bilgisayarda görünmüyor | Veri tarayıcıya özeldir. Tam yedeği dışa aktarıp diğer bilgisayarda içe aktarın. |
| Eski sürüm görünüyor | Tarayıcı önbelleği: sayfayı Ctrl+F5 ile yenileyin. |
| Sayfa açılıyor ama boş | Çok eski tarayıcı. Güncel Chrome ya da Edge kullanın. |

---

## English summary

WDL runs entirely in the browser: no server program, database, Docker or internet connection. Download
`warehouse-decision-lab-<version>-web.zip` from [Releases](https://github.com/ysfdurak/warehouse-decision-lab/releases),
verify it with `SHA256SUMS.txt`, unzip, and either double-click `wdl.html` (keep the `3b` folder next to it) or copy the
folder to a network share or any web server (IIS: bundled `web.config`; nginx: `nginx-ornek.conf`). Data stays in each
user's browser (IndexedDB) and nothing is sent out; take regular full backups. The interface is available in English:
press **English** in the top bar or open `wdl.html?lang=en` (a shared link with `?lang=en` opens in English for everyone). Teams share rule values with a parameter-set
file (Parameters → Export / Import). Licence: PolyForm Shield 1.0.0 (free for personal, school and internal use).
If you use it, a short [e-mail](mailto:iletisim@ysfdurak.com) is appreciated.
