"""Mahalle/koy noktalarini uretir.

Girdi:
  js/districts.js            ilce merkez koordinatlari (build-districts.py ciktisi)
  raw/il-ilce.json           il adi -> plaka
  raw/tapi-districts.json    TurkiyeAPI ilceleri (id, ad, plaka, yuzolcumu)
  raw/tapi-neighborhoods.json, raw/tapi-villages.json   mahalle / koy nufuslari (2025)
  raw/osm-places.csv         OpenStreetMap yerlesim noktalari (Overpass)
Cikti:
  js/neighborhoods.js

Kullanim: python -I tools/build-neighborhoods.py
"""
import csv, json, math, re, sys
from collections import defaultdict

ROOT = __file__.replace("\\", "/").rsplit("/tools/", 1)[0]
P = lambda p: f"{ROOT}/{p}"

def norm(s):
    s = re.sub(r"\(.*?\)", " ", s or "")
    s = s.replace("i", "İ").replace("ı", "I").upper()
    for a, b in {"İ": "I", "Ş": "S", "Ğ": "G", "Ü": "U", "Ö": "O", "Ç": "C", "Â": "A", "Î": "I", "Û": "U"}.items():
        s = s.replace(a, b)
    s = re.sub(r"\b(MAHALLESI|MAHALLE|MAH|MH|KOYU|KOY|BELDESI)\b\.?", " ", s)
    return re.sub(r"[^A-Z0-9]", "", s)

def km(lat1, lon1, lat2, lon2):
    x = (lon2 - lon1) * 111.195 * math.cos(math.radians((lat1 + lat2) / 2))
    return math.hypot(x, (lat2 - lat1) * 111.195)

# --- ilce merkezleri
src = open(P("js/districts.js"), encoding="utf-8").read()
DISTRICTS = json.loads(re.search(r"const DISTRICTS = (\[.*?\]);", src, re.S).group(1))
REGIONS = json.loads(re.search(r"const REGIONS = (\{.*?\});", src, re.S).group(1))
plate_of = {il["il_adi"]: int(il["plaka_kodu"]) for il in json.load(open(P("raw/il-ilce.json"), encoding="utf-8"))["data"]}
prov_of_plate = {v: k for k, v in plate_of.items()}
center = {(plate_of[d[0]], norm(d[1])): d for d in DISTRICTS}

# --- TurkiyeAPI ilceleri -> bizim ilce
tdist = {}
missing_d = []
for d in json.load(open(P("raw/tapi-districts.json"), encoding="utf-8")):
    key = (d["provinceId"], norm(d["name"]))
    c = center.get(key)
    if not c:
        missing_d.append(f'{d["provinceId"]}/{d["name"]}')
        continue
    area = (d.get("area") or {}).get("value") or 300
    tdist[d["id"]] = {"prov": c[0], "name": c[1], "lat": c[2], "lon": c[3], "radius": math.sqrt(area / math.pi) * 1.3 + 8}
print("ilce eslesmesi:", len(tdist), "eksik:", missing_d, file=sys.stderr)

# --- OSM noktalari, ada gore
osm = defaultdict(list)
with open(P("raw/osm-places.csv"), encoding="utf-8") as f:
    for row in csv.DictReader(f, delimiter="|"):
        for nm in {row["name"], row.get("name:tr") or ""}:
            if nm:
                osm[norm(nm)].append((float(row["@lat"]), float(row["@lon"])))

# --- mahalle / koy eslestirme (iki asama: once ilce merkezlerini dogrula)
units = []
for kind, path in (("m", "raw/tapi-neighborhoods.json"), ("k", "raw/tapi-villages.json")):
    for n in json.load(open(P(path), encoding="utf-8")):
        units.append((kind, n))

def nearest(d, name, radius):
    best, bd = None, 1e9
    for (la, lo) in osm.get(norm(name), ()):
        dist = km(d["lat"], d["lon"], la, lo)
        if dist < bd:
            best, bd = (la, lo), dist
    return best if best is not None and bd <= radius else None

def median(v):
    v = sorted(v)
    return v[len(v) // 2]

# Asama 1: genis yaricapla eslestir, ilce merkezini mahallelerin medyanina gore duzelt
hits = defaultdict(list)
for kind, n in units:
    d = tdist.get(n["districtId"])
    if d:
        b = nearest(d, n["name"], d["radius"] * 3)
        if b:
            hits[n["districtId"]].append(b)
moved = []
for did, pts in hits.items():
    d = tdist[did]
    if len(pts) < 3:
        continue
    mlat, mlon = median([p[0] for p in pts]), median([p[1] for p in pts])
    off = km(d["lat"], d["lon"], mlat, mlon)
    if off > max(6, 0.5 * d["radius"]):
        moved.append(f'{d["prov"]}/{d["name"]} {off:.0f} km')
        d["lat"], d["lon"] = mlat, mlon
print("merkezi duzeltilen ilce:", len(moved), file=sys.stderr)
for m in moved:
    print("   ", m, file=sys.stderr)

# Asama 2: duzeltilmis merkezlerle normal eslestirme
out, stats = [], defaultdict(int)
district_index = {(d[0], d[1]): i for i, d in enumerate(DISTRICTS)}
for kind, n in units:
    d = tdist.get(n["districtId"])
    if not d:
        stats["ilcesiz"] += 1
        continue
    b = nearest(d, n["name"], d["radius"])
    lat, lon = b if b else (d["lat"], d["lon"])
    tag = "_eslesti" if b else "_eslesmedi"
    stats[kind + tag] += 1
    stats[kind + "_nufus" + tag] += n["population"] or 0
    out.append([district_index[(d["prov"], d["name"])], n["name"], round(lat, 4), round(lon, 4), n["population"] or 0,
                1 if kind == "k" else 0, 1 if b else 0])

# Duzeltilmis ilce merkezleri (DISTRICTS ile ayni sira)
fixed = {(d["prov"], d["name"]): (round(d["lat"], 4), round(d["lon"], 4)) for d in tdist.values()}
centers = [list(fixed.get((d[0], d[1]), (d[2], d[3]))) for d in DISTRICTS]

for k in sorted(stats):
    print(f"  {k}: {stats[k]:,}", file=sys.stderr)

with open(P("js/neighborhoods.js"), "w", encoding="utf-8") as f:
    f.write("// Uretildi: tools/build-neighborhoods.py\n")
    f.write("// [ilce_indeksi, ad, enlem, boylam, nufus, koy_mu, konum_eslesti_mi]\n")
    f.write("// Nufus: TurkiyeAPI 2025 veri seti (ADNKS). Konum: (c) OpenStreetMap katkicilari (ODbL).\n")
    f.write("(function (root) {\n  const NEIGHBORHOODS = ")
    f.write(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    f.write(";\n  const CENTERS = ")
    f.write(json.dumps(centers, separators=(",", ":")))
    f.write(";\n  const api = { NEIGHBORHOODS, CENTERS };\n  if (typeof module !== \"undefined\" && module.exports) module.exports = api;\n")
    f.write("  else root.DepremNeighborhoods = api;\n})(typeof window !== \"undefined\" ? window : globalThis);\n")
