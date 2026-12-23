/*
 * WDL — Yerel depolama (IndexedDB)
 *
 * Veritabanı: "wdl-local", sürüm 1
 *   plans    : { id, name, kind, status, version, updatedAt, plan, history }
 *   settings : { key, value }   (ör. lastPlanId, stock:<lineageId>)
 *   stock    : { id, name, lineageId, updatedAt, set, history }   — stok setleri plandan bağımsız (sürüm 2)
 *   orders   : sipariş setleri (sürüm 3)       scenarios : adresleme senaryoları (sürüm 3)
 *
 * Veriler YALNIZCA bu tarayıcıda tutulur; hiçbir sunucuya gönderilmez.
 * Not: IndexedDB şifreli değildir. Şifreleme/yetkilendirme kararı henüz verilmedi.
 * IndexedDB kullanılamazsa (ör. bazı gizli pencere modları) bellek içi yedek devreye girer
 * ve arayüz kullanıcıyı JSON yedek almaya yönlendirir.
 */
(function (WDL) {
  'use strict';
  var DB_NAME = 'wdl-local', DB_VER = 4;
  var dbp = null;
  var memory = { plans: {}, settings: {}, stock: {}, orders: {}, scenarios: {}, assets: {} };
  var mode = 'unknown'; // indexeddb | memory

  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve) {
      try {
        if (!globalThis.indexedDB) { mode = 'memory'; return resolve(null); }
        var req = indexedDB.open(DB_NAME, DB_VER);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains('plans')) db.createObjectStore('plans', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
          if (!db.objectStoreNames.contains('stock')) db.createObjectStore('stock', { keyPath: 'id' });   // v2: stok setleri (plandan bağımsız)
          if (!db.objectStoreNames.contains('orders')) db.createObjectStore('orders', { keyPath: 'id' }); // v3: sipariş setleri
          if (!db.objectStoreNames.contains('scenarios')) db.createObjectStore('scenarios', { keyPath: 'id' }); // v3: simülasyon senaryoları
          if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets', { keyPath: 'id' });       // v4: plan altlığı görselleri
        };
        req.onsuccess = function () { mode = 'indexeddb'; resolve(req.result); };
        req.onerror = function () { mode = 'memory'; resolve(null); };
        req.onblocked = function () { mode = 'memory'; resolve(null); };
      } catch (e) { mode = 'memory'; resolve(null); }
    });
    return dbp;
  }

  function tx(store, rw, fn) {
    return open().then(function (db) {
      if (!db) return fn(null);
      return new Promise(function (resolve, reject) {
        var t = db.transaction(store, rw ? 'readwrite' : 'readonly');
        var s = t.objectStore(store);
        var result;
        Promise.resolve(fn(s)).then(function (r) { result = r; });
        t.oncomplete = function () { resolve(result); };
        t.onerror = function () { reject(t.error || new Error('IndexedDB işlemi başarısız')); };
        t.onabort = function () { reject(t.error || new Error('IndexedDB işlemi iptal edildi (depolama kotası dolmuş olabilir)')); };
      });
    });
  }

  function reqP(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }

  // beklenen: bu sekmenin son okuduğu/yazdığı kaydın updatedAt'i. Kayıttaki farklıysa plan başka sekmede kaydedilmiştir:
  // üzerine yazılmaz, { cakisma: <kayıttaki updatedAt> } döner (iki sekme, ekran testi iki_sekme, 20 Aralık 2026).
  function savePlan(plan, history, beklenen) {
    var rec = {
      id: plan.id, name: plan.name, kind: plan.kind, status: plan.status, version: plan.version,
      updatedAt: new Date().toISOString(), plan: plan, history: history
    };
    var cakisiyor = function (eski) { return !!(beklenen && eski && eski.updatedAt !== beklenen); };
    return tx('plans', true, function (s) {
      if (!s) {
        if (cakisiyor(memory.plans[rec.id])) return { cakisma: memory.plans[rec.id].updatedAt };
        memory.plans[rec.id] = JSON.parse(JSON.stringify(rec)); return rec.updatedAt;
      }
      if (!beklenen) { s.put(rec); return rec.updatedAt; }
      return reqP(s.get(rec.id)).then(function (eski) {
        if (cakisiyor(eski)) return { cakisma: eski.updatedAt };
        s.put(rec); return rec.updatedAt;
      });
    });
  }

  function loadPlan(id) {
    return tx('plans', false, function (s) {
      if (!s) return memory.plans[id] ? JSON.parse(JSON.stringify(memory.plans[id])) : null;
      return reqP(s.get(id));
    });
  }

  function listPlans() {
    return tx('plans', false, function (s) {
      var all = !s ? Object.values(memory.plans) : null;
      var p = s ? reqP(s.getAll()) : Promise.resolve(all);
      return p.then(function (rows) {
        return (rows || []).map(function (r) {
          return { id: r.id, name: r.name, kind: r.kind, status: r.status, version: r.version, updatedAt: r.updatedAt,
            objectCount: Object.keys((r.plan && r.plan.objects) || {}).length };
        }).sort(function (a, b) { return a.updatedAt < b.updatedAt ? 1 : -1; });
      });
    });
  }

  function deletePlan(id) {
    return tx('plans', true, function (s) { if (!s) { delete memory.plans[id]; return true; } s.delete(id); return true; });
  }

  function getSetting(key) {
    return tx('settings', false, function (s) {
      if (!s) return memory.settings[key];
      return reqP(s.get(key)).then(function (r) { return r ? r.value : undefined; });
    });
  }

  function setSetting(key, value) {
    return tx('settings', true, function (s) { if (!s) { memory.settings[key] = value; return true; } s.put({ key: key, value: value }); return true; });
  }

  /** beklenen: bu sekmenin son bildiği updatedAt; kayıtta başkası varsa üzerine yazılmaz, { cakisma } döner (savePlan ile aynı kural; denetim WDL-01). */
  function saveStock(set, history, beklenen) {
    var rec = { id: set.id, name: set.name, lineageId: set.lineageId, updatedAt: new Date().toISOString(), set: set, history: history };
    var cakisiyor = function (eski) { return !!(beklenen && eski && eski.updatedAt !== beklenen); };
    return tx('stock', true, function (s) {
      if (!s) {
        if (cakisiyor(memory.stock[rec.id])) return { cakisma: memory.stock[rec.id].updatedAt };
        memory.stock[rec.id] = JSON.parse(JSON.stringify(rec)); return rec.updatedAt;
      }
      if (!beklenen) { s.put(rec); return rec.updatedAt; }
      return reqP(s.get(rec.id)).then(function (eski) {
        if (cakisiyor(eski)) return { cakisma: eski.updatedAt };
        s.put(rec); return rec.updatedAt;
      });
    });
  }
  function loadStock(id) {
    return tx('stock', false, function (s) { if (!s) return memory.stock[id] ? JSON.parse(JSON.stringify(memory.stock[id])) : null; return reqP(s.get(id)); });
  }
  function listStock() {
    return tx('stock', false, function (s) {
      var p = s ? reqP(s.getAll()) : Promise.resolve(Object.values(memory.stock));
      return p.then(function (rows) {
        return (rows || []).map(function (r) { return { id: r.id, name: r.name, lineageId: r.lineageId, updatedAt: r.updatedAt, carriers: Object.keys((r.set && r.set.carriers) || {}).length }; })
          .sort(function (a, b) { return a.updatedAt < b.updatedAt ? 1 : -1; });
      });
    });
  }
  function deleteStock(id) { return tx('stock', true, function (s) { if (!s) { delete memory.stock[id]; return true; } s.delete(id); return true; }); }

  /** Genel amaçlı kayıt işlemleri (orders, scenarios). */
  function put(store, rec) { return tx(store, true, function (s) { if (!s) { memory[store][rec.id || rec.key] = JSON.parse(JSON.stringify(rec)); return true; } s.put(rec); return true; }); }
  function get(store, id) { return tx(store, false, function (s) { if (!s) return memory[store][id] ? JSON.parse(JSON.stringify(memory[store][id])) : null; return reqP(s.get(id)); }); }
  function all(store) { return tx(store, false, function (s) { if (!s) return Object.values(memory[store]).map(function (r) { return JSON.parse(JSON.stringify(r)); }); return reqP(s.getAll()); }); }
  function del(store, id) { return tx(store, true, function (s) { if (!s) { delete memory[store][id]; return true; } s.delete(id); return true; }); }

  WDL.db = {
    put: put, get: get, all: all, del: del,
    saveStock: saveStock, loadStock: loadStock, listStock: listStock, deleteStock: deleteStock,
    open: open, savePlan: savePlan, loadPlan: loadPlan, listPlans: listPlans, deletePlan: deletePlan,
    getSetting: getSetting, setSetting: setSetting, mode: function () { return mode; }
  };
})(globalThis.WDL = globalThis.WDL || {});
