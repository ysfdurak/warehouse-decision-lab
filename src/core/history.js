/*
 * WDL — İşlem geçmişi (Power Query "Uygulanan Adımlar" benzeri, dallanan ağaç)
 *
 * Her işlem bir düğümdür: { id, parent, children[], type, label, time, patches[] }
 * Yama (patch): { coll: 'objects'|'groups'|'plan', id, before, after }
 *   - objects/groups: before=null → ekleme, after=null → silme, ikisi dolu → değişiklik
 *   - plan: before/after plan üst bilgisinin değişen alanları (name, site, kind, status...)
 *
 * Geri al = mevcut düğümün yamalarını tersten uygula, ebeveyne geç.
 * Yinele = en son ziyaret edilen çocuğa ilerle.
 * Geçmişte bir adıma dönüp yeni işlem yapılırsa eski adımlar SİLİNMEZ; yeni bir dal açılır.
 */
(function (WDL) {
  'use strict';
  var U = WDL.util;

  function createHistory() {
    var root = { id: 'root', parent: null, children: [], type: 'root', label: __('Plan açıldı'), time: new Date().toISOString(), patches: [], redoChild: null };
    return { nodes: { root: root }, current: 'root', seq: 0 };
  }

  function applyPatch(plan, p, forward) {
    var val = forward ? p.after : p.before;
    if (p.coll === 'plan') {
      Object.keys(val || {}).forEach(function (k) { plan[k] = U.clone(val[k]); });
      return;
    }
    var coll = plan[p.coll];
    if (val === null || val === undefined) delete coll[p.id];
    else coll[p.id] = U.clone(val);
  }

  function applyNode(plan, node, forward) {
    var ps = node.patches;
    if (forward) for (var i = 0; i < ps.length; i++) applyPatch(plan, ps[i], true);
    else for (var j = ps.length - 1; j >= 0; j--) applyPatch(plan, ps[j], false);
  }

  /**
   * Yeni işlem uygular ve geçmişe ekler.
   * cmd: { type, label, patches }
   * Dönüş: oluşan düğüm (yama yoksa null).
   */
  function execute(state, cmd) {
    if (!cmd || !cmd.patches || !cmd.patches.length) return null;
    var h = state.history;
    var parent = h.nodes[h.current];
    h.seq++;
    var node = {
      id: 'n' + h.seq + '_' + Date.now().toString(36),
      parent: parent.id,
      children: [],
      type: cmd.type,
      label: cmd.label,
      time: new Date().toISOString(),
      patches: U.clone(cmd.patches),
      branch: parent.children.length > 0, // geçmiş bir adımdan devam edildi → yeni dal
      redoChild: null
    };
    h.nodes[node.id] = node;
    parent.children.push(node.id);
    parent.redoChild = node.id;
    applyNode(state.plan, node, true);
    h.current = node.id;
    return node;
  }

  function canUndo(state) { return state.history.current !== 'root'; }
  function canRedo(state) {
    var n = state.history.nodes[state.history.current];
    return !!(n.redoChild || n.children.length);
  }

  function undo(state) {
    var h = state.history;
    if (!canUndo(state)) return null;
    var node = h.nodes[h.current];
    applyNode(state.plan, node, false);
    h.current = node.parent;
    h.nodes[node.parent].redoChild = node.id;
    return node;
  }

  function redo(state) {
    var h = state.history;
    var n = h.nodes[h.current];
    var next = n.redoChild || n.children[n.children.length - 1];
    if (!next) return null;
    var node = h.nodes[next];
    applyNode(state.plan, node, true);
    h.current = node.id;
    return node;
  }

  function pathToRoot(h, id) {
    var out = [];
    while (id) { out.push(id); id = h.nodes[id].parent; }
    return out;
  }

  /** Ağaçta herhangi bir düğüme git (gerekirse dal değiştirerek). */
  function jumpTo(state, targetId) {
    var h = state.history;
    if (!h.nodes[targetId] || targetId === h.current) return false;
    var a = pathToRoot(h, h.current), b = pathToRoot(h, targetId);
    var setB = {}; b.forEach(function (id) { setB[id] = true; });
    var lca = null;
    for (var i = 0; i < a.length; i++) if (setB[a[i]]) { lca = a[i]; break; }
    while (h.current !== lca) undo(state);
    var down = b.slice(0, b.indexOf(lca)).reverse();
    down.forEach(function (id) {
      var node = h.nodes[id];
      applyNode(state.plan, node, true);
      h.nodes[node.parent].redoChild = node.id;
      h.current = id;
    });
    return true;
  }

  /** Arayüz için ağacı düz liste olarak verir (derinlik/dal bilgisiyle). */
  function flatten(h) {
    var out = [];
    var activePath = {};
    pathToRoot(h, h.current).forEach(function (id) { activePath[id] = true; });
    // Mevcut düğümden sonraki "yinelenebilir" zinciri de aktif hat say
    var n = h.nodes[h.current];
    var redoLine = {};
    while (n && (n.redoChild || n.children.length)) {
      var nx = n.redoChild || n.children[n.children.length - 1];
      redoLine[nx] = true; n = h.nodes[nx];
    }
    (function walk(id, depth) {
      var node = h.nodes[id];
      out.push({ node: node, depth: depth, applied: !!activePath[id], redoable: !!redoLine[id], current: id === h.current });
      node.children.forEach(function (cid, idx) { walk(cid, depth + (idx > 0 ? 1 : 0)); });
    })('root', 0);
    return out;
  }

  /**
   * Geçmişi sıkıştır (P4): düğüm sayısı `max`ı aşarsa, mevcut adımdan geriye `keep` adım tutulur,
   * daha eskiler tek bir başlangıç düğümünde özetlenir. Atılan dallar silinir. Plan içeriği değişmez.
   */
  function compact(h, max, keep) {
    max = max == null ? 400 : max; keep = keep || 300;
    var ids = Object.keys(h.nodes); if (ids.length <= max) return 0;
    var path = pathToRoot(h, h.current); // current → root
    if (path.length - 1 <= keep) {
      // Uzun aktif yol değil, çok dal var: aktif yol dışındaki eski dalları at
      var keepSet = {}; path.forEach(function (id) { keepSet[id] = 1; });
      (function mark(id) { keepSet[id] = 1; h.nodes[id].children.forEach(mark); })(h.current);
      var removed0 = 0;
      ids.forEach(function (id) { if (!keepSet[id]) { delete h.nodes[id]; removed0++; } });
      Object.values(h.nodes).forEach(function (n) { n.children = n.children.filter(function (c) { return h.nodes[c]; }); if (n.redoChild && !h.nodes[n.redoChild]) n.redoChild = null; });
      return removed0;
    }
    var newRootId = path[keep]; // current'tan keep adım geride
    var keepIds = {};
    (function mark(id) { keepIds[id] = 1; h.nodes[id].children.forEach(mark); })(newRootId);
    var removed = 0;
    ids.forEach(function (id) { if (!keepIds[id]) { delete h.nodes[id]; removed++; } });
    var nr = h.nodes[newRootId];
    delete h.nodes[newRootId];
    var root = { id: 'root', parent: null, children: nr.children, type: 'root', label: __('Önceki {0} adım özetlendi ({1} dahil)', [removed + 1, nr.label]), time: nr.time, patches: [], redoChild: nr.redoChild };
    h.nodes.root = root;
    root.children.forEach(function (c) { h.nodes[c].parent = 'root'; });
    if (h.current === newRootId) h.current = 'root';
    return removed + 1;
  }

  /**
   * Boyut bazlı sıkıştırma (performans): toplam yama sayısı `limit`i aşarsa, mevcut adımdan geriye
   * yamaları limitin %70'ine sığan adımlar (en az `minKeep`) tutulur. Büyük adres üretimleri tek adımda
   * on binlerce yama taşıyabildiği için kayıt boyutunu düğüm sayısı değil yama sayısı belirler.
   */
  function patchCount(h) { var n = 0; Object.values(h.nodes).forEach(function (x) { n += (x.patches || []).length; }); return n; }
  function compactBySize(h, limit, minKeep) {
    limit = limit || 150000; minKeep = minKeep || 5;
    if (patchCount(h) <= limit) return 0;
    var path = pathToRoot(h, h.current), sum = 0, keep = 0;
    for (var i = 0; i < path.length - 1; i++) {
      sum += (h.nodes[path[i]].patches || []).length;
      if (sum > limit * 0.7 && keep >= minKeep) break;
      keep++;
    }
    return compact(h, 0, Math.max(minKeep, keep));
  }

  WDL.history = { compact: compact, compactBySize: compactBySize, patchCount: patchCount,
    createHistory: createHistory, execute: execute, undo: undo, redo: redo, jumpTo: jumpTo,
    canUndo: canUndo, canRedo: canRedo, flatten: flatten, applyPatch: applyPatch
  };
})(globalThis.WDL = globalThis.WDL || {});
