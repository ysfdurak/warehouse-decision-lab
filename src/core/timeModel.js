/*
 * WDL — Süre ve maliyet katmanı (P1.1)
 * Toplama simülasyonunun mesafe çıktısını dakika, kişi-saat ve TL'ye çevirir.
 *
 * KURAL SETİ R10 (tüm değerler GEÇİCİ varsayılan — birlikte değerlendirilecek, ekrandan değişir):
 *  R10.1 Ekipman profili → yürüme/sürüş hızı (m/sn)
 *  R10.2 Tur başı hazırlık (sn), durak başı konumlanma (sn), satır başı alma (sn), adet başı (sn)
 *  R10.3 Kat başı ek süre: adresin raf katı sırası × sn (zemin = 0)
 *  R10.4 Yanal mesafe: her durakta koridor genişliği kadar ek yürüme (orta hat → raf yüzü → orta hat)
 *  R10.5 Mesafe katsayısı (kalibrasyonla ayarlanır): model mesafesi × katsayı
 *  R10.6 Günlük sipariş adedi (boşsa sipariş setinin günlük ortalaması), yıllık iş günü, saatlik maliyet (TL; boşsa TL sonucu verilmez)
 *  R10.7 Palet/taşıyıcı hareketi süresi (dk) — artımlı slotting maliyeti için
 *  R10.8 Kaynak: toplamacı sayısı, vardiya süresi (sa), günlük vardiya sayısı, verimlilik (%) —
 *        kapasite = kişi × vardiya süresi × vardiya sayısı × verimlilik; yük = model iş yükü / kapasite
 *  R10.9 Gözlenen performans: kişi başı vardiyada toplanan satır (sahadan). Model performansıyla
 *        karşılaştırılır; fark büyükse uyarı verilir, parametreler kendiliğinden DEĞİŞTİRİLMEZ.
 *  R10.10 Koli/adet: koli içi adet tanımlı SKU'da tam koliler koli süresiyle (6 sn), kalan adet adet süresiyle
 *  R12  Toplama tipleri: her tipin adı, ekipman profili, (isteğe bağlı) hızı, süreleri, parti büyüklüğü,
 *        kapsamı (raf tipi, kat aralığı, koridorlar) ve (isteğe bağlı) toplamacı sayısı. Boş alan = genel değer.
 */
