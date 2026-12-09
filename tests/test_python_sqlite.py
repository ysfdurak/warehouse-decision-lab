"""WDL Python + SQLite testleri (yalnız standart kütüphane).
Çalıştırma: python3 -m unittest tests/test_python_sqlite.py
- Dönüştürücü: örnek plan + stok + sipariş → SQLite
- Ortak sözleşme (tests/fixtures/contract.json): JS testleriyle aynı beklentiler
- JSON şemaları (schemas/*.schema.json): JS'deki tests/schema-lite.js ile aynı kurallar
"""
import json, os, re, sqlite3, sys, tempfile, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools", "python"))
import wdl_to_sqlite as W  # noqa: E402

S = os.path.join(ROOT, "samples")


def load(*p):
    with open(os.path.join(ROOT, *p), encoding="utf-8") as f:
        return json.load(f)


def _type_ok(v, t):
    for x in (t if isinstance(t, list) else [t]):
        if x == "null" and v is None: return True
        if x == "integer" and isinstance(v, int) and not isinstance(v, bool): return True
        if x == "number" and isinstance(v, (int, float)) and not isinstance(v, bool): return True
        if x == "string" and isinstance(v, str): return True
        if x == "boolean" and isinstance(v, bool): return True
        if x == "array" and isinstance(v, list): return True
        if x == "object" and isinstance(v, dict): return True
    return False


def schema_errors(schema, value, root=None, path="$", errs=None):
    """tests/schema-lite.js ile aynı alt küme."""
    root = root or schema
    errs = [] if errs is None else errs
    if len(errs) > 20: return errs
    if "$ref" in schema:
        node = root
        for k in schema["$ref"].replace("#/", "").split("/"): node = node[k]
        return schema_errors(node, value, root, path, errs)
    if "type" in schema and not _type_ok(value, schema["type"]):
        errs.append("%s: tip %s bekleniyordu" % (path, schema["type"])); return errs
    if "enum" in schema and value not in schema["enum"]: errs.append(path + ": izinli değil")
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if "minimum" in schema and value < schema["minimum"]: errs.append(path + ": < minimum")
        if "exclusiveMinimum" in schema and value <= schema["exclusiveMinimum"]: errs.append(path + ": <= exclusiveMinimum")
    if isinstance(value, str):
        if schema.get("minLength") and len(value) < schema["minLength"]: errs.append(path + ": kısa")
        if "pattern" in schema and not re.search(schema["pattern"], value): errs.append(path + ": desen")
    if isinstance(value, dict):
        for k in schema.get("required", []):
            if k not in value: errs.append('%s: "%s" eksik' % (path, k))
        props = schema.get("properties", {})
        for k, sub in props.items():
            if k in value: schema_errors(sub, value[k], root, path + "." + k, errs)
        ap = schema.get("additionalProperties")
        if isinstance(ap, dict):
            for k, v in value.items():
                if k not in props: schema_errors(ap, v, root, path + "." + k, errs)
    if isinstance(value, list) and "items" in schema:
        for i, x in enumerate(value): schema_errors(schema["items"], x, root, "%s[%d]" % (path, i), errs)
    return errs


class TestSqlite(unittest.TestCase):
    def test_conversion(self):
        out = os.path.join(tempfile.mkdtemp(), "t.sqlite")
        counts = W.main([os.path.join(S, "ornek-depo-adresli.json"), "--stock", os.path.join(S, "ornek-stok.json"), "--orders", os.path.join(S, "ornek-siparisler.csv"), "--out", out])
        self.assertEqual(counts["objects"], 53)
        self.assertEqual(counts["addresses"], 3210)
        self.assertGreater(counts["carriers"], 1000)
        db = sqlite3.connect(out)
        orphan = db.execute("SELECT COUNT(*) FROM carriers c LEFT JOIN addresses a ON a.id = c.address_id WHERE a.id IS NULL").fetchone()[0]
        self.assertEqual(orphan, 0)
        lv = [r[0] for r in db.execute("SELECT DISTINCT level FROM addresses WHERE aisle_code LIKE 'B%' ORDER BY level")]
        self.assertEqual(lv, [11, 12, 13])
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO addresses (id, plan_id, code) SELECT 'x', plan_id, code FROM addresses LIMIT 1")

    def test_contract(self):
        """JS'nin ürettiği sözleşme planı Python'da aynı sayı ve kodlarla okunur."""
        ct = load("tests", "fixtures", "contract.json")
        tmp = tempfile.mkdtemp()
        bundle_path = os.path.join(tmp, "c.json")
        with open(bundle_path, "w", encoding="utf-8") as f: json.dump(ct["bundle"], f)
        out = os.path.join(tmp, "c.sqlite")
        counts = W.main([bundle_path, "--out", out])
        self.assertEqual(counts["objects"], ct["expected"]["objects"])
        self.assertEqual(counts["addresses"], ct["expected"]["addresses"])
        db = sqlite3.connect(out)
        codes = sorted(r[0] for r in db.execute("SELECT code FROM addresses"))
        self.assertEqual(codes, ct["expected"]["codes"])
        lv = [r[0] for r in db.execute("SELECT DISTINCT level FROM addresses WHERE aisle_code LIKE 'M%' ORDER BY level")]
        self.assertEqual(lv, ct["expected"]["minirackLevels"])

    def test_schemas(self):
        self.assertEqual(schema_errors(load("schemas", "plan-bundle.schema.json"), load("samples", "ornek-depo-adresli.json")), [])
        self.assertEqual(schema_errors(load("schemas", "stock-bundle.schema.json"), load("samples", "ornek-stok.json")), [])
        self.assertEqual(schema_errors(load("schemas", "plan-bundle.schema.json"), load("tests", "fixtures", "contract.json")["bundle"]), [])
        broken = load("tests", "fixtures", "contract.json")["bundle"]
        broken["plan"]["objects"]["rack_1"]["type"] = "uzay"
        del broken["plan"]["site"]
        self.assertGreaterEqual(len(schema_errors(load("schemas", "plan-bundle.schema.json"), broken)), 2)


if __name__ == "__main__":
    unittest.main()
