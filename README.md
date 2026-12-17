# Deprem Senaryo Analizi

**Canlı demo:** https://emirhansaral1903.github.io/deprem/

Türkiye için mahalle düzeyinde deprem senaryo ve hasar/kayıp tahmini yapan, tarayıcıda çalışan bir uygulama.

Büyüklük, derinlik, fay doğrultusu, kırılma yönü ve uzunluğu, sarsıntı süresi, saat, zemin ve bina stoku
ayarlanır; uygulama 50.462 mahalle ve köy için sarsıntı şiddetini, can kaybını, yaralı ve enkaz altında
kalan kişi sayısını, yıkılan/ağır hasarlı bina sayısını, barınma ihtiyacını ve ekonomik kaybı hesaplar.
Sonuçlar olasılık aralığıyla verilir ve ilçe / il düzeyinde toplanır.

> Eğitim ve farkındalık amaçlıdır. Depremin ne zaman ve nerede olacağını tahmin etmez; sonuçlar mertebe fikri verir.

## Çalıştırma

Proje klasöründe:

```bash
python -m http.server 8765
```

Ardından tarayıcıda `http://localhost:8765` adresini açın. Harita altlığı internet bağlantısı gerektirir.

## Yöntem

1. **Fay kırılması:** Wells & Coppersmith (1994) kırılma uzunluğu; episantrın fay üzerindeki konumu ayarlanabilir.
2. **Sarsıntı şiddeti:** Atkinson & Wald (2007) şiddet tahmin denklemi (MMI), faya en yakın mesafe ile.
3. **Zemin:** Her mahalle/köy için USGS küresel Vs30 haritasından zemin sertliği okunur; yumuşak zemin şiddeti artırır.
   Havza etkisi belgelenmiş ilçelerde Vs30 üst sınırla düzeltilir.
4. **Bina hasarı:** EMS-98 tanımlarından türetilmiş üç yapı sınıfı için kırılganlık eğrileri; uzun sarsıntı hasarı artırır.
5. **Kayıplar:** Göçme / ağır hasar olasılığı × bina içindeki nüfus (saate göre) × ölümcüllük.
6. **Belirsizlik:** Olaylar arası ve bölge içi şiddet değişkenliği ile kayıp modeli hatası birleştirilir (%10–%90 aralığı).

Model geçmiş depremlerle (2023 Pazarcık, 1999 Gölcük, 2011 Van, 2020 İzmir, 2020 Elazığ) kalibre edilmiştir;
karşılaştırma uygulamanın "Yöntem ve doğrulama" sekmesinde görülebilir veya `node tools/calibrate.js` ile çalıştırılabilir.

## Dosyalar

| Dosya | İçerik |
|---|---|
| `index.html`, `css/style.css`, `js/app.js` | Arayüz |
| `js/model.js` | Hesap modeli |
| `js/points-layer.js` | Harita nokta katmanı (Leaflet) |
| `js/data.js` | Hazır senaryolar, yumuşak zeminli ilçeler |
| `js/districts.js`, `js/neighborhoods.js` | İlçe ve mahalle/köy verisi (üretilmiş) |
| `tools/build-districts.py`, `tools/build-neighborhoods.py` | Ham veriden veri dosyalarını üretir |
| `tools/fetch_vs30_turkey.py`, `tools/add-vs30.py` | USGS Vs30 Türkiye kesitini çeker, mahallelere ekler |
| `tools/calibrate.js` | Geçmiş depremlerle karşılaştırma |

Veri dosyalarını yeniden üretmek için ham veriler `raw/` klasörüne indirilmelidir (depoya dahil değildir):

- `raw/ilceler.json` — [mebaysan gist](https://gist.github.com/mebaysan/b9f3cc1ad9c1f4294a0a7c7a7be9ec62) (ilçe koordinatları)
- `raw/il-ilce.json` — [snrylmz/il-ilce-json](https://github.com/snrylmz/il-ilce-json) (`js/il-ilce.json`)
- `raw/tapi-neighborhoods.json`, `raw/tapi-villages.json`, `raw/tapi-districts.json` — [TurkiyeAPI](https://api.turkiyeapi.dev) `/v2/datasets/*.json`
- `raw/osm-places.csv` — OpenStreetMap Overpass API, Türkiye'deki `place=neighbourhood|suburb|quarter|village|hamlet|town|city` noktaları (CSV: `@lat|@lon|name|place|name:tr`)

```bash
python -I tools/build-districts.py raw/ilceler.json raw/il-ilce.json js/districts.js
python -I tools/build-neighborhoods.py

# Zemin (Vs30): h5py, fsspec, aiohttp, numpy gerekir
python -m venv .venv && .venv/Scripts/python -m pip install h5py fsspec aiohttp numpy
.venv/Scripts/python -I tools/fetch_vs30_turkey.py raw/vs30_turkey.npz   # yalnızca Türkiye parçaları okunur (~5 MB)
.venv/Scripts/python -I tools/add-vs30.py
```

## Veri kaynakları ve lisanslar

- Nüfus: TÜİK Adrese Dayalı Nüfus Kayıt Sistemi (TurkiyeAPI ve il-ilce-json üzerinden)
- Mahalle ve köy konumları: © OpenStreetMap katkıcıları, [ODbL](https://opendatacommons.org/licenses/odbl/)
- Zemin (Vs30): [USGS Global Vs30 Mosaic](https://earthquake.usgs.gov/data/vs30/) (Heath vd. 2020, Earthquake Spectra 36(3))
- Harita altlığı: Esri, HERE, Garmin, © OpenStreetMap katkıcıları
- Harita kütüphanesi: [Leaflet](https://leafletjs.com)

## Lisans

Kod [MIT](LICENSE) lisansıyla dağıtılır. Üçüncü taraf veri, görsel ve kütüphaneler kendi lisanslarına tabidir.
