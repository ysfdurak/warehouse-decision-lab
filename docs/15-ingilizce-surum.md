# 15. İngilizce sürüm — nasıl çalışır, neden böyle yapıldı

> Eğitim belgesi. Hedef: bu bölümü okuyan biri WDL'ye yeni bir ekran eklediğinde İngilizcesini de doğru ekleyebilsin,
> "çeviri nasıl yapılır?" sorusuna mülakatta somut cevap verebilsin. Tarih: 9 Aralık 2026.

## 15.1 Karar: neden İngilizce?

Depo yerleşimi, adresleme ve toplama simülasyonu evrensel bir konu: Türk mevzuatına ya da Türkçe içeriğe bağlı değil.
Yabancı işveren ya da açık kaynak kitlesi de görebilir. Bu yüzden İngilizce sürüm uygun bulundu (kullanıcı kararı, 9 Aralık 2026).
Kesit gibi yalnız Türkçe konuşanlara hitap eden projelerde aynı karar "gerek yok" çıkmıştı; karar projeye göre verilir.

**Ne İngilizce?** Ekrandaki her metin, 3B sahnedeki yazılar, indirilen karar raporu, iş emri, toplama listesi, etiketler,
CSV başlıkları. **Ne Türkçe kalır?** Kodun kendisi, yorumlar, `docs/` belgeleri, MCP sunucusunun cevapları ve kullanıcının
yazdığı veri (plan adı, SKU adı). Örnek veri kayıtta Türkçe adlarla durur, ekranda İngilizce görünür.

## 15.2 Kullanım

- Üst çubukta **English** düğmesi; İngilizcedeyken **Türkçe**. Seçim bu tarayıcıda hatırlanır.
- Adresle: `wdl.html?lang=en` (ya da `index.html?lang=en`). `?lang=tr` Türkçeye döndürür.
- 3B görünüm çerçevesi dili ana sayfadan alır (`3b/index.html?lang=en`).

![İngilizce kipte Depo Yerleşimi: araç çubuğu, plan, özellikler paneli](img/en-yerlesim.png)

![İngilizce kipte toplama sonucu: kaynak ihtiyacı, duyarlılık, tur listesi](img/en-toplama-duyarlilik.png)

## 15.3 İçeride gerçekte ne oluyor?

```
 kaynak kod (Türkçe metin)          src/i18n/ceviri-en.js            src/i18n/ceviri.js
 '<h1>Toplama Simülasyonu</h1>' ──► { "Toplama Simülasyonu":      ──► MutationObserver: DOM'a giren her metin
                                      "Picking Simulation", … }        düğümü ve title/placeholder/aria-label T()'den geçer
```

1. **Metinler kaynakta Türkçe kalır.** Kodu `t('picking.title')` gibi anahtarlara çevirmek 10 bin satırlık kodda
   binlerce değişiklik demekti ve Türkçe okunurluğu bozardı. Bunun yerine portföyün ortak çevirmeni kullanıldı
   (`ysfdurak.com/araclar/ceviri`; Arıza Defteri, Diyalog, Emanet, Nabız, Zimmet de bunu kullanır).
2. **`ceviri.js`** dil `en` ise sayfadaki her metni sözlükten çevirir: ilk yüklemede bütün sayfa, sonra
   `MutationObserver` ile eklenen her düğüm. `alert/confirm`, tarih ve sayı biçimi (`tr-TR` → `en-GB`) de çevrilir.
3. **Sözlük türleri** (`src/i18n/ceviri-en.js`):

   | Tür | Örnek | Ne zaman |
   |---|---|---|
   | Tam eşleşme | `"Kaydet": "Save"` | sabit metin |
   | Desen | `"{0} hata": "{0} errors"` | metnin içine değişken giriyorsa; `{0}` yerine gelen parça da çevrilir |
   | Çevrilmeyecek | `"@dokunma": ["^[A-Z]{1,3}\\d{1,4}…"]` | koridor kodu (A01), ölçü (80 × 50 m), kimlik |

