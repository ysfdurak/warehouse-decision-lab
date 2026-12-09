# Üçüncü taraf parçalar / Third-party parts

Bu parçalar kendi lisanslarıyla gelir; projenin lisansı (LICENSE.md) onları kapsamaz. / These parts keep their own licences; the project licence (LICENSE.md) does not cover them.

Hepsi 3B Görünüm ekranında kullanılır ve `src/3b/` altındadır. / All are used by the 3D View screen and live under `src/3b/`.

| İçerik / Content | Dosyalar / Files | Kaynak / Source | Lisans / Licence |
|---|---|---|---|
| three.js r128 | `src/3b/three.min.js`, `src/3b/GLTFLoader.js`, `src/3b/SkeletonUtils.js` | https://threejs.org | MIT |
| Polyfork "Industrial Freight Yard" modelleri: personel, forklift, reach truck, istif makinesi, arabalar, tezgâh, raf gözü, konveyör, kolon, palet / models: staff, forklift, reach truck, stacker, carts, bench, rack bay, conveyor, column, pallet | `src/3b/modeller/pf/*.js` | https://polyfork.dev | CC BY 4.0. Kaynak gösterilerek kullanılır; 3B ekranının altında da yazar. GLB'den glTF-JSON'a çevrilip `.js` sarmalayıcısına konmuştur, içerik değiştirilmedi. / Attribution shown under the 3D view. Converted from GLB to glTF-JSON in a `.js` wrapper; content unchanged. |
| AWS RoboMaker Small Warehouse World modelleri: transpalet, masa, çöp konteyneri, kova / models: pallet jack, desk, trash can, bucket | `src/3b/modeller/PalletJackB.js`, `DeskC.js`, `TrashCanC.js`, `Bucket.js` | https://github.com/aws-robotics/aws-robomaker-small-warehouse-world | MIT-0 |

Modelleri değiştirir ya da çıkarırsanız 3B ekranının altındaki künye satırını (`src/3b/index.html`, `#kunye`) da güncelleyin. / If you change or remove models, also update the credit line under the 3D view (`src/3b/index.html`, `#kunye`).
