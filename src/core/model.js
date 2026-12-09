/*
 * WDL — Fiziksel depo veri modeli (şema sürümü 3)
 *
 * Plan
 *  ├─ site            : depo sınırı (dikdörtgen, metre) ve iç yükseklik
 *  ├─ objects{id}     : fiziksel nesneler (raf, koridor, duvar, kolon, kapı, alan, engel)
 *  ├─ groups{id}      : nesne grupları (ör. şablonla üretilmiş raf bloğu + parametreleri)
 *  └─ addresses{id}   : adres katmanı (bkz. addressing.js)
 *
 * Fiziksel nesneler adres ve stok kaydı TUTMAZ. Adres, rafa yalnızca kimlik ve konum
 * indisleriyle bağlanır (rackId, yüz, göz, palet pozisyonu, bölme, kat). Raf taşınınca
 * adres kimliği ve kodu değişmez; fiziksel konumu raftan yeniden hesaplanır.
 */
(function (WDL) {
  'use strict';
  var U = WDL.util;

  var SCHEMA_VERSION = 6;

  /**
   * Raf tipleri (kararlaştırıldı):
   *  pallet   : palet rafı — her palet pozisyonu 1 adres (1 palet)
   *  minirack : bir paletlik alanda 3 bölme = 3 adres; 3 kat, raf katı kodları 11, 12, 13
   * Değerler yalnızca varsayılandır; her raf için ayrıca değiştirilebilir.
   */
  var RACK_TYPES = {
    pallet:   { label: __('Palet rafı'), slotsPerPosition: 1, levels: 4, levelStart: 1 },
    minirack: { label: __('Minirack'),   slotsPerPosition: 3, levels: 3, levelStart: 11 }
  };

  var AREA_SUBTYPES = {
    receiving: __('Mal kabul alanı'),
    shipping: __('Sevkiyat alanı'),
    staging: __('Stoklama / ara stok alanı'),
    other: __('Diğer operasyon alanı')
  };

  /**
   * Nesne tipleri. `solid` = fiziksel olarak yer kaplar, çakışma denetimine girer.
   * Varsayılan ölçüler yalnızca başlangıç değeridir; standart ölçü KABUL EDİLMEMİŞTİR
   * (bkz. promptta "Henüz kesinleştirilmemiş konular" #3, #4).
   */
  var TYPES = {
    rack:     { label: __('Raf sırası'),  prefix: 'rack', solid: true,  defaults: { length: 13.5, width: 1.1, height: 6, levels: 4, levelHeight: 1.5, bayCount: 5 } },
    aisle:    { label: __('Koridor'),     prefix: 'aisle', solid: false, defaults: { length: 13.5, width: 3, height: 0 } },
    wall:     { label: __('Duvar'),       prefix: 'wall', solid: true,  defaults: { length: 10, width: 0.3, height: 8 } },
    column:   { label: __('Kolon'),       prefix: 'col',  solid: true,  defaults: { length: 0.6, width: 0.6, height: 8 } },
    door:     { label: __('Kapı / geçiş'), prefix: 'door', solid: false, defaults: { length: 4, width: 0.4, height: 4.5 } },
    area:     { label: __('Operasyon alanı'), prefix: 'area', solid: false, defaults: { length: 10, width: 6, height: 0, subtype: 'receiving' } },
    obstacle: { label: __('Fiziksel engel'), prefix: 'obs', solid: true, defaults: { length: 2, width: 2, height: 2 } },
    lift:     { label: __('Kat geçişi'), prefix: 'lift', solid: true, defaults: { length: 3, width: 3, height: 0 } }
  };

  /**
   * ÇOK KATLI DEPO (R21) — tamamı isteğe bağlı; tek kat varsayılan.
   * plan.floors = [{ id, name, code, siteCode, kind: 'building'|'mezzanine', elevation, bounds? {x,y,w,h} }]
   * Nesne katı: o.floorId (yoksa ilk kat). Kat geçişi (lift) nesnesi: liftKind, floors[], waitSec, travelSecPerFloor,
   * forPicking (toplayıcı yüküyle geçebilir mi), capacity.
   */
  var DEFAULT_FLOOR = 'F0';
  var LIFT_KINDS = {
    elevator: { label: __('Yük asansörü'), waitSec: 60, travelSecPerFloor: 20, forPicking: true },
    ramp: { label: __('Rampa'), waitSec: 0, travelSecPerFloor: 45, forPicking: true },
    stairs: { label: __('Merdiven (yalnız yaya, yüksüz)'), waitSec: 0, travelSecPerFloor: 25, forPicking: false },
    conveyor: { label: __('Konveyör / spiral (yalnız ürün)'), waitSec: 0, travelSecPerFloor: 30, forPicking: false },
    vlift: { label: __('Dikey kaldırıcı (VRC)'), waitSec: 40, travelSecPerFloor: 15, forPicking: true }
  };
  function defaultFloors() { return [{ id: DEFAULT_FLOOR, name: __('Zemin kat'), code: '0', siteCode: '', kind: 'building', elevation: 0 }]; }
  function floorsOf(plan) { return plan.floors && plan.floors.length ? plan.floors : defaultFloors(); }
  function floorOf(plan, o) { var f = o && o.floorId; var fl = floorsOf(plan); return f && fl.some(function (x) { return x.id === f; }) ? f : fl[0].id; }
  function floorIndex(plan, id) { var fl = floorsOf(plan).slice().sort(function (a, b) { return (a.elevation || 0) - (b.elevation || 0); }); for (var i = 0; i < fl.length; i++) if (fl[i].id === id) return i; return 0; }
  function onFloor(plan, o, fid) { return o.type === 'lift' ? (o.floors || []).indexOf(fid) >= 0 || floorOf(plan, o) === fid : floorOf(plan, o) === fid; }

  function typeLabel(o) {
    if (o.type === 'area') return AREA_SUBTYPES[o.subtype] || TYPES.area.label;
    return (TYPES[o.type] || { label: o.type }).label;
  }

  function createObject(type, props) {
    var t = TYPES[type];
    if (!t) throw new Error(__('Bilinmeyen nesne tipi: {0}', [type]));
    var o = {
      id: U.newId(t.prefix),
      type: type,
      name: '',
      x: 0, y: 0,
      length: t.defaults.length, width: t.defaults.width, height: t.defaults.height,
      rotation: 0,
      groupId: null,
      status: 'active',          // active | inactive | planned
      planVersion: null,         // nesnenin oluşturulduğu plan sürümü
      createdAt: new Date().toISOString()
    };
    if (type === 'lift') { var lk = LIFT_KINDS.elevator; o.liftKind = 'elevator'; o.floors = []; o.waitSec = lk.waitSec; o.travelSecPerFloor = lk.travelSecPerFloor; o.forPicking = lk.forPicking; o.capacity = 1; }
    if (type === 'rack') {
      o.levels = t.defaults.levels;
      o.levelHeight = t.defaults.levelHeight;
      o.bayCount = t.defaults.bayCount;
      o.bayOverrides = {};       // { "3": { levels: 3, disabled: false } } — göz bazlı bağımsız düzenleme
      o.faces = { A: { aisleId: null }, B: { aisleId: null } };
      o.rackType = 'pallet';     // pallet | minirack
      o.positionsPerBay = 3;     // gözdeki palet pozisyonu sayısı (adres "sıra" birimi)
      o.slotsPerPosition = 1;    // bir paletlik alandaki adres bölmesi: palet 1, minirack 3
      o.levelStart = 1;          // ilk raf katının adres kodu: palet 1 (01), minirack 11
    }
    if (type === 'aisle') {
      o.code = '';
      o.entry = 'both';          // personelin giriş noktası: start | end | both | none
      o.addressStartAt = 'start';// adres numaralandırmasının başladığı uç (Aşama 2'de kullanılacak) — çizim yönünden ayrı
      o.addressable = true;      // false: ara/ana koridor — rafa erişim için adres numarası taşımaz
      o.equipment = '';          // ekipman notu (koridor genişliği kuralı kesinleşmedi)
    }
    if (type === 'area') o.subtype = t.defaults.subtype;
    if (props) Object.keys(props).forEach(function (k) { o[k] = U.clone(props[k]); });
    return o;
  }

  function createPlan(opts) {
    opts = opts || {};
    var p = {
      schemaVersion: SCHEMA_VERSION,
      id: U.newId('plan'),
      name: opts.name || __('Yeni depo planı'),
      kind: opts.kind || 'operational',   // operational (operasyonel) | scenario (deneysel senaryo)
      status: 'draft',                    // draft | approved
      version: 1,
      parentPlanId: null,
      site: { width: opts.width || 60, depth: opts.depth || 40, height: opts.height || 10 },
      objects: {},
      groups: {},
      addresses: {},              // adres katmanı — fiziksel nesnelere rackId ile bağlanır
      capacity: WDL.capacity ? WDL.capacity.defaults() : null, // adres kapasitesi hiyerarşisi (Aşama 3)
      lineageId: null,            // aynı planın sürümleri ortak soy kimliği taşır (stok seti bağlantısı için)
      addressProfiles: [],        // bölgesel adres kural profilleri (koridor gruplarına uygulanır)
      floors: defaultFloors(),    // R21 çok katlı depo (isteğe bağlı)
      underlay: null,             // plan görseli altlığı { assetId, x, y, widthM, heightM, opacity, visible }
      settings: { gridStep: 0.5, snap: true, address: U.clone(WDL.addressFormat.DEFAULT) },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      approvedAt: null
    };
    p.lineageId = p.id;
    return p;
  }

  /**
   * Rafın adres birimi sayısı (devre dışı gözler hariç):
   *   Σ göz [ kat × palet pozisyonu × bölme ]
   * Palet rafında 1 adres = 1 palet pozisyonu; minirack'te palet alanı başına 3 adres.
   */
  function rackPositions(o) {
    var per = (o.positionsPerBay || 1) * (o.slotsPerPosition || 1), n = 0;
    for (var i = 0; i < o.bayCount; i++) {
      var ov = (o.bayOverrides || {})[i] || {};
      if (ov.disabled) continue;
      var lv = ov.levels !== undefined ? ov.levels : o.levels;
      n += lv * per;
      // Minirack eki: bir palet adresi yerine (bölme × alt kat) adres
      (ov.inserts || []).forEach(function (x) { if (x.level < lv && x.pos < (o.positionsPerBay || 1)) n += insertSize(x) - 1; });
    }
    return n;
  }

  /**
   * Minirack eki (palet rafı içinde): bayOverrides[göz].inserts = [{ pos, level, slots, levels, type }]
   *  pos   — gözdeki palet pozisyonu (0 tabanlı), level — ev sahibi raf katı sırası (0 = zemin)
   *  slots — yan yana bölme (varsayılan 3), levels — alt kat (varsayılan 3), type — 'minirack'
   *  face  — 'A' | 'B' (boş = rafın bağlı her iki yüzü)
   * Ek, o palet adresinin yerine geçer; aynı sütundaki diğer palet katları aynen kalır.
   */
  var INSERT_DEFAULT = { slots: 3, levels: 3, type: 'minirack' };
  function insertSize(x) { return (x.slots || INSERT_DEFAULT.slots) * (x.levels || INSERT_DEFAULT.levels); }
  function findInsert(r, bay, pos, level, face) {
    var ov = (r.bayOverrides || {})[bay]; if (!ov || !ov.inserts) return null;
    for (var i = 0; i < ov.inserts.length; i++) { var x = ov.inserts[i]; if (x.pos === pos && x.level === level && (!x.face || !face || x.face === face)) return Object.assign({}, INSERT_DEFAULT, x); }
    return null;
  }
  /** Adresin raf tipi: ekteki adres → ekin tipi (minirack), aksi halde rafın tipi */
  function addrRackType(plan, a) {
    if (a && a.insertType) return a.insertType;
    var r = a && a.rackId && plan.objects[a.rackId];
    return r ? r.rackType || 'pallet' : null;
  }

  /** Eski şema sürümlerini günceller (yerinde). Dönüş: yapılan değişikliklerin listesi. */
  function migratePlan(plan) {
    var notes = [];
    var v = plan.schemaVersion || 1;
    if (v < 2) {
      Object.values(plan.objects || {}).forEach(function (o) {
        if (o.type === 'aisle' && o.addressable === undefined) o.addressable = !/-(BAŞ|SON)$/.test(o.code || '');
        if (o.type !== 'rack') return;
        if (o.positionsPerBay === undefined) o.positionsPerBay = o.palletsPerPosition || 1;
        delete o.palletsPerPosition;
        if (!o.rackType) o.rackType = 'pallet';
        if (o.slotsPerPosition === undefined) o.slotsPerPosition = 1;
      });
      plan.settings = plan.settings || { gridStep: 0.5, snap: true };
      if (!plan.settings.address) plan.settings.address = U.clone(WDL.addressFormat.DEFAULT);
      notes.push(__('Şema 1 → 2: raf tipi, palet pozisyonu ve adres biçimi alanları eklendi.'));
      plan.schemaVersion = 2;
    }
    if (plan.schemaVersion < 3) {
      Object.values(plan.objects || {}).forEach(function (o) {
        if (o.type !== 'rack') return;
        delete o.addressRefs;
        if (o.levelStart === undefined) o.levelStart = (RACK_TYPES[o.rackType] || RACK_TYPES.pallet).levelStart;
      });
      if (!plan.addresses) plan.addresses = {};
      notes.push(__('Şema 2 → 3: adres koleksiyonu ve raf katı başlangıç kodu eklendi.'));
      plan.schemaVersion = 3;
    }
    if (plan.schemaVersion < 4) {
      if (!plan.capacity) plan.capacity = WDL.capacity.defaults();
      if (!plan.lineageId) plan.lineageId = plan.parentPlanId || plan.id;
      notes.push(__('Şema 3 → 4: kapasite hiyerarşisi ve plan soy kimliği eklendi.'));
      plan.schemaVersion = 4;
    }
    if (plan.schemaVersion < 5) {
      if (!plan.addressProfiles) plan.addressProfiles = [];
      if (plan.underlay === undefined) plan.underlay = null;
      notes.push(__('Şema 4 → 5: adres kural profilleri ve plan altlığı eklendi.'));
      plan.schemaVersion = 5;
    }
    if ((plan.schemaVersion || 1) < 6) {
      if (!plan.floors || !plan.floors.length) plan.floors = defaultFloors();
      plan.schemaVersion = 6; notes.push(__('Şema v6: kat listesi eklendi (tek kat, mevcut nesneler zemin katta).'));
    }
    if (!plan.lineageId) plan.lineageId = plan.id;
    return notes;
  }

  function summary(plan) {
    var s = { total: 0, byType: {}, positions: 0, aisles: 0, racks: 0 };
    Object.keys(TYPES).forEach(function (t) { s.byType[t] = 0; });
    Object.values(plan.objects).forEach(function (o) {
      s.total++; s.byType[o.type] = (s.byType[o.type] || 0) + 1;
      if (o.type === 'rack') s.positions += rackPositions(o);
    });
    s.racks = s.byType.rack; s.aisles = s.byType.aisle;
    return s;
  }

  WDL.model = { DEFAULT_FLOOR: DEFAULT_FLOOR, LIFT_KINDS: LIFT_KINDS, defaultFloors: defaultFloors, floorsOf: floorsOf, floorOf: floorOf, floorIndex: floorIndex, onFloor: onFloor, INSERT_DEFAULT: INSERT_DEFAULT, insertSize: insertSize, findInsert: findInsert, addrRackType: addrRackType,
    SCHEMA_VERSION: SCHEMA_VERSION, TYPES: TYPES, RACK_TYPES: RACK_TYPES, migratePlan: migratePlan, AREA_SUBTYPES: AREA_SUBTYPES,
    createObject: createObject, createPlan: createPlan, typeLabel: typeLabel,
    rackPositions: rackPositions, summary: summary
  };
})(globalThis.WDL = globalThis.WDL || {});
