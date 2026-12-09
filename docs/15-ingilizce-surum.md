# 15. İngilizce sürüm — nasıl çalışır, neden böyle yapıldı

> Eğitim belgesi. Hedef: bu bölümü okuyan biri WDL'ye yeni bir ekran eklediğinde İngilizcesini de doğru ekleyebilsin,
> "çeviri nasıl yapılır?" sorusuna mülakatta somut cevap verebilsin. Tarih: 9 Aralık 2026 (anahtar tabanlı çeviriye geçiş aynı gün).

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

## 15.3 İçeride gerçekte ne oluyor? (anahtar tabanlı çeviri)

```
 kaynak kod                                   src/i18n/i18n-en.js (katalog)              src/i18n/i18n.js
 '<h1>' + __('Toplama Simülasyonu') + '</h1>'  { "Toplama Simülasyonu": "Picking Simulation",   __(): katalogdan bulur, {0} yerine
 __('{0} raf', [n])                    ──►      "{0} raf": "{0, plural, one {# rack}     ──►  değeri koyar, çoğulu seçer
                                                          other {# racks}}" }
 <span data-i18n>Ekranlar</span>  (statik HTML)                                          sayfa açılınca data-i18n'li öğeler
```

1. **Her arayüz metni bir çağrıdır.** Türkçe metnin kendisi anahtardır (gettext usulü): `__('Kaydet')`. Kod Türkçe
   okunmaya devam eder; `t('save.button')` gibi yapay anahtar yok. Değişken `{0}`, `{1}` ile girer: `__('{0} adres', [n])`.
2. **Nitelik değeri** (`title`, `placeholder`, `aria-label`) `__a()` ile girer; HTML için kaçışlanır.
3. **Aynı Türkçe, farklı İngilizce** gerekiyorsa bağlam: `__c('raf katı', 'Kat')` → katalogda `"raf katı|Kat": "Level"`.
4. **Çoğul ve seçim (ICU alt kümesi):** İngilizce karşılık `{0, plural, one {# error} other {# errors}}` yazılabilir;
   `#` sayının yeridir. Türkçede tekil/çoğul ayrımı olmadığı için Türkçe metne dokunulmaz. 95 iletide çoğul var.
5. **Vurgulu cümle tek iletidir.** `<b>` cümlenin ortasındaysa etiket yer tutucu olur:
   `__('{0}Artımlı{1} modda …', ['<b>', '</b>'])`. Parça parça çevrilen cümlede İngilizce söz dizimi kurulamaz.
6. **Statik HTML** (`index.html`, `src/3b/index.html`): `<span data-i18n>Ekranlar</span>`, nitelik için
   `data-i18n-attr="title aria-label"`. Sayfa açılınca `i18n.js` bunları çevirir.
7. **Tarih ve sayı:** İngilizce kipte `toLocaleString('tr-TR')` ve `Intl` `en-GB` biçimine yönlendirilir; `{0}` içindeki
   "6,5" gibi Türkçe ondalık virgül noktaya çevrilir.
8. **Dosya çıktısı:** rapor ve iş emri `__()` ile üretildiği için kendiliğinden İngilizcedir; CSV'de yalnız başlık ve
   sabit değer eşlemesi kaldı (`siparis_no` → `order_no`). 3B sahnedeki tuval yazıları da `__()` ile çizilir.
9. **İçe aktarım iki dili tanır:** `order_no`, `qty`, `pallet_id`, `location`, `weight_kg`… Türkçe ve İngilizce dosya aynı çalışır.

**Neden önceki yol (DOM çevirmeni) bırakıldı?** İlk sürümde metinler kaynakta Türkçe kalıyor, ekrana giren her metin
`MutationObserver` ile sözlükten çevriliyordu. Hızlı kuruldu ama: değişkenli metin için desen tahmini gerekiyordu,
"1 errors" gibi çoğul hatası çözülemiyordu, tek kelimelik parça girdisi kelimenin içini değiştirdi ("Sipariş rowsı"),
DOM dışındaki metin (tuval, indirilen dosya) ayrı yollar istedi ve hangi metnin çevrilmediği ancak ekranda görülünce
anlaşılıyordu. Anahtar tabanlı yolda her ileti kaynağın içinde işaretli; denetim kaynaktan yapılır (Aralık 2026).

