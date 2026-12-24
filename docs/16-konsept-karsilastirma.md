# 16 — Konsept karşılaştırması (R23)

**Soru:** Bu operasyon klasik toplamayla mı, sorterla mı, kutu AS/RS ile mi, yoksa karma mı kurulmalı?
**Ekran:** Menü → Konsept Karşılaştırma (`src/ui/conceptViews.js`). Plan gerekmez; talep elle, hazır senaryoyla ya da yüklü sipariş setinden girilir (R23.12).
**Kod:** `src/core/concepts.js` (`WDL.concepts`); Node'dan da çalışır.

```js
WDL.concepts.compare({ demand: { skus: 8000, storeLines: 36000, ecomOrders: 12000 }, money: { laborYear: 19000 } })
WDL.concepts.decisionMap({}, [0.5, 1, 2], [12000, 19000, 35000])   // hacim × ücret → kazanan
WDL.concepts.robustness({}, 200)                                    // belirsizlikte kazanma payı
```

## Nasıl çalışır

1. **Talep** (R23.1): SKU sıklığı, kanal hacimleri, satır başına adet, tepe katsayısı.
2. **Yöntem ataması** (R23.2): her kanal × hız sınıfı bir yönteme gider. Karma yapı burada kurulur.
3. **Satır başına iş** (R23.3–R23.5, R23.10): dalgada farklı SKU sayısı durak sayısını, koridor formülü yürümeyi verir. Süreler R10 ile aynıdır.
4. **Gün simülasyonu** (R23.6, R23.11): 15 dakikalık adımlarla 40 rastgele gün. Kadro, servis hedefini tutana kadar büyür, sonra kırpılır.
5. **Sorter boyutu** (R23.13): partide en çok 40 mağaza, her birine bir şut; hat boyu şut sayısından. Fiyat ve hız `src/ortak/sorter-varsayim.js`'ten; aynı dosya Sorter Studio'da da var. Sorter için bu ekran ön elemedir, ayrıntı Sorter Studio'dadır.
6. **Yatırım** (R23.7, R23.9): makine tepe gününe, işçilik ortalama güne göre. Taban klasik toplamadır.

## Sınırlar

- Akış simülasyonudur: tek tek kutu, kişi ve konveyör izlenmez. Kuyruk taşması, istasyon beslemesi ve şut dolması için olay bazlı motor gerekir (sorter bölümünü ayrı program olan Sorter Studio yapar; WDL'ye alınmayacak, 22 Aralık 2026 kararı).
- AS/RS koridor kapasitesi (500 kutu/saat) tek bir sayıdır; raf boyu, yüksekliği ve asansöre göre hesaplanmaz.
- Rezerv depolama, mal kabul ve iade kapsam dışıdır.
- Karar haritası (16 hücre, ~13 sn) ve belirsizlik (60 deneme, ~50 sn) ana iş parçacığında parça parça koşar ve durdurulabilir; sayfanın güvenlik kuralı (CSP) arka plan betiğine izin vermez.
- Fiyatlar örnektir. Karar için tedarikçi teklifi girilmelidir.
