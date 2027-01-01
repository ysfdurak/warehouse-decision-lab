/*
 * WDL — Uygulama durumu (tek doğruluk kaynağı)
 * Arayüz bileşenleri planı doğrudan değiştirmez; store.exec(komut) çağırır.
 * store: geçmişe ekler → doğrular → otomatik taslak kaydı planlar → 'change' olayı yayınlar.
 */
(function (WDL) {
  'use strict';
  var H = WDL.history, V = WDL.validation, O = WDL.ops;

  var listeners = {};
  var saveTimer = null, stockTimer = null;

  /** Bu işlem adres/stok katmanını etkiler mi? (adres, raf, koridor, plan ayarı değişikliği) */
  function nodeAffectsAddressLayer(node) {
    return (node.patches || []).some(function (p) {
      if (p.coll === 'addresses' || p.coll === 'plan') return true;
      if (p.coll !== 'objects') return false;
      var o = p.after || p.before; return o && (o.type === 'rack' || o.type === 'aisle');
    });
  }

  var store = {
    activeFloor: null,      // R21 etkin kat (null = ilk kat)
    showGhost: true,        // diğer katlar soluk görünsün
    floorId: function () { var fl = WDL.model.floorsOf(this.plan); return this.activeFloor && fl.some(function (f) { return f.id === store.activeFloor; }) ? this.activeFloor : fl[0].id; },
    onActiveFloor: function (o) { return WDL.model.onFloor(this.plan, o, this.floorId()); },
    state: null,          // { plan, history }
    selection: [],        // seçili nesne kimlikleri
    issues: [],
    issueIndex: {},       // objectId → 'error' | 'warning'
    addressIndex: {},     // rackId → adres listesi
    stock: null,          // { plan: StockSet, history } — plandan bağımsız stok seti (history modülü 'plan' anahtarını kullanır)
    occupancy: null,      // stock.occupancy sonucu (adres başına durum)
    rackOccupancy: {},    // rackId → { cap, placed, over }
    showOccupancy: false, // planda doluluk görünümü
    stockSaveState: 'idle',
    assetCache: {},       // assetId → dataURL (plan altlığı görselleri)
    saveState: 'idle',    // idle | dirty | saving | saved | error
    lastSaved: null,

    on: function (evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); },
    emit: function (evt, data) { (listeners[evt] || []).forEach(function (fn) { try { fn(data); } catch (e) { console.error(e); } }); },

    get plan() { return this.state && this.state.plan; },
    isLocked: function () { return !!(this.plan && this.plan.status === 'approved'); },

    load: function (plan, history, kayitDamgasi) {
      // kayitDamgasi: kayıttan açıldıysa updatedAt; başka sekmenin kaydını ezmemek için. Planla birlikte durur: başka plana geçilse de sıradaki kaydı doğru denetlenir
      this.state = { plan: plan, history: history || H.createHistory(), kayitDamgasi: kayitDamgasi || null };
      this.selection = [];
      this.stock = null; this.showOccupancy = false; // stok seti plan soyuna göre ayrıca yüklenir (app.loadStockFor)
      this.revalidate(true);
      this.emit('load');
      this.emit('change', { reason: 'load' });
    },

    /** Komut uygula. Kilitli planda düzenleme yapılamaz. */
    exec: function (cmd, opts) {
      opts = opts || {};
      if (!cmd || !cmd.patches || !cmd.patches.length) return null;
      if (this.isLocked() && !opts.allowLocked) {
        this.emit('toast', { text: __('Onaylı plan kilitli. Değişiklik için "Taslak kopya oluştur" kullanın.') });
        return null;
      }
      var node = H.execute(this.state, cmd);
      this.plan.updatedAt = new Date().toISOString();
      this.pruneSelection();
      this.afterChange('exec', node);
      return node;
    },
    undo: function () { if (this.isLocked()) return; var n = H.undo(this.state); if (n) { this.pruneSelection(); this.afterChange('undo', n); } return n; },
    redo: function () { if (this.isLocked()) return; var n = H.redo(this.state); if (n) { this.pruneSelection(); this.afterChange('redo', n); } return n; },
    jumpTo: function (id) { if (this.isLocked()) return; if (H.jumpTo(this.state, id)) { this.pruneSelection(); this.afterChange('jump'); } },
    canUndo: function () { return !this.isLocked() && H.canUndo(this.state); },
    canRedo: function () { return !this.isLocked() && H.canRedo(this.state); },

    pruneSelection: function () {
      var objs = this.plan.objects;
      this.selection = this.selection.filter(function (id) { return !!objs[id]; });
    },

    setSelection: function (ids) {
      this.selection = (ids || []).filter(function (id, i, a) { return a.indexOf(id) === i; });
      this.emit('selection');
    },

    /**
     * Doğrulama (performans: artımlı). Fiziksel kurallar her değişiklikte çalışır (hızlı).
     * Adres katmanı ve stok katmanı yalnız adresleri/rafları/koridorları/plan ayarlarını/stoku etkileyen
     * bir değişiklikte yeniden hesaplanır; aksi halde önceki sonuç kullanılır.
     * full = true → her şey yeniden (plan yükleme, geçmişte atlama).
     */
    _cache: null,
    revalidate: function (full, node, stockChanged) {
      var plan = this.plan, c = this._cache;
      var affects = full || !c || !node || nodeAffectsAddressLayer(node);
      var phys = V.validatePlan(plan, { skipAddressLayer: true });
      if (affects) c = this._cache = { addr: WDL.addressing ? WDL.addressing.validate(plan) : [], stock: null };
      this.issues = phys.concat(c.addr);
      if (this.stock && WDL.stock) {
        if (affects || stockChanged || !c.stock) {
          var eff = WDL.capacity.resolver(plan), occ = WDL.stock.occupancy(plan, this.stock.plan, eff), ro = {};
          Object.values(plan.addresses || {}).forEach(function (a) {
            if (!a.rackId || a.status === 'inactive') return;
            var x = ro[a.rackId] = ro[a.rackId] || { cap: 0, placed: 0, over: 0 };
            var o = occ.byAddress[a.id];
            x.cap += eff(a).carriers;
            if (o) { x.placed += o.carriers.length; if (o.state === 'over') x.over++; }
          });
          c.stock = { issues: WDL.stock.validate(plan, this.stock.plan, phys, occ, eff), occ: occ, ro: ro };
        }
        this.issues = this.issues.concat(c.stock.issues);
        this.occupancy = c.stock.occ; this.rackOccupancy = c.stock.ro;
      } else { this.occupancy = null; this.rackOccupancy = {}; }
      var idx = {};
      this.issues.forEach(function (is) {
        is.objectIds.forEach(function (id) { if (idx[id] !== 'error') idx[id] = is.severity === 'error' ? 'error' : (is.severity === 'warning' ? 'warning' : idx[id]); });
      });
      this.issueIndex = idx;
      this.addressIndex = WDL.addressing ? WDL.addressing.indexByRack(this.plan) : {};
    },

    /** Fiziksel plan doğrulaması (stok katmanı hariç) — plan onayı buna bakar. */
    physicalIssues: function () { return this.issues.filter(function (i) { return i.layer !== 'stock'; }); },

    // ---------------- Stok seti ----------------
    loadStock: function (set, history, damga) {
      this.stokDamgasi = damga || null;   // kayıttan açıldıysa updatedAt; başka sekmenin kaydını ezmemek için
      this.stock = set ? { plan: set, history: history || H.createHistory() } : null;
      this.revalidate(false, null, true);
      this.emit('stockchange'); this.emit('change', { reason: 'stock-load' });
    },
    execStock: function (cmd) {
      if (!this.stock || !cmd || !cmd.patches || !cmd.patches.length) return null;
      var node = H.execute(this.stock, cmd);
      this.afterStockChange(); return node;
    },
    undoStock: function () { if (this.stock && H.undo(this.stock)) this.afterStockChange(); },
    redoStock: function () { if (this.stock && H.redo(this.stock)) this.afterStockChange(); },
    afterStockChange: function () {
      this.stock.plan.updatedAt = new Date().toISOString();
      H.compact(this.stock.history, 400, 300);
      this.revalidate(false, { patches: [] }, true); this.scheduleStockSave();
      this.emit('stockchange'); this.emit('change', { reason: 'stock' });
    },
    scheduleStockSave: function () {
      var self = this; this.stockSaveState = 'dirty';
      clearTimeout(stockTimer);
      stockTimer = setTimeout(function () { self.saveStockNow(); }, 600);
    },
    saveStockNow: function () {
      var self = this; clearTimeout(stockTimer);
      if (!this.stock) return Promise.resolve();
      var set = this.stock.plan, history = this.stock.history;
      // Kayıtlar sıraya girer: öncekinin damgası dönmeden yenisi başlarsa kendi kaydımız "başka sekme" sanılırdı
      return this.stokKaydi = (this.stokKaydi || Promise.resolve()).then(function () {
        return WDL.db.saveStock(set, history, self.stock && self.stock.plan === set ? self.stokDamgasi : null);
      }).then(function (sonuc) {
        if (sonuc && sonuc.cakisma) {
          self.stockSaveState = 'error';
          self.emit('toast', { text: __('Bu stok seti başka bir sekmede değiştirildi; bu sekmedeki değişiklik kaydedilmedi. Son hâli görmek için sayfayı yenileyin.'), error: true });
          return null;
        }
        if (self.stock && self.stock.plan === set) self.stokDamgasi = sonuc;
        self.stockSaveState = 'saved';
        return set.lineageId ? WDL.db.setSetting('stock:' + set.lineageId, set.id) : null;
      }).catch(function (e) { self.stockSaveState = 'error'; self.emit('toast', { text: __('Stok kaydı başarısız: {0}', [e && e.message || e]) }); });
    },

    afterChange: function (reason, node) {
      if (H.compact(this.state.history, 400, 300)) this.emit('toast', { text: __('İşlem geçmişi 300 adıma sıkıştırıldı; daha eski adımlar özetlendi.') });
      else if (H.compactBySize(this.state.history, 150000, 5)) this.emit('toast', { text: __('İşlem geçmişi boyut sınırını aştı (büyük adres işlemleri); en eski adımlar özetlendi.') });
      // Adres kodları değiştiyse stok setindeki "son bilinen kod" alanını eşitle (bağ zaten kimlikle)
      if (this.stock && node && node.type === 'address' && WDL.stock) {
        var sync = WDL.stock.syncCodesCommand(this.stock.plan, this.plan);
        if (sync.patches.length) { H.execute(this.stock, sync); this.scheduleStockSave(); }
      }
      this.revalidate(reason === 'jump' || reason === 'load', node, false);
      this.scheduleSave();
      this.emit('change', { reason: reason, node: node });
    },

    scheduleSave: function () {
      var self = this;
      this.saveState = 'dirty'; this.emit('save');
      clearTimeout(saveTimer);
      // Büyük planlarda kayıt daha seyrek (kayıt sırasında ana akış kısa süre bekler)
      var n = Object.keys(this.plan.addresses || {}).length, delay = n > 20000 ? 4000 : n > 5000 ? 1500 : 600;
      saveTimer = setTimeout(function () { self.saveNow(); }, delay);
    },

    saveNow: function () {
      var self = this, st = this.state, b = this.bekleyenKayit;
      clearTimeout(saveTimer);
      if (!st) return Promise.resolve();
      this.saveState = 'saving'; this.emit('save');
      // Kayıtlar sıraya girer: öncekinin damgası dönmeden yenisi başlarsa (Ctrl+S basılı tutulunca) kendi kaydımız "başka sekme"
      // sanılırdı. Sırada bekleyen kayıt planın son hâlini yazar; aynı plan için ikinci kez sıraya girilmez.
      if (b && b.st === st) return b.soz;
      b = this.bekleyenKayit = { st: st };
      return b.soz = this.planKaydi = (this.planKaydi || Promise.resolve()).then(function () {
        if (self.bekleyenKayit === b) self.bekleyenKayit = null;
        return WDL.db.savePlan(st.plan, st.history, st.kayitDamgasi);
      }).then(function (sonuc) {
        if (sonuc && sonuc.cakisma) {
          // Plan başka sekmede kaydedilmiş: üzerine yazılmaz, kullanıcıya söylenir (son hâl yenileyince açılır)
          self.saveState = 'error'; self.emit('save');
          self.emit('toast', { text: __('Bu plan başka bir sekmede değiştirildi; bu sekmedeki değişiklik kaydedilmedi. Son hâli görmek için sayfayı yenileyin.'), error: true });
          return;
        }
        st.kayitDamgasi = sonuc;
        if (self.state !== st) return; // bu arada başka plan açıldı
        self.saveState = 'saved'; self.lastSaved = new Date();
        return WDL.db.setSetting('lastPlanId', st.plan.id).then(function () { self.emit('save'); });
      }).catch(function (e) {
        self.saveState = 'error'; self.emit('save');
        self.emit('toast', { text: __('Yerel kayıt başarısız: {0}. JSON yedek almanız önerilir.', [e && e.message || e]) });
      });
    },

    /** Operasyon kısayolları */
    deleteSelection: function () {
      if (!this.selection.length) return;
      var cmd = O.deleteObjects(this.plan, this.selection);
      if (this.exec(cmd)) {
        var imp = cmd.impact, msg = __('{0} nesne silindi.', [cmd.patches.filter(function (p) { return p.coll === 'objects' && !p.after; }).length]);
        if (imp.affectedRacks.length) msg += ' ' + __('{0} rafın koridor bağlantısı kaldırıldı.', [imp.affectedRacks.length]);
        if (imp.addressRefs) msg += ' ' + __('{0} adres rafsız kaldı (Doğrulama ve Adres Yönetimi\'nde görünür).', [imp.addressRefs]);
        this.emit('toast', { text: msg, undo: true });
      }
    },
    duplicateSelection: function () {
      if (!this.selection.length) return;
      var step = (this.plan.settings && this.plan.settings.gridStep) || 0.5;
      var off = Math.max(1, step);
      var cmd = O.duplicate(this.plan, this.selection, { x: off, y: off });
      if (this.exec(cmd)) this.setSelection(cmd.newIds);
    }
  };

  WDL.store = store;
})(globalThis.WDL = globalThis.WDL || {});