## 15.4 Taşıma nasıl yapıldı? (2.315 ileti)

| Adım | Araç (ysfdurak.com `araclar/i18n/`) | Ne yapar |
|---|---|---|
| 1. Sarmala | `donustur.mjs <proje>` | JS'i ayrıştırır (acorn); `'a' + x + 'b'` zincirini ve şablon dizelerini tek `__('a{0}b', [x])` iletisine çevirir; HTML dizelerinde etiketleri bırakıp metni sarar; nesne anahtarı, karşılaştırma, `case`, `querySelector` argümanı gibi kod dizelerine dokunmaz |
| 2. Katalog | aynı araç | eski DOM sözlüğünün çevirmenini Node'da çalıştırıp her iletinin İngilizcesini üretir; çevrilemeyenleri `.i18n-eksik.json`'a yazar (WDL'de 93 + sonradan 30; elle çevrildi). Katalog hiçbir zaman küçülmez: küçülecekse yazmaz |
| 3. Birleştir | `birlestir.mjs <proje>` | `<b>` ile bölünmüş 55 cümleyi tek iletide birleştirir, İngilizcesini parçalardan kurar (sonra elle gözden geçirildi) |
| 4. Denetle | `tools/i18n/i18n_kontrol.py` (CI) | aşağıda |
| 5. Temizle | `i18n_kontrol.py --temizle` | koddan kalkan iletileri katalogdan siler |

Ayar `i18n.json`'da: hangi dosyalar taranır, katalog nerede, hangi metinlere dokunulmaz (`A01`, `Code`).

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
| Tek kelimelik parça girdisi (DOM çevirmeni) | "Sipariş satırı" → **"Sipariş rowsı"** | Anahtar tabanlı çeviri: bütün ileti tek anahtar |
| Sayıya ek: `n + ' hata'` | "1 errors" | `__('{0} hata', [n])` + ICU çoğul |
| Vurguyla bölünmüş cümle | `'… uyan <b>ilk</b> tipe aittir'` → "the first" yanlış yerde | Tek ileti, etiket yer tutucu: `{0}ilk{1}` |
| Etiket arasındaki tek kelime | `<th>Ad</th>` Türkçe kaldı (sezgisel denetim tek kelimeyi metin saymıyordu) | Etiketler arasındaki kısa metin artık metin sayılır; kısaltma (SKU) ve birim (kg) hariç |
| `'anahtar:Etiket'` dizisi | `'genislik_cm:Genişlik cm'` hiç çevrilmedi | Etiket ayrı öğe: `['genislik_cm', __('Genişlik cm')]` |
| Betik sayfa açılmadan yazdı, statik çeviri ikinci kez çalıştı | 3B'de "Waiting for the plan…" katalogda aranıp eksik sayıldı | Statik çeviri zaten çevrilmiş metne dokunmaz (`i18n.js`, test var) |
| Katalog yeniden üretilince boşaldı | elle çeviriler kayboldu (commit'lenmemişti) | Araç katalog küçülecekse yazmaz; elle çeviriler ayrı dosyada da tutulur |
| Kırpılan metin | çevrilen metin daha uzun, düğme taştı | CSS `text-overflow: ellipsis` |
| Kod içinde Türkçe veri | ara koridor kodu `A01-BAŞ` | İngilizce kipte yeni plan `-START/-END` üretir; çekirdek Node'da Türkçe kalır (test var) |
| Metni okuyan kod | Emanet'te `textContent.replace(" izinde / yok")` | Görünen metinden veri okunmaz |

## 15.6 Nasıl test ediliyor?

| Katman | Komut | Ne yakalar |
|---|---|---|
| Statik | `python3 tools/i18n/i18n_kontrol.py` (CI) | koddaki her `__()` iletisinin katalogda karşılığı; yer tutucu uyumu (`{0}` sayısı, süslü dengesi); İngilizcede Türkçe harf; `__()` dışında kalmış metin (tek kelimelik hücre dahil); `<b>` ile bölünmüş cümle; statik HTML'de `data-i18n` eksiği |
| Çalışma zamanı | ysfdurak.com `araclar/i18n/i18n.test.mjs` | çoğul, seçim, bağlam, nitelik kaçışı, ondalık virgül, statik çevirinin ikinci kez çalışmaması |
| Tarayıcı | `python3 tests/ui_smoke.py` → İngilizce bölümü (CI, kaynak ve tek dosya) | bütün ekranlar, düğmeler, iletişim kutuları, 3B çerçeve; `i18nEksik()` boş; ekranda Türkçe harf yok; rapor ve CSV dili; **hata yolları**: bozuk yedek dosyası, geçersiz yatırım kalemi, çakışan raf ve "1 error / 2 errors" çoğulu |
| Birim | `tests/unit.test.js` | İngilizce CSV başlıkları içe aktarılır; çekirdek dilden bağımsız |

**Burada bir test daha yapılmalı:** tarayıcı testi yalnız tetiklediği hata iletilerini görür. Yeni bir hata iletisi
eklerken onu tetikleyen bir adımı İngilizce bölüme ekleyin (statik denetim iletinin katalogda olduğunu zaten garanti eder;
tarayıcı adımı İngilizcenin ekranda doğru durduğunu gösterir).

## 15.7 Yeni ekran eklerken

1. Metni Türkçe yazın ve `__()` içine alın: `__('Plan kaydedildi.')`, değişkenle `__('{0} raf seçildi', [n])`.
   Nitelikte `__a()`. Cümle ortasında `<b>` gerekiyorsa `__('… {0}kalın{1} …', ['<b>', '</b>'])`.
2. `python3 tools/i18n/i18n_kontrol.py` eksikleri listeler; `--iskelet` boş şablon verir. İngilizcesini
   `src/i18n/i18n-en.js`'e ekleyin (terim sözlüğüne uyun; sayıyla birleşen ad varsa çoğul yazın).
3. `python3 tests/ui_smoke.py` İngilizce bölümünün yeşil olduğunu görün.

**Şöyle daha iyi olur:** katalog Türkçe kipte de yükleniyor (179 KB, gzip ile 60 KB). Çevrimdışı tek dosya için kabul
edilebilir; büyürse katalog yalnız `en` seçilince okunacak biçime alınabilir.

## 15.8 Mülakat: "Uygulamanıza ikinci dili nasıl eklediniz?"

> İki aşamada. Önce hızlı yol: ekrana giren metni sözlükten çeviren bir DOM çevirmeni. Bir gün içinde çalıştı ama
> sınırlarını gördüm: "1 errors" gibi çoğulu çözemiyor, değişkenli metinde desen tahmin ediyor, tek kelimelik girdi
> kelimenin içini bozuyordu ve eksik çeviri ancak ekranda görülünce anlaşılıyordu. Sonra anahtar tabanlı çeviriye geçtim:
> Türkçe metin anahtar, `__('{0} raf', [n])`, İngilizcede ICU çoğul. 2.300 iletiyi elle değil, JavaScript'i ayrıştıran bir
> dönüştürücüyle taşıdım; eski sözlüğü Node'da çalıştırıp kataloğu ürettim. Kalitenin üç bekçisi var: CI'da kaynaktan
> çalışan statik denetim, çalışma zamanı birim testleri ve İngilizce kipte ekranları ve hata yollarını gezen tarayıcı testi.
> Ders: çeviri "metin değiştirme" değil; çoğul, söz dizimi, sayı biçimi, dosya çıktısı ve metni okuyan kod gibi yan etkileri var.
