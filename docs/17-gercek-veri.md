# Yayımlanmış gerçek ölçülerle sınama
**Tarih:** 22 Aralık 2026 · **Test:** `tests/gercek-veri.test.js`

| Ölçü | Kaynak | Yayımlanan | WDL varsayılanı | Sonuç |
|---|---|---|---|---|
| Elle toplama hızı | [Pallite](https://pallitegroup.com/en/news/ecommerce-pick-rate-benchmarks/) | e-ticaret 80–120, tekstil 60–110 satır/kişi-saat | örnek planda 66 (mola payı hariç) | Aralıkta, yavaş uçta |
| Satır süresi, yığın satır | [Politecnico di Milano](https://re.public.polimi.it/retrieve/d4e5ec58-ac7d-4355-b0d1-4888edb6e614/IJPE%202023%20PUBLISH%203.pdf): 2.348.652 toplama, 192 toplayıcı | ort. 21,88 sn (ss 17,61); 11,34 adet, 6,87 m | 47,5 sn | **2,2 kat yavaş** |

## Ne anlama geliyor
Varsayılan süreler tek tek okutulan küçük satırlara uyuyor. Satırda 10'dan çok adet alınan işte adet başı 2 sn, her adedin okutulduğunu varsayar ve kişi ihtiyacını şişirir.
Böyle bir depoda başlangıç değeri: durak 2 sn, satır 5 sn, adet 1 sn, hız 1,4 m/sn (kaynaktaki ortalamaya %15'ten yakın). Doğrusu kendi ölçümünle kalibrasyondur (R10.5).

## Açık kalan
- Bir deponun gerçek sipariş ve süre kaydı uçtan uca çalıştırılmadı. Kanada'daki ayakkabı deposunun açık veri kümesi ([Mendeley](https://data.mendeley.com/datasets/pf2w725pw3/1)) uygun aday; bu ortamdan indirilemedi.
- Mal kabul, yükleme, sayım ve iade sürelerinin yayımlanmış karşılığı bulunmadı.
