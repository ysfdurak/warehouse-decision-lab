# 13 — Parametreler

![Parametreler ekranı](img/parametreler.png)

## 1. İlke

**Kural = davranış (kodda), değer = parametre (kullanıcıda).** Hız, süre, eşik, oran gibi hiçbir sayı bir depoya özgü kabul edilmez. Koddaki sayılar yalnız *örnek varsayılan*dır. Uygulamayı kullanan herkes kendi değerini girer, dosya olarak saklar, başka bir kurulumdan yükler.

Neden böyle: değerler bir kişinin sahasına göre "onaylanıp" koda yazılırsa, başka bir depoda sonuçlar sessizce yanlış çıkar. Değer girdide durursa yanlışlık görünür olur ve düzeltilebilir.

## 2. İki düzey

| Düzey | Nerede | Ne zaman geçerli |
|---|---|---|
| **Parametre seti** | Menü → *Parametreler* (ayar: `params`) | Yeni planlar ve formlar bu değerlerle başlar. Ayrı ekranı olmayan değerler (tolerans, sınır, eşik) doğrudan buradan okunur. |
| **Plan ayarı** | Toplama / Adresleme Simülasyonu ekranı (ayar: `sim:<plan soyu>`) | Bir plan için değiştirilen süre ve kural değerleri o plana özeldir. |

*Bu plana uygula* düğmesi açık planın plan ayarını parametre setine döndürür. Toplama tipleri, bölgeler ve kalibrasyon kaydı korunur.

> **Dikkat:** Parametre setinde bir süreyi değiştirmek, daha önce ayarı kaydedilmiş bir planı kendiliğinden değiştirmez. Nedeni, bir planın sonuçlarının sonradan habersiz değişmemesidir. Plana yansıtmak için *Bu plana uygula* gerekir.

## 3. Kullanım

| İş | Nasıl |
|---|---|
| Değer girmek | Kutuya yazın, kutudan çıkın. Aralık dışı değer reddedilir ve nedeni yazar. |
| Örnek varsayılana dönmek | Satırdaki ↺ ya da *Tümünü örnek varsayılana döndür*. |
| Başka kuruluma taşımak | *Dışa aktar (.json)* → diğer bilgisayarda *İçe aktar*. Dosyada bütün değerler, adları ve birimleriyle durur. |
| Ne değiştirdiğimi görmek | *Yalnız değiştirdiklerim*. Değişen satır mavi görünür. |
| Bir kuralı bulmak | Arama kutusuna kural no (R10), ad ya da birim yazın. |

Değer değişince önceki simülasyon sonuçları temizlenir; yeniden çalıştırmak gerekir.

## 4. İçeride ne oluyor

```
Parametreler ekranı ──► params.set(anahtar, değer) ──► denetim (tip, aralık, çapraz kural)
                                   │
                                   ▼
                         params.apply()  her parametreyi "bağ"larına yazar
                          ├─ çekirdek varsayılanı   örn. timeModel.DEFAULTS.perStopSec
                          └─ ekran başlangıç değeri örn. flowViews.state.inb.unloadMin
                                   │
                                   ▼
                    IndexedDB ayarı "params" (yalnız varsayılandan farklı olanlar)
```

- `src/core/params.js` tek kayıttır: anahtar, kural no, ad, birim, örnek varsayılan, alt/üst sınır ve bağlar.
- Çekirdek modüller sayıyı satır içine yazmaz; bir varsayılan nesnesinden okur (`DEFAULTS`, `TOL`, `CALIB`, `CFG`). Parametre bu nesneye yazılır.
- Yüzde girilen değerler çekirdekte oran olarak tutulur (bağdaki çarpan: 0,01).
- Açılışta parametre seti plandan önce yüklenir; böylece yeni plan kullanıcının değerleriyle başlar.
- MCP sunucusu açılan yedekteki parametre setini uygular; `wdl_parameters` aracı değerleri listeler.

## 5. Yeni parametre eklemek

1. Koddaki sabiti modülün varsayılan nesnesine taşıyın.
2. `params.js` içindeki listeye bir satır ekleyin (anahtar, kural, ad, birim, varsayılan, sınırlar, bağ).
3. `docs/06` içindeki kural satırına ⚙ koyun.
4. `node --test tests/unit.test.js` çalıştırın: test, bağın çözüldüğünü ve kayıttaki varsayılanın koddaki değerle aynı olduğunu denetler.

## 6. Parametre olmayanlar

- **⌨ Ekranda girilenler:** toplama tipleri ve kapsamları, bölgeler, kapasite hiyerarşisi, mal kabul yerleştirme kuralı, vardiya geliş profili, ürün ölçüleri. Bunlar plana ya da veriye özgüdür.
- **Davranış kuralları:** hesabın nasıl yapıldığı (ör. SKU birden çok adresteyse hangisinden toplanır, turlar toplayıcılara nasıl dağıtılır). Bunlar sayı değil, mantıktır. Farklı depolar için seçenek hâline getirilmeleri ayrı iştir; listesi `docs/06` durum özetinde.

> **Daha iyi olur:** ⌨ işaretini her kural için ekranı açıp tek tek doğrulamadım; ekranında girdi gördüğüm kurallara koydum. Kural kural gözden geçirilirken işaret de denetlenmeli.

## 7. Kendine sor

1. Parametre setinde durak süresini değiştirdim, açık planın sonucu neden değişmedi? (Plan ayarı kayıtlı; *Bu plana uygula* gerekir.)
2. Başka bir depo bu uygulamayı kullanacaksa ilk ne yapmalı? (Kendi parametre setini girmeli ya da içe aktarmalı.)
3. Yüzde olarak girdiğim A eşiği kodda hangi biçimde? (Oran: 80 → 0,8.)
4. Yeni bir sabit ekledim ama parametreye bağlamadım; hangi test yakalar? (Hiçbiri: sabit satır içinde kalırsa görünmez. Bu yüzden sayı her zaman varsayılan nesnesine yazılır.)
