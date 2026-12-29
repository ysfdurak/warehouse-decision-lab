/*
 * WDL — Adres üretimi, eşleştirme, doğrulama, CSV (Aşama 2)
 *
 * Adres kaydı (plan.addresses[id]):
 * {
 *   id: "adr_…",               kalıcı kimlik — raf taşınsa da, yeniden numaralandırılsa da değişmez
 *   code: "001-A01-001-01",    benzersiz görünen kod
 *   siteCode, aisleCode, position, level,     kodun parçaları (aisleCode = adresteki koridor/yüz kodu)
 *   rackId, face, bay, pos, slot, levelIndex, fiziksel bağ (rackId null → bağlantısız, ör. eşleşmeyen içe aktarım)
 *   aisleId,                   erişilen fiziksel koridor
 *   status: "active"|"inactive",  inactive = devre dışı gözde ayrılmış numara
 *   source: "generated"|"imported", batchId, createdAt
 * }
 *
 * KARARLAŞTIRILAN KURALLAR
 *  Model A (varsayılan): aynı koridor kodu; yürüme yönüne göre SOL yüz TEK, SAĞ yüz ÇİFT; 1'in karşısında 2.
 *  Model B: her yüz ayrı koridor kodu, otomatik dağıtım (1. koridor A01/A02, 2. koridor A03/A04);
 *           sol yüz tek kodu alır; iki yüz PARALEL numaralanır (aynı uçtan başlar).
 *  Minirack bölmeleri ardışık sıra numarası alır. Raf katı kodu rafın levelStart değerinden başlar (minirack 11).
 *
 * GEÇİCİ VARSAYILANLAR (kesinleşmedi, adres oluştururken değiştirilebilir)
 *  başlangıç ucu = koridorun "adres başlangıcı" ucu, başlangıç numarası 1, artan, adım 1,
 *  devre dışı göz = numara ayrılır (inactive), aynı yüzde ardışık raflar = numara devam eder,
 *  sıra hanesini aşan numara = üretim engellenir.
 */
