/*
 * Deprem senaryo modeli — ilçe düzeyi (eğitim amaçlı, basitleştirilmiş).
 *
 * Zincir:
 *   1) Kaynak     : Wells & Coppersmith (1994) kırılma uzunluğu; episantrın fay
 *                   üzerindeki konumu (tek/çift yönlü kırılma) ayarlanabilir.
 *   2) Sarsıntı   : Atkinson & Wald (2007) şiddet tahmin denklemi (MMI), faya en
 *                   yakın mesafe ile + ilçe zemin büyütmesi.
 *   3) Belirsizlik: Olaylar arası (tüm bölgeyi birlikte etkileyen) şiddet sapması
 *                   kuadratürle, ilçe içi sapma kırılganlık eğrisine analitik olarak
 *                   katılır; kayıp modelinin kendi belirsizliği log-normal çarpanla.
 *   4) Hasar      : EMS-98 tanımlarından türetilmiş 3 bina sınıfı için kırılganlık
 *                   eğrileri; uzun sarsıntı süresi eğriyi kaydırır.
 *   5) Kayıplar   : Göçme / ağır hasar olasılığı × bina içindeki nüfus × ölümcüllük.
 */
(function (root) {
  "use strict";

  // ---------------------------------------------------------------- yardımcılar
  function erf(x) {
    const s = Math.sign(x);
    x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
  }
  const Phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));
  // Acklam ters normal (yaklaşık)
  function PhiInv(p) {
    const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
    const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
    const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
    const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
    const pl = 0.02425;
    let q, r;
    if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - pl) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    q = p - 0.5; r = q * q;
    return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const KM_PER_DEG = 111.195;
  const rad = (d) => (d * Math.PI) / 180;
  const toXY = (lat, lon, lat0, lon0) => ({ x: (lon - lon0) * KM_PER_DEG * Math.cos(rad(lat0)), y: (lat - lat0) * KM_PER_DEG });
  const fromXY = (x, y, lat0, lon0) => ({ lat: lat0 + y / KM_PER_DEG, lon: lon0 + x / (KM_PER_DEG * Math.cos(rad(lat0))) });
  function distToSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1) : 0;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  // ---------------------------------------------------------------- sabitler
  const SOILS = {
    auto: { label: "Mahalle bazlı (USGS Vs30)", dI: null },
    rock: { label: "Tümü kaya / sağlam zemin", dI: -0.3 },
    stiff: { label: "Tümü sert zemin", dI: 0 },
    soft: { label: "Tümü yumuşak zemin", dI: 0.4 },
    alluvium: { label: "Tümü çok yumuşak / alüvyon", dI: 0.8 },
  };
  const SOFT_SOIL_DI = 0.5; // Vs30 verisi yoksa (ilçe düzeyi) yumuşak zemin listesi için
  // Vs30 → şiddet farkı: Borcherdt tipi büyütme (≈ (Vs30/ref)^-0.75) ve PGV–MMI eğimi (Worden vd. 2012, 1.47)
  const VS30_REF = 450; // Atkinson & Wald (2007) "ortalama zemin" kabulü
  const VS30_COEF = 1.1;
  const BASIN_VS30_CAP = 200; // havza etkisi belgelenmiş ilçelerde üst sınır
  const vs30ToDI = (vs) => clamp(VS30_COEF * Math.log10(VS30_REF / vs), -0.5, 0.8);
  function vs30Class(vs) {
    return vs < 180 ? "E" : vs < 360 ? "D" : vs < 760 ? "C" : vs < 1500 ? "B" : "A";
  }

  // Medyan şiddetler: hafif / orta / ağır / göçme. EMS-98: zayıf≈B, orta≈C, iyi≈D sınıfı.
  const BUILDING_CLASSES = {
    weak: { label: "Zayıf (yığma, eski, denetimsiz)", mu: [6.4, 7.6, 8.6, 9.6] },
    medium: { label: "Orta (1999–2018 betonarme)", mu: [7.4, 8.8, 9.9, 11.0] },
    good: { label: "İyi (2018 yönetmeliğine uygun)", mu: [8.3, 9.8, 10.9, 12.2] },
  };
  const SIGMA_FRAGILITY = 0.75; // bina davranışı belirsizliği
  const SIGMA_INTRA = 0.5; // ilçe içi şiddet değişkenliği
  const SIGMA_INTER = 0.35; // olaylar arası şiddet değişkenliği
  const SIGMA_LOSS_MODEL = 0.55; // kayıp modelinin log-normal belirsizliği
  const SIGMA_EFF = Math.hypot(SIGMA_FRAGILITY, SIGMA_INTRA);

  const DAMAGE_RATIO = [0.03, 0.15, 0.55, 1.0];
  const LETHALITY_COLLAPSE = 0.1;
  const LETHALITY_HEAVY = 0.004;
  const INJURY_COLLAPSE = 0.25;
  const INJURY_HEAVY = 0.03;
  const INJURY_MODERATE = 0.002;
  const PERSONS_PER_BUILDING = 9;
  const PERSONS_PER_HOUSEHOLD = 3.2;
  const VALUE_PER_PERSON_USD = 18000;

  // Varsayılan bina stoku (zayıf %, iyi %) — bölgesel kaba varsayım; köylerde ve küçük
  // ilçelerde yığma/denetimsiz yapı payı daha yüksek kabul edilir.
  const REGION_MIX = {
    "Marmara": [30, 14], "Ege": [32, 13], "Akdeniz": [35, 12], "İç Anadolu": [33, 12],
    "Karadeniz": [38, 10], "Doğu Anadolu": [48, 8], "Güneydoğu Anadolu": [45, 9],
  };
  function defaultMix(region, districtPop, isVillage) {
    const [w0, g0] = REGION_MIX[(region || "").trim()] || [38, 10];
    const rural = isVillage ? 18 : districtPop < 30000 ? 10 : districtPop < 80000 ? 4 : 0;
    const weak = Math.min(85, w0 + rural);
    const good = Math.max(3, g0 - rural / 3);
    return { weak, medium: 100 - weak - good, good };
  }

  // ---------------------------------------------------------------- fizik
  const ruptureLengthKm = (M) => Math.max(1, Math.pow(10, -2.44 + 0.59 * M));
  const referenceDurationS = (M, L) => 4 + (L || ruptureLengthKm(M)) / 2.8 + Math.max(0, M - 4) * 1.5;
  function ipe(M, rrup) {
    const R = Math.sqrt(rrup * rrup + 196);
    const logR = Math.log10(R);
    const B = Math.max(0, Math.log10(R / 30));
    const m = M - 6;
    return clamp(12.27 + 2.27 * m + 0.1304 * m * m - 1.3 * logR - 0.000707 * R + 1.95 * B - 0.577 * M * logR, 1, 12);
  }
  const energyJoule = (M) => Math.pow(10, 1.5 * M + 4.8);
  function occupancyIndoor(hour) {
    if (hour < 6) return 0.95;
    if (hour < 9) return 0.8;
    if (hour < 18) return 0.65;
    if (hour < 22) return 0.8;
    return 0.92;
  }

  // ---------------------------------------------------------------- maruziyet
  // Hesap birimi: mahalle / köy noktası (yoksa ilçe merkezi). Sütun düzeninde tutulur.
  function buildExposure(districts, regions, softSoil, nbData) {
    const soft = new Set(softSoil || []);
    const centers = (nbData && nbData.CENTERS) || districts.map((d) => [d[2], d[3]]);
    const D = districts.map(([prov, name, , , pop], i) => ({
      prov, name, lat: centers[i][0], lon: centers[i][1], pop: 0, popSource: pop,
      region: (regions[prov] || "").trim(), softSoil: soft.has(prov + "/" + name), units: 0, located: 0,
    }));
    const rows = nbData ? nbData.NEIGHBORHOODS : districts.map((d, i) => [i, d[1], centers[i][0], centers[i][1], d[4], 0, 1]);
    for (const r of rows) { D[r[0]].pop += r[4]; D[r[0]].units++; if (r[6]) D[r[0]].located += r[4]; }

    const n = rows.length;
    const U = {
      n, name: new Array(n), district: new Int32Array(n), lat: new Float64Array(n), lon: new Float64Array(n),
      pop: new Float64Array(n), village: new Uint8Array(n), located: new Uint8Array(n), mixGroup: new Uint16Array(n),
      vs30: new Float32Array(n), siteDI: new Float32Array(n),
    };
    const groups = [], groupKey = new Map();
    rows.forEach((r, i) => {
      const d = D[r[0]];
      U.name[i] = r[1]; U.district[i] = r[0]; U.lat[i] = r[2]; U.lon[i] = r[3]; U.pop[i] = r[4];
      U.village[i] = r[5]; U.located[i] = r[6];
      if (r[7] > 0) {
        U.vs30[i] = d.softSoil ? Math.min(r[7], BASIN_VS30_CAP) : r[7];
        U.siteDI[i] = vs30ToDI(U.vs30[i]);
      } else {
        U.vs30[i] = NaN;
        U.siteDI[i] = d.softSoil ? SOFT_SOIL_DI : 0;
      }
      const mix = defaultMix(d.region, d.pop, !!r[5]);
      const key = mix.weak + "/" + mix.good;
      if (!groupKey.has(key)) { groupKey.set(key, groups.length); groups.push(mix); }
      U.mixGroup[i] = groupKey.get(key);
    });
    const totalPop = U.pop.reduce((a, b) => a + b, 0);
    const locatedPop = rows.reduce((a, r) => a + (r[6] ? r[4] : 0), 0);
    const soilPop = { A: 0, B: 0, C: 0, D: 0, E: 0 };
    for (let i = 0; i < n; i++) if (U.vs30[i] > 0) soilPop[vs30Class(U.vs30[i])] += U.pop[i];
    return { districts: D, units: U, mixGroups: groups, totalPop, soilPop, hasVs30: soilPop.C + soilPop.D + soilPop.B > 0, locatedShare: locatedPop / totalPop, level: nbData ? "mahalle" : "ilçe" };
  }

  // ---------------------------------------------------------------- senaryo
  function normalizeMix(m) {
    const s = m.weak + m.medium + m.good || 1;
    return { weak: m.weak / s, medium: m.medium / s, good: m.good / s };
  }
  function buildScenario(p) {
    const L = p.ruptureLengthKm > 0 ? p.ruptureLengthKm : ruptureLengthKm(p.magnitude);
    const refDur = referenceDurationS(p.magnitude, L);
    const dur = p.durationS > 0 ? p.durationS : refDur;
    const durShift = clamp(0.9 * Math.log10(dur / refDur), -0.6, 0.6);
    const th = rad(p.strikeDeg);
    const dir = { x: Math.sin(th), y: Math.cos(th) };
    const f = clamp(p.hypoPos == null ? 0.5 : p.hypoPos, 0, 1); // episantrın fay üzerindeki konumu
    const a = { x: -dir.x * L * f, y: -dir.y * L * f };
    const b = { x: dir.x * L * (1 - f), y: dir.y * L * (1 - f) };
    return { ...p, L, dur, refDur, durShift, a, b, f, manualMix: p.mixMode === "manual" ? normalizeMix(p.mix) : null };
  }
  function faultDistanceKm(sc, lat, lon) {
    const q = toXY(lat, lon, sc.lat, sc.lon);
    return distToSegment(q.x, q.y, sc.a.x, sc.a.y, sc.b.x, sc.b.y);
  }
  // autoDI: birimin kendi zemin terimi (Vs30 veya yumuşak zemin listesi)
  function siteDI(sc, autoDI) {
    if (sc.soil && sc.soil !== "auto") return SOILS[sc.soil].dI;
    return autoDI || 0;
  }
  const medianIntensity = (sc, distKm, dI) => clamp(ipe(sc.magnitude, Math.hypot(distKm, sc.depthKm)) + dI, 1, 12);

  // Karışım başına, etkin şiddet ızgarasında aşılma olasılıkları tablosu
  const GRID_MIN = 0, GRID_MAX = 15, GRID_STEP = 0.02;
  const GRID_N = Math.round((GRID_MAX - GRID_MIN) / GRID_STEP) + 1;
  const tableCache = new Map();
  function fragilityTable(mix) {
    const key = [mix.weak, mix.medium, mix.good].map((v) => v.toFixed(3)).join("|");
    let t = tableCache.get(key);
    if (t) return t;
    t = new Float32Array(GRID_N * 4);
    for (let i = 0; i < GRID_N; i++) {
      const I = GRID_MIN + i * GRID_STEP;
      for (const k of ["weak", "medium", "good"]) {
        const mu = BUILDING_CLASSES[k].mu;
        for (let s = 0; s < 4; s++) t[i * 4 + s] += mix[k] * Phi((I - mu[s]) / SIGMA_EFF);
      }
    }
    if (tableCache.size > 200) tableCache.clear();
    tableCache.set(key, t);
    return t;
  }

  const METRICS = ["deaths", "injured", "trapped", "homeless", "collapsed", "heavy", "moderate", "lossUSD"];
  const NM = METRICS.length;
  // Tek birim için kayıplar; out[off..off+NM) dizisine yazar
  function unitLoss(table, Ieff, pop, occ, out, off) {
    const i = clamp(Math.round((Ieff - GRID_MIN) / GRID_STEP), 0, GRID_N - 1) * 4;
    const e0 = table[i], e1 = table[i + 1], e2 = table[i + 2], e3 = table[i + 3];
    const slight = e0 - e1, moderate = e1 - e2, heavy = e2 - e3, collapse = e3;
    const bld = pop / PERSONS_PER_BUILDING;
    const deaths = pop * occ * (collapse * LETHALITY_COLLAPSE + heavy * LETHALITY_HEAVY);
    out[off] = deaths;
    out[off + 1] = pop * occ * (collapse * INJURY_COLLAPSE + heavy * INJURY_HEAVY + moderate * INJURY_MODERATE);
    out[off + 2] = pop * occ * collapse;
    out[off + 3] = Math.max(0, pop * (collapse + heavy + 0.35 * moderate) - deaths);
    out[off + 4] = bld * collapse;
    out[off + 5] = bld * heavy;
    out[off + 6] = bld * moderate;
    out[off + 7] = pop * VALUE_PER_PERSON_USD * (slight * DAMAGE_RATIO[0] + moderate * DAMAGE_RATIO[1] + heavy * DAMAGE_RATIO[2] + collapse * DAMAGE_RATIO[3]);
  }

  // Olaylar arası sapma için kuadratür düğümleri (z-değerleri)
  const Z_STEP = 0.5;
  const Z_NODES = [];
  for (let z = -3; z <= 3.0001; z += Z_STEP) Z_NODES.push(+z.toFixed(2));
  const DEATH_BINS = [0, 1, 10, 100, 1000, 10000, 100000, Infinity];

  function run(params, exposure) {
    const sc = buildScenario(params);
    const occ = occupancyIndoor(sc.hour);
    const U = exposure.units, n = U.n, D = exposure.districts;
    const tables = sc.manualMix ? null : exposure.mixGroups.map((m) => fragilityTable(normalizeMix(m)));
    const manualTable = sc.manualMix ? fragilityTable(sc.manualMix) : null;

    // Birim bazında medyan şiddet ve ε=0 kayıpları
    const mmi = new Float32Array(n), dist = new Float32Array(n), M = new Float32Array(n * NM);
    const exposed = new Array(13).fill(0);
    const relevant = [];
    for (let i = 0; i < n; i++) {
      const d = D[U.district[i]];
      dist[i] = faultDistanceKm(sc, U.lat[i], U.lon[i]);
      const I = medianIntensity(sc, dist[i], siteDI(sc, U.siteDI[i]));
      mmi[i] = I;
      exposed[Math.round(I)] += U.pop[i];
      if (I + sc.durShift + 3 * SIGMA_INTER >= 4.5) {
        unitLoss(manualTable || tables[U.mixGroup[i]], I + sc.durShift, U.pop[i], occ, M, i * NM);
        relevant.push(i);
      }
    }

    // ε=0 toplamları (birim sonuçlarından)
    const central = {};
    METRICS.forEach((k) => (central[k] = 0));
    for (const i of relevant) for (let k = 0; k < NM; k++) central[METRICS[k]] += M[i * NM + k];

    // Olaylar arası sapmaya göre can kaybı ve ekonomik kayıp toplamları
    // (monoton → yüzdelikler doğrudan okunur). Sıcak döngü: yalnızca iki metrik hesaplanır.
    const nodeTotals = Z_NODES.map((z) => {
      if (z === 0) return { deaths: central.deaths, lossUSD: central.lossUSD };
      const shift = sc.durShift + z * SIGMA_INTER;
      let deaths = 0, loss = 0;
      for (let r = 0; r < relevant.length; r++) {
        const i = relevant[r];
        const Ieff = mmi[i] + shift;
        if (Ieff < 4) continue;
        const t = manualTable || tables[U.mixGroup[i]];
        let g = Math.round((Ieff - GRID_MIN) / GRID_STEP);
        if (g > GRID_N - 1) g = GRID_N - 1;
        g *= 4;
        const e0 = t[g], e1 = t[g + 1], e2 = t[g + 2], e3 = t[g + 3];
        const pop = U.pop[i];
        deaths += pop * occ * (e3 * LETHALITY_COLLAPSE + (e2 - e3) * LETHALITY_HEAVY);
        loss += pop * ((e0 - e1) * DAMAGE_RATIO[0] + (e1 - e2) * DAMAGE_RATIO[1] + (e2 - e3) * DAMAGE_RATIO[2] + e3 * DAMAGE_RATIO[3]);
      }
      return { deaths, lossUSD: loss * VALUE_PER_PERSON_USD };
    });
    const distribution = combinedDistribution(nodeTotals, "deaths");
    const lossDist = combinedDistribution(nodeTotals, "lossUSD");

    // İlçe ve il özetleri
    const drows = D.map((d) => {
      const r = { prov: d.prov, name: d.name, lat: d.lat, lon: d.lon, pop: d.pop, softSoil: d.softSoil, mmi: 0, maxMmi: 0, distKm: Infinity, units: d.units };
      for (const k of METRICS) r[k] = 0;
      return r;
    });
    // Tipli dizilerle topla (50 bin birimde dizgi anahtarlı erişim yavaş)
    const DN = D.length, dSum = new Float64Array(DN * NM), dMmi = new Float64Array(DN);
    const dMax = new Float32Array(DN), dDist = new Float32Array(DN).fill(Infinity);
    for (let i = 0; i < n; i++) {
      const di = U.district[i];
      dMmi[di] += mmi[i] * U.pop[i];
      if (mmi[i] > dMax[di]) dMax[di] = mmi[i];
      if (dist[i] < dDist[di]) dDist[di] = dist[i];
    }
    for (const i of relevant) {
      const off = i * NM, doff = U.district[i] * NM;
      for (let k = 0; k < NM; k++) dSum[doff + k] += M[off + k];
    }
    drows.forEach((r, di) => {
      r.maxMmi = dMax[di];
      r.distKm = dDist[di];
      r.mmi = r.pop > 0 ? dMmi[di] / r.pop : r.maxMmi;
      for (let k = 0; k < NM; k++) r[METRICS[k]] = dSum[di * NM + k];
    });

    const byProv = new Map();
    for (const r of drows) {
      let p = byProv.get(r.prov);
      if (!p) { p = { name: r.prov, pop: 0, maxMmi: 0, distKm: Infinity }; for (const k of METRICS) p[k] = 0; byProv.set(r.prov, p); }
      p.pop += r.pop;
      p.maxMmi = Math.max(p.maxMmi, r.maxMmi);
      p.distKm = Math.min(p.distKm, r.distKm);
      for (const k of METRICS) p[k] += r[k];
    }

    // Mahalle satırı (tablo / ipucu için, istek üzerine oluşturulur)
    const unitRow = (i) => {
      const d = D[U.district[i]];
      const r = { i, name: U.name[i], district: d.name, prov: d.prov, village: !!U.village[i], located: !!U.located[i],
        lat: U.lat[i], lon: U.lon[i], pop: U.pop[i], mmi: mmi[i], distKm: dist[i], softSoil: d.softSoil,
        vs30: U.vs30[i], soilClass: U.vs30[i] > 0 ? vs30Class(U.vs30[i]) : null, siteDI: siteDI(sc, U.siteDI[i]) };
      METRICS.forEach((k, j) => (r[k] = M[i * NM + j]));
      return r;
    };

    return {
      scenario: sc,
      occupancy: occ,
      totals: { ...central, exposed },
      unitMmi: mmi,
      unitDist: dist,
      unitMetrics: M,
      unitRow,
      metricIndex: Object.fromEntries(METRICS.map((k, j) => [k, j])),
      districts: drows.sort((a, b) => b.deaths - a.deaths || b.mmi - a.mmi),
      provinces: [...byProv.values()].sort((a, b) => b.deaths - a.deaths || b.maxMmi - a.maxMmi),
      deathRange: [distribution.quantile(0.1), distribution.quantile(0.9)],
      lossRange: [lossDist.quantile(0.1), lossDist.quantile(0.9)],
      deathBins: distribution.bins(DEATH_BINS),
      alert: alertLevel(central.deaths, central.lossUSD),
      energyJ: energyJoule(sc.magnitude),
      largestAftershock: sc.magnitude - 1.2,
      epicentralMMI: medianIntensity(sc, 0, siteDI(sc, 0)),
      feltRadiusKm: distanceForIntensity(sc, 3),
    };
  }

  // ε_inter (normal) ve log-normal model hatasının birleşik dağılımı, örnekleme ile
  function combinedDistribution(nodeTotals, key) {
    const vals = nodeTotals.map((t) => t[key]);
    const valueAt = (z) => {
      const x = clamp((z - Z_NODES[0]) / Z_STEP, 0, Z_NODES.length - 1);
      const i = Math.min(Math.floor(x), Z_NODES.length - 2), f = x - i;
      const a = Math.log(vals[i] + 1e-9), b = Math.log(vals[i + 1] + 1e-9);
      return Math.exp(a + (b - a) * f);
    };
    const N = 1500, samples = new Float64Array(N);
    // deterministik tabakalı örnekleme (her çalıştırmada aynı sonuç)
    for (let i = 0; i < N; i++) {
      const u1 = (i + 0.5) / N;
      const u2 = ((i * 0.6180339887) % 1 + 0.5 / N) % 1;
      samples[i] = valueAt(PhiInv(u1)) * Math.exp(SIGMA_LOSS_MODEL * PhiInv(clamp(u2, 1e-6, 1 - 1e-6)));
    }
    samples.sort();
    return {
      quantile: (p) => samples[clamp(Math.floor(p * N), 0, N - 1)],
      bins: (edges) => edges.slice(0, -1).map((lo, j) => {
        const hi = edges[j + 1];
        let c = 0;
        for (const v of samples) if (v >= lo && v < hi) c++;
        return { lo, hi, p: c / N };
      }),
    };
  }

  function alertLevel(deaths, loss) {
    const byDeath = deaths >= 1000 ? 3 : deaths >= 100 ? 2 : deaths >= 1 ? 1 : 0;
    const byLoss = loss >= 1e9 ? 3 : loss >= 1e8 ? 2 : loss >= 1e6 ? 1 : 0;
    return [
      { key: "green", label: "Yeşil", text: "Sınırlı etki beklenir" },
      { key: "yellow", label: "Sarı", text: "Yerel müdahale gerekebilir" },
      { key: "orange", label: "Turuncu", text: "Bölgesel / ulusal müdahale gerekir" },
      { key: "red", label: "Kırmızı", text: "Ulusal / uluslararası müdahale gerekir" },
    ][Math.max(byDeath, byLoss)];
  }

  function distanceForIntensity(sc, target, dI) {
    dI = dI == null ? siteDI(sc, 0) : dI;
    const at = (d) => medianIntensity(sc, d, dI);
    if (at(0) < target) return null;
    let lo = 0, hi = 2500;
    if (at(hi) >= target) return hi;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (at(mid) >= target) lo = mid; else hi = mid; }
    return lo;
  }
  function bufferPolygon(sc, dKm, steps) {
    steps = steps || 24;
    const th = Math.atan2(sc.b.y - sc.a.y, sc.b.x - sc.a.x);
    const pts = [];
    const arc = (c, start) => {
      for (let i = 0; i <= steps; i++) {
        const ang = start + (Math.PI * i) / steps;
        pts.push(fromXY(c.x + dKm * Math.cos(ang), c.y + dKm * Math.sin(ang), sc.lat, sc.lon));
      }
    };
    arc(sc.b, th - Math.PI / 2);
    arc(sc.a, th + Math.PI / 2);
    return pts.map((p) => [p.lat, p.lon]);
  }
  const faultLine = (sc) => [fromXY(sc.a.x, sc.a.y, sc.lat, sc.lon), fromXY(sc.b.x, sc.b.y, sc.lat, sc.lon)].map((p) => [p.lat, p.lon]);

  const api = {
    run, buildExposure, buildScenario, distanceForIntensity, bufferPolygon, faultLine, ruptureLengthKm,
    referenceDurationS, occupancyIndoor, defaultMix, SOILS, BUILDING_CLASSES, REGION_MIX, PERSONS_PER_HOUSEHOLD,
    CONSTANTS: { SIGMA_FRAGILITY, SIGMA_INTRA, SIGMA_INTER, SIGMA_LOSS_MODEL, LETHALITY_COLLAPSE, LETHALITY_HEAVY, PERSONS_PER_BUILDING, VALUE_PER_PERSON_USD, SOFT_SOIL_DI, VS30_REF, VS30_COEF, BASIN_VS30_CAP },
    vs30ToDI, vs30Class,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DepremModel = api;
})(typeof window !== "undefined" ? window : globalThis);
