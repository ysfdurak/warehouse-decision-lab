/*
 * WDL — Stok seti: taşıyıcı (palet/kutu), SKU, doluluk, stok doğrulaması (Aşama 3)
 *
 * Stok verisi fiziksel plandan BAĞIMSIZ saklanır (ayrı kayıt, ayrı geçmiş, ayrı yedek).
 * Böylece onaylı/kilitli bir planda da günlük stok güncellenebilir.
 *
 * StockSet {
 *   format: "wdl-stock-set", schemaVersion: 1, id, name, lineageId (bağlı plan soyu), createdAt, updatedAt,
 *   settings: { multiSkuPerCarrier: false },
 *   skus:     { [kod]: { code, name, unit, lengthCm, widthCm, heightCm, weightKg, category } },   SKU ana verisi (P2.7)
 *   carriers: { [taşıyıcıKimliği]: Carrier }
 * }
 * Carrier {
 *   id,                       palet/taşıyıcı kimliği — ZORUNLU ve BENZERSİZ (koleksiyonun anahtarı)
 *   type: "pallet" | "box",
 *   addressId, addressCode,   bağlantı kimlikle yapılır; kod son bilinen kod olarak tutulur (dışa aktarım, yedek eşleştirme)
 *   lines: [{ sku, qty }],    qty = 0 → "sıfır stok": adres FİZİKSEL OLARAK DOLU ama stok miktarı yok
 *   weightKg, heightM, updatedAt
 * }
 * Rafı silinmiş ya da rafında karşılığı kalmamış adres "invalid" sayılır: kapasiteye, boş ve dolu adrese girmez.
 * Adres durumu: empty (taşıyıcı yok = fiziksel boş) · zero (taşıyıcı var, miktar 0) · stocked · full · over (kapasite aşımı)
 */
