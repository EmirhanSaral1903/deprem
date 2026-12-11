# Deprem Senaryo Analizi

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
2. **Sarsıntı şiddeti:** Atkinson & Wald (2007) şiddet tahmin denklemi (MMI), faya en yakın mesafe + zemin büyütmesi.
3. **Bina hasarı:** EMS-98 tanımlarından türetilmiş üç yapı sınıfı için kırılganlık eğrileri; uzun sarsıntı hasarı artırır.
4. **Kayıplar:** Göçme / ağır hasar olasılığı × bina içindeki nüfus (saate göre) × ölümcüllük.
5. **Belirsizlik:** Olaylar arası ve bölge içi şiddet değişkenliği ile kayıp modeli hatası birleştirilir (%10–%90 aralığı).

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
| `tools/calibrate.js` | Geçmiş depremlerle karşılaştırma |

Veri dosyalarını yeniden üretmek için ham veriler `raw/` klasörüne indirilmelidir (depoya dahil değildir):

- `raw/ilceler.json` — [mebaysan gist](https://gist.github.com/mebaysan/b9f3cc1ad9c1f4294a0a7c7a7be9ec62) (ilçe koordinatları)
- `raw/il-ilce.json` — [snrylmz/il-ilce-json](https://github.com/snrylmz/il-ilce-json) (`js/il-ilce.json`)
- `raw/tapi-neighborhoods.json`, `raw/tapi-villages.json`, `raw/tapi-districts.json` — [TurkiyeAPI](https://api.turkiyeapi.dev) `/v2/datasets/*.json`
- `raw/osm-places.csv` — OpenStreetMap Overpass API, Türkiye'deki `place=neighbourhood|suburb|quarter|village|hamlet|town|city` noktaları (CSV: `@lat|@lon|name|place|name:tr`)

```bash
python -I tools/build-districts.py raw/ilceler.json raw/il-ilce.json js/districts.js
python -I tools/build-neighborhoods.py
```

## Veri kaynakları ve lisanslar

- Nüfus: TÜİK Adrese Dayalı Nüfus Kayıt Sistemi (TurkiyeAPI ve il-ilce-json üzerinden)
- Mahalle ve köy konumları: © OpenStreetMap katkıcıları, [ODbL](https://opendatacommons.org/licenses/odbl/)
- Harita altlığı: Esri, HERE, Garmin, © OpenStreetMap katkıcıları
- Harita kütüphanesi: [Leaflet](https://leafletjs.com)
