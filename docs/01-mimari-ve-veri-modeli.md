# 1. Mimari ve Veri Modeli

## 1.1 Katmanlar

```
┌──────────── Arayüz (src/ui) ─────────────┐
│ app · panels · dialogs · views           │  yalnızca okur ve komut ister
│ interaction (fare/dokunma) · renderer    │
└───────────────┬──────────────────────────┘
                │ store.exec(komut) / undo / redo / jumpTo
┌───────────────▼──────────────────────────┐
│ store (src/ui/store.js)                  │  tek doğruluk kaynağı
│  → history.execute → validation → db     │
└───────────────┬──────────────────────────┘
┌───────────────▼──────────────────────────┐
│ Çekirdek (src/core) — DOM yok            │  Node ile test edilir;
│ model · geometry · ops · templates       │  Python'a birebir taşınabilir
│ history · validation · serialization     │
└───────────────┬──────────────────────────┘
┌───────────────▼──────────────────────────┐
│ Depolama (src/storage/db.js) IndexedDB   │  ileride SQLite ile değiştirilebilir
└──────────────────────────────────────────┘
```

**Temel kural:** Arayüz planı doğrudan değiştirmez. Her değişiklik bir *komut* (`{type, label, patches}`) olarak `store.exec`'e verilir. Bu sayede her işlem geri alınabilir, geçmişe yazılır, doğrulanır ve otomatik kaydedilir.

Tek istisna sürükleme anıdır: akıcılık için nesneler geçici olarak değiştirilir, bırakınca önceki/sonraki anlık görüntüden **tek** komut üretilir (`ops.fromSnapshots`). Esc ile iptal edilirse eski hal geri yüklenir.

## 1.2 Koordinat sistemi

- Birim: **metre**. X sağa, Y aşağı artar. Depo sınırı `(0,0)–(site.width, site.depth)`.
- Her nesne döndürülmemiş haliyle bir dikdörtgendir: `(x, y)` sol-üst köşe, `length` yerel X, `width` yerel Y, `rotation` merkez etrafında saat yönünde derece.
- Raf yüzleri: **A = yerel −Y kenarı, B = yerel +Y kenarı.** Planda koridora bağlı yüz koyu şeritle gösterilir.

## 1.3 Plan şeması (şema sürümü 6)

```js
Plan {
  schemaVersion: 6,
  id: "plan_…",                 // kalıcı
  name, kind: "operational" | "scenario",
  status: "draft" | "approved", version: 1, parentPlanId, approvedAt,
  site:     { width, depth, height },          // metre
  settings: { gridStep: 0.5, snap: true,
              address: { siteCode: "001", separator: "-", widths: { site: 3, aisle: 3, position: 3, level: 2 } } },
  objects:  { [id]: PhysicalObject },
  groups:   { [id]: { id, kind: "rackBlock"|"manual", name, params? } },
  addresses:{ [id]: Address },                 // Aşama 2 — bkz. 1.4a
  capacity: { default, rackTypes{}, levels{} }, // Aşama 3 — bkz. 1.4b
  addressProfiles: [], underlay: null,         // v5: bölgesel adres kuralları, plan altlığı
  floors: [ … ],                               // v6: kat listesi (varsayılan tek kat)
  lineageId,                                   // aynı planın tüm sürümlerinde ortak; stok seti bağlantısı
  createdAt, updatedAt
}
```

### Fiziksel nesne (tüm tipler ortak)

| Alan | Açıklama |
|---|---|
| `id` | Kalıcı kimlik (`rack_…`, `aisle_…`). Taşıma/düzenleme kimliği değiştirmez. |
| `type` | `rack, aisle, wall, column, door, area, obstacle` |
| `x, y, length, width, height, rotation` | Ölçü ve konum (m, °) |
| `name` | Serbest ad/not |
| `groupId` | Bağlı raf grubu / manuel grup |
| `status` | `active · inactive · planned` (kullanım durumu) |
| `planVersion` | Oluşturulduğu plan sürümü |

### Tipe özel alanlar