(function (WDL) {
  'use strict';
  var U = WDL.util, C = WDL.capacity;

  function createSet(opts) {
    opts = opts || {};
    return {
      format: 'wdl-stock-set', schemaVersion: 1, id: U.newId('stk'), name: opts.name || __('Stok seti'),
      lineageId: opts.lineageId || null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      settings: { multiSkuPerCarrier: false }, skus: {}, carriers: {}
    };
  }

  function qtyOf(c) { return (c.lines || []).reduce(function (s, l) { return s + (Number(l.qty) || 0); }, 0); }

  /**
   * Taşıyıcının bu plandaki adresi.
   * Kimlik varsa YALNIZCA kimlikle çözülür (kimliği silinmiş adres → bilinmeyen; aynı kodu sonradan alan
   * başka bir adrese sessizce bağlanmaz). Kimlik yoksa (ör. eşleşmemiş içe aktarım) kodla çözülür.
   * Başka bir plandan gelen sette "Kodla yeniden eşleştir" (syncCodesCommand) bilinçli olarak kullanılır.
   */
  function resolve(plan, c, codeIndex) {
    if (c.addressId) return plan.addresses[c.addressId] || null;
    if (c.addressCode) {
      if (codeIndex) return codeIndex[c.addressCode] || null;
      return Object.values(plan.addresses).filter(function (a) { return a.code === c.addressCode; })[0] || null;
    }
    return null;
  }

  function codeIndex(plan) { var m = {}; Object.values(plan.addresses || {}).forEach(function (a) { m[a.code] = a; }); return m; }

  /** Adres başına doluluk. Dönüş: { byAddress: {id: {...}}, counts, unplaced[], unknown[] } */
  function occupancy(plan, set, eff) {
    eff = eff || C.resolver(plan);
    var idx = codeIndex(plan), by = {};
    var unplaced = [], unknown = [];
    Object.values(set.carriers).forEach(function (c) {
      if (!c.addressId && !c.addressCode) { unplaced.push(c); return; }
      var a = resolve(plan, c, idx);
      if (!a) { unknown.push(c); return; }
      var o = by[a.id] = by[a.id] || { addressId: a.id, carriers: [], qty: 0, weightKg: 0 };
      o.carriers.push(c); o.qty += qtyOf(c); o.weightKg += Number(c.weightKg) || 0;
    });
    var counts = { empty: 0, zero: 0, stocked: 0, full: 0, over: 0, inactive: 0, capacity: 0, carriersPlaced: 0, invalid: 0, carriersInvalid: 0 }, bad = {};
    if (WDL.addressing) { var inv = WDL.addressing.invalidAddresses(plan); inv.orphan.concat(inv.slotMissing).forEach(function (a) { bad[a.id] = 1; }); }
    Object.values(plan.addresses || {}).forEach(function (a) {
      var o = by[a.id], cap = eff(a);
      if (bad[a.id]) { counts.invalid++; if (o) { o.state = 'invalid'; o.capacity = 0; counts.carriersInvalid += o.carriers.length; } return; }
      if (a.status === 'inactive' && !o) { counts.inactive++; return; }
      counts.capacity += cap.carriers;
      if (!o) { counts.empty++; return; }
      o.capacity = cap.carriers;
      var n = o.carriers.length; counts.carriersPlaced += n;
      o.state = n > cap.carriers ? 'over' : o.qty === 0 ? 'zero' : n === cap.carriers ? 'full' : 'stocked';
      counts[o.state]++;
    });
    return { byAddress: by, counts: counts, unplaced: unplaced, unknown: unknown };
  }

  /** Stok doğrulaması (plan + set). issue.layer = 'stock' → plan onayını ENGELLEMEZ. */
  function validate(plan, set, physIssues, occ, eff) {
    var issues = [];
    eff = eff || C.resolver(plan);
    function add(sev, code, ids, msg, fix) { issues.push({ key: 'S:' + code + ':' + ids.join(','), layer: 'stock', severity: sev, code: code, objectIds: ids, message: msg, fix: fix }); }
    occ = occ || occupancy(plan, set, eff);
    // Raf bazında topla — binlerce madde üretme
    var overByRack = {}, wByRack = {}, hByRack = {}, blockedByRack = {}, inactive = 0;
    var badFace = {};
    (physIssues || []).forEach(function (i) { if (i.code === 'RACK_FACE_NOT_ADJ' || i.code === 'RACK_FACE_LINK_BAD' || i.code === 'OVERLAP' || i.code === 'RACK_IN_AISLE') i.objectIds.forEach(function (id) { badFace[id] = 1; }); });
    Object.values(occ.byAddress).forEach(function (o) {
      var a = plan.addresses[o.addressId], r = a.rackId && plan.objects[a.rackId], cap = eff(a), rid = a.rackId || '-';
      if (o.state === 'over') (overByRack[rid] = overByRack[rid] || []).push(a.code);
      if (cap.maxWeightKg && o.weightKg > cap.maxWeightKg) (wByRack[rid] = wByRack[rid] || []).push(a.code + ' (' + o.weightKg + '/' + cap.maxWeightKg + ' kg)');
      if (cap.maxHeightM && o.carriers.some(function (c) { return Number(c.heightM) > cap.maxHeightM; })) (hByRack[rid] = hByRack[rid] || []).push(a.code);
      if (a.status === 'inactive') inactive++;
      var blocked = !r || r.status === 'inactive' || !r.faces || !r.faces[a.face] || !r.faces[a.face].aisleId || badFace[r.id];
      if (blocked) (blockedByRack[rid] = blockedByRack[rid] || []).push(a.code);
    });
    function ids(rid) { return rid !== '-' && plan.objects[rid] ? [rid] : []; }
    function ex(list) { return list.slice(0, 3).join(', ') + (list.length > 3 ? ' …' : ''); }
    Object.keys(overByRack).forEach(function (rid) { add('error', 'CAPACITY_EXCEEDED', ids(rid), __('{0} adreste kapasite aşımı: {1}', [overByRack[rid].length, ex(overByRack[rid])]), __('Fazla taşıyıcıları boş adreslere taşıyın veya Kapasite sekmesinden adres kapasitesini artırın.')); });
    Object.keys(wByRack).forEach(function (rid) { add('error', 'WEIGHT_EXCEEDED', ids(rid), __('Ağırlık sınırı aşıldı: {0}', [ex(wByRack[rid])]), __('Ağır taşıyıcıları alt katlara alın veya ağırlık sınırını gözden geçirin.')); });
    Object.keys(hByRack).forEach(function (rid) { add('warning', 'HEIGHT_EXCEEDED', ids(rid), __('{0} adreste taşıyıcı yüksekliği sınırı aşıyor: {1}', [hByRack[rid].length, ex(hByRack[rid])]), __('Taşıyıcıyı daha yüksek bir kata taşıyın veya yükseklik sınırını düzeltin.')); });
    Object.keys(blockedByRack).forEach(function (rid) { add('warning', 'ACCESS_BLOCKED', ids(rid), __('{0} stoklu adrese erişim engelli (raf yüzü koridora bağlı değil, raf kullanım dışı veya fiziksel hata): {1}', [blockedByRack[rid].length, ex(blockedByRack[rid])]), __('Fiziksel plandaki raf/koridor hatasını giderin; stok bu haliyle toplanamaz.')); });
    if (inactive) add('warning', 'STOCK_IN_INACTIVE', [], __('{0} pasif (kapalı göz) adreste stok var.', [inactive]), __('Gözü tekrar açın veya taşıyıcıları başka adrese taşıyın.'));
    if (occ.unknown.length) add('error', 'STOCK_ADDRESS_UNKNOWN', [], __('{0} taşıyıcının adresi bu planda yok (ör. {1}).', [occ.unknown.length, occ.unknown.slice(0, 3).map(function (c) { return c.id + ' → ' + c.addressCode; }).join(', ')]), __('Adres silinmiş veya farklı bir plana ait olabilir. Taşıyıcıyı geçerli bir adrese taşıyın veya adresleri yeniden oluşturun.'));
    if (occ.unplaced.length) add('info', 'STOCK_UNPLACED', [], __('{0} taşıyıcı bir adrese yerleştirilmemiş.', [occ.unplaced.length]), __('Stok listesinden adres atayın.'));
    // Taşıyıcı içeriği
    var multi = 0, badQty = 0, unknownSku = 0, hasSkuList = Object.keys(set.skus || {}).length > 0; // döngü dışında (performans)
    Object.values(set.carriers).forEach(function (c) {
      var skus = {}; (c.lines || []).forEach(function (l) { skus[l.sku] = 1; if (!(Number(l.qty) >= 0)) badQty++; if (hasSkuList && !set.skus[l.sku]) unknownSku++; });
      if (!set.settings.multiSkuPerCarrier && Object.keys(skus).length > 1) multi++;
    });
    if (multi) add('error', 'MULTI_SKU', [], __('{0} taşıyıcıda birden fazla SKU var; bu stok setinde palet başına tek SKU kuralı açık.', [multi]), __('Taşıyıcıyı bölün veya Stok ayarlarından "palette birden çok SKU"ya izin verin.'));
    if (badQty) add('error', 'QTY_INVALID', [], __('{0} stok satırında miktar negatif veya sayı değil.', [badQty]), __('Miktarı 0 veya pozitif sayı yapın (0 = sıfır stok, adres yine dolu sayılır).'));
    if (unknownSku) add('warning', 'SKU_UNKNOWN', [], __('{0} stok satırındaki SKU, SKU listesinde yok.', [unknownSku]), __('SKU listesini içe aktarın veya kodu düzeltin.'));
    return issues;
  }

  // ---------------- Komutlar (history modülüyle; "plan" yerine stok seti) ----------------
  function cPatch(id, before, after) { return { coll: 'carriers', id: id, before: before ? U.clone(before) : null, after: after ? U.clone(after) : null }; }

  /** Taşıyıcı ekle/güncelle. Kimlik boş olamaz; yeni kayıtta kimlik benzersiz olmalı. */
  function upsertCarrier(set, plan, data, isNew) {
    var id = String(data.id || '').trim();
    if (!id) throw new Error(__('Palet/taşıyıcı kimliği zorunludur.'));
    if (isNew && set.carriers[id]) throw new Error(__('Bu kimlik zaten kullanılıyor: {0}', [id]));
    var before = set.carriers[id] || null;
    var lines = (data.lines || []).filter(function (l) { return String(l.sku || '').trim(); }).map(function (l) { return { sku: String(l.sku).trim(), qty: Number(l.qty) }; });
    lines.forEach(function (l) { if (!(l.qty >= 0)) throw new Error(__('Miktar 0 veya pozitif olmalı ({0}).', [l.sku])); });
    if (!set.settings.multiSkuPerCarrier && new Set(lines.map(function (l) { return l.sku; })).size > 1) throw new Error(__('Bu stok setinde palet başına tek SKU kuralı açık.'));
    var addr = null;
    if (data.addressCode) {
      addr = Object.values(plan.addresses).filter(function (a) { return a.code === String(data.addressCode).trim(); })[0];
      if (!addr) throw new Error(__('Adres bulunamadı: {0}', [data.addressCode]));
    }
    var c = {
      id: id, type: data.type === 'box' ? 'box' : 'pallet', addressId: addr ? addr.id : null, addressCode: addr ? addr.code : null,
      lines: lines, weightKg: data.weightKg === '' || data.weightKg === undefined || data.weightKg === null ? null : Number(data.weightKg),
      heightM: data.heightM === '' || data.heightM === undefined || data.heightM === null ? null : Number(data.heightM), updatedAt: new Date().toISOString()
    };
    return { type: before ? 'stock-edit' : 'stock-add', label: (before ? (__('Taşıyıcı güncellendi:') + ' ') : (__('Taşıyıcı eklendi:') + ' ')) + id + (addr ? ' → ' + addr.code : ''), patches: [cPatch(id, before, c)] };
  }

  function moveCarrier(set, plan, id, addressCode) {
    var c = set.carriers[id]; if (!c) throw new Error(__('Taşıyıcı yok: {0}', [id]));
    var addr = addressCode ? Object.values(plan.addresses).filter(function (a) { return a.code === addressCode; })[0] : null;
    if (addressCode && !addr) throw new Error(__('Adres bulunamadı: {0}', [addressCode]));
    var n = U.clone(c); n.addressId = addr ? addr.id : null; n.addressCode = addr ? addr.code : null; n.updatedAt = new Date().toISOString();
    return { type: 'stock-move', label: __('Taşındı: {0} → {1}', [id, addr ? addr.code : __('adressiz')]), patches: [cPatch(id, c, n)] };
  }

  function deleteCarriers(set, ids) {
    return { type: 'stock-delete', label: __('{0} taşıyıcı silindi', [ids.length]), patches: ids.filter(function (id) { return set.carriers[id]; }).map(function (id) { return cPatch(id, set.carriers[id], null); }) };
  }

  function settingsCommand(set, settings) {
    return { type: 'stock-settings', label: __('Stok ayarları değiştirildi'), patches: [{ coll: 'plan', id: null, before: { settings: U.clone(set.settings) }, after: { settings: Object.assign({}, set.settings, settings) } }] };
  }

  /**
   * Kimlikle bağlı adresin kodu değiştiyse kayıtlı son kodu günceller; kimliği bu planda bulunmayan
   * taşıyıcıları (ör. başka plan sürümünden gelen set) son bilinen koduyla yeniden eşleştirir.
   */
  function syncCodesCommand(set, plan) {
    var patches = [];
    Object.values(set.carriers).forEach(function (c) {
      var a = c.addressId && plan.addresses[c.addressId];
      if (a && a.code !== c.addressCode) { var n = U.clone(c); n.addressCode = a.code; patches.push(cPatch(c.id, c, n)); }
      if (!a && c.addressCode) { var b = Object.values(plan.addresses).filter(function (x) { return x.code === c.addressCode; })[0]; if (b && b.id !== c.addressId) { var m = U.clone(c); m.addressId = b.id; patches.push(cPatch(c.id, c, m)); } }
    });
    return { type: 'stock-sync', label: __('Taşıyıcı adres kodları güncellendi'), patches: patches };
  }

  // ---------------- CSV ----------------
  var HEAD = ['palet_id', 'tip', 'adres', 'sku', 'miktar', 'agirlik_kg', 'yukseklik_m'];
  function num(v, lang) { if (v === null || v === undefined || String(v).trim() === '') return null; return U.parseNum(v, lang); }

  function exportCsv(set, plan) {
    var rows = [];
    Object.values(set.carriers).sort(function (a, b) { return String(a.id).localeCompare(String(b.id), 'tr', { numeric: true }); }).forEach(function (c) {
      var a = plan ? resolve(plan, c) : null, code = a ? a.code : c.addressCode || '';
      var lines = c.lines && c.lines.length ? c.lines : [{ sku: '', qty: '' }];
      lines.forEach(function (l, i) {
        rows.push([c.id, c.type === 'box' ? 'kutu' : 'palet', code, l.sku, U.csvNum(l.qty), i === 0 && c.weightKg !== null ? String(c.weightKg).replace('.', ',') : '', i === 0 && c.heightM !== null ? String(c.heightM).replace('.', ',') : '']);
      });
    });
    return U.csvText([HEAD].concat(rows));
  }
  /** SKU ana verisi → CSV (içe aktarımla aynı başlıklar; ad ';' içerse de sütun kaymaz) */
  function exportSkusCsv(set) {
    return U.csvText([['sku', 'ad', 'birim', 'uzunluk_cm', 'genislik_cm', 'yukseklik_cm', 'agirlik_kg', 'koli_ici_adet', 'kategori']].concat(Object.values(set.skus || {}).map(function (x) {
      return [x.code, x.name, x.unit, x.lengthCm, x.widthCm, x.heightCm, x.weightKg, x.caseQty, x.category];
    })));
  }

  /** İçe aktarım önizlemesi. Aynı palet_id birden çok satırda → çok satırlı taşıyıcı. */
  function planImport(set, plan, rows) {
    var res = { carriers: {}, rejected: [], conflicts: [], unknownAddress: [], multiSku: [], unusual: [], total: 0, existing: 0, noType: {}, noSku: false };
    if (!rows.length) return res;
    var h = rows[0].map(WDL.util.headerKey);
    function col(names) { for (var i = 0; i < h.length; i++) if (names.indexOf(h[i]) >= 0) return i; return -1; }
    var ci = { id: col(['palet_id', 'tasiyici_id', 'palet', 'pallet_id', 'lpn', 'id']), type: col(['tip', 'type']), addr: col(['adres', 'address', 'lokasyon', 'location', 'location_code']),
      sku: col(['sku', 'urun', 'malzeme', 'item']), qty: col(['miktar', 'qty', 'adet', 'quantity']), w: col(['agirlik_kg', 'agirlik', 'weight', 'weight_kg']), hgt: col(['yukseklik_m', 'yukseklik', 'height', 'height_m']) };
    if (ci.id < 0) { res.rejected.push({ row: 1, reason: __('Başlıkta palet_id sütunu yok (beklenen: {0})', [HEAD.join(';')]) }); return res; }
    res.noSku = ci.sku < 0 || rows.slice(1).every(function (r) { return !String(r[ci.sku] || '').trim(); });   // dosyada SKU sütunu yok/boş: içerik bilgisi yok
    var ol = [ci.w, ci.hgt].filter(function (k) { return k >= 0; }), yz = U.columnLangs(rows, ol), wL = yz.lang[ol.indexOf(ci.w)], hL = yz.lang[ol.indexOf(ci.hgt)];
    res.ask = yz.ask;
    var idx = codeIndex(plan);
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i], id = String(r[ci.id] || '').trim();
      res.total++;
      if (!id) { res.rejected.push({ row: i + 1, reason: __('palet_id boş') }); continue; }
      var code = ci.addr >= 0 ? String(r[ci.addr] || '').trim() : '';
      var qty = ci.qty >= 0 ? num(r[ci.qty]) : 0;
      if (ci.qty >= 0 && String(r[ci.qty] || '').trim() !== '' && !(qty >= 0 && isFinite(qty))) { res.rejected.push({ row: i + 1, reason: __('miktar geçersiz: {0}', [r[ci.qty]]) }); continue; }
      if (qty > WDL.orders.UNUSUAL_QTY) res.unusual.push({ row: i + 1, qty: qty });   // karar 19 Aralık 2026: kabul edilir, önizlemede uyarılır
      var c = res.carriers[id];
      if (!c) {
        c = res.carriers[id] = { id: id, type: ci.type >= 0 && /kutu|box/i.test(r[ci.type]) ? 'box' : 'pallet', addressCode: code || null, addressId: code && idx[code] ? idx[code].id : null,
          lines: [], weightKg: ci.w >= 0 ? num(r[ci.w], wL) : null, heightM: ci.hgt >= 0 ? num(r[ci.hgt], hL) : null, updatedAt: new Date().toISOString() };
        if (code && !idx[code]) res.unknownAddress.push(id + ' → ' + code);
        if (ci.type < 0 || !String(r[ci.type] || '').trim()) res.noType[id] = 1;
        if (set.carriers[id]) res.existing++;
      } else if (code && c.addressCode && code !== c.addressCode) { res.conflicts.push(id + ': ' + c.addressCode + ' / ' + code); continue; }
      var sku = ci.sku >= 0 ? String(r[ci.sku] || '').trim() : '';
      if (sku) c.lines.push({ sku: sku, qty: qty === null ? 0 : qty });
    }
    if (!set.settings.multiSkuPerCarrier) Object.values(res.carriers).forEach(function (c) { if (new Set(c.lines.map(function (l) { return l.sku; })).size > 1) res.multiSku.push(c.id); });
    return res;
  }

  /** mode: 'merge' (kimliğe göre ekle/güncelle) | 'replace' (setteki tüm taşıyıcıları değiştir) */
  function importCommand(set, imp, mode) {
    var patches = [];
    if (mode === 'replace') Object.keys(set.carriers).forEach(function (id) { if (!imp.carriers[id]) patches.push(cPatch(id, set.carriers[id], null)); });
    Object.values(imp.carriers).forEach(function (c) {
      var ex = set.carriers[c.id] || null, n = c;
      // Birleştirmede dosyada olmayan ya da boş bırakılan bilgi silinmez: kayıtlı değer kalır
      if (mode !== 'replace' && ex) { n = U.clone(c); ['weightKg', 'heightM'].forEach(function (k) { if (n[k] === null) n[k] = ex[k]; }); if (imp.noType && imp.noType[c.id]) n.type = ex.type; if (imp.noSku) n.lines = U.clone(ex.lines); }
      patches.push(cPatch(c.id, ex, n));
    });
    return { type: 'stock-import', label: __('Stok içe aktarımı ({0}): {1} taşıyıcı', [mode === 'replace' ? __('değiştir') : __('birleştir'), Object.keys(imp.carriers).length]), patches: patches };
  }

  /** Sentetik stok (gerçek veri içermez). Tohumlu rastgele → tekrarlanabilir. Kural ihlali üretmez (yükseklik kat sınırının altında). */
  function synthetic(plan, opts) {
    opts = opts || {};
    var fill = opts.fill === undefined ? 0.7 : opts.fill, zeroRate = opts.zeroRate === undefined ? 0.02 : opts.zeroRate, skuCount = opts.skuCount || 400;
    var seed = opts.seed || 42;
    function rnd() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }
    var set = createSet({ name: opts.name || __('Sentetik stok'), lineageId: plan.lineageId });
    // Sentetik ölçüler: birim 5–40 cm kenar, 0,1–8 kg; koli içi 6/12/24 adet (R7.24 sınamaları için)
    for (var s = 1; s <= skuCount; s++) { var code = 'SKU-' + String(s).padStart(5, '0'); set.skus[code] = { code: code, name: __('Sentetik ürün {0}', [s]), unit: 'adet', lengthCm: 5 + Math.round(rnd() * 35), widthCm: 5 + Math.round(rnd() * 25), heightCm: 3 + Math.round(rnd() * 25), weightKg: U.round(0.1 + rnd() * 7.9, 2), caseQty: [6, 12, 24][Math.floor(rnd() * 3)] }; }
    var n = 0;
    Object.values(plan.addresses).sort(function (a, b) { return a.code.localeCompare(b.code); }).forEach(function (a) {
      if (a.status === 'inactive' || rnd() > fill) return;
      var box = WDL.model.addrRackType(plan, a) === 'minirack';
      n++;
      var id = (box ? 'K' : 'P') + String(n).padStart(7, '0');
      var sku = 'SKU-' + String(1 + Math.floor(Math.pow(rnd(), 2) * skuCount)).padStart(5, '0'); // birkaç SKU daha sık
      var qty = rnd() < zeroRate ? 0 : 1 + Math.floor(rnd() * (box ? 40 : 120));
      set.carriers[id] = { id: id, type: box ? 'box' : 'pallet', addressId: a.id, addressCode: a.code, lines: [{ sku: sku, qty: qty }],
        weightKg: box ? U.round(2 + rnd() * 18, 1) : U.round(150 + rnd() * 700, 0), heightM: U.round(Math.min(box ? 0.2 + rnd() * 0.3 : 0.8 + rnd() * 0.6, 0.95 * (C.effective(plan, a).maxHeightM || 99)), 2), updatedAt: set.createdAt };
    });
    return set;
  }

  function checkSet(s) {
    if (!s || s.format !== 'wdl-stock-set') throw new Error(__('Bu dosya bir WDL stok seti değil (format "wdl-stock-set" olmalı).'));
    if (!s.id || !s.carriers || typeof s.carriers !== 'object') throw new Error(__('Stok seti eksik: kimlik veya taşıyıcı listesi yok.'));
    Object.keys(s.carriers).forEach(function (k) { if (!k || s.carriers[k].id !== k) throw new Error(__('Taşıyıcı kimliği tutarsız: {0}', [k])); });
    s.skus = s.skus || {}; s.settings = s.settings || { multiSkuPerCarrier: false };
    return s;
  }

  // ---------------- SKU ana verisi ----------------
  function skuFromRow(h, r, lang) {
    function g(k) { var i = h.indexOf(k); return i >= 0 ? String(r[i] === undefined ? '' : r[i]).trim() : ''; }
    function n(k) { var v = g(k); if (v === '') return null; return U.parseNum(r[h.indexOf(k)], lang[k]); }
    return { code: g('sku'), name: g('ad'), unit: g('birim') || 'adet', lengthCm: n('uzunluk_cm'), widthCm: n('genislik_cm'), heightCm: n('yukseklik_cm'), weightKg: n('agirlik_kg'), caseQty: n('koli_ici_adet'), category: g('kategori') };
  }
  var SKU_LABEL = { lengthCm: __('Uzunluk (cm)'), widthCm: __('Genişlik (cm)'), heightCm: __('Yükseklik (cm)'), weightKg: __('Birim ağırlık (kg)'), caseQty: __('Koli içi adet') };
  function checkSku(s) {
    var e = [];
    if (!s.code) e.push(__('SKU kodu boş'));
    ['lengthCm', 'widthCm', 'heightCm', 'weightKg', 'caseQty'].forEach(function (k) { if (s[k] !== null && s[k] !== undefined && !(s[k] >= 0)) e.push(__('{0} geçersiz', [SKU_LABEL[k]])); });
    return e;
  }
  var OLCU = ['uzunluk_cm', 'genislik_cm', 'yukseklik_cm', 'agirlik_kg'];
  /** Kanonik satırlardan (sku;ad;birim;uzunluk_cm;...) SKU içe aktarımı → { cmd, rejected[], ask: iki türlü okunabilen hücre ya da '' } */
  function importSkus(set, rows) {
    var h = rows[0].map(WDL.util.headerKey), patches = [], rejected = [], seen = {}, ol = OLCU.filter(function (k) { return h.indexOf(k) >= 0; }), yz = U.columnLangs(rows, ol.map(function (k) { return h.indexOf(k); })), lang = {};
    ol.forEach(function (k, j) { lang[k] = yz.lang[j]; });
    for (var i = 1; i < rows.length; i++) {
      var s = skuFromRow(h, rows[i], lang), e = checkSku(s);
      if (e.length) { rejected.push({ row: i + 1, reason: e.join(', ') }); continue; }
      if (seen[s.code]) { rejected.push({ row: i + 1, reason: __('tekrar eden SKU: {0}', [s.code]) }); continue; }
      seen[s.code] = 1;
      patches.push({ coll: 'skus', id: s.code, before: set.skus[s.code] ? U.clone(set.skus[s.code]) : null, after: keepBlank(set, s, String(g0(h, rows[i], 'birim')).trim() === '') });
    }
    return { cmd: { type: 'sku-import', label: __('SKU ana verisi: {0} kayıt', [patches.length]), patches: patches }, rejected: rejected, ask: yz.ask };
  }
  function g0(h, r, k) { var i = h.indexOf(k); return i >= 0 && r[i] !== undefined && r[i] !== null ? r[i] : ''; }
  /** Kayıtlı SKU'nun boş bırakılan alanları silinmez, eski değeri kalır (noUnit: birim yazılmadı, "adet" varsayılandır) */
  function keepBlank(set, s, noUnit) {
    var ex = set.skus[s.code]; if (!ex) return s;
    var n = U.clone(s);
    ['name', 'lengthCm', 'widthCm', 'heightCm', 'weightKg', 'caseQty', 'category'].forEach(function (k) { if (n[k] === null || n[k] === undefined || n[k] === '') n[k] = ex[k] === undefined ? n[k] : ex[k]; });
    if (noUnit && ex.unit) n.unit = ex.unit;
    return n;
  }
  /** opts.keepBlank: boş alanlar kayıtlı değeri korur (form elle doldurulduysa). "Düzenle" ile açılan formda boş alan silmektir. */
  function upsertSku(set, s, opts) {
    var e = checkSku(s); if (e.length) throw new Error(e.join(', '));
    if (opts && opts.keepBlank) s = keepBlank(set, s, !!opts.noUnit);
    return { type: 'sku-edit', label: 'SKU: ' + s.code, patches: [{ coll: 'skus', id: s.code, before: set.skus[s.code] ? U.clone(set.skus[s.code]) : null, after: U.clone(s) }] };
  }
  function deleteSku(set, code) { return { type: 'sku-delete', label: __('SKU silindi: {0}', [code]), patches: [{ coll: 'skus', id: code, before: U.clone(set.skus[code]), after: null }] }; }

  WDL.stock = { exportSkusCsv: exportSkusCsv, importSkus: importSkus, upsertSku: upsertSku, deleteSku: deleteSku, checkSku: checkSku,
    createSet: createSet, qtyOf: qtyOf, resolve: resolve, occupancy: occupancy, validate: validate,
    upsertCarrier: upsertCarrier, moveCarrier: moveCarrier, deleteCarriers: deleteCarriers, settingsCommand: settingsCommand, syncCodesCommand: syncCodesCommand,
    exportCsv: exportCsv, planImport: planImport, importCommand: importCommand, synthetic: synthetic, checkSet: checkSet, HEAD: HEAD
  };
})(globalThis.WDL = globalThis.WDL || {});
