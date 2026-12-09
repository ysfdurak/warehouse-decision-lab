/*
 * WDL — JSON yedek / geri yükleme sözleşmesi
 *
 * Paket biçimi (Python + SQLite geçişinde aynen okunabilecek veri sözleşmesi):
 * {
 *   "format": "wdl-plan-bundle",
 *   "schemaVersion": 1,
 *   "exportedAt": ISO tarih,
 *   "app": "WDL 0.1.0",
 *   "plan": { ...Plan },
 *   "history": { nodes, current, seq }   // isteğe bağlı
 * }
 */
(function (WDL) {
  'use strict';
  var M = WDL.model, H = WDL.history;

  var APP_VERSION = 'WDL 0.1.0';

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
      throw new Error('Bu yedek daha yeni bir WDL sürümüyle oluşturulmuş (şema ' + bundle.schemaVersion + '). Uygulamayı güncelleyin.');
    if (bundle.plan && typeof bundle.plan === 'object') {
      if (!bundle.plan.schemaVersion) bundle.plan.schemaVersion = bundle.schemaVersion || 1;
      if (bundle.plan.objects) M.migratePlan(bundle.plan);
    }
    bundle.schemaVersion = M.SCHEMA_VERSION;
    return bundle;
  }

  function checkPlan(p) {
    var errs = [];
    if (!p || typeof p !== 'object') return ['Plan bulunamadı.'];
    if (!p.id) errs.push('Plan kimliği eksik.');
    if (!p.site || !(p.site.width > 0) || !(p.site.depth > 0)) errs.push('Depo ölçüleri eksik veya geçersiz.');
    if (!p.objects || typeof p.objects !== 'object') errs.push('Nesne listesi eksik.');
    else Object.keys(p.objects).forEach(function (k) {
      var o = p.objects[k];
      if (!o || o.id !== k) errs.push('Nesne kimliği tutarsız: ' + k);
      else if (!M.TYPES[o.type]) errs.push('Bilinmeyen nesne tipi: ' + o.type + ' (' + k + ')');
    });
    if (!p.groups) p.groups = {};
    if (!p.addresses) p.addresses = {};
    if (!p.settings) p.settings = { gridStep: 0.5, snap: true };
    return errs.slice(0, 10);
  }

  /** JSON metni veya nesnesi → { plan, history }. Hatalıysa açıklayıcı hata fırlatır. */
  function importBundle(input) {
    var b;
    try { b = typeof input === 'string' ? JSON.parse(input) : input; }
    catch (e) { throw new Error('Dosya geçerli bir JSON değil: ' + e.message); }
    if (!b || b.format !== 'wdl-plan-bundle') throw new Error('Bu dosya bir WDL plan yedeği değil (format alanı "wdl-plan-bundle" olmalı).');
    b = migrate(b);
    var errs = checkPlan(b.plan);
    if (errs.length) throw new Error('Yedek dosyası doğrulanamadı:\n- ' + errs.join('\n- '));
    var history = b.history;
    if (!history || !history.nodes || !history.nodes.root || !history.nodes[history.current]) history = H.createHistory();
    return { plan: b.plan, history: history };
  }

  WDL.serialization = { APP_VERSION: APP_VERSION, exportBundle: exportBundle, importBundle: importBundle, checkPlan: checkPlan };
})(globalThis.WDL = globalThis.WDL || {});
