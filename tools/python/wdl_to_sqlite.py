#!/usr/bin/env python3
"""
WDL → SQLite dönüştürücü (Aşama 5 hazırlığı: Python + SQLite geçişi)

WDL'nin JSON yedeklerini (plan: wdl-plan-bundle, stok: wdl-stock-bundle) ilişkisel bir SQLite
veritabanına yazar. Yalnızca Python standart kütüphanesi kullanılır; internet gerekmez.

Kullanım:
    python3 tools/python/wdl_to_sqlite.py plan.json [--stock stok.json] [--orders siparis.csv] [--out wdl.sqlite]

Tablolar (docs/01-mimari-ve-veri-modeli.md §1.8):
    plans, objects, rack_faces, groups, addresses, capacity_rules,
    stock_sets, carriers, carrier_lines, order_lines
Tipe özel alanlar `props_json` sütununda saklanır; böylece şema değişse de veri kaybolmaz.
"""
import argparse
import csv
import json
import sqlite3
import sys

SCHEMA = """
CREATE TABLE plans (id TEXT PRIMARY KEY, lineage_id TEXT, name TEXT, kind TEXT, status TEXT, version INTEGER,
  parent_plan_id TEXT, site_width REAL, site_depth REAL, site_height REAL, settings_json TEXT, schema_version INTEGER,
  created_at TEXT, updated_at TEXT, approved_at TEXT);
CREATE TABLE objects (id TEXT PRIMARY KEY, plan_id TEXT REFERENCES plans(id), type TEXT, name TEXT, code TEXT,
  x REAL, y REAL, length REAL, width REAL, height REAL, rotation REAL, group_id TEXT, status TEXT, props_json TEXT);
CREATE TABLE rack_faces (rack_id TEXT REFERENCES objects(id), face TEXT, aisle_id TEXT, PRIMARY KEY (rack_id, face));
CREATE TABLE groups (id TEXT PRIMARY KEY, plan_id TEXT, kind TEXT, name TEXT, params_json TEXT);
CREATE TABLE addresses (id TEXT PRIMARY KEY, plan_id TEXT, code TEXT, site_code TEXT, aisle_code TEXT, position INTEGER,
  level INTEGER, rack_id TEXT, face TEXT, bay INTEGER, pos INTEGER, slot INTEGER, level_index INTEGER, aisle_id TEXT,
  status TEXT, source TEXT, capacity_json TEXT,
  sub_level INTEGER, insert_slots INTEGER, insert_type TEXT);  -- minirack eki (palet pozisyonu içinde); boş = normal adres
CREATE UNIQUE INDEX ux_addresses_plan_code ON addresses(plan_id, code);
CREATE TABLE capacity_rules (plan_id TEXT, scope TEXT, scope_key TEXT, carriers INTEGER, max_weight_kg REAL, max_height_m REAL);
CREATE TABLE stock_sets (id TEXT PRIMARY KEY, lineage_id TEXT, name TEXT, multi_sku INTEGER, created_at TEXT, updated_at TEXT);
CREATE TABLE carriers (id TEXT, stock_set_id TEXT, type TEXT, address_id TEXT, address_code TEXT, weight_kg REAL, height_m REAL,
  PRIMARY KEY (stock_set_id, id));
CREATE TABLE carrier_lines (stock_set_id TEXT, carrier_id TEXT, sku TEXT, qty REAL);
CREATE TABLE order_lines (order_id TEXT, sku TEXT, qty REAL);
"""


def load_plan(path):
    with open(path, encoding="utf-8") as f:
        b = json.load(f)
    if b.get("format") != "wdl-plan-bundle":
        sys.exit("Hata: %s bir WDL plan yedeği değil" % path)
    return b["plan"]