4. **DOM'da olmayan metin** çevirmenin gözünden kaçar, bu yüzden elle `T()` çağrılır:
   - 3B sahnedeki tabela ve balon yazıları tuvale (canvas) çizilir: `src/3b/sahne.js` içinde `cev()` (orada `T` THREE'nin adıdır).
   - İndirilen HTML (karar raporu, iş emri…) ve CSV metin olarak üretilir: `ui.downloadText` İngilizce kipte HTML'i
     `DOMParser` ile açıp çevirir, CSV'de başlıkları İngilizce anahtara (`siparis_no` → `order_no`) çevirir.
   - Kutuya önerilen senaryo adı (kutu içeriği kullanıcı verisidir, çevirmen dokunmaz): `onerilenAd()`.
5. **İçe aktarım iki dili tanır:** `order_no`, `qty`, `pallet_id`, `location`, `weight_kg`… Türkçe ve İngilizce dosya aynı çalışır.

## 15.4 Sözlük nasıl üretildi? (2.307 metin)

1. **Envanter:** `tools/ceviri/ceviri_kontrol.py --iskelet` kaynaktaki her arayüz metnini çıkarır.
2. **Çeviri:** dosya dosya, ortak bir terim sözlüğüyle (aşağıda) yapıldı.
3. **Birleştirme:** `'Son çalıştırma: ' + x` gibi değişkene bitişik parçalar otomatik desene çevrildi
   (`"Son çalıştırma: {0}": "Last run: {0}"`).
4. **Çalışma zamanı denemesi:** İngilizce kipte bütün ekranlar, düğmeler, iletişim kutuları ve indirilen dosyalar gezildi;
   ekranda Türkçe harf ya da sözlükte karşılığı olmayan metin kalmayana kadar desen eklendi. Bu deneme kalıcı test oldu (15.6).

### Terim sözlüğü (aynı şey her ekranda aynı adla)

| Türkçe | İngilizce | Not |
|---|---|---|
| raf / raf sırası | rack / rack row | |
| raf katı | level | bina katı **floor**; "Kat" tek başına bağlama göre değişir, tabloda "Raf katı" yazılır |
| göz | bay | |
| koridor / ara koridor | aisle / cross aisle | |
| adres | location | adres kodunun başı "site code" |
| sıra (adreste) | position | |
| toplama / toplayıcı | picking / picker | |
| tur / durak / satır | tour / stop / line | |
| adresleme simülasyonu | slotting simulation | |
| mal kabul / sevkiyat | receiving / shipping | |
| koli / taşıyıcı | carton / carrier | |
| desi | dimensional weight (desi) | Türk kargo birimi; 3B ekranda "desi" kalır |

## 15.5 Bulunan tuzaklar ("bu yapı uygun değil, şöyle uygulanır")

| Tuzak | Belirti | Doğrusu |
|---|---|---|
| Tek kelimelik parça girdisi (`@parca:satır`) | "Sipariş satırı" → **"Sipariş rowsı"** | Parça girdisi kullanılmaz; değişkene bitişik parça desene çevrilir |
| Parça girdisi daha iyi yolları kapatır | Paragrafın yarısı İngilizce, yarısı Türkçe | Desen + cümlelere bölme; `@parca` hiç yok |
| Kırpılan metin | "Süre parametreleri … yön …" sözlükte yok | Önce çevir, sonra kırp; ya da CSS `text-overflow: ellipsis` |
| Liste sonuna boşluksuz " …" | Liste bütünüyle çevrilmedi | Ayırıcıyla: `' · …'` |
| Türkçe ek | "Simülasyonu'ne git" (Türkçede de yanlış) | Eksiz biçim: "→ Toplama Simülasyonu" |
| Kod içinde Türkçe veri | ara koridor kodu `A01-BAŞ` | İngilizce kipte yeni plan `-START/-END` üretir; çekirdek Node'da Türkçe kalır (test var) |
| Metni okuyan kod | Emanet'te `textContent.replace(" izinde / yok")` İngilizcede çalışmaz | Görünen metinden veri okunmaz; okunuyorsa iki dil de tanınır |
| Kalın yazıdan sonra fiil | " . Differences…" (noktadan önce boşluk) | Türkçe fiil sonda, İngilizce başta: çeviri "— differences …" biçiminde kurulur |
| Ortak denetim aracı HTML etiketinin içini görmüyordu | `placeholder`, `title` Türkçe kaldı (Emanet'te 10 metin) | Araç düzeltildi (ysfdurak.com araclar/ceviri), bütün portföyde yeniden çalıştırıldı |

## 15.6 Nasıl test ediliyor?

| Katman | Komut | Ne yakalar |
|---|---|---|
| Statik | `python3 tools/ceviri/ceviri_kontrol.py` (CI) | kaynakta İngilizcesi olmayan metin |
| Tarayıcı | `python3 tests/ui_smoke.py` → "İngilizce sürüm" bölümü (CI, kaynak ve tek dosya) | ekranda Türkçe harf, sözlükte karşılığı olmayan metin, rapor ve CSV'nin dili, 3B çerçeve, dil düğmesi |
| Birim | `tests/unit.test.js` | İngilizce CSV başlıkları içe aktarılır; çekirdek dilden bağımsız |

Statik denetim tek başına yetmez: `'Göz ' + n + ' olmalı.'` gibi birleştirilen metni yalnız tarayıcı testi görür.
Tarayıcı testi de yalnız gezdiği durumları görür. **Burada bir test daha yapılmalı:** hata iletilerinin çoğu (bozuk dosya,
çakışan kod) bu gezintide çıkmıyor. Yeni bir hata iletisi eklerken onu tetikleyen bir adımı İngilizce bölüme ekleyin.

## 15.7 Yeni ekran eklerken

1. Metni Türkçe yazın. Değişken gerekiyorsa şablon dizesi kullanın: `` `${n} adres` `` (desen anahtarı kendiliğinden `{0} adres` olur).
2. `python3 tools/ceviri/ceviri_kontrol.py` → eksik metinleri `src/i18n/ceviri-en.js`'e ekleyin (terim sözlüğüne uyun).
3. Tuvale çizilen ya da dosyaya yazılan metin varsa `T()` / `cev()` çağrısını unutmayın.
4. `python3 tests/ui_smoke.py` İngilizce bölümünün yeşil olduğunu görün.

**Şöyle daha iyi olur:** sözlük şu an Türkçe kipte de yükleniyor (tek dosya 229 KB büyüdü, gzip ile 75 KB).
Çevrimdışı tek dosya için kabul edilebilir; dosya büyürse sözlük yalnız `en` seçilince okunacak biçime alınabilir.

## 15.8 Mülakat: "Uygulamanıza ikinci dili nasıl eklediniz?"

> 10 bin satırlık, metinleri koda gömülü bir uygulamaydı. Her metni anahtara çevirmek yerine ortak bir çalışma zamanı
> çevirmeni kullandım: kaynak Türkçe kalıyor, ekrana giren her metin sözlükten çevriliyor. Değişken içeren metinler için
> desenler var. Kalitenin iki bekçisi var: CI'da kaynaktaki her metnin karşılığını arayan statik denetim ve İngilizce kipte
> bütün ekranları gezip Türkçe harf arayan tarayıcı testi. Statik denetim kendi aracımızdaki bir açığı da gösterdi: HTML
> etiketinin içindeki ipuçlarını görmüyordu. Aracı düzelttim, portföyde yeniden çalıştırdım, başka bir projede 17 gizli
> eksik çıktı. Ders: çeviri "metin değiştirme" değil; kırpma, ek, sayı biçimi, dosya çıktısı ve metni okuyan kod gibi yan etkileri var.