(function (WDL) {
  'use strict';
  var G = WDL.geometry, U = WDL.util, AF = WDL.addressFormat;

  var DEFAULT_OPTIONS = {
    model: 'A', oddSide: 'left', start: 1, step: 1, direction: 'asc',
    disabledBays: 'reserve', perRack: 'continue', mode: 'keep', aisleIds: null
  };

  function slotKey(rackId, face, bay, pos, slot, levelIndex, sub) { return [rackId, face, bay, pos, slot, levelIndex].join('|') + (sub !== undefined && sub !== null ? '|s' + sub : ''); }
  function keyOf(a) { return a.rackId ? slotKey(a.rackId, a.face, a.bay, a.pos, a.slot, a.levelIndex, a.sub) : null; }

  function natural(a, b) { return String(a).localeCompare(String(b), 'tr', { numeric: true }); }

  /** Koridorun yürüme ekseni: adres başlangıç ucundan diğer uca. */
  function aisleAxis(aisle) {
    var hl = aisle.length / 2;
    var s = G.toWorld(aisle, { x: -hl, y: 0 }), e = G.toWorld(aisle, { x: hl, y: 0 });
    if (aisle.addressStartAt === 'end') { var t = s; s = e; e = t; }
    var len = Math.hypot(e.x - s.x, e.y - s.y) || 1;
    return { origin: s, d: { x: (e.x - s.x) / len, y: (e.y - s.y) / len } };
  }

  /** Bir raf yüzündeki tüm adreslenebilir yuvalar (palet pozisyonu × bölme), yüz boyunca sıralı değil. */
  function faceSlots(r, face) {
    var out = [], bw = r.length / Math.max(1, r.bayCount), ppb = Math.max(1, r.positionsPerBay || 1), spp = Math.max(1, r.slotsPerPosition || 1);
    var hw = r.width / 2, sgn = face === 'A' ? -1 : 1;
    for (var b = 0; b < r.bayCount; b++) {
      var ov = (r.bayOverrides || {})[b] || {};
      var levels = ov.levels !== undefined ? ov.levels : r.levels;
      for (var p = 0; p < ppb; p++) for (var k = 0; k < spp; k++) {
        var lx = -r.length / 2 + (b + (p + (k + 0.5) / spp) / ppb) * bw;
        var inserts = spp === 1 ? (ov.inserts || []).filter(function (x) { return x.pos === p && x.level < levels && (!x.face || x.face === face); }).map(function (x) { return Object.assign({}, WDL.model.INSERT_DEFAULT, x); }) : [];
        out.push({ rackId: r.id, face: face, bay: b, pos: p, slot: k, levels: levels, disabled: !!ov.disabled, world: G.toWorld(r, { x: lx, y: sgn * hw }), inserts: inserts });
      }
    }
    return out;
  }

  /** Yuvanın dünya konumu (etiket/dışa aktarım için). */
  function slotWorld(plan, a) {
    var r = plan.objects[a.rackId]; if (!r || r.type !== 'rack') return null;
    var bw = r.length / Math.max(1, r.bayCount), ppb = Math.max(1, r.positionsPerBay || 1), spp = Math.max(1, a.insSlots || r.slotsPerPosition || 1);
    var lx = -r.length / 2 + (a.bay + (a.pos + (a.slot + 0.5) / spp) / ppb) * bw;
    var inset = Math.min(0.35, r.width * 0.3);
    return G.toWorld(r, { x: lx, y: (a.face === 'A' ? -1 : 1) * (r.width / 2 - inset) });
  }

  function addressableAisles(plan) {
    return Object.values(plan.objects).filter(function (o) { return o.type === 'aisle' && o.addressable !== false && o.length > 0 && o.width > 0; });
  }

  /** Model B yüz kodları: önek grubundaki sıraya göre 2k-1 / 2k. */
  function modelBCodes(plan, fmt) {
    var groups = {};
    addressableAisles(plan).forEach(function (a) {
      var m = /^(.*?)(\d+)$/.exec(String(a.code || '').trim());
      var prefix = m ? m[1] : String(a.code || '');
      (groups[prefix] = groups[prefix] || []).push(a);
    });
    var map = {};
    Object.keys(groups).forEach(function (prefix) {
      groups[prefix].sort(function (x, y) { return natural(x.code, y.code); });
      var digits = Math.max(2, fmt.widths.aisle - prefix.length);
      var pad = function (n) { var s = String(n); while (s.length < digits) s = '0' + s; return s; };
      groups[prefix].forEach(function (a, i) { map[a.id] = { odd: prefix + pad(2 * i + 1), even: prefix + pad(2 * i + 2) }; });
    });
    return map;
  }

  /**
   * Adres planı üret (plana yazmaz).
   * Dönüş: { items[], issues[], perAisle[], options }
   */
  function generate(plan, options) {
    var o = Object.assign({}, DEFAULT_OPTIONS, options || {});
    var fmt = AF.normalize((plan.settings || {}).address);
    var issues = [], items = [], perAisle = [];
    function issue(sev, code, msg, ids) { issues.push({ severity: sev, code: code, message: msg, objectIds: ids || [] }); }

    o.start = Math.round(Number(o.start)); o.step = Math.round(Number(o.step));
    if (!(o.start >= 0)) issue('error', 'OPT_START', __('Başlangıç numarası 0 veya daha büyük bir tam sayı olmalı.'));
    if (!(o.step >= 1)) issue('error', 'OPT_STEP', __('Adım en az 1 olmalı.'));
    if (issues.length) return { items: items, issues: issues, perAisle: perAisle, options: o };
    var dir = o.direction === 'desc' ? -1 : 1;
    var bCodes = o.model === 'B' ? modelBCodes(plan, fmt) : null;
    var scope = o.aisleIds ? o.aisleIds.reduce(function (m, id) { m[id] = 1; return m; }, {}) : null;
    var racks = Object.values(plan.objects).filter(function (r) { return r.type === 'rack' && r.length > 0 && r.width > 0 && r.status !== 'inactive'; });
    racks.forEach(function (r) {
      Object.keys(r.bayOverrides || {}).forEach(function (b) {
        var ov = r.bayOverrides[b], lv = ov.levels !== undefined ? ov.levels : r.levels;
        (ov.inserts || []).forEach(function (x) {
          var where = __('{0} göz {1} pozisyon {2} kat {3}', [r.name || __('Raf'), +b + 1, x.pos + 1, x.level + 1]);
          if ((r.slotsPerPosition || 1) > 1) issue('error', 'INSERT_MULTI_SLOT', __('{0}: minirack eki yalnız palet alanı başına 1 adresli raflara konabilir.', [where]), [r.id]);
          else if (x.pos >= (r.positionsPerBay || 1) || x.level >= lv) issue('warning', 'INSERT_OUT', __('{0}: ek, gözde olmayan pozisyon/kata tanımlı; dikkate alınmadı.', [where]), [r.id]);
        });
      });
    });

    addressableAisles(plan).sort(function (a, b) { return natural(a.code, b.code); }).forEach(function (aisle) {
      if (scope && !scope[aisle.id]) return;
      var ax = aisleAxis(aisle), ac = G.center(aisle);
      var sides = { left: [], right: [] };
      racks.forEach(function (r) {
        ['A', 'B'].forEach(function (face) {
          if (!r.faces || !r.faces[face] || r.faces[face].aisleId !== aisle.id) return;
          var mid = G.faceInfo(r, face).mid, v = { x: mid.x - ac.x, y: mid.y - ac.y };
          var cross = ax.d.x * v.y - ax.d.y * v.x;          // ekran koordinatında (Y aşağı) > 0 → sağ
          var side = cross > 0 ? 'right' : 'left';
          faceSlots(r, face).forEach(function (s) {
            s.t = (s.world.x - ax.origin.x) * ax.d.x + (s.world.y - ax.origin.y) * ax.d.y;
            s.levelStart = r.levelStart !== undefined ? r.levelStart : 1;
            sides[side].push(s);
          });
        });
      });
      if (!sides.left.length && !sides.right.length) { issue('info', 'AISLE_EMPTY', __('Koridor {0}: bağlı raf yüzü yok, adres üretilmedi.', [aisle.code]), [aisle.id]); return; }
      if (!AF.aisleFits(aisle.code, fmt.widths.aisle) && o.model === 'A') issue('error', 'AISLE_WIDTH', __('Koridor kodu {0} {1} haneye sığmıyor.', [aisle.code, fmt.widths.aisle]), [aisle.id]);

      var stat = { aisleId: aisle.id, code: aisle.code, left: 0, right: 0, leftCode: null, rightCode: null, min: Infinity, max: -Infinity };
      ['left', 'right'].forEach(function (side) {
        var list = sides[side].sort(function (a, b) { return a.t - b.t || (a.slot - b.slot); });
        var isOdd = side === o.oddSide;
        var aCode = o.model === 'B' ? (isOdd ? bCodes[aisle.id].odd : bCodes[aisle.id].even) : AF.padAisle(aisle.code, fmt.widths.aisle);
        // R21.6 kat bilgisi: 'site' → katın depo kodu, 'segment' → ayrı kat hanesi, 'none' → yok
        var floor = (WDL.model.floorsOf(plan).filter(function (x) { return x.id === WDL.model.floorOf(plan, aisle); })[0]) || {};
        var siteC = fmt.floorMode === 'site' && floor.siteCode ? floor.siteCode : fmt.siteCode, flC = fmt.floorMode === 'segment' ? floor.code : undefined;
        stat[side + 'Code'] = aCode;
        if (o.model === 'B' && !AF.aisleFits(aCode, fmt.widths.aisle)) issue('error', 'AISLE_WIDTH', __('Yüz kodu {0} {1} haneye sığmıyor.', [aCode, fmt.widths.aisle]), [aisle.id]);
        var n = 0, lastRack = null;
        list.forEach(function (s) {
          if (o.perRack === 'restart' && s.rackId !== lastRack) n = 0;
          lastRack = s.rackId;
          if (s.disabled && o.disabledBays === 'skip') return;
          function nextNum() { var k = o.model === 'A' ? 2 * n + (isOdd ? 0 : 1) : n; n++; return o.start + dir * o.step * k; }
          var num = nextNum();
          // R2.12 Minirack eki: ek bölmeleri ardışık sıra numarası alır (ilk bölme = sütunun numarası);
          //       alt kat kodu = ev sahibi kat kodu × 10 + alt kat (kat 1 → 11, 12, 13)
          var insNums = {};
          s.inserts.forEach(function (x) { var arr = [num]; for (var q = 1; q < x.slots; q++) arr.push(nextNum()); insNums[x.level] = arr; });
          function push(li, lvl, slot, position, extra) {
            items.push(Object.assign({
              key: slotKey(s.rackId, s.face, s.bay, s.pos, slot, li, extra ? extra.sub : undefined),
              rackId: s.rackId, face: s.face, bay: s.bay, pos: s.pos, slot: slot, levelIndex: li,
              aisleId: aisle.id, side: side, siteCode: siteC, floorId: floor.id, aisleCode: aCode, position: position, level: lvl,
              status: s.disabled ? 'inactive' : 'active',
              code: AF.format({ siteCode: siteC, floor: flC, aisle: aCode, position: Math.max(0, position), level: lvl }, fmt)
            }, extra || {}));
            stat.min = Math.min(stat.min, position); stat.max = Math.max(stat.max, position);
          }
          for (var li = 0; li < s.levels; li++) {
            var lvl = s.levelStart + li, ins = s.inserts.filter(function (x) { return x.level === li; })[0];
            if (!ins) { push(li, lvl, s.slot, num); continue; }
            for (var q = 0; q < ins.slots; q++) for (var j = 0; j < ins.levels; j++)
              push(li, lvl * 10 + j + 1, q, insNums[li][q], { sub: j, insSlots: ins.slots, insertType: ins.type });
          }
          stat[side]++;
        });
      });
      if (stat.min < 0) issue('error', 'NUM_NEGATIVE', __('Koridor {0}: numara 0\'ın altına iniyor (en küçük {1}). Başlangıç numarasını büyütün veya yönü değiştirin.', [aisle.code, stat.min]), [aisle.id]);
      if (String(stat.max).length > fmt.widths.position) issue('error', 'NUM_WIDTH', __('Koridor {0}: {1} numarası sıra hanesine ({2}) sığmıyor.', [aisle.code, stat.max, fmt.widths.position]), [aisle.id]);
      perAisle.push(stat);
    });

    // Koridora bağlı olmayan raf yüzleri
    var unlinked = racks.filter(function (r) { return !(r.faces.A.aisleId || r.faces.B.aisleId); });
    if (unlinked.length && !scope) issue('warning', 'RACK_UNLINKED', __('{0} raf hiçbir koridora bağlı olmadığı için adreslenmedi.', [unlinked.length]), unlinked.map(function (r) { return r.id; }));
    // Partide tekrar eden kod
    var seen = {}, dups = {};
    items.forEach(function (it) { if (seen[it.code]) dups[it.code] = 1; seen[it.code] = 1; });
    var dk = Object.keys(dups);
    if (dk.length) issue('error', 'CODE_DUP', __('{0} adres kodu birden fazla yuvaya düşüyor (ör. {1}). Koridor kodlarını veya modeli kontrol edin.', [dk.length, dk.slice(0, 3).join(', ')]));
    return { items: items, issues: issues, perAisle: perAisle, options: o };
  }

  /**
   * Üretim sonucunu mevcut adreslerle karşılaştırıp komut hazırlar.
   * mode 'keep'    : dolu yuvalar korunur, yalnızca boş yuvalara yeni adres eklenir
   * mode 'renumber': dolu yuvaların kimliği korunur, kodu yeni kurala göre güncellenir
   * Dönüş: { cmd, stats, conflicts[], blocked }
   */
  function prepare(plan, result, mode) {
    mode = mode || 'keep';
    var bySlot = {}, byCode = {};
    Object.values(plan.addresses || {}).forEach(function (a) { var k = keyOf(a); if (k) bySlot[k] = a; byCode[a.code] = a; });
    var stats = { create: 0, keep: 0, recode: 0, unchanged: 0 }, patches = [], conflicts = [];
    var batchId = U.newId('batch'), now = new Date().toISOString();
    var touched = {};
    result.items.forEach(function (it) {
      var ex = bySlot[it.key];
      if (ex) {
        touched[ex.id] = 1;
        if (ex.code === it.code) { stats.unchanged++; return; }
        if (mode === 'keep') { stats.keep++; return; }
        var n = U.clone(ex);
        ['code', 'siteCode', 'floorId', 'aisleCode', 'position', 'level', 'aisleId', 'status', 'insSlots', 'insertType'].forEach(function (f) { if (it[f] !== undefined) n[f] = it[f]; });
        patches.push({ coll: 'addresses', id: ex.id, before: U.clone(ex), after: n });
        stats.recode++;
        return;
      }
      var a = {
        id: U.newId('adr'), code: it.code, siteCode: it.siteCode, aisleCode: it.aisleCode, position: it.position, level: it.level,
        rackId: it.rackId, face: it.face, bay: it.bay, pos: it.pos, slot: it.slot, levelIndex: it.levelIndex, aisleId: it.aisleId,
        status: it.status, source: 'generated', batchId: batchId, createdAt: now
      };
      if (it.floorId) a.floorId = it.floorId;
      if (it.sub !== undefined) { a.sub = it.sub; a.insSlots = it.insSlots; a.insertType = it.insertType; }
      patches.push({ coll: 'addresses', id: a.id, before: null, after: a });
      stats.create++;
    });
    // Kod çakışması: yeni/güncellenen kod, başka bir (dokunulmayan veya farklı) adreste zaten var mı?
    var finalCodes = {};
    Object.values(plan.addresses || {}).forEach(function (a) { finalCodes[a.code] = a.id; });
    patches.forEach(function (p) { if (p.before) delete finalCodes[p.before.code]; });
    patches.forEach(function (p) {
      var owner = finalCodes[p.after.code];
      if (owner && owner !== p.after.id) conflicts.push({ code: p.after.code, existingId: owner });
      finalCodes[p.after.code] = p.after.id;
    });
    var blocked = result.issues.some(function (i) { return i.severity === 'error'; }) || conflicts.length > 0;
    var label = __('Adres {0} (Model {1}): {2} yeni{3}', [mode === 'renumber' ? __('yeniden numaralandırma') : __('oluşturma'), result.options.model, stats.create, stats.recode ? __(', {0} kod güncellendi', [stats.recode]) : '']);
    return { cmd: { type: 'address', label: label, patches: patches }, stats: stats, conflicts: conflicts, blocked: blocked };
  }

  function deleteAddresses(plan, ids, label) {
    var patches = ids.filter(function (id) { return plan.addresses[id]; }).map(function (id) { return { coll: 'addresses', id: id, before: U.clone(plan.addresses[id]), after: null }; });
    return { type: 'address', label: label || __('{0} adres silindi', [patches.length]), patches: patches };
  }

  /** Raf yapısı artık karşılamayan veya rafı silinmiş adresler. */
  function invalidAddresses(plan) {
    var out = { orphan: [], slotMissing: [], unbound: [] };
    Object.values(plan.addresses || {}).forEach(function (a) {
      if (!a.rackId) { out.unbound.push(a); return; }
      var r = plan.objects[a.rackId];
      if (!r || r.type !== 'rack') { out.orphan.push(a); return; }
      var ov = (r.bayOverrides || {})[a.bay] || {};
      var lv = ov.levels !== undefined ? ov.levels : r.levels;
      if (a.bay >= r.bayCount || a.pos >= (r.positionsPerBay || 1) || a.levelIndex >= lv) { out.slotMissing.push(a); return; }
      var ins = WDL.model.findInsert(r, a.bay, a.pos, a.levelIndex, a.face);
      if (a.sub !== undefined && a.sub !== null) { if (!ins || (r.slotsPerPosition || 1) > 1 || a.slot >= ins.slots || a.sub >= ins.levels) out.slotMissing.push(a); }
      else if (ins && (r.slotsPerPosition || 1) === 1) out.slotMissing.push(a);   // palet adresinin yerine ek kondu
      else if (a.slot >= (r.slotsPerPosition || 1)) out.slotMissing.push(a);
    });
    return out;
  }

  /** Doğrulama sistemine eklenen adres kuralları (raf başına toplanır, binlerce madde üretmez). */
  function validate(plan) {
    var issues = [];
    function add(sev, code, ids, msg, fix) { issues.push({ key: code + ':' + ids.join(','), severity: sev, code: code, objectIds: ids, message: msg, fix: fix }); }
    var inv = invalidAddresses(plan);
    if (inv.orphan.length) add('error', 'ADDR_ORPHAN', [], __('{0} adresin bağlı olduğu raf artık yok (ör. {1}).', [inv.orphan.length, inv.orphan.slice(0, 3).map(function (a) { return a.code; }).join(', ')]), __('Silme işlemini geri alın veya Adres Yönetimi\'nde "Geçersiz adresleri temizle"yi kullanın.'));
    var byRack = {};
    inv.slotMissing.forEach(function (a) { (byRack[a.rackId] = byRack[a.rackId] || []).push(a); });
    Object.keys(byRack).forEach(function (rid) {
      add('error', 'ADDR_SLOT_MISSING', [rid], __('{0} adres, rafın artık var olmayan göz/pozisyon/katına bağlı (ör. {1}).', [byRack[rid].length, byRack[rid][0].code]), __('Raf yapısını eski haline getirin veya Adres Yönetimi\'nde geçersiz adresleri temizleyin.'));
    });
    if (inv.unbound.length) add('warning', 'ADDR_UNBOUND', [], __('{0} adres fiziksel bir rafa bağlı değil (içe aktarımda eşleşmedi).', [inv.unbound.length]), __('Adres Yönetimi\'nde bağlantısız adresleri inceleyin; modeli/numaralandırmayı düzeltip yeniden içe aktarın veya silin.'));
    // Adresi olan rafa sonradan göz/kat eklendi: yeni gözlerin adresi yok
    var bad = {}, have = {}, lack = 0, lackIds = [];
    inv.slotMissing.forEach(function (a) { bad[a.id] = 1; });
    Object.values(plan.addresses || {}).forEach(function (a) { var r = a.rackId && plan.objects[a.rackId]; if (r && r.type === 'rack' && !bad[a.id] && !((r.bayOverrides || {})[a.bay] || {}).disabled) have[a.rackId] = (have[a.rackId] || 0) + 1; });
    Object.keys(have).forEach(function (rid) { var n = WDL.model.rackPositions(plan.objects[rid]) - have[rid]; if (n > 0) { lack += n; lackIds.push(rid); } });
    if (lack) add('warning', 'ADDR_INCOMPLETE', lackIds, __('{0} rafta {1} gözün adresi yok (raf sonradan büyütülmüş olabilir).', [lackIds.length, lack]), __('Adres Yönetimi → "Adres oluştur / yeniden numaralandır" ile eksik adresleri üretin.'));
    var codes = {}, dup = [];
    Object.values(plan.addresses || {}).forEach(function (a) { if (codes[a.code]) dup.push(a.code); codes[a.code] = 1; });
    if (dup.length) add('error', 'ADDR_DUP', [], __('{0} adres kodu tekrarlanıyor (ör. {1}).', [dup.length, dup.slice(0, 3).join(', ')]), __('Tekrarlanan adreslerden birini silin veya yeniden numaralandırın.'));
    // Adresi olan ama yüz bağlantısı kopmuş raflar
    var faceLost = {};
    Object.values(plan.addresses || {}).forEach(function (a) {
      var r = a.rackId && plan.objects[a.rackId];
      if (r && r.faces && r.faces[a.face] && !r.faces[a.face].aisleId) faceLost[r.id] = (faceLost[r.id] || 0) + 1;
    });
    Object.keys(faceLost).forEach(function (rid) {
      add('warning', 'ADDR_FACE_UNLINKED', [rid], __('{0} adresin bulunduğu raf yüzü artık bir koridora bağlı değil.', [faceLost[rid]]), __('Rafın yüzünü yeniden bir koridora bağlayın (Otomatik bağla).'));
    });
    return issues;
  }

  // ---------------- CSV ----------------
  function parseCsv(text) {
    // Ayraç, tırnak, alan sayısı: ortak paket. Bozuk satır sessiz okunmaz (29 Aralık 2026): kapanmayan tırnak hatadır, fazla alanlı
    // satır alınmaz; rows.uyarilar cümleleri, rows.eksikOlabilir "bu dosyayı listenin tamamı sayma" işaretidir.
    var IA = globalThis.IceAktarma, dil = globalThis.DIL === 'en' ? 'en' : 'tr', rows, uyarilar = [], engel = null;
    try {
      var o = IA.satirlariOku(String(text || '')), bas = o.satirlar.findIndex(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
      rows = o.satirlar;
      if (bas >= 0) {
        var d = IA.alanSayisiDenetle(o.satirlar, bas, o.ayrac), atla = {};
        d.atlananlar.forEach(function (a) { atla[a.satir - 1] = 1; });
        uyarilar = o.uyarilar.concat(d.uyarilar);
        engel = IA.yazmaEngeli({ atlananlar: d.atlananlar, doldurulanlar: d.doldurulanlar, onayGerekir: d.onayGerekir, uyarilar: uyarilar });
        rows = rows.filter(function (r, i) { return !atla[i]; });
      }
    } catch (e) {
      if (!(e instanceof IA.IceAktarmaHatasi)) throw e;
      throw new Error((e.ayrinti && e.ayrinti.dosyaSatiri ? __('satır {0}: {1}', [e.ayrinti.dosyaSatiri, IA.kodMetni(e.kod, dil)]) : IA.kodMetni(e.kod, dil)));
    }
    // Dışa aktarımın formül korumasıyla eklenen kesme işareti geri alınır ('=x → =x): WDL dosyası gidiş-dönüşte değişmez
    rows = rows.map(function (r) { return r.map(function (c) { return /^'[=+\-@\t\r]/.test(c) ? c.slice(1) : c; }); });
    rows = rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
    // Numaralandırılamaz: satır dizisi eskisi gibi karşılaştırılır ve dolaşılır
    Object.defineProperty(rows, 'uyarilar', { value: uyarilar.map(function (u) { return IA.uyariMetni(u, dil); }) });
    Object.defineProperty(rows, 'eksikOlabilir', { value: !!engel });
    return rows;
  }

  function csvCell(v) { return WDL.util.csvCell(v); }

  function exportCsv(plan) {
    var head = ['adres', 'adres_kodu', 'koridor', 'sira', 'raf_kati', 'durum', 'kaynak', 'adres_id', 'raf_id', 'raf_adi', 'yuz', 'goz', 'palet_pozisyonu', 'bolme', 'x_m', 'y_m'];
    var rows = Object.values(plan.addresses || {}).sort(function (a, b) { return natural(a.code, b.code); }).map(function (a) {
      var r = a.rackId && plan.objects[a.rackId], w = r ? slotWorld(plan, a) : null;
      return [a.code, a.siteCode, a.aisleCode, a.position, a.level, a.status === 'inactive' ? 'pasif' : 'aktif', a.source === 'imported' ? __('içe aktarım') : __('üretim'), a.id, a.rackId || '', r ? r.name : '',
        a.rackId ? a.face : '', a.rackId ? a.bay + 1 : '', a.rackId ? a.pos + 1 : '', a.rackId ? a.slot + 1 : '', w ? U.round(w.x, 2).toString().replace('.', ',') : '', w ? U.round(w.y, 2).toString().replace('.', ',') : ''];
    });
    return '\uFEFF' + [head].concat(rows).map(function (r) { return r.map(csvCell).join(';'); }).join('\r\n');
  }

  /**
   * İçe aktarım önizlemesi. rows: parseCsv çıktısı.
   * Eşleştirme: dosyadaki kod, seçilen kurallarla (genOptions) fiziksel yuvalardan beklenen kodla karşılaştırılır.
   */
  function planImport(plan, rows, genOptions) {
    var res = { header: null, column: 0, matched: [], existing: [], unmatched: [], invalid: [], dupInFile: [], slotTaken: [], total: 0 };
    if (!rows.length) return res;
    var fmt = AF.normalize((plan.settings || {}).address);
    var h = rows[0].map(WDL.util.headerKey);
    var col = h.findIndex(function (c) { return /^(adres|address|lokasyon|location|kod|code)$/.test(c); });
    var start = 0;
    if (col >= 0) { res.header = rows[0]; start = 1; } else col = 0;
    res.column = col;
    var expected = {};
    generate(plan, Object.assign({}, genOptions, { aisleIds: null })).items.forEach(function (it) { expected[it.code] = it; });
    var existingCodes = {}, occupied = {};
    Object.values(plan.addresses || {}).forEach(function (a) { existingCodes[a.code] = a; var k = keyOf(a); if (k) occupied[k] = a; });
    var seen = {};
    for (var i = start; i < rows.length; i++) {
      var code = String(rows[i][col] || '').trim();
      if (!code) continue;
      res.total++;
      if (seen[code]) { res.dupInFile.push(code); continue; }
      seen[code] = 1;
      var parts = code.split(fmt.separator);
      if (parts.length !== 4 || !/^\d+$/.test(parts[2]) || !/^\d+$/.test(parts[3])) { res.invalid.push(code); continue; }
      if (existingCodes[code]) { res.existing.push(code); continue; }
      var it = expected[code];
      if (!it) { res.unmatched.push({ code: code, parts: parts }); continue; }
      if (occupied[it.key]) { res.slotTaken.push({ code: code, existing: occupied[it.key].code }); continue; }
      res.matched.push(it);
    }
    return res;
  }

  function importCommand(plan, imp, includeUnmatched) {
    var batchId = U.newId('batch'), now = new Date().toISOString(), patches = [];
    imp.matched.forEach(function (it) {
      var a = { id: U.newId('adr'), code: it.code, siteCode: it.siteCode, aisleCode: it.aisleCode, position: it.position, level: it.level,
        rackId: it.rackId, face: it.face, bay: it.bay, pos: it.pos, slot: it.slot, levelIndex: it.levelIndex, aisleId: it.aisleId,
        status: it.status, source: 'imported', batchId: batchId, createdAt: now };
      patches.push({ coll: 'addresses', id: a.id, before: null, after: a });
    });
    if (includeUnmatched) imp.unmatched.forEach(function (u) {
      var a = { id: U.newId('adr'), code: u.code, siteCode: u.parts[0], aisleCode: u.parts[1], position: parseInt(u.parts[2], 10), level: parseInt(u.parts[3], 10),
        rackId: null, face: null, bay: null, pos: null, slot: null, levelIndex: null, aisleId: null, status: 'active', source: 'imported', batchId: batchId, createdAt: now };
      patches.push({ coll: 'addresses', id: a.id, before: null, after: a });
    });
    return { type: 'address', label: __('Adres içe aktarımı: {0} eşleşen{1}', [imp.matched.length, includeUnmatched ? __(', {0} bağlantısız', [imp.unmatched.length]) : '']), patches: patches };
  }

  function indexByRack(plan) {
    var idx = {};
    Object.values(plan.addresses || {}).forEach(function (a) { if (a.rackId) (idx[a.rackId] = idx[a.rackId] || []).push(a); });
    return idx;
  }

  /**
   * ADRES KURAL PROFİLLERİ (bölgesel uygulama)
   * plan.addressProfiles = [{ id, name, aisleIds: [], options: { model, oddSide, start, step, direction, disabledBays, perRack } }]
   * Her profil yalnız kendi koridorlarına uygulanır; profili olmayan koridor adreslenmez (bilgi olarak raporlanır).
   * Bir koridor iki profilde olamaz.
   */
  function profileConflicts(plan, profiles) {
    var owner = {}, out = [];
    (profiles || plan.addressProfiles || []).forEach(function (p) {
      (p.aisleIds || []).forEach(function (id) {
        if (owner[id] && owner[id] !== p.id) { var a = plan.objects[id]; out.push(__('{0} iki profilde', [a ? a.code : id])); }
        owner[id] = p.id;
      });
    });
    return { owner: owner, conflicts: out };
  }

  function generateProfiles(plan, profiles) {
    profiles = profiles || plan.addressProfiles || [];
    var pc = profileConflicts(plan, profiles), items = [], issues = [], perAisle = [];
    pc.conflicts.forEach(function (c) { issues.push({ severity: 'error', code: 'PROFILE_CONFLICT', message: __('Koridor {0}.', [c]), objectIds: [] }); });
    profiles.forEach(function (p) {
      if (!(p.aisleIds || []).length) { issues.push({ severity: 'info', code: 'PROFILE_EMPTY', message: __('Profil "{0}" boş.', [p.name]), objectIds: [] }); return; }
      var r = generate(plan, Object.assign({}, p.options || {}, { aisleIds: p.aisleIds }));
      r.issues.forEach(function (i) { if (i.code !== 'RACK_UNLINKED') { i.message = '[' + p.name + '] ' + i.message; issues.push(i); } });
      r.items.forEach(function (it) { it.profileId = p.id; items.push(it); });
      r.perAisle.forEach(function (x) { x.profile = p.name; perAisle.push(x); });
    });
    var unassigned = addressableAisles(plan).filter(function (a) { return !pc.owner[a.id]; });
    if (unassigned.length) issues.push({ severity: 'info', code: 'PROFILE_UNASSIGNED', message: __('{0} koridor hiçbir profile bağlı değil, adreslenmedi: {1}{2}', [unassigned.length, unassigned.slice(0, 8).map(function (a) { return a.code; }).join(', '), unassigned.length > 8 ? ' …' : '']), objectIds: unassigned.map(function (a) { return a.id; }) });
    var seen = {}, dups = {};
    items.forEach(function (it) { if (seen[it.code]) dups[it.code] = 1; seen[it.code] = 1; });
    if (Object.keys(dups).length) issues.push({ severity: 'error', code: 'CODE_DUP', message: __('{0} adres kodu profiller arasında çakışıyor (ör. {1}).', [Object.keys(dups).length, Object.keys(dups).slice(0, 3).join(', ')]), objectIds: [] });
    return { items: items, issues: issues, perAisle: perAisle, options: { model: 'profil' } };
  }

  /** Koridor seçimi metni: "A01, A03" · önek "B*" · aralık "A01..A08" → koridor kimlikleri */
  function aislesFromText(plan, text) {
    var all = addressableAisles(plan), out = {}, bad = [];
    String(text || '').split(/[,;\s]+/).map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (t) {
      var hit = [];
      if (t.slice(-1) === '*') hit = all.filter(function (a) { return String(a.code).indexOf(t.slice(0, -1)) === 0; });
      else if (t.indexOf('..') > 0) { try { var codes = WDL.util.codeRange(t.split('..')[0], t.split('..')[1], 500); hit = all.filter(function (a) { return codes.indexOf(a.code) >= 0; }); } catch (e) { bad.push(t); } }
      else hit = all.filter(function (a) { return a.code === t; });
      if (!hit.length) bad.push(t);
      hit.forEach(function (a) { out[a.id] = 1; });
    });
    return { ids: Object.keys(out), unknown: bad };
  }

  WDL.addressing = { generateProfiles: generateProfiles, profileConflicts: profileConflicts, aislesFromText: aislesFromText,
    DEFAULT_OPTIONS: DEFAULT_OPTIONS, generate: generate, prepare: prepare, deleteAddresses: deleteAddresses,
    invalidAddresses: invalidAddresses, validate: validate, slotWorld: slotWorld, indexByRack: indexByRack,
    parseCsv: parseCsv, exportCsv: exportCsv, planImport: planImport, importCommand: importCommand, modelBCodes: modelBCodes
  };
})(globalThis.WDL = globalThis.WDL || {});
