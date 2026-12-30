/*
 * WDL — Kapasite hiyerarşisi (Aşama 3)
 *
 * Fiziksel raf kapasitesi ≠ adres kapasitesi:
 *   - Fiziksel kapasite: rafın yapısından gelir (göz × palet pozisyonu × bölme × kat = yuva sayısı).
 *   - Adres kapasitesi : bir adrese konabilecek taşıyıcı (palet/kutu) sayısı ve sınırları. Yapılandırılır.
 *
 * Adres kapasitesi şu sırayla çözülür; alt seviye boş bırakılırsa üstten devralır:
 *   depo (plan.capacity.default) → raf tipi (rackTypes[tip]) → raf katı (levels["tip:katKodu"]) → adres (address.capacity)
 *
 * Alanlar: carriers (taşıyıcı adedi, varsayılan 1), maxWeightKg (boş = sınırsız), maxHeightM (boş = raf kat yüksekliği).
 */
(function (WDL) {
  'use strict';
  var U = WDL.util;

  var FIELDS = ['carriers', 'maxWeightKg', 'maxHeightM'];
  var LEVEL_NAMES = ['depo', __('raf tipi'), __('raf katı'), 'adres'];

  var BASE = { carriers: 1 };   // yeni planın depo düzeyi adres kapasitesi (parametre: params.js)
  function defaults() {
    return { default: { carriers: BASE.carriers, maxWeightKg: null, maxHeightM: null }, rackTypes: {}, levels: {} };
  }

  function levelKey(rackType, levelCode) { return (rackType || 'pallet') + ':' + levelCode; }

  function isSet(v) { return v !== null && v !== undefined && v !== ''; }

  /** Adres için geçerli kapasite + her alanın hangi seviyeden geldiği. */
  function effective(plan, address) {
    var cap = plan.capacity || defaults();
    var rack = address && address.rackId ? plan.objects[address.rackId] : null;
    var type = rack ? WDL.model.addrRackType(plan, address) : null;
    var chain = [cap.default || {}, type ? (cap.rackTypes || {})[type] || {} : {}, type ? (cap.levels || {})[levelKey(type, address.level)] || {} : {}, (address && address.capacity) || {}];
    var out = { sources: {} };
    FIELDS.forEach(function (f) {
      out[f] = null; out.sources[f] = null;
      chain.forEach(function (lvl, i) { if (isSet(lvl[f])) { out[f] = lvl[f]; out.sources[f] = LEVEL_NAMES[i]; } });
    });
    if (!isSet(out.carriers)) { out.carriers = 1; out.sources.carriers = 'sistem'; }
    if (!isSet(out.maxHeightM) && rack && rack.levelHeight) { out.maxHeightM = rack.levelHeight; out.sources.maxHeightM = __('raf kat yüksekliği'); }
    return out;
  }

  /**
   * Hızlı çözücü (performans): aynı raf tipi + raf katı + kat yüksekliği için sonucu önbelleğe alır.
   * Adres istisnası olan adresler her zaman ayrıca hesaplanır. Plan değişince yeni çözücü oluşturulmalı.
   */
  function resolver(plan) {
    var cache = {};
    return function (address) {
      if (address.capacity) return effective(plan, address);
      var r = address.rackId ? plan.objects[address.rackId] : null;
      var k = r ? WDL.model.addrRackType(plan, address) + '|' + address.level + '|' + r.levelHeight : '-';
      return cache[k] || (cache[k] = effective(plan, address));
    };
  }

  // Sonsuz ("1e999", JSON'da 1e999) ve sayı olmayan değer kapasite değildir (30 Aralık 2026)
  function num(v) { return typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : NaN; }
  function positive(v) { var n = num(v); return Number.isFinite(n) && n > 0; }
  function wholeCount(v) { var n = num(v); return Number.isSafeInteger(n) && n >= 0; }

  /** Kapasite girdisi kontrolü: { carriers, maxWeightKg, maxHeightM } (boş = devral). */
  function check(entry) {
    var errs = [];
    if (isSet(entry.carriers) && !wholeCount(entry.carriers)) errs.push(__('Taşıyıcı adedi 0 veya pozitif tam sayı olmalı.'));
    if (isSet(entry.maxWeightKg) && !positive(entry.maxWeightKg)) errs.push(__('Azami ağırlık 0\'dan büyük olmalı.'));
    if (isSet(entry.maxHeightM) && !positive(entry.maxHeightM)) errs.push(__('Azami yükseklik 0\'dan büyük olmalı.'));
    return errs;
  }

  /**
   * Dosyadan gelen planın bütün kapasite kayıtları (depo, raf tipi, raf katı, adres istisnası) ekrandaki kuralla denetlenir;
   * metin yazılmış sayı ("5") sayıya çevrilir. Dönüş: hata metinleri, hangi kayıtta olduğu yazılı.
   */
  function checkPlan(plan) {
    var errs = [], cap = plan.capacity;
    function bak(entry, yer) {
      if (!isSet(entry)) return;
      if (typeof entry !== 'object' || Array.isArray(entry)) { errs.push(__('Kapasite kaydı okunamadı: {0}', [yer])); return; }
      var e = check(entry);
      if (e.length) { errs.push(__('Kapasite ({0}): {1}', [yer, e.join(' ')])); return; }
      FIELDS.forEach(function (f) { if (typeof entry[f] === 'string' && entry[f] !== '') entry[f] = Number(entry[f]); });
    }
    if (isSet(cap)) {
      if (typeof cap !== 'object' || Array.isArray(cap)) errs.push(__('Kapasite kaydı okunamadı: {0}', [LEVEL_NAMES[0]]));
      else {
        bak(cap.default, LEVEL_NAMES[0]);
        Object.keys(cap.rackTypes || {}).forEach(function (k) { bak(cap.rackTypes[k], LEVEL_NAMES[1] + ' ' + k); });
        Object.keys(cap.levels || {}).forEach(function (k) { bak(cap.levels[k], LEVEL_NAMES[2] + ' ' + k); });
      }
    }
    Object.keys(plan.addresses || {}).forEach(function (id) { var a = plan.addresses[id]; if (a) bak(a.capacity, LEVEL_NAMES[3] + ' ' + (a.code || id)); });
    return errs;
  }

  function clean(entry) {
    var o = {};
    FIELDS.forEach(function (f) { if (isSet(entry[f])) o[f] = Number(entry[f]); });
    return o;
  }

  /** Plan kapasite ayarını değiştiren komut. path: ['default'] | ['rackTypes', tip] | ['levels', anahtar] */
  function setLevelCommand(plan, path, entry, label) {
    var cap = U.clone(plan.capacity || defaults());
    var c = clean(entry);
    if (path[0] === 'default') cap.default = Object.assign({ carriers: 1, maxWeightKg: null, maxHeightM: null }, c);
    else {
      cap[path[0]] = cap[path[0]] || {};
      if (Object.keys(c).length) cap[path[0]][path[1]] = c; else delete cap[path[0]][path[1]];
    }
    return WDL.ops.updatePlanMeta(plan, { capacity: cap }, label || __('Kapasite ayarı değiştirildi'));
  }

  /** Adres bazında istisna (boş entry → istisnayı kaldırır). */
  function setAddressCommand(plan, addressIds, entry) {
    var c = clean(entry), patches = [];
    addressIds.forEach(function (id) {
      var a = plan.addresses[id]; if (!a) return;
      var n = U.clone(a);
      if (Object.keys(c).length) n.capacity = c; else delete n.capacity;
      if (JSON.stringify(n) !== JSON.stringify(a)) patches.push({ coll: 'addresses', id: id, before: U.clone(a), after: n });
    });
    return { type: 'capacity', label: Object.keys(c).length ? __('{0} adrese kapasite istisnası', [addressIds.length]) : __('{0} adresin kapasite istisnası kaldırıldı', [addressIds.length]), patches: patches };
  }

  /** Özet: fiziksel yuva sayısı ve toplam adres kapasitesi. */
  function totals(plan) {
    var physical = 0;
    Object.values(plan.objects).forEach(function (o) { if (o.type === 'rack') physical += WDL.model.rackPositions(o); });
    var addrCap = 0, active = 0, eff = resolver(plan);
    Object.values(plan.addresses || {}).forEach(function (a) { if (a.status === 'inactive') return; active++; addrCap += eff(a).carriers; });
    return { physicalSlots: physical, addresses: active, addressCapacity: addrCap };
  }

  /** Planda kullanılan (raf tipi, raf katı) çiftleri — Kapasite ekranındaki satırlar için. */
  function levelRows(plan) {
    var seen = {};
    Object.values(plan.addresses || {}).forEach(function (a) {
      var r = a.rackId && plan.objects[a.rackId]; if (!r) return;
      var t = WDL.model.addrRackType(plan, a), k = levelKey(t, a.level);
      seen[k] = seen[k] || { key: k, rackType: t, level: a.level, count: 0 };
      seen[k].count++;
    });
    return Object.values(seen).sort(function (x, y) { return x.rackType.localeCompare(y.rackType) || x.level - y.level; });
  }

  WDL.capacity = { BASE: BASE, resolver: resolver, FIELDS: FIELDS, defaults: defaults, levelKey: levelKey, effective: effective, check: check, checkPlan: checkPlan, clean: clean,
    setLevelCommand: setLevelCommand, setAddressCommand: setAddressCommand, totals: totals, levelRows: levelRows };
})(globalThis.WDL = globalThis.WDL || {});
