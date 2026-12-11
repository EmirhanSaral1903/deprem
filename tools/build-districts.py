"""raw/ilceler.json (koordinat) + raw/il-ilce.json (nufus) -> js/districts.js

Kullanim: python -I tools/build-districts.py raw/ilceler.json raw/il-ilce.json js/districts.js
"""
import json, re, sys

coords_path, pop_path, out_path = sys.argv[1:4]

def norm(s):
    s = re.sub(r"\(.*?\)", "", s).strip()
    s = s.replace("i", "İ").replace("ı", "I").upper()
    for a, b in {"İ": "I", "Ş": "S", "Ğ": "G", "Ü": "U", "Ö": "O", "Ç": "C", "Â": "A", "Î": "I", "Û": "U"}.items():
        s = s.replace(a, b)
    return re.sub(r"[^A-Z]", "", s)

def tr_title(s):
    s = re.sub(r"\(.*?\)", "", s).strip()
    words = []
    for w in s.split():
        low = w[1:].replace("I", "ı").replace("İ", "i").lower()
        words.append(w[0] + low)
    return " ".join(words)

def to_int(s):
    return int(str(s).replace(".", "").strip())

coords = json.load(open(coords_path, encoding="utf-8"))
pops = json.load(open(pop_path, encoding="utf-8"))["data"]

by_key = {}
for c in coords:
    by_key[(int(c["il_plaka"]), norm(c["ilce_adi"]))] = c

import math
# Eski kaynakta farkli yazilan ilceler
ALIAS = {"EYUPSULTAN": "EYUP", "ARAPGIR": "ARAPKIR", "CAGLAYANCERIT": "CAGLIYANCERIT"}
ALIAS_BY_PLATE = {(67, "EREGLI"): "KARADENIZEREGLI"}
# Sehir merkezinden bolunerek kurulan ilceler: il merkezi cevresine yerlestirilir
CENTRAL_SPLIT = {"EFELER", "ALTIEYLUL", "KARESI", "MERKEZEFENDI", "PAMUKKALE", "DEFNE", "SEHZADELER",
                 "YUNUSEMRE", "DULKADIROGLU", "ONIKISUBAT", "ARTUKLU", "MENTESE", "ALTINORDU", "ORTAHISAR",
                 "EYYUBIYE", "HALILIYE", "KARAKOPRU", "IPEKYOLU", "TUSBA", "SULEYMANPASA"}
# Kaynakta olmayan yeni ilceler (yaklasik koordinat)
MANUAL = {"ARSUZ": (36.41, 35.88), "PAYAS": (36.76, 36.21), "KAHRAMANKAZAN": (40.21, 32.68),
          "ERGENE": (41.20, 27.62), "KAPAKLI": (41.33, 27.98), "SULTANHANI": (38.25, 33.55),
          "DERECIK": (37.07, 44.29), "TILLO": (37.95, 42.01), "MAYIS": (41.49, 36.07),
          "SEYDIKEMER": (36.64, 29.35), "KEMALPASA": (41.48, 41.52), "SINANPASA": (38.74, 30.24),
          "KILIMLI": (41.49, 31.84), "KOZLU": (41.43, 31.74)}

out, missing = [], []
split_count = {}
for il in pops:
    plate = int(il["plaka_kodu"])
    for d in il["ilceler"]:
        key = (plate, norm(d["ilce_adi"]))
        name = norm(d["ilce_adi"])
        c = by_key.get(key) or by_key.get((plate, ALIAS.get(name, ""))) or by_key.get((plate, ALIAS_BY_PLATE.get(key, "")))
        center = by_key.get((plate, {3: "AFYON", 31: "ANTAKYA"}.get(plate, norm(il["il_adi"]))))
        if not c and name == "MERKEZ":
            c = center
        if not c and name in CENTRAL_SPLIT and center:
            i = split_count.get(plate, 0)
            split_count[plate] = i + 1
            ang = 2.4 * i
            c = {"lat": center["lat"] + 0.035 * math.sin(ang), "lon": center["lon"] + 0.045 * math.cos(ang)}
        if not c and name in MANUAL:
            c = {"lat": MANUAL[name][0], "lon": MANUAL[name][1]}
        if not c:
            missing.append(f'{il["il_adi"]}/{d["ilce_adi"]}')
            continue
        out.append([il["il_adi"], tr_title(d["ilce_adi"]), round(c["lat"], 4), round(c["lon"], 4), to_int(d["nufus"])])

print(f"eslesen: {len(out)}, eslesmeyen: {len(missing)}", file=sys.stderr)
for m in missing:
    print("  eksik:", m, file=sys.stderr)

with open(out_path, "w", encoding="utf-8") as f:
    f.write("// Uretildi: tools/build-districts.py. [il, ilce, enlem, boylam, nufus]\n")
    f.write("// Kaynak: gist.github.com/mebaysan (koordinat), github.com/snrylmz/il-ilce-json (nufus)\n")
    f.write("(function (root) {\n  const DISTRICTS = ")
    f.write(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    f.write(";\n  const REGIONS = ")
    f.write(json.dumps({il["il_adi"]: il["bolge"] for il in pops}, ensure_ascii=False, separators=(",", ":")))
    f.write(";\n  const api = { DISTRICTS, REGIONS };\n  if (typeof module !== \"undefined\" && module.exports) module.exports = api;\n  else root.DepremDistricts = api;\n})(typeof window !== \"undefined\" ? window : globalThis);\n")