**Raf sırası (`rack`)**
| Alan | Açıklama |
|---|---|
| `bayCount` | Göz sayısı (göz genişliği = length / bayCount) |
| `levels`, `levelHeight` | Varsayılan kat sayısı ve kat yüksekliği; zemin katı 01 |
| `bayOverrides` | `{ "3": { levels: 3, disabled: true } }` → göz bazlı bağımsız düzenleme |
| `faces.A.aisleId`, `faces.B.aisleId` | Hangi yüzün hangi koridordan erişildiği (fiziksel konumdan **ayrı** bilgi) |
| `rackType` | `pallet` (palet rafı) · `minirack` |
| `positionsPerBay` | Gözdeki palet pozisyonu sayısı — adresteki **sıra** birimi |
| `slotsPerPosition` | Bir paletlik alandaki adres bölmesi: palet rafı 1, minirack 3 |
| `levelStart` | İlk raf katının adres kodu: palet rafı 1 (01), minirack 11 (11, 12, 13) |
| (adres birimi) | Σ göz [raf katı × palet pozisyonu × bölme] — `model.rackPositions` |
| `addressRefs` | Aşama 2 için ayrıldı. **Kopyalamada asla taşınmaz.** |

**Koridor (`aisle`)**
| Alan | Açıklama |
|---|---|
| `code` | Benzersiz koridor kodu (A1…) |
| (çizim başlangıcı) | Yerel −X ucu; planda ● ile işaretli |
| `entry` | Personel giriş noktası: `start · end · both · none` |
| `addressStartAt` | Adres numaralandırmasının başladığı uç — çizim başlangıcından ve girişten ayrı kavram (Aşama 2'de kullanılacak) |
| `addressable` | `false` → ara/ana koridor; adres numarası taşımaz, hane kontrolüne girmez |
| `equipment` | Ekipman notu (koridor genişliği için sabit kural yok) |

**Alan (`area`)**: `subtype = receiving · shipping · staging · other`.

### Adres biçimi (kararlaştırıldı, parametrik)

`Adres kodu – Koridor – Sıra – Raf katı` → `001-A01-500-01`

| Alan | Anlam | Varsayılan hane |
|---|---|---|
| Adres kodu | Depo veya depo içindeki fiziksel kat/bölge; her biri ayrı kod | 3 |
| Koridor | Koridor kodu, sayı kısmı sıfırla doldurulur (A1 → A01) | 3 |
| Sıra | Palet pozisyonu numarası; minirack bölmeleri ardışık numara alır (500, 501, 502) | 3 |
| Raf katı | 01 = zemin | 2 |

Hane sayıları ve ayraç *Plan ayarları*'ndan değişir. `addressFormat.js` yalnızca biçimlendirir; numaralandırma kuralları Aşama 2'dedir.

## 1.4 Nesne ilişkileri

```
Plan 1──* PhysicalObject *──0..1 Group
Rack.faces.A/B ──0..1──> Aisle        (erişim)
Rack 1──* Bay (sanal: index 0..bayCount-1, bayOverrides ile)
Bay 1──* PalletPosition (positionsPerBay)  ← adresteki "sıra"
PalletPosition × Level (01 = zemin) × Slot (palet 1, minirack 3) = adres birimi
[Aşama 2] Address ──> (rackId, face, bayIndex, positionIndex, slot, level)   ← fiziksel nesneye kimlikle bağlanır
[Aşama 3] Stock/Pallet ──> Address                       ← fiziksel yerleşimden bağımsız saklanır
```

Fiziksel nesne adres ve stok **tutmaz**; ileride adres katmanı nesneye `rackId` ile işaret edecek. Böylece raf taşındığında adres kimliği sessizce değişmez, yalnızca adresin fiziksel konumu (rafın konumundan) yeniden hesaplanır ve etkilenen kayıtlar doğrulanır.

## 1.4a Adres kaydı (Aşama 2)

```js
Address {
  id: "adr_…",                       // kalıcı; taşıma ve yeniden numaralandırmada değişmez
  code: "001-A01-001-01",            // benzersiz
  siteCode, aisleCode, position, level,          // kodun parçaları (aisleCode Model B'de yüz kodu)
  rackId, face, bay, pos, slot, levelIndex,      // fiziksel yuva (rackId null → bağlantısız)
  aisleId,                           // erişilen fiziksel koridor
  status: "active" | "inactive",     // inactive: kapalı gözde ayrılmış numara
  source: "generated" | "imported", batchId, createdAt
}
```
Adresin dünya konumu saklanmaz; rafın konumundan hesaplanır (`addressing.slotWorld`). Raf taşınınca konum kendiliğinden güncellenir, kimlik ve kod değişmez. Raf yapısı değişip yuva kaybolursa veya raf silinirse adres silinmez; doğrulamada hata olarak görünür (`ADDR_SLOT_MISSING`, `ADDR_ORPHAN`).

**Üretim algoritması** (`addressing.generate`):
1. Adres taşıyan her koridor için yürüme ekseni: adres başlangıç ucundan diğer uca.
2. Koridora bağlı raf yüzleri bulunur; yüzün koridor merkezine göre yürüme yönünün solunda mı sağında mı olduğu vektörel çarpımla belirlenir.
3. Her yüzde göz → palet pozisyonu → bölme yuvaları çıkarılır, eksen üzerindeki konuma göre sıralanır.
4. Model A: sol yüz `başlangıç + adım·2n`, sağ yüz `başlangıç + adım·(2n+1)` (1↔2). Model B: her yüz `başlangıç + adım·n`, yüz kodları önek grubundaki sıraya göre 2k−1 / 2k.
5. Her yuva için raf katı kadar adres: kat kodu `levelStart + i`.
6. Kontroller: negatif numara, sıra hanesi aşımı, koridor/yüz kodu hanesi, partide tekrar eden kod → üretim engellenir.

`addressing.prepare` sonucu mevcut adreslerle karşılaştırır: *koru* modunda yalnız boş yuvalara adres ekler; *yeniden numaralandır* modunda kimliği koruyup kodu günceller. Tek komut olarak geri alınabilir.

## 1.4b Kapasite hiyerarşisi (Aşama 3)

| Seviye | Yer | Anahtar |
|---|---|---|
| Depo | `plan.capacity.default` | — (varsayılan 1 taşıyıcı) |
| Raf tipi | `plan.capacity.rackTypes[tip]` | `pallet`, `minirack` |
| Raf katı | `plan.capacity.levels["tip:katKodu"]` | ör. `pallet:1`, `minirack:11` |
| Adres | `address.capacity` | adres bazında istisna |

Alanlar: `carriers` (taşıyıcı adedi), `maxWeightKg` (boş = sınırsız), `maxHeightM` (boş = rafın kat yüksekliği). Her alan bağımsız devralınır; `capacity.effective(plan, adres)` değerin hangi seviyeden geldiğini de döndürür.

**Fiziksel kapasite ≠ adres kapasitesi:** fiziksel kapasite raf yapısından gelen yuva sayısıdır (göz × palet pozisyonu × bölme × kat); adres kapasitesi bir adrese konabilecek taşıyıcı sayısıdır.

## 1.4c Stok seti (Aşama 3) — plandan bağımsız

```js
StockSet { format: "wdl-stock-set", schemaVersion: 1, id, name, lineageId,
  settings: { multiSkuPerCarrier: false },
  skus: { [kod]: { code, name, unit } },
  carriers: { [paletKimliği]: { id, type: "pallet"|"box", addressId, addressCode, lines: [{ sku, qty }], weightKg, heightM } } }
```
- Ayrı IndexedDB deposunda (`stock`), ayrı geçmişle ve ayrı yedekle (`wdl-stock-bundle`) tutulur → **onaylı planda da stok güncellenebilir**.
- Palet kimliği koleksiyon anahtarıdır: zorunlu ve set içinde benzersiz.
- Bağ **adres kimliğiyle** kurulur; `addressCode` son bilinen koddur. Yeniden numaralandırmada bağ kopmaz, kod otomatik eşitlenir. Kimliği bu planda olmayan taşıyıcı "adres yok" olarak işaretlenir (aynı kodu alan başka adrese sessizce bağlanmaz); başka plandan gelen set için "Kodla yeniden eşleştir" bilinçli olarak çalıştırılır.
- Adres durumları: **fiziksel boş** (taşıyıcı yok) · **sıfır stok** (taşıyıcı var, miktar 0 — adres dolu sayılır) · stoklu · dolu · kapasite aşımı.
- Plan soyu (`lineageId`): taslak kopya ve içe aktarılan kopya aynı soyu taşır; plan açılınca o soyun son stok seti açılır.

## 1.4d Simülasyon verisi (Aşama 4) — plandan ve stoktan bağımsız

```js
OrderSet { format: "wdl-order-set", id, name, lineageId, lines: [{ orderId, sku, qty }] }       // IndexedDB: orders
Scenario { id, name, kind: "slotting", lineageId, planId, stockSetId, orderSetId, params, startKey,
           assignment: { [taşıyıcıId]: adresId }, unplaced, stats, abc }                         // IndexedDB: scenarios
```
**Koridor ağı** (`network.build`): düğümler koridor orta hatları üzerindeki noktalardır (uçlar, kavşaklar, adres erişim noktaları, başlangıç/bitiş bağlantıları). Kenar ağırlığı metredir. Kavşak, değen iki koridorun orta hatları arasındaki en yakın nokta çiftiyle kurulur; T, L ve + kavşaklar aynı yöntemle çözülür. En kısa yol için ikili yığınlı Dijkstra kullanılır, sonuçlar kaynak düğüme göre önbelleklenir.

## 1.5 İşlem geçmişi

```js
History { nodes: { root, n1, n2, … }, current: "n7", seq }
Node    { id, parent, children[], type, label, time, patches[], branch, redoChild }
Patch   { coll: "objects"|"groups"|"addresses"|"plan", id, before, after }   // tam anlık görüntü
```

- `before = null` → ekleme, `after = null` → silme.
- **Geri al:** düğümün yamaları tersten `before` ile uygulanır. **Yinele:** son ziyaret edilen çocuğa ilerlenir.
- **Adıma dön:** ortak ata bulunur; oraya kadar geri alınır, hedefe kadar ileri gidilir.
- Geçmiş bir adımdan yeni işlem → yeni çocuk düğüm (**dal**). Eski adımlar silinmez.
- Geçmiş plan ile birlikte IndexedDB'ye ve JSON yedeğe yazılır → uygulama kapanınca kaybolmaz.

## 1.6 Plan sürümleri ve onay

- `draft` → (hata yoksa) `approved`. Onaylı plan **kilitlidir**: düzenleme, geri alma, silme kapalı.
- Değişiklik için *Taslak kopya oluştur*: yeni `id`, `version + 1`, `parentPlanId` = onaylı plan. Nesne kimlikleri korunur (adres eşleştirmesi için önemli). Onaylı sürüm aynen saklanır.
- Senaryo planı (`kind: scenario`) hatalı nesnelerle oluşturulabilir (analiz amaçlı), ama hatalı plan onaylanamaz.

## 1.7 JSON yedek sözleşmesi

```json
{ "format": "wdl-plan-bundle", "schemaVersion": 6, "exportedAt": "…", "app": "WDL 0.1.0",
  "plan": { … }, "history": { … } }
```
Eski şema (v1, v2) yedekler okunurken otomatik güncellenir (`model.migratePlan`: `palletsPerPosition` → `positionsPerBay`, raf tipi, adres biçimi; `-BAŞ/-SON` kodlu koridorlar adres taşımaz olarak işaretlenir; v3'te `addresses` koleksiyonu ve `levelStart` eklenir). Tarayıcıdaki eski kayıtlar da açılırken aynı şekilde güncellenir.

İçe aktarmada: biçim, şema sürümü, depo ölçüleri, nesne kimlik tutarlılığı ve nesne tipleri kontrol edilir. Aynı `id` yerelde varsa mevcut plan **ezilmez**, içe aktarılan yeni kimlikle kopya olarak açılır.

## 1.8 Python + SQLite geçişi için öneri

Çekirdek dosyalar saf fonksiyondur; aynı adlarla Python modüllerine çevrilebilir (`geometry.py`, `validation.py` …). Önerilen tablo karşılıkları:

| SQLite tablosu | Kaynak |
|---|---|
| `plans(id, name, kind, status, version, parent_plan_id, site_width, site_depth, site_height, settings_json, …)` | Plan üst bilgisi |
| `objects(id, plan_id, type, x, y, length, width, height, rotation, group_id, status, props_json)` | `objects` (tipe özel alanlar `props_json`) |
| `rack_faces(rack_id, face, aisle_id)` | `faces` |
| `groups(id, plan_id, kind, name, params_json)` | `groups` |
| `history_nodes(id, plan_id, parent_id, type, label, time, patches_json)` | Geçmiş |

JSON paketi iki taraf arasında aktarım biçimi olarak kalabilir; şema sürümü `serialization.migrate` içinde ilerletilir.
