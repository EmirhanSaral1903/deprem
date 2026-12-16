"""js/neighborhoods.js icindeki her mahalle/koye USGS Vs30 degeri ekler (8. alan, m/s).

Once tools/fetch_vs30_turkey.py ile raw/vs30_turkey.npz uretilmelidir.
Kullanim: .venv/Scripts/python -I tools/add-vs30.py
"""
import json, re, sys
import numpy as np

ROOT = __file__.replace("\\", "/").rsplit("/tools/", 1)[0]
path = f"{ROOT}/js/neighborhoods.js"
src = open(path, encoding="utf-8").read()
m = re.search(r"const NEIGHBORHOODS = (\[.*?\]);\n", src, re.S)
rows = json.loads(m.group(1))

d = np.load(f"{ROOT}/raw/vs30_turkey.npz")
lat, lon, z = d["lat"], d["lon"], d["vs30"]
WATER = 600.0  # USGS haritasinda deniz/gol hucreleri
step = lat[1] - lat[0]

def sample(la, lo):
    i = int(round((la - lat[0]) / step)); j = int(round((lo - lon[0]) / step))
    i = min(max(i, 0), len(lat) - 1); j = min(max(j, 0), len(lon) - 1)
    if z[i, j] != WATER:
        return float(np.median(z[max(i - 1, 0):i + 2, max(j - 1, 0):j + 2]))
    # Deniz hucresine dustu: 6 hucre (~1,5 km) icindeki en yakin kara hucresi
    for r in range(1, 7):
        win = z[max(i - r, 0):i + r + 1, max(j - r, 0):j + r + 1]
        land = win[win != WATER]
        if land.size:
            return float(np.median(land))
    return WATER

water_fixed = 0
for r in rows:
    v = sample(r[2], r[3])
    if len(r) > 7:
        r[7] = int(round(v))
    else:
        r.append(int(round(v)))

vals = np.array([r[7] for r in rows]); pops = np.array([r[4] for r in rows], dtype=float)
for lo, hi, name in [(0, 180, "E (<180)"), (180, 360, "D (180-360)"), (360, 760, "C (360-760)"), (760, 9999, "B (>760)")]:
    sel = (vals >= lo) & (vals < hi)
    print(f"  {name}: {sel.sum():,} birim, nufusun %{100 * pops[sel].sum() / pops.sum():.1f}'i", file=sys.stderr)

src = src[:m.start(1)] + json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + src[m.end(1):]
src = src.replace("// [ilce_indeksi, ad, enlem, boylam, nufus, koy_mu, konum_eslesti_mi]",
                  "// [ilce_indeksi, ad, enlem, boylam, nufus, koy_mu, konum_eslesti_mi, vs30_m_s]")
if "USGS" not in src.split("(function")[0]:
    src = src.replace("// Nufus: TurkiyeAPI", "// Vs30: USGS Global Vs30 (Heath vd. 2020).\n// Nufus: TurkiyeAPI")
open(path, "w", encoding="utf-8").write(src)
print("yazildi:", len(rows), "birim", file=sys.stderr)
