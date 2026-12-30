/*
 * WDL — JSON yedek / geri yükleme sözleşmesi
 *
 * Paket biçimi (Python + SQLite geçişinde aynen okunabilecek veri sözleşmesi):
 * {
 *   "format": "wdl-plan-bundle",
 *   "schemaVersion": 1,
 *   "exportedAt": ISO tarih,
 *   "app": "WDL 0.1.2",
 *   "plan": { ...Plan },
 *   "history": { nodes, current, seq }   // isteğe bağlı
 * }
 */
(function (WDL) {
  'use strict';
  var M = WDL.model, H = WDL.history;

  var APP_VERSION = 'WDL 0.1.2';

  function exportBundle(plan, history) {
    return {
      format: 'wdl-plan-bundle',
      schemaVersion: M.SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      app: APP_VERSION,
      plan: plan,
      history: history || null
    };
  }

  /** Şema geçişleri: eski yedekler okunurken güncel şemaya getirilir (model.migratePlan). */
  function migrate(bundle) {
    if (bundle.schemaVersion > M.SCHEMA_VERSION)
      throw new Error(__('Bu yedek daha yeni bir WDL sürümüyle oluşturulmuş (şema {0}). Uygulamayı güncelleyin.', [bundle.schemaVersion]));
    if (bundle.plan && typeof bundle.plan === 'object') {
      if (!bundle.plan.schemaVersion) bundle.plan.schemaVersion = bundle.schemaVersion || 1;
      if (bundle.plan.objects) M.migratePlan(bundle.plan);
    }
    bundle.schemaVersion = M.SCHEMA_VERSION;
    return bundle;
  }

  function checkPlan(p) {
    var errs = [];
    if (!p || typeof p !== 'object') return [__('Plan bulunamadı.')];
    if (!p.id) errs.push(__('Plan kimliği eksik.'));
    if (!p.site || !(p.site.width > 0) || !(p.site.depth > 0)) errs.push(__('Depo ölçüleri eksik veya geçersiz.'));
    if (!p.objects || typeof p.objects !== 'object') errs.push(__('Nesne listesi eksik.'));
    else Object.keys(p.objects).forEach(function (k) {
      var o = p.objects[k];
      if (!o || o.id !== k) errs.push(__('Nesne kimliği tutarsız: {0}', [k]));
      else if (!M.TYPES[o.type]) errs.push(__('Bilinmeyen nesne tipi: {0} ({1})', [o.type, k]));
    });
    if (!p.groups) p.groups = {};
    if (!p.addresses) p.addresses = {};
    if (!p.settings) p.settings = { gridStep: 0.5, snap: true };
    // Ekrandan giriş denetleniyor, yedekten gelen −5 taşıyıcı toplamı −16.050 yapıyordu (30 Aralık 2026)
    errs = errs.concat(WDL.capacity.checkPlan(p));
    return errs.slice(0, 10);
  }

  /*
   * Kullanıcı kararı (19 Aralık 2026): içe aktarılan planda bilinmeyen alan alt türü "other" (Diğer operasyon alanı) olur;
   * izin verilen harflerin ([A-Za-z0-9_-]) dışında harf taşıyan nesne ya da plan kimliğine yeni kimlik verilir ve bu, plana
   * bağlı her yerde (adres rackId/aisleId, raf yüzü, grup, "|" ile birleşik anahtarlar, geri alma geçmişi) aynı anda değişir.
   * Tek giriş noktasında temizlenen veri bütün çizimleri (SVG, 3B, rapor, MCP) birden korur. Dönüş: kullanıcıya iletiler.
   */
  var ID_OK = /^[A-Za-z0-9_-]{1,80}$/;
  function remapIds(root, map) {
    function str(v) {
      if (Object.prototype.hasOwnProperty.call(map, v)) return map[v];
      if (v.indexOf('|') >= 0) return v.split('|').map(function (x) { return Object.prototype.hasOwnProperty.call(map, x) ? map[x] : x; }).join('|');
      return v;
    }
    (function walk(x) {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { for (var i = 0; i < x.length; i++) { if (typeof x[i] === 'string') x[i] = str(x[i]); else walk(x[i]); } return; }
      Object.keys(x).forEach(function (k) {
        var v = x[k], nk = str(k);
        if (typeof v === 'string') v = str(v); else walk(v);
        if (nk !== k) delete x[k];
        x[nk] = v;
      });
    })(root);
  }
  function sanitizeImport(bundle, extraRoots) {
    var p = bundle.plan, map = {}, sub = 0, ids = 0;
    Object.keys(p.objects).forEach(function (k) {
      var o = p.objects[k];
      if (o.type === 'area' && !Object.prototype.hasOwnProperty.call(M.AREA_SUBTYPES, o.subtype)) { o.subtype = 'other'; sub++; }
      if (!ID_OK.test(k)) { map[k] = WDL.util.newId(o.type); ids++; }
    });
    if (typeof p.id !== 'string' || !ID_OK.test(p.id)) { if (typeof p.id === 'string') map[p.id] = WDL.util.newId('plan'); else p.id = WDL.util.newId('plan'); ids++; }
    if (ids) [bundle].concat(extraRoots || []).forEach(function (r) { remapIds(r, map); });
    var notes = [];
    if (sub) notes.push(__('{0} bilinmeyen alan türü "Diğer operasyon alanı" yapıldı.', [sub]));
    if (ids) notes.push(__('İzin verilmeyen harf taşıyan {0} kimliğe yeni kimlik verildi.', [ids]));
    return notes;
  }

  /** JSON metni veya nesnesi → { plan, history, notes }. Hatalıysa açıklayıcı hata fırlatır. */
  function importBundle(input) {
    var b;
    try { b = typeof input === 'string' ? JSON.parse(input) : input; }
    catch (e) { throw new Error(__('Dosya okunamadı: geçerli JSON değil.')); }
    if (!b || b.format !== 'wdl-plan-bundle') throw new Error(__('Bu dosya bir WDL plan yedeği değil (format alanı "wdl-plan-bundle" olmalı).'));
    b = migrate(b);
    var errs = checkPlan(b.plan);
    if (errs.length) throw new Error(__('Yedek dosyası doğrulanamadı:\n- {0}', [errs.join('\n- ')]));
    var notes = sanitizeImport(b);
    var history = b.history;
    if (!history || !history.nodes || !history.nodes.root || !history.nodes[history.current]) history = H.createHistory();
    return { plan: b.plan, history: history, notes: notes };
  }

  WDL.serialization = { APP_VERSION: APP_VERSION, exportBundle: exportBundle, importBundle: importBundle, checkPlan: checkPlan, sanitizeImport: sanitizeImport };
})(globalThis.WDL = globalThis.WDL || {});
