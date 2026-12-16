/*
 * WDL — Fiziksel çizim doğrulama
 *
 * validatePlan(plan) → issues[]
 * issue: { key, severity: 'error'|'warning'|'info', code, objectIds[], message, fix }
 *
 * Kural kodları:
 *   DIM_INVALID          sıfır/negatif/geçersiz ölçü                 (hata)
 *   OUT_OF_BOUNDS        depo sınırı dışına taşma                    (hata)
 *   OVERLAP              katı nesne çakışması (raf–raf, raf–kolon...) (hata)
 *   RACK_IN_AISLE        raf koridora taşıyor                         (hata)
 *   BLOCKS_AISLE         kolon/engel koridoru daraltıyor              (uyarı)
 *   RACK_IN_AREA         raf operasyon alanının içinde                (uyarı)
 *   HEIGHT_EXCEEDS       nesne depo iç yüksekliğini aşıyor            (uyarı)
 *   AISLE_CODE_DUP       tekrarlanan koridor kodu                     (hata)
 *   AISLE_CODE_EMPTY     koridor kodu boş                             (uyarı)
 *   AISLE_CODE_WIDTH     koridor kodu adres biçimindeki haneye sığmıyor (uyarı)
 *   AISLE_DISCONNECTED   ana koridor ağına bağlı olmayan koridor      (uyarı)
 *   RACK_NO_ACCESS       hiçbir yüzü koridora bağlı olmayan raf       (uyarı)
 *   RACK_FACE_LINK_BAD   raf yüzü olmayan/koridor olmayan nesneye bağlı (hata)
 *   RACK_FACE_NOT_ADJ    raf yüzü bağlı koridora bitişik değil         (hata)
 */
