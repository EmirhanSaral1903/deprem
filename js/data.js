// Hazır senaryolar ve ilçe zemin bilgisi.
(function (root) {
  // Geçmiş depremlerde zemin büyütmesi belgelenmiş alüvyon havzası / yumuşak zeminli ilçeler
  // (kaba liste; mikro-bölgeleme verisi yerine geçmez). Biçim: "İl/İlçe"
  const SOFT_SOIL = [
    "İzmir/Bayraklı", "İzmir/Karşıyaka", "İzmir/Bornova", "İzmir/Çiğli", "İzmir/Konak",
    "Sakarya/Adapazarı", "Sakarya/Serdivan", "Sakarya/Erenler", "Sakarya/Arifiye",
    "Kocaeli/Gölcük", "Kocaeli/Başiskele", "Kocaeli/İzmit", "Kocaeli/Derince", "Kocaeli/Kartepe",
    "İstanbul/Avcılar", "İstanbul/Küçükçekmece", "İstanbul/Bakırköy", "İstanbul/Zeytinburnu", "İstanbul/Büyükçekmece",
    "Yalova/Merkez", "Yalova/Altınova", "Düzce/Merkez", "Düzce/Gölyaka",
    "Hatay/Antakya", "Hatay/Defne", "Hatay/İskenderun", "Hatay/Kırıkhan", "Hatay/Reyhanlı", "Hatay/Kumlu", "Hatay/Samandağ",
    "Kahramanmaraş/Türkoğlu", "Kahramanmaraş/Onikişubat", "Kahramanmaraş/Dulkadiroğlu",
    "Adıyaman/Gölbaşı", "Malatya/Doğanşehir", "Erzincan/Merkez", "Van/Erciş", "Elazığ/Merkez",
    "Adana/Seyhan", "Adana/Yüreğir", "Adana/Ceyhan", "Osmaniye/Merkez", "Bursa/Osmangazi",
  ];

  // Nüfus bugünkü değerlerle hesaplanır ("bugün olsaydı").
  // hypoPos: episantrın fay üzerindeki konumu (0 = doğrultu yönünde tek yönlü kırılma başlangıcı, 0.5 = çift yönlü)
  const PRESETS = [
    {
      id: "pazarcik2023", name: "6 Şubat 2023 Pazarcık", short: "Mw 7.8 · 04:17",
      lat: 37.226, lon: 37.014, magnitude: 7.8, depthKm: 10, strikeDeg: 40, hypoPos: 0.5, ruptureLengthKm: 300, durationS: 0,
      hour: 4, soil: "auto", mixMode: "auto",
      actual: { deaths: 50000, text: "~50.000 can kaybı (aynı gün M7.5 Elbistan depremi dahil); Dünya Bankası: ~34 milyar $ doğrudan fiziksel hasar." },
    },
    {
      id: "golcuk1999", name: "17 Ağustos 1999 Gölcük", short: "Mw 7.6 · 03:02",
      lat: 40.748, lon: 29.864, magnitude: 7.6, depthKm: 15, strikeDeg: 88, hypoPos: 0.35, ruptureLengthKm: 150, durationS: 0,
      hour: 3, soil: "auto", mixMode: "manual", mix: { weak: 50, medium: 50, good: 0 },
      actual: { deaths: 17480, text: "~17.500 can kaybı, ~43.000 yaralı (1999 nüfusu bugünkünün ~%60'ı; bina stoku o yılın koşullarına göre ayarlı)." },
    },
    {
      id: "istanbul", name: "Olası Marmara / İstanbul depremi", short: "Mw 7.4 · varsayımsal",
      lat: 40.84, lon: 28.55, magnitude: 7.4, depthKm: 12, strikeDeg: 80, hypoPos: 0.5, ruptureLengthKm: 120, durationS: 0,
      hour: 3, soil: "auto", mixMode: "auto",
      actual: null,
    },
    {
      id: "van2011", name: "23 Ekim 2011 Van-Erciş", short: "Mw 7.1 · 13:41",
      lat: 38.72, lon: 43.51, magnitude: 7.1, depthKm: 15, strikeDeg: 65, hypoPos: 0.5, ruptureLengthKm: 0, durationS: 0,
      hour: 13, soil: "auto", mixMode: "auto",
      actual: { deaths: 644, text: "644 can kaybı." },
    },
    {
      id: "izmir2020", name: "30 Ekim 2020 Sisam / İzmir", short: "Mw 7.0 · 14:51",
      lat: 37.90, lon: 26.79, magnitude: 7.0, depthKm: 12, strikeDeg: 95, hypoPos: 0.5, ruptureLengthKm: 0, durationS: 0,
      hour: 14, soil: "auto", mixMode: "auto",
      actual: { deaths: 117, text: "117 can kaybı (çoğu Bayraklı'da, havza etkisi)." },
    },
    {
      id: "elazig2020", name: "24 Ocak 2020 Sivrice / Elazığ", short: "Mw 6.8 · 20:55",
      lat: 38.39, lon: 39.08, magnitude: 6.8, depthKm: 8, strikeDeg: 55, hypoPos: 0.5, ruptureLengthKm: 0, durationS: 0,
      hour: 20, soil: "auto", mixMode: "auto",
      actual: { deaths: 41, text: "41 can kaybı." },
    },
  ];

  const api = { PRESETS, SOFT_SOIL };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DepremData = api;
})(typeof window !== "undefined" ? window : globalThis);
