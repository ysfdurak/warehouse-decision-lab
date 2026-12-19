/*
 * WDL — Tam çalışma alanı yedeği (P1.4)
 * Tek dosyada: tüm planlar (geçmişleriyle), stok setleri, sipariş setleri, senaryolar, altlık görselleri, ayarlar.
 * Biçim: { format: "wdl-workspace-bundle", schemaVersion: 1, exportedAt, app, plans[], stock[], orders[], scenarios[], assets[], settings[] }
 * Geri yükleme "birleştir" modunda çalışır: aynı kimlikli kayıt varsa korunur (ezilmez), yalnız eksikler eklenir.
 * "Üzerine yaz" modunda aynı kimlikliler değiştirilir — ONAYLI planlar her durumda korunur.
 */
(function (WDL) {
  'use strict';
  var STORES = ['plans', 'stock', 'orders', 'scenarios', 'assets', 'settings'];

  function exportAll() {
    var p = WDL.store.state ? WDL.store.saveNow() : Promise.resolve();
    return p.then(function () { return WDL.store.stock ? WDL.store.saveStockNow() : null; }).then(function () {
      return Promise.all(STORES.map(function (s) { return WDL.db.all(s); }));
    }).then(function (r) {
      var b = { format: 'wdl-workspace-bundle', schemaVersion: 1, exportedAt: new Date().toISOString(), app: WDL.serialization.APP_VERSION };
      STORES.forEach(function (s, i) { b[s] = r[i] || []; });
      return b;
    });
  }

  function summary(b) { var o = {}; STORES.forEach(function (s) { o[s] = (b[s] || []).length; }); return o; }

  function check(b) {
    if (!b || b.format !== 'wdl-workspace-bundle') throw new Error(__('Bu dosya bir WDL tam yedeği değil (format "wdl-workspace-bundle" olmalı).'));
    (b.plans || []).forEach(function (r) { var e = WDL.serialization.checkPlan(r.plan); if (e.length) throw new Error(__('Plan {0}: {1}', [r.id, e[0]])); });
    // Karar 19 Aralık 2026: bilinmeyen alt tür ve tuhaf kimlik tek giriş noktasında temizlenir (kimlik bütün yedekte birlikte değişir)
    var notes = [];
    (b.plans || []).forEach(function (r) { notes = notes.concat(WDL.serialization.sanitizeImport({ plan: r.plan }, [b])); });
    b.__notes = notes;
    (b.stock || []).forEach(function (r) { WDL.stock.checkSet(r.set); });
    return b;
  }

  /** mode: 'merge' | 'overwrite'. Dönüş: { added, skipped, overwritten } */
  function importAll(b, mode) {
    check(b);
    var res = { added: 0, skipped: 0, overwritten: 0, notes: b.__notes || [] };
    delete b.__notes;
    return Promise.all(STORES.map(function (s) { return WDL.db.all(s); })).then(function (cur) {
      var jobs = [];
      STORES.forEach(function (s, i) {
        var have = {}; (cur[i] || []).forEach(function (r) { have[r.id || r.key] = r; });
        (b[s] || []).forEach(function (r) {
          var k = r.id || r.key, ex = have[k];
          if (s === 'plans') WDL.model.migratePlan(r.plan);
          if (!ex) { res.added++; jobs.push(WDL.db.put(s, r)); return; }
          var protectedPlan = s === 'plans' && ex.plan && ex.plan.status === 'approved';
          if (mode === 'overwrite' && !protectedPlan) { res.overwritten++; jobs.push(WDL.db.put(s, r)); } else res.skipped++;
        });
      });
      return Promise.all(jobs).then(function () { return res; });
    });
  }

  WDL.workspace = { exportAll: exportAll, importAll: importAll, check: check, summary: summary, STORES: STORES };
})(globalThis.WDL = globalThis.WDL || {});
