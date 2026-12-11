// Hazır senaryoları çalıştırıp gerçekleşen değerlerle karşılaştırır: node tools/calibrate.js
const M = require("../js/model.js");
const { PRESETS, SOFT_SOIL } = require("../js/data.js");
const { DISTRICTS, REGIONS } = require("../js/districts.js");
const NB = process.argv.includes("--ilce") ? null : require("../js/neighborhoods.js");

const fmt = (n) => Math.round(n).toLocaleString("tr-TR");
const names = new Set(DISTRICTS.map((d) => d[0] + "/" + d[1]));
const unknown = SOFT_SOIL.filter((s) => !names.has(s));
if (unknown.length) console.log("Bilinmeyen zemin ilçeleri:", unknown.join(", "));

const exposure = M.buildExposure(DISTRICTS, REGIONS, SOFT_SOIL, NB);
console.log(`Düzey: ${exposure.level}, birim: ${exposure.units.n}, nüfus: ${fmt(exposure.totalPop)}, konumu eşleşen: %${(exposure.locatedShare * 100).toFixed(1)}`);
for (const p of PRESETS) {
  const t0 = Date.now();
  const r = M.run(p, exposure);
  const ms = Date.now() - t0;
  const t = r.totals;
  console.log(`\n${p.name} ${p.short}  (${ms} ms)`);
  console.log(`  Ölü=${fmt(t.deaths)} [${fmt(r.deathRange[0])}–${fmt(r.deathRange[1])}]  Gerçek=${p.actual ? fmt(p.actual.deaths) : "-"}  Yaralı=${fmt(t.injured)}  Enkaz=${fmt(t.trapped)}  Yıkık=${fmt(t.collapsed)}  Zarar=${(t.lossUSD / 1e9).toFixed(1)} mr$`);
  console.log("  " + r.districts.slice(0, 5).map((x) => `${x.prov}/${x.name} ${x.mmi.toFixed(1)} ${fmt(x.deaths)}`).join(" | "));
}
