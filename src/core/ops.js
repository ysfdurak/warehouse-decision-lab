/*
 * WDL — İş operasyonları
 * Her fonksiyon planı DEĞİŞTİRMEZ; history.execute ile uygulanacak bir komut
 * ({ type, label, patches }) döndürür. Böylece her işlem geri alınabilir.
 */
(function (WDL) {
  'use strict';
  var U = WDL.util, G = WDL.geometry, M = WDL.model, V = WDL.validation;

  function objPatch(id, before, after) { return { coll: 'objects', id: id, before: before ? U.clone(before) : null, after: after ? U.clone(after) : null }; }
  function grpPatch(id, before, after) { return { coll: 'groups', id: id, before: before ? U.clone(before) : null, after: after ? U.clone(after) : null }; }

  function addObjects(plan, objs, group, label) {
    // R21: kat bilgisi olmayan yeni nesne etkin kata (arayüz etkin katı WDL.store.floorId ile bildirir)
    var af = M.floorsOf(plan).length > 1 && WDL.store && WDL.store.plan === plan ? WDL.store.floorId() : null;
    var patches = objs.map(function (o) { var c = U.clone(o); c.planVersion = plan.version; if (af && !c.floorId) c.floorId = af; if (c.type === 'lift' && (!c.floors || !c.floors.length)) c.floors = af ? [af] : [M.floorOf(plan, c)]; return objPatch(c.id, null, c); });
    if (group) patches.unshift(grpPatch(group.id, null, group));
    return { type: 'add', label: label || (objs.length === 1 ? __('{0} eklendi', [M.typeLabel(objs[0])]) : __('{0} nesne eklendi', [objs.length])), patches: patches };
  }

  /** Silinen nesnelerin etkisi: bu koridorlara bağlı raf yüzleri, adres bağlantıları. */
  function impactOfDelete(plan, ids) {
    var set = {}; ids.forEach(function (id) { set[id] = true; });
    var affectedRacks = [], addressRefs = 0;
    Object.values(plan.objects).forEach(function (o) {
      if (o.type !== 'rack' || set[o.id]) return;
      if ((o.faces.A.aisleId && set[o.faces.A.aisleId]) || (o.faces.B.aisleId && set[o.faces.B.aisleId])) affectedRacks.push(o.id);
    });
    Object.values(plan.addresses || {}).forEach(function (a) { if (a.rackId && set[a.rackId]) addressRefs++; });
    return { affectedRacks: affectedRacks, addressRefs: addressRefs };
  }

  function deleteObjects(plan, ids) {
    var set = {}; ids.forEach(function (id) { set[id] = true; });
    var patches = [];
    var imp = impactOfDelete(plan, ids);
    // Silinen koridorlara bağlı raf yüzlerini aynı işlem içinde temizle
    imp.affectedRacks.forEach(function (rid) {
      var r = plan.objects[rid], n = U.clone(r);
      ['A', 'B'].forEach(function (s) { if (n.faces[s].aisleId && set[n.faces[s].aisleId]) n.faces[s].aisleId = null; });
      patches.push(objPatch(rid, r, n));
    });
    ids.forEach(function (id) { if (plan.objects[id]) patches.push(objPatch(id, plan.objects[id], null)); });
    // Boşalan grupları kaldır
    var groupIds = {};
    ids.forEach(function (id) { var o = plan.objects[id]; if (o && o.groupId) groupIds[o.groupId] = true; });
    Object.keys(groupIds).forEach(function (gid) {
      var remaining = Object.values(plan.objects).some(function (o) { return o.groupId === gid && !set[o.id]; });
      if (!remaining && plan.groups[gid]) patches.push(grpPatch(gid, plan.groups[gid], null));
    });
    return { type: 'delete', label: __('{0} nesne silindi', [ids.length]), patches: patches, impact: imp };
  }

  /**
   * Seçili nesneleri yeni kimliklerle çoğaltır.
   * - Adres/stok bağlantıları KOPYALANMAZ (adresler plan.addresses'ta, rackId ile bağlı).
   * - Raf ile bağlı koridoru birlikte çoğaltılırsa bağlantı yeni koridora yönlenir; aksi halde boşaltılır.
   * - Koridor kodları benzersiz kalacak şekilde sonek alır.
   */
  function duplicate(plan, ids, offset) {
    offset = offset || { x: 1, y: 1 };
    var map = {}, gmap = {};
    ids.forEach(function (id) { map[id] = U.newId(M.TYPES[plan.objects[id].type].prefix); });
    var codes = {}; Object.values(plan.objects).forEach(function (o) { if (o.type === 'aisle' && o.code) codes[o.code.toUpperCase()] = true; });
    var patches = [];
    ids.forEach(function (id) {
      var src = plan.objects[id], o = U.clone(src);
      o.id = map[id]; o.x = U.round(o.x + offset.x, 4); o.y = U.round(o.y + offset.y, 4);
      o.createdAt = new Date().toISOString(); o.planVersion = plan.version;
      if (o.type === 'rack') {
        // Adresler ayrı koleksiyondadır (plan.addresses) ve kopyalanmaz
        ['A', 'B'].forEach(function (s) { var a = o.faces[s].aisleId; o.faces[s].aisleId = a && map[a] ? map[a] : null; });
      }
      if (o.type === 'aisle' && o.code) {
        var base = o.code, n = 2, c = base + '-K';
        while (codes[c.toUpperCase()]) c = base + '-K' + n++;
        o.code = c; codes[c.toUpperCase()] = true;
      }
      if (o.groupId) {
        if (!gmap[o.groupId]) {
          gmap[o.groupId] = U.newId('grp');
          var g = U.clone(plan.groups[o.groupId] || { kind: 'manual', name: __('Grup') });
          g.id = gmap[o.groupId]; g.name = (g.name || __('Grup')) + ' (kopya)';
          patches.push(grpPatch(g.id, null, g));
        }
        o.groupId = gmap[o.groupId];
      }
      patches.push(objPatch(o.id, null, o));
    });
    return { type: 'duplicate', label: __('{0} nesne çoğaltıldı', [ids.length]), patches: patches, newIds: ids.map(function (id) { return map[id]; }) };
  }

  /** Sürükleme/boyutlandırma gibi işlemler: önceki ve sonraki anlık görüntülerden komut. */
  function fromSnapshots(type, label, beforeMap, plan) {
    var patches = [];
    Object.keys(beforeMap).forEach(function (id) {
      var b = beforeMap[id], a = plan.objects[id];
      if (JSON.stringify(b) !== JSON.stringify(a)) patches.push(objPatch(id, b, a));
    });
    return { type: type, label: label, patches: patches };
  }

  function updateProps(plan, ids, changes, label) {
    var patches = [];
    ids.forEach(function (id) {
      var o = plan.objects[id]; if (!o) return;
      var n = U.clone(o);
      Object.keys(changes).forEach(function (k) {
        if (k.indexOf('.') > 0) { // ör. faces.A.aisleId
          var parts = k.split('.'), t = n;
          for (var i = 0; i < parts.length - 1; i++) t = t[parts[i]];
          t[parts[parts.length - 1]] = changes[k];
        } else n[k] = U.clone(changes[k]);
      });
      if (JSON.stringify(n) !== JSON.stringify(o)) patches.push(objPatch(id, o, n));
    });
    return { type: 'edit', label: label || __('Özellik değiştirildi'), patches: patches };
  }

  /** Rafı, merkezini koruyarak döndürür. */
  function rotateBy(plan, ids, deg) {
    var patches = [];
    var box = G.unionBox(ids.map(function (id) { return plan.objects[id]; }));
    var pc = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
    ids.forEach(function (id) {
      var o = plan.objects[id], n = U.clone(o);
      var c = G.center(o);
      var rc = ids.length > 1 ? G.rot({ x: c.x - pc.x, y: c.y - pc.y }, deg) : { x: c.x - pc.x, y: c.y - pc.y };
      var nc = { x: pc.x + rc.x, y: pc.y + rc.y };
      n.rotation = G.normAngle((o.rotation || 0) + deg);
      n.x = U.round(nc.x - o.length / 2, 4); n.y = U.round(nc.y - o.width / 2, 4);
      patches.push(objPatch(id, o, n));
    });
    return { type: 'rotate', label: __('{0} nesne {1}° döndürüldü', [ids.length, deg]), patches: patches };
  }

  function group(plan, ids, name) {
    var gid = U.newId('grp');
    var g = { id: gid, kind: 'manual', name: name || __('Grup ({0} nesne)', [ids.length]), createdAt: new Date().toISOString() };
    var patches = [grpPatch(gid, null, g)];
    ids.forEach(function (id) { var o = plan.objects[id], n = U.clone(o); n.groupId = gid; patches.push(objPatch(id, o, n)); });
    return { type: 'group', label: __('Gruplandı: {0} nesne', [ids.length]), patches: patches, groupId: gid };
  }

  function ungroup(plan, ids) {
    var patches = [], gids = {};
    ids.forEach(function (id) {
      var o = plan.objects[id]; if (!o.groupId) return;
      gids[o.groupId] = true;
      var n = U.clone(o); n.groupId = null; patches.push(objPatch(id, o, n));
    });
    var set = {}; ids.forEach(function (id) { set[id] = true; });
    Object.keys(gids).forEach(function (gid) {
      var left = Object.values(plan.objects).some(function (o) { return o.groupId === gid && !set[o.id]; });
      if (!left && plan.groups[gid]) patches.push(grpPatch(gid, plan.groups[gid], null));
    });
    return { type: 'ungroup', label: __('Gruptan çıkarıldı'), patches: patches };
  }

  /** Hizalama: left|right|top|bottom|hcenter|vcenter; dağıtma: hdist|vdist */
  function align(plan, ids, mode) {
    var objs = ids.map(function (id) { return plan.objects[id]; });
    var box = G.unionBox(objs);
    var patches = [];
    function shift(o, dx, dy) { var n = U.clone(o); n.x = U.round(o.x + dx, 4); n.y = U.round(o.y + dy, 4); if (dx || dy) patches.push(objPatch(o.id, o, n)); }
    if (mode === 'hdist' || mode === 'vdist') {
      var h = mode === 'hdist';
      var sorted = objs.slice().sort(function (a, b) { var A = G.aabb(a), B = G.aabb(b); return h ? A.minX - B.minX : A.minY - B.minY; });
      var total = sorted.reduce(function (s, o) { var b = G.aabb(o); return s + (h ? b.maxX - b.minX : b.maxY - b.minY); }, 0);
      var span = h ? box.maxX - box.minX : box.maxY - box.minY;
      var gap = sorted.length > 1 ? (span - total) / (sorted.length - 1) : 0;
      var cur = h ? box.minX : box.minY;
      sorted.forEach(function (o) {
        var b = G.aabb(o);
        if (h) { shift(o, cur - b.minX, 0); cur += b.maxX - b.minX + gap; }
        else { shift(o, 0, cur - b.minY); cur += b.maxY - b.minY + gap; }
      });
    } else {
      objs.forEach(function (o) {
        var b = G.aabb(o);
        var dx = 0, dy = 0;
        if (mode === 'left') dx = box.minX - b.minX;
        if (mode === 'right') dx = box.maxX - b.maxX;
        if (mode === 'top') dy = box.minY - b.minY;
        if (mode === 'bottom') dy = box.maxY - b.maxY;
        if (mode === 'hcenter') dx = (box.minX + box.maxX) / 2 - (b.minX + b.maxX) / 2;
        if (mode === 'vcenter') dy = (box.minY + box.maxY) / 2 - (b.minY + b.maxY) / 2;
        shift(o, dx, dy);
      });
    }
    var names = { left: __('Sola hizala'), right: __('Sağa hizala'), top: __('Üste hizala'), bottom: __('Alta hizala'), hcenter: __('Yatay ortala'), vcenter: __('Dikey ortala'), hdist: __('Yatay dağıt'), vdist: __('Dikey dağıt') };
    return { type: 'align', label: names[mode] || mode, patches: patches };
  }

  /** Seçili rafların A/B yüzlerini bitişik koridorlara geometrik olarak bağlar. */
  function autoLink(plan, ids) {
    var patches = [], linked = 0;
    ids.forEach(function (id) {
      var r = plan.objects[id]; if (!r || r.type !== 'rack') return;
      var n = U.clone(r);
      ['A', 'B'].forEach(function (s) {
        var a = V.findAdjacentAisle(plan, r, s);
        n.faces[s].aisleId = a ? a.id : null;
        if (a) linked++;
      });
      if (JSON.stringify(n) !== JSON.stringify(r)) patches.push(objPatch(id, r, n));
    });
    return { type: 'link', label: __('Raf yüzleri otomatik bağlandı ({0} yüz)', [linked]), patches: patches, linked: linked };
  }

  function updatePlanMeta(plan, changes, label) {
    var before = {}, after = {};
    Object.keys(changes).forEach(function (k) { before[k] = U.clone(plan[k]); after[k] = U.clone(changes[k]); });
    if (JSON.stringify(before) === JSON.stringify(after)) return { patches: [] };
    return { type: 'plan', label: label || __('Plan ayarları değiştirildi'), patches: [{ coll: 'plan', id: null, before: before, after: after }] };
  }

  WDL.ops = {
    addObjects: addObjects, deleteObjects: deleteObjects, impactOfDelete: impactOfDelete, duplicate: duplicate,
    fromSnapshots: fromSnapshots, updateProps: updateProps, rotateBy: rotateBy, group: group, ungroup: ungroup,
    align: align, autoLink: autoLink, updatePlanMeta: updatePlanMeta
  };
})(globalThis.WDL = globalThis.WDL || {});