(function (WDL) {
  'use strict';
  var G = WDL.geometry, M = WDL.model;

  /** Toleranslar (parametre: params.js): 1 cm altı temas çakışma sayılmaz; koridorlar 5 cm'ye kadar boşlukla bağlı sayılır;
   *  raf yüzünden koridora doğru yoklama mesafesi 25 cm */
  var TOL = { overlap: 0.01, connect: 0.05, faceProbe: 0.25 };
  var CELL = 10;            // uzamsal ızgara hücresi (m)

  function SpatialIndex(objs) {
    this.cells = {};
    this.boxes = {};
    var self = this;
    objs.forEach(function (o) {
      var b = G.aabb(o); self.boxes[o.id] = b;
      for (var cx = Math.floor(b.minX / CELL); cx <= Math.floor(b.maxX / CELL); cx++)
        for (var cy = Math.floor(b.minY / CELL); cy <= Math.floor(b.maxY / CELL); cy++) {
          var k = cx + ',' + cy; (self.cells[k] = self.cells[k] || []).push(o);
        }
    });
  }
  SpatialIndex.prototype.query = function (b, tol) {
    tol = tol || 0;
    var seen = {}, out = [];
    for (var cx = Math.floor((b.minX - tol) / CELL); cx <= Math.floor((b.maxX + tol) / CELL); cx++)
      for (var cy = Math.floor((b.minY - tol) / CELL); cy <= Math.floor((b.maxY + tol) / CELL); cy++) {
        var arr = this.cells[cx + ',' + cy]; if (!arr) continue;
        for (var i = 0; i < arr.length; i++) if (!seen[arr[i].id]) { seen[arr[i].id] = true; out.push(arr[i]); }
      }
    return out;
  };

  function validDims(o) {
    return isFinite(o.x) && isFinite(o.y) && isFinite(o.length) && isFinite(o.width) && o.length > 0 && o.width > 0 &&
      (o.height === undefined || o.height === null || (isFinite(o.height) && o.height >= 0)) && isFinite(o.rotation || 0);
  }

  function label(o) {
    return M.typeLabel(o) + (o.code ? ' ' + o.code : o.name ? ' "' + o.name + '"' : '');
  }

  /** opts.skipAddressLayer: adres katmanı kurallarını çalıştırma (store önbellekten ekler) */
  function validatePlan(plan, opts) {
    opts = opts || {};
    var issues = [];
    var all = Object.values(plan.objects);
    function add(sev, code, ids, msg, fix) {
      issues.push({ key: code + ':' + ids.slice().sort().join(','), severity: sev, code: code, objectIds: ids, message: msg, fix: fix });
    }

    // 1) Ölçüler
    var good = [];
    all.forEach(function (o) {
      if (!validDims(o)) add('error', 'DIM_INVALID', [o.id], __('{0}: uzunluk/genişlik sıfırdan büyük olmalı, değerler sayı olmalı.', [label(o)]), __('Özellikler sekmesinde uzunluk ve genişliğe pozitif bir değer girin.'));
      else good.push(o);
      if (o.type === 'rack' && validDims(o) && (!(o.levels >= 1) || !(o.bayCount >= 1)))
        add('error', 'DIM_INVALID', [o.id], __('{0}: göz ve kat sayısı en az 1 olmalı.', [label(o)]), __('Özellikler sekmesinde göz/kat sayısını düzeltin.'));
    });

    // 2) Sınır ve yükseklik
    var S = plan.site;
    good.forEach(function (o) {
      var b = G.aabb(o), e = 1e-6;
      if (b.minX < -e || b.minY < -e || b.maxX > S.width + e || b.maxY > S.depth + e)
        add('error', 'OUT_OF_BOUNDS', [o.id], __('{0} depo sınırının dışına taşıyor.', [label(o)]), __('Nesneyi depo alanının içine taşıyın veya Plan ayarlarından depo ölçülerini büyütün.'));
      if (S.height && o.height && o.height > S.height && o.type !== 'wall')
        add('warning', 'HEIGHT_EXCEEDS', [o.id], __('{0} yüksekliği ({1} m) depo iç yüksekliğini ({2} m) aşıyor.', [label(o), o.height, S.height]), __('Nesne yüksekliğini düşürün veya depo iç yüksekliğini güncelleyin.'));
    });

    // 3) Çakışmalar
    var idx = new SpatialIndex(good);
    var checked = {};
    good.forEach(function (a) {
      idx.query(idx.boxes[a.id], 0).forEach(function (b) {
        if (a.id === b.id) return;
        var pk = a.id < b.id ? a.id + '|' + b.id : b.id + '|' + a.id;
        if (checked[pk]) return; checked[pk] = true;
        var types = [a.type, b.type];
        function has(t) { return types.indexOf(t) >= 0; }
        function pick(t) { return a.type === t ? a : b; }        // verilen tipteki nesne
        function notT(t) { return a.type === t ? b : a; }        // verilen tipte OLMAYAN nesne
        var rule = null;
        if ((has('rack') || has('lift')) && (a.type === b.type || has('rack') && has('lift') || has('column') || has('wall') || has('obstacle'))) rule = 'OVERLAP';
        else if (has('obstacle') && (has('column') || has('obstacle'))) rule = 'OVERLAP';
        else if (has('rack') && has('aisle')) rule = 'RACK_IN_AISLE';
        else if (has('aisle') && (has('column') || has('obstacle') || has('wall') || has('lift'))) rule = 'BLOCKS_AISLE';
        else if (has('rack') && has('area')) rule = 'RACK_IN_AREA';
        if (!rule || !sameFloor(plan, a, b)) return;
        var d = G.overlapDepth(a, b);
        if (d <= TOL.overlap) return;
        var cm = Math.round(d * 100);
        if (rule === 'OVERLAP') add('error', rule, [a.id, b.id], __('{0} ile {1} çakışıyor (~{2} cm).', [label(a), label(b), cm]), __('Nesnelerden birini taşıyın veya boyutunu küçültün. Yapışma (snap) açıkken sürüklemek kenarları hizalar.'));
        else if (rule === 'RACK_IN_AISLE') add('error', rule, [a.id, b.id], __('{0}, {1} içine ~{2} cm taşıyor.', [label(pick('rack')), label(pick('aisle')), cm]), __('Rafı koridor kenarına kadar geri çekin ya da koridor genişliğini daraltın.'));
        else if (rule === 'BLOCKS_AISLE') add('warning', rule, [a.id, b.id], __('{0} içinde {1} var; geçiş daralıyor.', [label(pick('aisle')), label(notT('aisle'))]), __('Engeli koridor dışına alın veya bunun bilinçli bir daralma olduğunu not edin.'));
        else add('warning', rule, [a.id, b.id], __('{0}, {1} ile kesişiyor.', [label(pick('rack')), label(pick('area'))]), __('Rafı operasyon alanının dışına taşıyın veya alan sınırını güncelleyin.'));
      });
    });

    // 4) Koridor kodları
    var aisles = good.filter(function (o) { return o.type === 'aisle'; });
    var byCode = {};
    aisles.forEach(function (a) {
      var c = String(a.code || '').trim().toUpperCase();
      if (!c) { add('warning', 'AISLE_CODE_EMPTY', [a.id], __('Kodu olmayan koridor var.'), __('Koridoru seçip Özellikler sekmesinde bir kod girin (ör. A11).')); return; }
      (byCode[c] = byCode[c] || []).push(a.id);
      var fmt = WDL.addressFormat && WDL.addressFormat.normalize((plan.settings || {}).address);
      if (fmt && a.addressable !== false && !WDL.addressFormat.aisleFits(a.code, fmt.widths.aisle))
        add('warning', 'AISLE_CODE_WIDTH', [a.id], __('Koridor kodu "{0}" adres biçimindeki {1} haneye sığmıyor.', [a.code, fmt.widths.aisle]), __('Kodu kısaltın veya Plan ayarlarında koridor hane sayısını artırın.'));
    });
    Object.keys(byCode).forEach(function (c) {
      if (byCode[c].length > 1) add('error', 'AISLE_CODE_DUP', byCode[c], __('"{0}" koridor kodu {1} kez kullanılmış.', [c, byCode[c].length]), __('Koridorlardan birinin kodunu değiştirin; kodlar benzersiz olmalı.'));
    });

    // 5) Koridor ağı bağlantısı
    if (aisles.length > 1) {
      var parent = {};
      aisles.forEach(function (a) { parent[a.id] = a.id; });
      function find(x) { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; }
      var aIdx = new SpatialIndex(aisles);
      aisles.forEach(function (a) {
        aIdx.query(aIdx.boxes[a.id], TOL.connect).forEach(function (b) {
          if (a.id < b.id && sameFloor(plan, a, b) && G.overlapDepth(a, b) >= -TOL.connect) parent[find(a.id)] = find(b.id);
        });
      });
      // Rota ağı uç uca iki koridorun arasındaki küçük boşluğu yürür (network.gapWalkable); burada "ulaşılamaz" denmez
      if (aisles.some(function (a) { return find(a.id) !== find(aisles[0].id); })) aisles.forEach(function (a) {
        aIdx.query(aIdx.boxes[a.id], WDL.network.GAP).forEach(function (b) {
          if (a.id >= b.id || find(a.id) === find(b.id) || !sameFloor(plan, a, b)) return;
          var blocks = good.filter(function (o) { return (o.type === 'rack' || o.type === 'wall') && sameFloor(plan, o, a); });
          if (WDL.network.gapWalkable(a, b, blocks)) parent[find(a.id)] = find(b.id);
        });
      });
      var comps = {};
      aisles.forEach(function (a) { var r = find(a.id); (comps[r] = comps[r] || []).push(a); });
      var keys = Object.keys(comps);
      if (keys.length > 1) {
        var doors = good.filter(function (o) { return o.type === 'door'; });
        function score(k) {
          var touchesDoor = comps[k].some(function (a) { return doors.some(function (d) { return G.overlapDepth(a, d) >= -0.5; }); });
          return (touchesDoor ? 1e6 : 0) + comps[k].length;
        }
        // R21: her kat kendi içinde değerlendirilir; her katın en büyük bileşeni ana ağ sayılır
        var byFloor = {}; keys.forEach(function (k) { var f = WDL.model.floorOf(plan, comps[k][0]); (byFloor[f] = byFloor[f] || []).push(k); });
        var rest = [];
        Object.keys(byFloor).forEach(function (f) { var ks = byFloor[f].sort(function (x, y) { return score(y) - score(x); }); rest = rest.concat(ks.slice(1)); });
        rest.forEach(function (k) {
          var ids = comps[k].map(function (a) { return a.id; });
          add('warning', 'AISLE_DISCONNECTED', ids,
            __('Koridor ağından kopuk: {0}{1}. Bu koridorlara ana ağdan yürünerek ulaşılamaz.', [comps[k].map(function (a) { return a.code || '(kodsuz)'; }).slice(0, 6).join(', '), ids.length > 6 ? '…' : '']),
            __('Bu koridorları ana koridora değecek şekilde uzatın veya aralarına bir ara koridor ekleyin.'));
        });
      }
    }

    // 6) Raf erişim yüzleri
    good.forEach(function (r) {
      if (r.type !== 'rack') return;
      var faces = r.faces || {};
      var linked = 0;
      ['A', 'B'].forEach(function (side) {
        var aid = faces[side] && faces[side].aisleId;
        if (!aid) return;
        linked++;
        var a = plan.objects[aid];
        if (!a || a.type !== 'aisle') {
          add('error', 'RACK_FACE_LINK_BAD', [r.id], __('{0} {1} yüzü artık var olmayan bir koridora bağlı.', [label(r), side]), __('Özellikler sekmesinde {0} yüzü için geçerli bir koridor seçin veya "Otomatik bağla"yı kullanın.', [side]));
          return;
        }
        if (!validDims(a)) return;
        var f = G.faceInfo(r, side);
        var ok = [0.15, 0.5, 0.85].some(function (t) { return G.pointInObj(a, f.probe(t, TOL.faceProbe), 0.02); });
        if (!ok) add('error', 'RACK_FACE_NOT_ADJ', [r.id, a.id], __('{0} {1} yüzü, bağlı olduğu {2} koridoruna bakmıyor/bitişik değil.', [label(r), side, label(a)]), __('Rafı koridorun kenarına taşıyın, döndürün veya "Otomatik bağla" ile yüzü doğru koridora bağlayın.'));
      });
      if (!linked) add('warning', 'RACK_NO_ACCESS', [r.id], __('{0} hiçbir koridora bağlı değil; erişilemez.', [label(r)]), __('Rafı bir koridorun yanına yerleştirip "Otomatik bağla"yı kullanın veya yüz bağlantısını elle seçin.'));
    });

    // 7) Adres katmanı kuralları (Aşama 2)
    floorIssues(plan, add);
    if (WDL.addressing && !opts.skipAddressLayer) issues = issues.concat(WDL.addressing.validate(plan));

    var order = { error: 0, warning: 1, info: 2 };
    issues.sort(function (x, y) { return order[x.severity] - order[y.severity]; });
    return issues;
  }

  /** Raf yüzleri için bitişik koridoru bul (Otomatik bağla). */
  /** R21: iki nesne aynı katta mı (kat geçişi bağlı olduğu her kattadır) */
  function sameFloor(plan, a, b) {
    var M = WDL.model; if (!M || !M.floorOf) return true;
    if (a.type === 'lift') return M.onFloor(plan, a, M.floorOf(plan, b));
    if (b.type === 'lift') return M.onFloor(plan, b, M.floorOf(plan, a));
    return M.floorOf(plan, a) === M.floorOf(plan, b);
  }

  /** R21 kat denetimleri: tanımsız kat, asma kat sınırı dışı nesne, ana kata geçişi olmayan kat, kat geçişi 1 kata bağlı */
  function floorIssues(plan, add) {
    var M = WDL.model, fl = M.floorsOf(plan); if (fl.length < 2 && !Object.values(plan.objects).some(function (o) { return o.type === 'lift'; })) return;
    var ids = {}; fl.forEach(function (f) { ids[f.id] = f; });
    var lifts = Object.values(plan.objects).filter(function (o) { return o.type === 'lift' && o.status !== 'inactive'; });
    Object.values(plan.objects).forEach(function (o) {
      if (o.floorId && !ids[o.floorId]) add('error', 'FLOOR_UNKNOWN', [o.id], __('{0} tanımsız bir kata bağlı ({1}).', [label(o), o.floorId]), __('Nesneyi bir kata taşıyın veya katı geri ekleyin.'));
      var f = ids[M.floorOf(plan, o)];
      if (f && f.kind === 'mezzanine' && f.bounds && o.type !== 'lift') {
        var bb = G.aabb(o), b = f.bounds;
        if (bb.minX < b.x - 0.01 || bb.minY < b.y - 0.01 || bb.maxX > b.x + b.w + 0.01 || bb.maxY > b.y + b.h + 0.01) add('warning', 'MEZZ_OUTSIDE', [o.id], __('{0}, asma kat "{1}" sınırının dışında.', [label(o), f.name]), __('Nesneyi asma kat sınırı içine alın veya sınırı büyütün.'));
      }
    });
    lifts.forEach(function (L) { if ((L.floors || []).length < 2) add('warning', 'LIFT_ONE_FLOOR', [L.id], __('{0} en az iki kata bağlanmalı.', [label(L)]), __('Özelliklerden bağlı katları seçin.')); (L.floors || []).forEach(function (f) { if (!ids[f]) add('error', 'FLOOR_UNKNOWN', [L.id], __('{0} tanımsız bir kata bağlı.', [label(L)]), __('Bağlı katları düzeltin.')); }); });
    if (fl.length > 1) {
      var reach = {}; reach[fl[0].id] = 1; var changed = true;
      while (changed) { changed = false; lifts.forEach(function (L) { if (L.forPicking === false) return; var fs = L.floors || []; if (fs.some(function (f) { return reach[f]; })) fs.forEach(function (f) { if (!reach[f]) { reach[f] = 1; changed = true; } }); }); }
      fl.slice(1).forEach(function (f) {
        var has = Object.values(plan.objects).some(function (o) { return o.type === 'aisle' && M.floorOf(plan, o) === f.id; });
        if (has && !reach[f.id]) add('warning', 'FLOOR_UNREACHABLE', [], __('"{0}" katına toplayıcının geçebileceği bir kat geçişi (asansör, rampa, VRC) yok.', [f.name]), __('Kat geçişi ekleyin veya bu katı ayrı bölge olarak toplayın (toplama tipinde kat ve başlangıç noktası).'));
      });
    }
  }

  function findAdjacentAisle(plan, rack, side) {
    var f = G.faceInfo(rack, side);
    var best = null, bestHits = 0, rf = WDL.model ? WDL.model.floorOf(plan, rack) : null;
    Object.values(plan.objects).forEach(function (a) {
      if (a.type !== 'aisle' || !validDims(a) || (rf && WDL.model.floorOf(plan, a) !== rf)) return;
      var hits = [0.15, 0.5, 0.85].filter(function (t) { return G.pointInObj(a, f.probe(t, TOL.faceProbe), 0.02); }).length;
      if (hits > bestHits) { best = a; bestHits = hits; }
    });
    return best;
  }

  function counts(issues) {
    var c = { error: 0, warning: 0, info: 0 };
    issues.forEach(function (i) { c[i.severity]++; });
    return c;
  }

  WDL.validation = { TOL: TOL, sameFloor: sameFloor, validatePlan: validatePlan, findAdjacentAisle: findAdjacentAisle, counts: counts, SpatialIndex: SpatialIndex };
})(globalThis.WDL = globalThis.WDL || {});
