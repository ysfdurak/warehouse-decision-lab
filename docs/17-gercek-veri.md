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

## Rota yöntemleri kesin en kısa yolla (29 Aralık 2026)

**Kitap örneği.** Bartholdi ve Hackman'ın 4 koridorlu örneğinde (Şekil 10.8–10.13) kitabın yolu 60 birim; WDL de 60 buluyor.
Geri dönmeye izin verilince en kısa yol 58'dir; kitap da yönteminin biraz uzun kalabileceğini söyler.

**Kesin yöntemle fark.** Tek blok, 40 m koridor, rastgele duraklar; Ratliff ve Rosenthal 1983'ün kesin çözümüne göre ortalama fazla yürüme:

| Koridor / durak | En yakın (varsayılan) | S-şekli | En büyük boşluk | En iyisini seç |
|---|---|---|---|---|
| 10 / 10 | %7,0 | %32,8 | %7,1 | %1,0 |
| 10 / 20 | %9,1 | %25,9 | %7,7 | %1,2 |
| 10 / 40 | %7,2 | %7,4 | %13,6 | %1,0 |
| 10 / 60 | %6,5 | %2,1 | %20,1 | %0,7 |
| 20 / 40 | %10,3 | %25,6 | %6,4 | %1,8 |
| 20 / 60 | %10,8 | %15,6 | %9,9 | %1,9 |

**Okuması.** Durak seyrekse S-şekli çok yürütür; koridor başına durak arttıkça iyileşir. Varsayılan yöntem %7–11 uzun,
"en iyisini seç" en kısaya %1–2 yakın. Kesin yöntem uygulamaya eklenmedi: kazancı küçük, yalnız tek blokta geçerli.

**Esnek S (R7.32).** Sahadaki toplayıcı S yürürken koridor atlar, tersten girer, ucundan döner. Aynı düzende ortalama yol (metre, 150 deneme):

| Koridor / durak | S-şekli | Esnek S, dönüş yalnız son koridorda | Esnek S, her koridorda dönüş | En kısa |
|---|---|---|---|---|
| 10 / 10 | 336 | 329 | 282 | 249 |
| 10 / 20 | 428 | 422 | 379 | 343 |
| 10 / 60 | 472 | 472 | 471 | 465 |
| 20 / 20 | 667 | 661 | 558 | 491 |
| 20 / 40 | 863 | 857 | 757 | 688 |

Kazancın neredeyse tamamı geri dönebilmekten gelir; yön değiştirmek tek başına %1–2 kısaltır. Mevcut durum katı S ile kurulursa ve sahada
dönülüyorsa, yeni yerleşimin kazancı olduğundan büyük görünür.

Sınır: ara koridor, tek yön ve sıkışma yok; duraklar eşit dağılıyor. Kanıt: `tests/rota-kesin.test.js`.