(function (WDL) {
  'use strict';

  var DEFAULTS = {
    profile: 'yaya',
    profiles: {
      yaya: { label: __('Yaya toplayıcı'), speedMps: 1.0 },
      transpalet: { label: __('Akülü transpalet'), speedMps: 1.8 },
      forklift: { label: __('Forklift / reach truck'), speedMps: 2.2 }
    },
    perTourSec: 60, perStopSec: 8, perLineSec: 10, perUnitSec: 2, perLevelSec: 6,
    lateral: true, distanceFactor: 1.0,
    ordersPerDay: null, workDays: 300, hourlyCost: null, moveMin: 4,
    pickers: null, shiftHours: 8, shiftsPerDay: 1, utilization: 85, obsLinesPerShift: null,
    pickTypes: [], zones: [], split: 'zoneType',
    perCaseSec: 6, capWeightKg: null, capVolumeL: null, calibration: null
  };

  /** Uyarı eşikleri (parametre: params.js) */
  var LIMITS = { obsGap: 0.15 };
  var TYPE_FIELDS = ['profile', 'speedMps', 'perTourSec', 'perStopSec', 'perLineSec', 'perUnitSec', 'perLevelSec', 'batchSize', 'pickers', 'perCaseSec', 'capWeightKg', 'capVolumeL'];

  /** Hazır örnek tipler (ekrandaki "örnek tipler" düğmesi) — GEÇİCİ değerler */
  var TYPE_PRESETS = [
    { id: 'pt-palet-zemin', label: __('Tip 1 — palet zemin kat'), profile: 'transpalet', perLineSec: 25, perUnitSec: 1, scope: { rackType: 'pallet', levelFrom: 1, levelTo: 1 } },
    { id: 'pt-palet-ust', label: __('Tip 2 — palet üst katlar'), profile: 'forklift', perStopSec: 45, perLineSec: 40, perLevelSec: 0, scope: { rackType: 'pallet', levelFrom: 2 } },
    { id: 'pt-minirack', label: __('Tip 3 — minirack (ayrı raf veya palet içi ek)'), profile: 'yaya', perLineSec: 12, perUnitSec: 3, batchSize: 4, scope: { rackType: 'minirack' } }
  ];

  function normalize(p) {
    var q = JSON.parse(JSON.stringify(DEFAULTS));
    Object.keys(p || {}).forEach(function (k) { if (p[k] !== undefined && p[k] !== '') q[k] = JSON.parse(JSON.stringify(p[k])); });
    if (!q.profiles[q.profile]) q.profile = Object.keys(q.profiles)[0];
    if (!Array.isArray(q.pickTypes)) q.pickTypes = [];
    if (!Array.isArray(q.zones)) q.zones = [];
    return q;
  }

  /** R7.23: tip bazında araç kapasitesi (simülasyon seçeneği) */
  function capByType(params) {
    var p = normalize(params), out = { _default: { weightKg: p.capWeightKg, volumeL: p.capVolumeL } };
    p.pickTypes.forEach(function (t) { var q = forType(p, t.id); out[t.id] = { weightKg: q.capWeightKg, volumeL: q.capVolumeL }; });
    out._all = out._default; out._none = out._default; return out;
  }

  /** Toplama tipine özel etkin parametreler (boş alan → genel değer). '_all' / '_none' / bilinmeyen → genel. */
  function forType(params, typeId) {
    var p = normalize(params), t = p.pickTypes.filter(function (x) { return x.id === typeId; })[0], q = Object.assign({}, p);
    if (t) TYPE_FIELDS.forEach(function (k) { if (t[k] !== undefined && t[k] !== null && t[k] !== '') q[k] = t[k]; });
    if (!q.profiles[q.profile]) q.profile = p.profile;
    q.speedMps = t && Number(t.speedMps) > 0 ? Number(t.speedMps) : q.profiles[q.profile].speedMps;
    q.typeLabel = t ? t.label : typeId === '_none' ? __('Tanımsız (hiçbir tipe uymayan adresler)') : __('Tüm adresler');
    return q;
  }

  var FIELD_LABEL = { speedMps: __('Hız (m/sn)'), perTourSec: __('Tur başı hazırlık (sn)'), perStopSec: __('Durak başı konumlanma (sn)'), perLineSec: __('Satır başı alma (sn)'), perUnitSec: __('Adet başı (sn)'),
    perLevelSec: __('Kat başı ek süre (sn)'), perCaseSec: __('Koli başı (sn) — tam koli'), moveMin: __('Palet hareketi (dk)'), ordersPerDay: __('Günlük sipariş'), obsLinesPerShift: __('Gözlenen: satır / kişi / vardiya'),
    capWeightKg: __('Araç kapasitesi (kg)'), capVolumeL: __('Araç kapasitesi (litre)'), batchSize: __('Parti'), pickers: __('Toplamacı') };
  function check(p) {
    var e = [], q = normalize(p);
    if (!(q.profiles[q.profile].speedMps > 0)) e.push(__('Hız 0\'dan büyük olmalı.'));
    ['perTourSec', 'perStopSec', 'perLineSec', 'perUnitSec', 'perLevelSec', 'perCaseSec', 'moveMin'].forEach(function (k) { if (!(Number(q[k]) >= 0)) e.push(__('{0} 0 veya pozitif olmalı.', [FIELD_LABEL[k]])); });
    // Boş bırakılabilir alanlar: yazıldıysa 0'dan büyük olmalı (eksi sipariş eksi maliyet üretiyordu)
    ['ordersPerDay', 'obsLinesPerShift', 'capWeightKg', 'capVolumeL'].forEach(function (k) { if (q[k] !== null && q[k] !== undefined && !(Number(q[k]) > 0)) e.push(__('{0} 0\'dan büyük olmalı (ya da boş bırakın).', [FIELD_LABEL[k]])); });
    if (!(q.distanceFactor > 0)) e.push(__('Mesafe katsayısı 0\'dan büyük olmalı.'));
    if (!(q.workDays > 0 && q.workDays <= 366)) e.push(__('Yıllık iş günü 1–366 olmalı.'));
    if (q.hourlyCost !== null && !(q.hourlyCost >= 0)) e.push(__('Saatlik maliyet negatif olamaz.'));
    if (q.pickers !== null && !(q.pickers >= 0)) e.push(__('Toplamacı sayısı 0 veya pozitif olmalı.'));
    if (!(q.shiftHours > 0 && q.shiftHours <= 24)) e.push(__('Vardiya süresi 0–24 saat olmalı.'));
    if (!(q.shiftsPerDay >= 1 && q.shiftsPerDay <= 4)) e.push(__('Günlük vardiya sayısı 1–4 olmalı.'));
    if (!(q.utilization > 0 && q.utilization <= 100)) e.push(__('Verimlilik %1–100 olmalı.'));
    var ids = {};
    q.pickTypes.forEach(function (t, i) {
      var n = __('Toplama tipi {0} ({1}):', [i + 1, t.label || __('adsız')]) + ' ';
      if (!t.label || !String(t.label).trim()) e.push(__('{0}ad boş olamaz.', [n]));
      if (ids[t.id]) e.push(__('{0}kimlik tekrar ediyor.', [n])); ids[t.id] = 1;
      if (t.profile && !q.profiles[t.profile]) e.push(__('{0}ekipman profili bilinmiyor.', [n]));
      ['speedMps', 'perTourSec', 'perStopSec', 'perLineSec', 'perUnitSec', 'perLevelSec', 'batchSize', 'pickers', 'perCaseSec', 'capWeightKg', 'capVolumeL'].forEach(function (k) { if (t[k] !== undefined && t[k] !== null && t[k] !== '' && !(Number(t[k]) >= 0)) e.push(__('{0} 0 veya pozitif olmalı.', [n + FIELD_LABEL[k]])); });
      var sc = t.scope || {};
      if (sc.levelFrom && sc.levelTo && Number(sc.levelFrom) > Number(sc.levelTo)) e.push(__('{0}kat aralığı ters (başlangıç > bitiş).', [n]));
    });
    var zids = {};
    q.zones.forEach(function (z, i) {
      var n = __('Bölge {0} ({1}):', [i + 1, z.name || __('adsız')]) + ' ';
      if (!z.name || !String(z.name).trim()) e.push(__('{0}ad boş olamaz.', [n]));
      if (zids[z.id]) e.push(__('{0}kimlik tekrar ediyor.', [n])); zids[z.id] = 1;
      if (!(z.aisles && String(z.aisles).trim()) && !z.floorId) e.push(__('{0}kapsam yok (koridor listesi veya depo katı girin).', [n]));
      if (z.typeId && !q.pickTypes.some(function (t) { return t.id === z.typeId; })) e.push(__('{0}bağlı toplama tipi bulunamadı.', [n]));
      ['batchSize', 'pickers'].forEach(function (k) { if (z[k] !== undefined && z[k] !== null && z[k] !== '' && !(Number(z[k]) >= 0)) e.push(__('{0} 0 veya pozitif olmalı.', [n + FIELD_LABEL[k]])); });
    });
    return e;
  }

  function partSeconds(t, q) {
    var travelM = t.distance * q.distanceFactor + (q.lateral ? t.lateralM || 0 : 0);
    var travelSec = travelM / q.speedMps + (t.verticalSec || 0);   // R21.7 dikey geçiş süresi ayrıca
    // R10.10 Koli/adet: tam koli olarak alınan miktar koli süresiyle, kalan adet adet süresiyle
    var handlingSec = t.tours * q.perTourSec + (t.stops || 0) * q.perStopSec + t.found * q.perLineSec + ((t.units || 0) - (t.caseUnits || 0)) * q.perUnitSec + (t.cases || 0) * q.perCaseSec + (t.levelSum || 0) * q.perLevelSec;
    return { travelM: travelM, travelSec: travelSec, handlingSec: handlingSec, totalSec: travelSec + handlingSec };
  }

  /**
   * totals: picking.simulate().totals; daysInData: sipariş setinin gün sayısı (tarih varsa).
   * totals.byType varsa her toplama tipi kendi parametreleriyle hesaplanır ve toplanır.
   */
  function compute(totals, params, daysInData) {
    var p = normalize(params), parts = [];
    // R7.25 Bölge kırılımı: bölge (veya bölge × tip) gruplarının her biri kendi tipinin parametreleriyle
    var groups = totals.byGroup && totals.split && totals.split !== 'type' ? totals.byGroup : null;
    if (groups) Object.keys(groups).forEach(function (k) {
      var t = groups[k]; if (!t.tours && !t.found) return;
      var q = forType(p, t.type), sec = partSeconds(t, q);
      parts.push(Object.assign({ id: k, zone: t.zone, type: t.type, label: t.zoneName + (t.type !== '_all' ? ' · ' + q.typeLabel : ''), profile: q.profiles[q.profile].label, speedMps: q.speedMps, totals: t, pickers: t.pickers || ((p.zones.filter(function (z) { return z.id === t.zone; })[0] || {}).pickers) || q.pickers }, sec));
    });
    var byType = groups ? {} : totals.byType && Object.keys(totals.byType).length ? totals.byType : { _all: totals };
    Object.keys(byType).forEach(function (id) {
      var t = byType[id]; if (!t.tours && !t.found) return;
      var q = forType(p, id), sec = partSeconds(t, q);
      parts.push(Object.assign({ id: id, label: q.typeLabel, profile: q.profiles[q.profile].label, speedMps: q.speedMps, totals: t, pickers: q.pickers }, sec));
    });
    var travelM = 0, travelSec = 0, handlingSec = 0;
    parts.forEach(function (x) { travelM += x.travelM; travelSec += x.travelSec; handlingSec += x.handlingSec; });
    var totalSec = travelSec + handlingSec;
    var perOrderSec = totals.orders ? totalSec / totals.orders : 0;
    var dailyOrders = p.ordersPerDay ? Number(p.ordersPerDay) : (totals.ordersInSet || totals.orders) / (daysInData || 1);
    var scale = totals.orders ? dailyOrders / totals.orders : 0;
    var hoursPerDay = totalSec * scale / 3600;
    parts.forEach(function (x) { x.hoursPerDay = x.totalSec * scale / 3600; x.share = totalSec ? x.totalSec / totalSec : 0; x.linesPerHour = x.totalSec ? x.totals.found / (x.totalSec / 3600) : 0; });
    var res = {
      travelM: travelM, travelSec: travelSec, handlingSec: handlingSec, totalSec: totalSec, perOrderSec: perOrderSec,
      travelShare: totalSec ? travelSec / totalSec : 0, dailyOrders: dailyOrders, hoursPerDay: hoursPerDay,
      costPerDay: p.hourlyCost === null ? null : hoursPerDay * p.hourlyCost, costPerYear: p.hourlyCost === null ? null : hoursPerDay * p.hourlyCost * p.workDays, params: p, parts: parts
    };
    res.resources = resources(res, totals, p, scale);
    return res;
  }

  /** R10.8–R10.9: kapasite, gereken toplamacı, gözlenen performans karşılaştırması */
  /**
   * R10.12 Duyarlılık: her süre/hız değeri tek başına ±oran değişirse günlük iş yükü (kişi-saat) ne kadar değişir.
   * Kullanıcıya önce hangi değeri ölçmesi gerektiğini söyler. Toplama tiplerinde tanımlı aynı değer de birlikte oynatılır.
   * Dönüş: [{ key, label, unit, value, deltaH, deltaPct }] etkisi büyükten küçüğe.
   */
  var SENS = [['speedMps', __('Yürüme / sürüş hızı'), __('m/sn')], ['perTourSec', __('Tur başı hazırlık'), __('sn')], ['perStopSec', __('Durak başı konumlanma'), __('sn')],
    ['perLineSec', __('Satır başı alma'), __('sn')], ['perUnitSec', __('Adet başı'), __('sn')], ['perLevelSec', __('Raf katı başı ek süre'), __('sn')], ['distanceFactor', __('Mesafe katsayısı'), '×']];
  function sensitivity(totals, params, daysInData, rate) {
    rate = rate || 0.2;
    var base = compute(totals, params, daysInData), p0 = normalize(params);
    if (!(base.hoursPerDay > 0)) return [];
    return SENS.map(function (f) {
      var q = JSON.parse(JSON.stringify(p0)), k = f[0];
      if (k === 'speedMps') { Object.keys(q.profiles).forEach(function (n) { q.profiles[n].speedMps *= 1 + rate; }); q.pickTypes.forEach(function (t) { if (Number(t.speedMps) > 0) t.speedMps = Number(t.speedMps) * (1 + rate); }); }
      else { q[k] = Number(q[k]) * (1 + rate); q.pickTypes.forEach(function (t) { if (t[k] !== undefined && t[k] !== null && t[k] !== '') t[k] = Number(t[k]) * (1 + rate); }); }
      var h = compute(totals, q, daysInData).hoursPerDay;
      return { key: k, label: f[1], unit: f[2], value: k === 'speedMps' ? p0.profiles[p0.profile].speedMps : p0[k], deltaH: h - base.hoursPerDay, deltaPct: h / base.hoursPerDay - 1 };
    }).filter(function (x) { return Math.abs(x.deltaH) > 1e-9; }).sort(function (a, b) { return Math.abs(b.deltaH) - Math.abs(a.deltaH); });
  }

  function resources(res, totals, p, scale) {
    var util = p.utilization / 100, perShiftH = p.shiftHours * util;
    var dailyLines = totals.found * scale;
    var modelLph = res.totalSec ? totals.found / (res.totalSec / 3600) : 0;
    var r = {
      dailyLines: dailyLines, productiveHoursPerPerson: perShiftH,
      neededPerShift: perShiftH ? res.hoursPerDay / (perShiftH * p.shiftsPerDay) : null,
      modelLinesPerHour: modelLph, modelLinesPerShift: modelLph * perShiftH,
      capacityH: p.pickers ? p.pickers * perShiftH * p.shiftsPerDay : null
    };
    r.load = r.capacityH ? res.hoursPerDay / r.capacityH : null;
    if (p.obsLinesPerShift) {
      r.obsLinesPerShift = Number(p.obsLinesPerShift);
      r.obsGap = r.modelLinesPerShift ? r.obsLinesPerShift / r.modelLinesPerShift - 1 : null;
      r.neededPerShiftObs = dailyLines / (r.obsLinesPerShift * p.shiftsPerDay);
      r.obsWarning = r.obsGap !== null && Math.abs(r.obsGap) > LIMITS.obsGap;
    }
    // Tipe özel toplamacı tanımlıysa tip bazında yük
    res.parts.forEach(function (x) { x.neededPerShift = perShiftH ? x.hoursPerDay / (perShiftH * p.shiftsPerDay) : null; x.load = x.pickers ? x.hoursPerDay / (x.pickers * perShiftH * p.shiftsPerDay) : null; });
    return r;
  }

  /** Hareket maliyeti ve geri dönüş süresi (gün). savingPerDayH: günlük kişi-saat kazancı */
  function moveEconomics(moves, savingPerDayH, params) {
    var p = normalize(params), hours = moves * p.moveMin / 60, cost = p.hourlyCost === null ? null : hours * p.hourlyCost;
    return { hours: hours, cost: cost, paybackDays: savingPerDayH > 0 ? hours / savingPerDayH : null };
  }

  function fmtDuration(sec) {
    if (!isFinite(sec)) return '—';
    if (sec < 90) return __('{0} sn', [Math.round(sec)]);
    if (sec < 5400) return __('{0} dk', [(sec / 60).toFixed(1).replace('.', ',')]);
    return __('{0} sa', [(sec / 3600).toFixed(1).replace('.', ',')]);
  }

  /** Süre, dakikadan: 120 dakikadan kısa "45 dk", uzun "17 sa 9 dk" ("1.029 dk" ilk bakışta okunmuyordu; WDL-05, 24 Aralık 2026) */
  function fmtMinutes(min) {
    if (min === null || min === undefined || !isFinite(min)) return '—';
    var m = Math.round(Math.abs(min)), e = min < 0 && m ? '−' : '';
    return e + (m < 120 ? __('{0} dk', [m]) : m % 60 ? __('{0} sa {1} dk', [Math.floor(m / 60), m % 60]) : __('{0} sa', [m / 60]));
  }

  WDL.timeModel = { partSeconds: partSeconds, sensitivity: sensitivity, LIMITS: LIMITS, capByType: capByType, DEFAULTS: DEFAULTS, TYPE_PRESETS: TYPE_PRESETS, forType: forType, normalize: normalize, check: check, compute: compute, moveEconomics: moveEconomics, fmtDuration: fmtDuration, fmtMinutes: fmtMinutes };
})(globalThis.WDL = globalThis.WDL || {});