def write_plan(db, p):
    s = p["site"]
    db.execute("INSERT INTO plans VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", (
        p["id"], p.get("lineageId") or p["id"], p.get("name"), p.get("kind"), p.get("status"), p.get("version"),
        p.get("parentPlanId"), s["width"], s["depth"], s.get("height"), json.dumps(p.get("settings", {}), ensure_ascii=False),
        p.get("schemaVersion"), p.get("createdAt"), p.get("updatedAt"), p.get("approvedAt")))
    common = {"id", "type", "name", "code", "x", "y", "length", "width", "height", "rotation", "groupId", "status", "faces"}
    for o in p["objects"].values():
        props = {k: v for k, v in o.items() if k not in common}
        db.execute("INSERT INTO objects VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)", (
            o["id"], p["id"], o["type"], o.get("name"), o.get("code"), o["x"], o["y"], o["length"], o["width"],
            o.get("height"), o.get("rotation", 0), o.get("groupId"), o.get("status"), json.dumps(props, ensure_ascii=False)))
        for face, v in (o.get("faces") or {}).items():
            db.execute("INSERT INTO rack_faces VALUES (?,?,?)", (o["id"], face, v.get("aisleId")))
    for g in (p.get("groups") or {}).values():
        db.execute("INSERT INTO groups VALUES (?,?,?,?,?)", (g["id"], p["id"], g.get("kind"), g.get("name"), json.dumps(g.get("params"), ensure_ascii=False)))
    for a in (p.get("addresses") or {}).values():
        db.execute("INSERT INTO addresses VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", (
            a["id"], p["id"], a["code"], a.get("siteCode"), a.get("aisleCode"), a.get("position"), a.get("level"), a.get("rackId"),
            a.get("face"), a.get("bay"), a.get("pos"), a.get("slot"), a.get("levelIndex"), a.get("aisleId"), a.get("status"),
            a.get("source"), json.dumps(a["capacity"]) if a.get("capacity") else None,
            a.get("sub"), a.get("insSlots"), a.get("insertType")))
    cap = p.get("capacity") or {}

    def rule(scope, key, c):
        db.execute("INSERT INTO capacity_rules VALUES (?,?,?,?,?,?)", (p["id"], scope, key, c.get("carriers"), c.get("maxWeightKg"), c.get("maxHeightM")))
    if cap.get("default"):
        rule("depo", "", cap["default"])
    for k, c in (cap.get("rackTypes") or {}).items():
        rule("raf_tipi", k, c)
    for k, c in (cap.get("levels") or {}).items():
        rule("raf_kati", k, c)


def write_stock(db, path):
    with open(path, encoding="utf-8") as f:
        b = json.load(f)
    s = b.get("set") if b.get("format") == "wdl-stock-bundle" else b
    if not s or s.get("format") != "wdl-stock-set":
        sys.exit("Hata: %s bir WDL stok yedeği değil" % path)
    db.execute("INSERT INTO stock_sets VALUES (?,?,?,?,?,?)", (s["id"], s.get("lineageId"), s.get("name"), 1 if s.get("settings", {}).get("multiSkuPerCarrier") else 0, s.get("createdAt"), s.get("updatedAt")))
    for c in s["carriers"].values():
        db.execute("INSERT INTO carriers VALUES (?,?,?,?,?,?,?)", (c["id"], s["id"], c.get("type"), c.get("addressId"), c.get("addressCode"), c.get("weightKg"), c.get("heightM")))
        for line in c.get("lines") or []:
            db.execute("INSERT INTO carrier_lines VALUES (?,?,?,?)", (s["id"], c["id"], line["sku"], line["qty"]))


def write_orders(db, path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f, delimiter=";"):
            db.execute("INSERT INTO order_lines VALUES (?,?,?)", (row["siparis_no"], row["sku"], float(row.get("miktar") or 1)))


def main(argv=None):
    ap = argparse.ArgumentParser(description="WDL JSON yedeğini SQLite'a dönüştürür")
    ap.add_argument("plan")
    ap.add_argument("--stock")
    ap.add_argument("--orders")
    ap.add_argument("--out", default="wdl.sqlite")
    a = ap.parse_args(argv)
    db = sqlite3.connect(a.out)
    db.executescript("".join("DROP TABLE IF EXISTS %s;" % t for t in ["plans", "objects", "rack_faces", "groups", "addresses", "capacity_rules", "stock_sets", "carriers", "carrier_lines", "order_lines"]))
    db.executescript(SCHEMA)
    write_plan(db, load_plan(a.plan))
    if a.stock:
        write_stock(db, a.stock)
    if a.orders:
        write_orders(db, a.orders)
    db.commit()
    counts = {t: db.execute("SELECT COUNT(*) FROM %s" % t).fetchone()[0] for t in ["objects", "addresses", "carriers", "carrier_lines", "order_lines"]}
    print("Yazıldı: %s  %s" % (a.out, ", ".join("%s=%d" % kv for kv in counts.items())))
    # Örnek sorgu: koridor kodu bazında adres ve dolu adres sayısı
    if a.stock:
        print("\nKoridor | adres | dolu")
        for r in db.execute("""SELECT ad.aisle_code, COUNT(*), SUM(CASE WHEN c.id IS NULL THEN 0 ELSE 1 END)
                               FROM addresses ad LEFT JOIN carriers c ON c.address_id = ad.id GROUP BY ad.aisle_code ORDER BY ad.aisle_code LIMIT 20"""):
            print("%-7s | %5d | %4d" % r)
    db.close()
    return counts


if __name__ == "__main__":
    main()
