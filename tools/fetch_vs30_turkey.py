"""USGS kuresel Vs30 haritasindan yalnizca Turkiye kesitini HTTP parcali okuma ile ceker.

Kullanim: .venv/Scripts/python -I tools/fetch_vs30_turkey.py raw/vs30_turkey.npz
"""
import sys, time
import fsspec, h5py, numpy as np

URL = "https://apps.usgs.gov/shakemap_geodata/vs30/global_vs30.grd"
LAT0, LAT1, LON0, LON1 = 35.5, 42.5, 25.5, 45.0
out = sys.argv[1]

t0 = time.time()
with fsspec.open(URL, "rb", block_size=2**16, cache_type="readahead") as f, h5py.File(f, "r") as h:
    lat = h["lat"][:]
    lon = h["lon"][:]
    r0, r1 = np.searchsorted(lat, LAT0), np.searchsorted(lat, LAT1) + 1
    c0, c1 = np.searchsorted(lon, LON0), np.searchsorted(lon, LON1) + 1
    z = h["z"][r0:r1, c0:c1]
np.savez_compressed(out, lat=lat[r0:r1], lon=lon[c0:c1], vs30=z.astype(np.float32))
print(f"kesit {z.shape}, Vs30 {np.nanmin(z):.0f}-{np.nanmax(z):.0f} m/s, sure {time.time() - t0:.0f} s")
