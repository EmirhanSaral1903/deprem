(function () {
  "use strict";
  const { DISTRICTS, REGIONS } = window.DepremDistricts;
  const { PRESETS, SOFT_SOIL } = window.DepremData;
  const M = window.DepremModel;
  const $ = (id) => document.getElementById(id);
  const exposure = M.buildExposure(DISTRICTS, REGIONS, SOFT_SOIL, window.DepremNeighborhoods);
  const U = exposure.units;

  // ================================================================ biçimleme
  const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
  // USGS ShakeMap şiddet renk ölçeği
  const MMI_COLORS = ["#fff", "#ffffff", "#bfccff", "#a0e6ff", "#80ffff", "#7aff93", "#ffff00", "#ffc800", "#ff9100", "#ff0000", "#c80000", "#800000", "#500000"];
  const MMI_TEXT = ["", "Hissedilmez", "Çok hafif", "Hafif", "Orta", "Biraz güçlü", "Güçlü", "Çok güçlü", "Yıkıcı", "Çok yıkıcı", "Ağır yıkıcı", "Çok ağır yıkıcı", "Tamamen yıkıcı"];
  const mmiR = (I) => Math.max(1, Math.min(12, Math.round(I)));
  const mmiTag = (I) => `<span class="mmi-tag${mmiR(I) >= 10 ? " dark" : ""}" style="background:${MMI_COLORS[mmiR(I)]}">${ROMAN[mmiR(I)]}</span>`;
  const nf = new Intl.NumberFormat("tr-TR");
  function num(n) {
    n = Math.round(n);
    if (n >= 1e6) return (n / 1e6).toLocaleString("tr-TR", { maximumFractionDigits: 1 }) + " mn";
    if (n >= 1e4) return nf.format(Math.round(n / 100) * 100);
    if (n >= 1000) return nf.format(Math.round(n / 10) * 10);
    return nf.format(n);
  }
  function usd(n) {
    if (n >= 1e9) return (n / 1e9).toLocaleString("tr-TR", { maximumFractionDigits: 1 }) + " milyar $";
    if (n >= 1e6) return Math.round(n / 1e6).toLocaleString("tr-TR") + " milyon $";
    if (n >= 1e3) return Math.round(n / 1e3).toLocaleString("tr-TR") + " bin $";
    return Math.round(n) + " $";
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const ALERT_COLORS = { green: "var(--status-green)", yellow: "var(--status-yellow)", orange: "var(--status-orange)", red: "var(--status-red)" };
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast.h);
    toast.h = setTimeout(() => t.classList.remove("show"), 2200);
  }

  // ================================================================ durum
  const state = {};
  let activePreset = null;
  let lastResult = null;

  function applyPreset(p, opts) {
    const copy = JSON.parse(JSON.stringify(p));
    delete copy.actual; delete copy.name; delete copy.short; delete copy.id;
    Object.assign(state, { mix: { weak: 40, medium: 50, good: 10 } }, copy);
    activePreset = p;
    syncControls();
    render();
    if (!opts || opts.fit !== false) fitToScenario();
  }

  function markCustom() {
    if (activePreset) { activePreset = null; renderPresets(); }
  }

  // ================================================================ kontroller
  function renderPresets() {
    $("presets").innerHTML = PRESETS.map((p) =>
      `<button class="preset${activePreset === p ? " active" : ""}" data-id="${p.id}"><b>${esc(p.name)}</b><span>${esc(p.short)}</span></button>`).join("") +
      (activePreset ? "" : `<button class="preset custom active" disabled><b>Özel senaryo</b><span>düzenlendi</span></button>`);
  }
  $("presets").addEventListener("click", (e) => {
    const b = e.target.closest(".preset[data-id]");
    if (b) applyPreset(PRESETS.find((p) => p.id === b.dataset.id));
  });

  Object.entries(M.SOILS).forEach(([k, s]) => $("soil").add(new Option(s.label, k)));

  // Yer arama: il, ilçe, mahalle / köy (kendi öneri listesi)
  const trLow = (x) => x.toLocaleLowerCase("tr");
  const places = [];
  const provCenter = new Map();
  for (const d of exposure.districts) {
    places.push({ label: d.name, sub: d.prov + " · ilçe", lat: d.lat, lon: d.lon, pop: d.pop, rank: 1 });
    const c = provCenter.get(d.prov);
    if (!c || d.pop > c.pop) provCenter.set(d.prov, d);
  }
  for (const [prov, d] of provCenter) places.push({ label: prov, sub: "il", lat: d.lat, lon: d.lon, pop: 1e9, rank: 0 });
  for (let i = 0; i < U.n; i++) {
    const d = exposure.districts[U.district[i]];
    places.push({ label: U.name[i], sub: `${d.name}, ${d.prov} · ${U.village[i] ? "köy" : "mahalle"}`, lat: U.lat[i], lon: U.lon[i], pop: U.pop[i], rank: 2, zoom: 11 });
  }
  for (const p of places) p.key = trLow(p.label);
  const sug = $("placeSuggest");
  let sugItems = [], sugActive = -1;
  function showSuggestions(q) {
    q = trLow(q.trim());
    if (q.length < 2) { sug.hidden = true; return; }
    const starts = [], contains = [];
    for (const p of places) {
      if (p.key.startsWith(q)) starts.push(p);
      else if (contains.length < 40 && p.key.includes(q)) contains.push(p);
    }
    const order = (a, b) => a.rank - b.rank || b.pop - a.pop;
    sugItems = starts.sort(order).concat(contains.sort(order)).slice(0, 10);
    sugActive = sugItems.length ? 0 : -1;
    sug.innerHTML = sugItems.length ? sugItems.map((p, i) =>
      `<li data-i="${i}" class="${i === 0 ? "active" : ""}"><b>${esc(p.label)}</b><span>${esc(p.sub)}</span></li>`).join("")
      : `<li class="empty">Sonuç yok</li>`;
    sug.hidden = false;
  }
  function pickPlace(p) {
    if (!p) return;
    moveEpicenter(p.lat, p.lon);
    if (hasLeaflet) map.setView([p.lat, p.lon], Math.max(map.getZoom(), p.zoom || 8));
    $("placeSearch").value = "";
    sug.hidden = true;
    $("placeSearch").blur();
  }
  $("placeSearch").addEventListener("input", (e) => showSuggestions(e.target.value));
  $("placeSearch").addEventListener("keydown", (e) => {
    if (sug.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      sugActive = (sugActive + (e.key === "ArrowDown" ? 1 : -1) + sugItems.length) % sugItems.length;
      sug.querySelectorAll("li").forEach((li, i) => li.classList.toggle("active", i === sugActive));
    } else if (e.key === "Enter") { e.preventDefault(); pickPlace(sugItems[sugActive]); }
    else if (e.key === "Escape") sug.hidden = true;
  });
  sug.addEventListener("mousedown", (e) => {
    const li = e.target.closest("li[data-i]");
    if (li) { e.preventDefault(); pickPlace(sugItems[+li.dataset.i]); }
  });
  $("placeSearch").addEventListener("blur", () => setTimeout(() => (sug.hidden = true), 100));

  function syncControls() {
    $("magnitude").value = state.magnitude;
    $("depth").value = state.depthKm;
    $("strike").value = state.strikeDeg;
    $("hypoPos").value = state.hypoPos;
    $("lengthAuto").checked = !(state.ruptureLengthKm > 0);
    $("durationAuto").checked = !(state.durationS > 0);
    if (state.ruptureLengthKm > 0) $("length").value = state.ruptureLengthKm;
    if (state.durationS > 0) $("duration").value = state.durationS;
    $("hour").value = state.hour;
    $("soil").value = state.soil;
    $("weak").value = state.mix.weak;
    $("medium").value = state.mix.medium;
    $("good").value = state.mix.good;
    document.querySelectorAll(".segmented button").forEach((b) => b.classList.toggle("active", b.dataset.mix === state.mixMode));
    $("mixManual").style.display = state.mixMode === "manual" ? "" : "none";
    $("mixAutoNote").style.display = state.mixMode === "manual" ? "none" : "";
    renderPresets();
  }

  function readControls() {
    state.magnitude = +$("magnitude").value;
    state.depthKm = +$("depth").value;
    state.strikeDeg = +$("strike").value;
    state.hypoPos = +$("hypoPos").value;
    state.ruptureLengthKm = $("lengthAuto").checked ? 0 : +$("length").value;
    state.durationS = $("durationAuto").checked ? 0 : +$("duration").value;
    state.hour = +$("hour").value;
    state.soil = $("soil").value;
    state.mix = { weak: +$("weak").value, medium: +$("medium").value, good: +$("good").value };
  }
  const onChange = () => { readControls(); markCustom(); schedule(); };
  ["magnitude", "depth", "strike", "hypoPos", "length", "duration", "hour", "weak", "medium", "good"].forEach((id) => $(id).addEventListener("input", onChange));
  $("soil").addEventListener("change", onChange);
  ["lengthAuto", "durationAuto"].forEach((id) => $(id).addEventListener("change", () => {
    // otomatik kapatılınca kaydırıcı o anki otomatik değerden başlasın
    if (id === "lengthAuto" && !$(id).checked) $("length").value = Math.round(lastResult.scenario.L);
    if (id === "durationAuto" && !$(id).checked) $("duration").value = Math.round(lastResult.scenario.dur);
    onChange();
  }));
  document.querySelectorAll(".segmented button").forEach((b) => b.addEventListener("click", () => {
    state.mixMode = b.dataset.mix;
    syncControls();
    markCustom();
    schedule();
  }));

  // ================================================================ harita
  const hasLeaflet = !!window.L;
  let map, zoneLayer, faultLayer, epicenter, pointsLayer, soilLayer;
  // Nokta paleti: 0–12 MMI renkleri, 13 = hissedilmeyen (gri)
  const POINT_PALETTE = MMI_COLORS.map((c, i) => (i < 4 ? "#c5cbd5" : c));
  // Zemin sınıfı (NEHRP) paleti: tek renk tonu, açık = sert, koyu = yumuşak
  const SOIL_CLASSES = ["A", "B", "C", "D", "E"];
  const SOIL_COLORS = ["#e8e2d6", "#d4c3a3", "#b8946a", "#8c5a2b", "#5a3010"];
  const SOIL_TEXT = { A: "sert kaya", B: "kaya", C: "sıkı zemin / yumuşak kaya", D: "yumuşak zemin", E: "çok yumuşak zemin" };
  const soilTag = (r) => r.soilClass
    ? `<span class="soil-tag" style="background:${SOIL_COLORS[SOIL_CLASSES.indexOf(r.soilClass)]};color:${"DE".includes(r.soilClass) ? "#fff" : "#16191f"}" title="${SOIL_TEXT[r.soilClass]}">${r.soilClass}</span>`
    : "";
  if (hasLeaflet) {
    map = L.map("map", { zoomSnap: 0.25, preferCanvas: true, zoomControl: true }).setView([39, 35], 6);
    const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/";
    L.tileLayer(ESRI + "World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 16, attribution: "Altlık &copy; Esri, HERE, Garmin, &copy; OpenStreetMap katkıcıları",
    }).addTo(map);
    map.createPane("labels").style.zIndex = 450;
    map.getPane("labels").style.pointerEvents = "none";
    L.tileLayer(ESRI + "World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}", { maxZoom: 16, pane: "labels" }).addTo(map);
    zoneLayer = L.layerGroup().addTo(map);
    faultLayer = L.polyline([], { color: "#7a0019", weight: 5, opacity: 0.9 }).addTo(map);
    epicenter = L.marker([0, 0], {
      draggable: true, title: "Merkez üssü",
      icon: L.divIcon({ className: "", iconSize: [26, 26], iconAnchor: [13, 13],
        html: '<svg width="26" height="26" viewBox="0 0 26 26"><circle cx="13" cy="13" r="11" fill="#fff" stroke="#10141c" stroke-width="2"/><path d="M13 4l2.6 6.2 6.6.5-5 4.3 1.6 6.5L13 18l-5.8 3.5 1.6-6.5-5-4.3 6.6-.5z" fill="#e8590c"/></svg>' }),
    }).addTo(map);
    epicenter.on("dragend", () => { const p = epicenter.getLatLng(); moveEpicenter(p.lat, p.lng); });
    map.on("click", (e) => moveEpicenter(e.latlng.lat, e.latlng.lng));
    pointsLayer = new PointsLayer(U, { palette: POINT_PALETTE, tooltip: unitTooltip }).addTo(map);
    const overlays = { "Şiddet bölgeleri": zoneLayer, "Mahalle ve köyler (şiddet)": pointsLayer };
    if (exposure.hasVs30) {
      soilLayer = new PointsLayer(U, { palette: SOIL_COLORS, tooltip: unitTooltip });
      const ci = new Uint8Array(U.n);
      for (let i = 0; i < U.n; i++) ci[i] = U.vs30[i] > 0 ? SOIL_CLASSES.indexOf(M.vs30Class(U.vs30[i])) : 2;
      soilLayer.setColors(ci);
      overlays["Zemin sınıfı (USGS Vs30)"] = soilLayer;
    }
    L.control.layers(null, overlays, { position: "topright", collapsed: true }).addTo(map);
    map.on("overlayadd overlayremove", renderLegend);

  } else {
    $("map").innerHTML = '<p style="padding:24px;color:var(--ink-3)">Harita yüklenemedi (internet bağlantısı gerekli). Hesaplamalar çalışmaya devam eder.</p>';
  }

  function unitTooltip(i) {
    if (!lastResult) return U.name[i];
    const r = lastResult.unitRow(i);
    return `<b>${esc(r.name)}</b> <span class="muted">${r.village ? "köy" : "mahalle"}</span><br>${esc(r.district)}, ${esc(r.prov)}<br>
      Şiddet ${mmiTag(r.mmi)} ${MMI_TEXT[mmiR(r.mmi)]} (${r.mmi.toFixed(1)})<br>
      ${r.soilClass ? `Zemin ${soilTag(r)} ${SOIL_TEXT[r.soilClass]} · Vs30 ${Math.round(r.vs30)} m/s · ${r.siteDI >= 0 ? "+" : ""}${r.siteDI.toFixed(2)} şiddet${r.softSoil ? " (havza düzeltmesi)" : ""}<br>` : ""}
      Nüfus ${num(r.pop)} · faya ${Math.round(r.distKm)} km<br>
      Can kaybı ≈ <b>${num(r.deaths)}</b> · yaralı ≈ ${num(r.injured)}<br>
      Yıkılan bina ≈ ${num(r.collapsed)} · ağır hasarlı ≈ ${num(r.heavy)}${r.located ? "" : '<br><span class="muted">Konum bulunamadı, ilçe merkezinde gösteriliyor</span>'}`;
  }

  function moveEpicenter(lat, lon) {
    state.lat = lat;
    state.lon = lon;
    markCustom();
    schedule();
  }

  function fitToScenario() {
    if (!hasLeaflet || !lastResult) return;
    const sc = lastResult.scenario;
    const d = M.distanceForIntensity(sc, 6) || 40;
    map.fitBounds(L.polygon(M.bufferPolygon(sc, Math.min(Math.max(d, 40), 400))).getBounds(), { padding: [20, 20] });
  }

  // Lejant: şiddet ölçeği; zemin katmanı açıksa zemin sınıfları da
  function renderLegend() {
    let html = `<div class="lt">Sarsıntı şiddeti (MMI)</div><div class="row">${[4, 5, 6, 7, 8, 9, 10].map((i) =>
      `<div class="sw" title="${MMI_TEXT[i]}"><i style="background:${MMI_COLORS[i]};border:1px solid rgba(0,0,0,.12)"></i>${ROMAN[i]}${i === 10 ? "+" : ""}</div>`).join("")}</div>`;
    if (hasLeaflet && soilLayer && map.hasLayer(soilLayer)) {
      html += `<div class="lt" style="margin-top:6px">Zemin sınıfı (Vs30, m/s)</div><div class="row">${[["B", ">760"], ["C", "360–760"], ["D", "180–360"], ["E", "<180"]].map(([c, r]) =>
        `<div class="sw wide" title="${SOIL_TEXT[c]}"><i style="background:${SOIL_COLORS[SOIL_CLASSES.indexOf(c)]};border:1px solid rgba(0,0,0,.12)"></i>${c} <small>${r}</small></div>`).join("")}</div>`;
    }
    $("legend").innerHTML = html;
  }
  renderLegend();

  // ================================================================ çizim
  let pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; render(); });
  }

  function render() {
    const res = M.run(state, exposure);
    lastResult = res;
    const sc = res.scenario, t = res.totals;

    // ---- kontrol etiketleri
    $("magnitudeVal").textContent = state.magnitude.toFixed(1);
    $("depthVal").textContent = state.depthKm + " km";
    $("strikeVal").textContent = state.strikeDeg + "°";
    $("hypoPosVal").textContent = Math.abs(sc.f - 0.5) < 0.01 ? "çift yönlü" : `%${Math.round((1 - sc.f) * 100)} doğrultu yönüne`;
    $("lengthVal").textContent = Math.round(sc.L) + " km";
    $("durationVal").textContent = Math.round(sc.dur) + " sn";
    $("hourVal").textContent = String(state.hour).padStart(2, "0") + ":00";
    $("length").disabled = $("lengthAuto").checked;
    $("duration").disabled = $("durationAuto").checked;
    if ($("lengthAuto").checked) $("length").value = Math.round(sc.L);
    if ($("durationAuto").checked) $("duration").value = Math.round(sc.dur);
    const mixSum = state.mix.weak + state.mix.medium + state.mix.good || 1;
    for (const k of ["weak", "medium", "good"]) $(k + "Val").textContent = "%" + Math.round((100 * state.mix[k]) / mixSum);
    $("coords").textContent = `${state.lat.toFixed(3)}° K, ${state.lon.toFixed(3)}° D`;

    renderMap(res);
    renderHeadline(res);
    renderKpis(res);
    renderSummary(res);
    renderDistrictTable();
    renderUnitTable();
    renderProvinceTable(res);
    updateHash();
  }

  function renderMap(res) {
    if (!hasLeaflet) return;
    const sc = res.scenario;
    epicenter.setLatLng([state.lat, state.lon]);
    faultLayer.setLatLngs(M.faultLine(sc));
    zoneLayer.clearLayers();
    const baseDI = sc.soil === "auto" ? 0 : null;
    for (let lvl = 4; lvl <= 11; lvl++) {
      const d = M.distanceForIntensity(sc, lvl - 0.5, baseDI);
      if (d === null) break;
      L.polygon(M.bufferPolygon(sc, Math.max(d, 0.5), 32), {
        color: MMI_COLORS[lvl], weight: 1, opacity: 0.9, fillColor: MMI_COLORS[lvl], fillOpacity: 0.16, interactive: false,
      }).addTo(zoneLayer);
    }
    const colors = new Uint8Array(U.n);
    for (let i = 0; i < U.n; i++) colors[i] = mmiR(res.unitMmi[i]);
    pointsLayer.setColors(colors);
    $("mapChip").innerHTML = `<b>Mw ${state.magnitude.toFixed(1)}</b> · ${state.depthKm} km derinlik · fay ${Math.round(sc.L)} km · merkezde ${mmiTag(res.epicentralMMI)}`;
  }

  function renderHeadline(res) {
    $("alert").innerHTML = `<i style="background:${ALERT_COLORS[res.alert.key]}"></i>${res.alert.label} alarm — ${res.alert.text}`;
    const a = activePreset && activePreset.actual;
    $("actualNote").innerHTML = a ? `<b>Gerçekleşen:</b> ${esc(a.text)}` : activePreset ? "Varsayımsal senaryo." : "";
  }

  // "24,3 milyar $" -> sayı büyük, birim küçük
  const unit = (s) => s.replace(/^([\d.,]+)\s(.+)$/, '$1<small>$2</small>');
  function renderKpis(res) {
    const t = res.totals;
    const kpis = [
      ["Tahmini can kaybı", unit(num(t.deaths)), `olası aralık ${num(res.deathRange[0])} – ${num(res.deathRange[1])}`, true],
      ["Yaralı", unit(num(t.injured)), "hastane / sahada müdahale"],
      ["Enkaz altında kalan", unit(num(t.trapped)), "arama-kurtarma ihtiyacı"],
      ["Yıkılan bina", unit(num(t.collapsed)), `+ ${num(t.heavy)} ağır hasarlı`],
      ["Barınma ihtiyacı", unit(num(t.homeless)), `≈ ${num(t.homeless / M.PERSONS_PER_HOUSEHOLD)} hane (çadır/konteyner)`],
      ["Doğrudan ekonomik kayıp", unit(usd(t.lossUSD)), `aralık ${usd(res.lossRange[0]).replace(" $", "")} – ${usd(res.lossRange[1])}`],
    ];
    $("kpis").innerHTML = kpis.map(([k, v, r, hero]) =>
      `<div class="kpi${hero ? " hero" : ""}"><div class="k">${k}</div><div class="v">${v}</div><div class="r">${r}</div></div>`).join("");
  }

  const BIN_LABELS = ["0", "1–9", "10–99", "100–999", "1 bin–<br>10 bin", "10 bin–<br>100 bin", "100 bin+"];
  const BIN_STATUS = ["green", "yellow", "yellow", "orange", "red", "red", "red"];
  function renderSummary(res) {
    const t = res.totals;
    // Can kaybı olasılık dağılımı
    const maxP = Math.max(...res.deathBins.map((b) => b.p), 0.01);
    $("chartDeaths").innerHTML = res.deathBins.map((b, i) => {
      const pct = Math.round(b.p * 100);
      return `<div class="col" title="${BIN_LABELS[i].replace("<br>", "")} can kaybı olasılığı: %${(b.p * 100).toFixed(1)}">
        <div class="pct">${b.p >= 0.005 ? "%" + pct : ""}</div>
        <div class="bar" style="height:${(150 * b.p) / maxP}px;background:${ALERT_COLORS[BIN_STATUS[i]]}"></div>
        <div class="lab">${BIN_LABELS[i]}</div></div>`;
    }).join("");

    // Şiddete göre nüfus
    const levels = [];
    for (let i = 12; i >= 4; i--) if (t.exposed[i] > 0 || i <= 7) levels.push(i);
    const maxE = Math.max(1, ...levels.map((i) => t.exposed[i]));
    $("chartExposure").innerHTML = levels.map((i) =>
      `<div class="row" title="${ROMAN[i]} – ${MMI_TEXT[i]}: ${nf.format(Math.round(t.exposed[i]))} kişi">
        <div class="lab">${mmiTag(i)} ${MMI_TEXT[i]}</div>
        <div class="track"><div class="bar" style="width:${(100 * t.exposed[i]) / maxE}%;background:${MMI_COLORS[i]};box-shadow:inset 0 0 0 1px rgba(0,0,0,.1)"></div></div>
        <div class="num">${num(t.exposed[i])}</div></div>`).join("");

    // En çok etkilenen ilçeler
    const top = res.districts.filter((r) => r.deaths >= 0.5).slice(0, 9);
    const maxD = Math.max(1, ...top.map((r) => r.deaths));
    $("chartTop").innerHTML = top.length ? top.map((r) =>
      `<div class="row" title="${esc(r.name)}, ${esc(r.prov)}: ≈${nf.format(Math.round(r.deaths))} can kaybı, şiddet ${r.mmi.toFixed(1)}">
        <div class="lab">${esc(r.name)} <span class="muted">${esc(r.prov)}</span></div>
        <div class="track"><div class="bar" style="width:${(100 * r.deaths) / maxD}%;background:var(--brand)"></div></div>
        <div class="num">${num(r.deaths)}</div></div>`).join("")
      : `<p class="muted">Bu senaryoda can kaybı beklenen ilçe yok.</p>`;

    // Fiziksel büyüklükler
    const sc = res.scenario;
    const kt = res.energyJ / 4.184e12;
    const phys = [
      ["Kırılma uzunluğu", `${Math.round(sc.L)} km ${state.ruptureLengthKm > 0 ? "(elle)" : "(Wells & Coppersmith)"}`],
      ["Sarsıntı süresi", `${Math.round(sc.dur)} sn · beklenen ${Math.round(sc.refDur)} sn`],
      ["Süre etkisi", Math.abs(sc.durShift) < 0.005 ? "nötr" : `hasar eğrisinde ${sc.durShift > 0 ? "+" : ""}${sc.durShift.toFixed(2)} şiddet`],
      ["Merkezde şiddet", `${mmiTag(res.epicentralMMI)} ${MMI_TEXT[mmiR(res.epicentralMMI)]} (${res.epicentralMMI.toFixed(1)})`],
      ["Hissedilme mesafesi", res.feltRadiusKm ? `faydan ≈ ${num(res.feltRadiusKm)} km` : "—"],
      ["Açığa çıkan enerji", `${res.energyJ.toExponential(1).replace(/e\+(\d+)/, " × 10<sup>$1</sup>")} J ≈ ${kt >= 1000 ? num(kt / 1000) + " megaton" : num(kt) + " kiloton"} TNT`],
      ["Beklenen en büyük artçı", `≈ Mw ${res.largestAftershock.toFixed(1)} (Båth yasası)`],
      ["Bina içinde olanlar", `%${Math.round(res.occupancy * 100)} (saat ${String(state.hour).padStart(2, "0")}:00)`],
      ["V+ şiddete maruz nüfus", num(res.totals.exposed.slice(5).reduce((a, b) => a + b, 0))],
    ];
    $("physics").innerHTML = phys.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
  }

  // ---- İlçe tablosu
  const DCOLS = [
    ["name", "İlçe", (r) => `${esc(r.name)}<span class="sub">${esc(r.prov)}</span>`],
    ["pop", "Nüfus", (r) => num(r.pop)],
    ["distKm", "Faya uzaklık", (r) => Math.round(r.distKm) + " km"],
    ["mmi", "Şiddet", (r) => `${mmiTag(r.mmi)} <span class="sub">${r.mmi.toFixed(1)}</span>`],
    ["deaths", "Can kaybı", (r) => num(r.deaths)],
    ["injured", "Yaralı", (r) => num(r.injured)],
    ["trapped", "Enkaz altında", (r) => num(r.trapped)],
    ["collapsed", "Yıkılan bina", (r) => num(r.collapsed)],
    ["heavy", "Ağır hasarlı", (r) => num(r.heavy)],
    ["homeless", "Barınma ihtiyacı", (r) => num(r.homeless)],
    ["lossUSD", "Zarar", (r) => usd(r.lossUSD)],
  ];
  const tableState = { sort: "deaths", asc: false, filter: "", limit: 50 };
  $("districtFilter").addEventListener("input", (e) => { tableState.filter = e.target.value.trim().toLocaleLowerCase("tr"); tableState.limit = 50; renderDistrictTable(); });
  $("moreRows").addEventListener("click", () => { tableState.limit += 100; renderDistrictTable(); });
  $("districtTable").addEventListener("click", (e) => {
    const th = e.target.closest("th[data-k]");
    if (!th) return;
    const k = th.dataset.k;
    if (tableState.sort === k) tableState.asc = !tableState.asc;
    else { tableState.sort = k; tableState.asc = k === "name" || k === "distKm"; }
    renderDistrictTable();
  });

  function renderDistrictTable() {
    if (!lastResult) return;
    const { sort, asc, filter, limit } = tableState;
    let rows = lastResult.districts;
    if (filter) rows = rows.filter((r) => (r.name + " " + r.prov).toLocaleLowerCase("tr").includes(filter));
    rows = [...rows].sort((a, b) => {
      const v = sort === "name" ? a.name.localeCompare(b.name, "tr") : a[sort] - b[sort];
      return asc ? v : -v;
    });
    const shown = rows.slice(0, limit);
    $("districtTable").innerHTML =
      `<thead><tr>${DCOLS.map(([k, h]) => `<th data-k="${k}" class="${sort === k ? "sorted" + (asc ? " asc" : "") : ""}">${h}</th>`).join("")}</tr></thead>
       <tbody>${shown.map((r) => `<tr>${DCOLS.map(([, , f]) => `<td>${f(r)}</td>`).join("")}</tr>`).join("")}</tbody>`;
    $("districtInfo").textContent = `${rows.length} ilçeden ${shown.length} gösteriliyor`;
    $("moreRows").style.display = rows.length > limit ? "" : "none";
  }

  // ---- Mahalle / köy tablosu
  const UCOLS = [
    ["name", "Mahalle / köy", (r) => `${esc(r.name)}${r.village ? '<span class="tag">köy</span>' : ""}<span class="sub">${esc(r.district)}, ${esc(r.prov)}</span>${r.located ? "" : '<span class="tag warn" title="Konumu bulunamadı; ilçe merkezinde hesaplandı">≈ konum</span>'}`],
    ["pop", "Nüfus", (r) => num(r.pop)],
    ["distKm", "Faya uzaklık", (r) => Math.round(r.distKm) + " km"],
    ["vs30", "Zemin", (r) => r.soilClass ? `${soilTag(r)} <span class="sub">${Math.round(r.vs30)} m/s</span>` : "—"],
    ["mmi", "Şiddet", (r) => `${mmiTag(r.mmi)} <span class="sub">${r.mmi.toFixed(1)}</span>`],
    ["deaths", "Can kaybı", (r) => num(r.deaths)],
    ["injured", "Yaralı", (r) => num(r.injured)],
    ["trapped", "Enkaz altında", (r) => num(r.trapped)],
    ["collapsed", "Yıkılan bina", (r) => num(r.collapsed)],
    ["heavy", "Ağır hasarlı", (r) => num(r.heavy)],
    ["homeless", "Barınma ihtiyacı", (r) => num(r.homeless)],
    ["lossUSD", "Zarar", (r) => usd(r.lossUSD)],
  ];
  const unitKey = Array.from({ length: U.n }, (_, i) => {
    const d = exposure.districts[U.district[i]];
    return trLow(`${U.name[i]} ${d.name} ${d.prov}`);
  });
  const unitState = { sort: "deaths", asc: false, filter: "", limit: 50 };
  $("unitFilter").addEventListener("input", (e) => { unitState.filter = trLow(e.target.value.trim()); unitState.limit = 50; renderUnitTable(); });
  $("moreUnits").addEventListener("click", () => { unitState.limit += 100; renderUnitTable(); });
  $("unitTable").addEventListener("click", (e) => {
    const th = e.target.closest("th[data-k]");
    if (th) {
      const k = th.dataset.k;
      if (unitState.sort === k) unitState.asc = !unitState.asc;
      else { unitState.sort = k; unitState.asc = k === "name" || k === "distKm" || k === "vs30"; }
      return renderUnitTable();
    }
    const tr = e.target.closest("tr[data-i]");
    if (tr && hasLeaflet) {
      const i = +tr.dataset.i;
      map.setView([U.lat[i], U.lon[i]], 12);
      $("map").scrollIntoView({ behavior: "smooth", block: "center" });
    }
  });

  function renderUnitTable() {
    if (!lastResult) return;
    if (!$("tab-units").classList.contains("active")) { renderUnitTable.dirty = true; return; }
    renderUnitTable.dirty = false;
    const res = lastResult, { sort, asc, filter, limit } = unitState;
    const NM = Object.keys(res.metricIndex).length, mi = res.metricIndex[sort];
    const val = sort === "mmi" ? (i) => res.unitMmi[i] : sort === "distKm" ? (i) => res.unitDist[i]
      : sort === "pop" ? (i) => U.pop[i] : sort === "vs30" ? (i) => U.vs30[i] || 0 : mi != null ? (i) => res.unitMetrics[i * NM + mi] : null;
    let idx = [];
    for (let i = 0; i < U.n; i++) if (!filter || unitKey[i].includes(filter)) idx.push(i);
    if (val) idx.sort((a, b) => (asc ? val(a) - val(b) : val(b) - val(a)) || res.unitMmi[b] - res.unitMmi[a]);
    else idx.sort((a, b) => (asc ? 1 : -1) * U.name[a].localeCompare(U.name[b], "tr"));
    const rows = idx.slice(0, limit).map(res.unitRow);
    $("unitTable").innerHTML =
      `<thead><tr>${UCOLS.map(([k, h]) => `<th data-k="${k}" class="${sort === k ? "sorted" + (asc ? " asc" : "") : ""}">${h}</th>`).join("")}</tr></thead>
       <tbody>${rows.map((r) => `<tr data-i="${r.i}" title="Haritada göster">${UCOLS.map(([, , f]) => `<td>${f(r)}</td>`).join("")}</tr>`).join("")}</tbody>`;
    $("unitInfo").textContent = `${nf.format(idx.length)} mahalle/köyden ${rows.length} gösteriliyor · satıra tıklayınca haritada açılır`;
    $("moreUnits").style.display = idx.length > limit ? "" : "none";
  }

  function renderProvinceTable(res) {
    const rows = res.provinces.filter((p) => p.maxMmi >= 4.5 || p.deaths >= 0.5);
    $("provinceTable").innerHTML = `<thead><tr><th>İl</th><th>Nüfus</th><th>Faya uzaklık</th><th>En yüksek şiddet</th><th>Can kaybı</th><th>Yaralı</th>
      <th>Enkaz altında</th><th>Yıkılan bina</th><th>Ağır hasarlı</th><th>Barınma ihtiyacı</th><th>Zarar</th></tr></thead><tbody>` +
      (rows.length ? rows.map((p) => `<tr><td>${esc(p.name)}</td><td>${num(p.pop)}</td><td>${Math.round(p.distKm)} km</td><td>${mmiTag(p.maxMmi)}</td>
        <td>${num(p.deaths)}</td><td>${num(p.injured)}</td><td>${num(p.trapped)}</td><td>${num(p.collapsed)}</td><td>${num(p.heavy)}</td>
        <td>${num(p.homeless)}</td><td>${usd(p.lossUSD)}</td></tr>`).join("")
        : `<tr><td colspan="11" class="l muted">Hiçbir ilde V veya üzeri şiddet beklenmiyor.</td></tr>`) + "</tbody>";
  }

  // ---- sekmeler
  document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("active", x === b));
    document.querySelectorAll(".tabpanel").forEach((p) => p.classList.toggle("active", p.id === "tab-" + b.dataset.tab));
    if (b.dataset.tab === "units" && renderUnitTable.dirty !== false) renderUnitTable();
  }));

  // ---- Yöntem sekmesi: sabitler, bina stoku ve kalibrasyon tablosu
  function renderMethod() {
    const C = M.CONSTANTS;
    $("vsRef").textContent = C.VS30_REF;
    $("vsCoef").textContent = C.VS30_COEF.toLocaleString("tr-TR");
    $("basinCap").textContent = C.BASIN_VS30_CAP;
    const sp = exposure.soilPop, spT = Object.values(sp).reduce((a, b) => a + b, 0) || 1;
    $("soilShare").textContent = ["B", "C", "D", "E"].map((c) => `${c} %${((100 * sp[c]) / spT).toFixed(0)}`).join(", ");
    $("lethC").textContent = C.LETHALITY_COLLAPSE;
    $("lethH").textContent = C.LETHALITY_HEAVY;
    $("ppb").textContent = C.PERSONS_PER_BUILDING;
    $("vpp").textContent = nf.format(C.VALUE_PER_PERSON_USD);
    $("sInter").textContent = C.SIGMA_INTER;
    $("sIntra").textContent = C.SIGMA_INTRA;
    $("sLoss").textContent = C.SIGMA_LOSS_MODEL;
    $("districtCount").textContent = `${nf.format(U.n)} mahalle ve köy · ${nf.format(exposure.districts.length)} ilçe`;
    $("unitCount").textContent = nf.format(U.n);
    $("locatedShare").textContent = "%" + (exposure.locatedShare * 100).toFixed(1);
    $("totalPop").textContent = (exposure.totalPop / 1e6).toLocaleString("tr-TR", { maximumFractionDigits: 1 }) + " milyon";
    $("mixTable").innerHTML = `<thead><tr><th>Bölge</th><th>Kent mahallesi (zayıf/orta/iyi)</th><th>Köy</th></tr></thead><tbody>` +
      Object.keys(M.REGION_MIX).map((r) => { const m = M.defaultMix(r, 1e6, false), k = M.defaultMix(r, 1e6, true); return `<tr><td>${r}</td><td>%${m.weak} / %${m.medium} / %${m.good}</td><td>%${k.weak} / %${k.medium} / %${k.good}</td></tr>`; }).join("") + "</tbody>";
    $("calibTable").innerHTML = `<thead><tr><th>Deprem</th><th>Model</th><th>Olası aralık</th><th>Gerçekleşen</th></tr></thead><tbody>` +
      PRESETS.filter((p) => p.actual).map((p) => {
        const r = M.run(p, exposure);
        return `<tr><td>${esc(p.name)}</td><td>${num(r.totals.deaths)}</td><td>${num(r.deathRange[0])} – ${num(r.deathRange[1])}</td><td><b>${num(p.actual.deaths)}</b></td></tr>`;
      }).join("") + "</tbody>";
  }

  // ================================================================ paylaşım / dışa aktarma
  const HASH_KEYS = { lat: "lat", lon: "lon", magnitude: "m", depthKm: "d", strikeDeg: "s", hypoPos: "f", ruptureLengthKm: "L", durationS: "D", hour: "t", soil: "z", mixMode: "b" };
  let hashTimer;
  function updateHash() {
    clearTimeout(hashTimer);
    hashTimer = setTimeout(() => {
      const q = new URLSearchParams();
      if (activePreset) q.set("p", activePreset.id);
      else {
        for (const [k, s] of Object.entries(HASH_KEYS)) q.set(s, typeof state[k] === "number" ? +state[k].toFixed(3) : state[k]);
        if (state.mixMode === "manual") q.set("mix", [state.mix.weak, state.mix.medium, state.mix.good].join(","));
      }
      history.replaceState(null, "", "#" + q.toString());
    }, 250);
  }
  function loadHash() {
    const q = new URLSearchParams(location.hash.slice(1));
    if (q.has("p")) { const p = PRESETS.find((x) => x.id === q.get("p")); if (p) { applyPreset(p); return true; } }
    if (!q.has("m")) return false;
    applyPreset(PRESETS[0], { fit: false });
    for (const [k, s] of Object.entries(HASH_KEYS)) if (q.has(s)) state[k] = ["soil", "mixMode"].includes(k) ? q.get(s) : +q.get(s);
    if (q.has("mix")) { const [w, m, g] = q.get("mix").split(",").map(Number); state.mix = { weak: w, medium: m, good: g }; }
    if (!M.SOILS[state.soil]) state.soil = "auto";
    activePreset = null;
    syncControls();
    render();
    fitToScenario();
    return true;
  }

  $("btnShare").addEventListener("click", async () => {
    updateHash();
    await new Promise((r) => setTimeout(r, 300));
    try { await navigator.clipboard.writeText(location.href); toast("Senaryo bağlantısı kopyalandı"); }
    catch { toast("Bağlantı adres çubuğunda — elle kopyalayın"); }
  });
  $("btnPrint").addEventListener("click", () => window.print());
  $("btnCsv").addEventListener("click", () => {
    const cols = ["prov", "district", "name", "village", "pop", "distKm", "mmi", "deaths", "injured", "trapped", "collapsed", "heavy", "moderate", "homeless", "lossUSD", "vs30", "soilClass", "located"];
    const head = ["il", "ilce", "mahalle_koy", "tur", "nufus", "faya_uzaklik_km", "siddet_mmi", "can_kaybi", "yarali", "enkaz_altinda", "yikilan_bina", "agir_hasarli_bina", "orta_hasarli_bina", "barinma_ihtiyaci", "zarar_usd", "vs30_m_s", "zemin_sinifi", "konum_eslesti"];
    const lines = [head.join(";")];
    for (let i = 0; i < U.n; i++) {
      if (lastResult.unitMmi[i] < 4) continue;
      const r = lastResult.unitRow(i);
      lines.push(cols.map((c) => {
        const v = r[c];
        if (c === "village") return v ? "koy" : "mahalle";
        if (c === "located") return v ? 1 : 0;
        if (v == null || (typeof v === "number" && isNaN(v))) return "";
        if (typeof v === "number") return c === "mmi" || c === "distKm" ? v.toFixed(1).replace(".", ",") : Math.round(v);
        return `"${String(v).replace(/"/g, '""')}"`;
      }).join(";"));
    }
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `deprem-senaryo-Mw${state.magnitude.toFixed(1)}-mahalleler.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(`${nf.format(lines.length - 1)} mahalle/köy CSV olarak indirildi`);
  });

  // ================================================================ başlat
  renderMethod();
  if (!loadHash()) applyPreset(PRESETS[0]);
})();
