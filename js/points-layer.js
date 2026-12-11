/*
 * On binlerce noktayı tek tuvale çizen hafif Leaflet katmanı.
 * Noktalar renk indeksine göre gruplanıp toplu çizilir; fare ile en yakın nokta bulunur.
 */
(function () {
  "use strict";
  if (!window.L) return;
  const DEG = Math.PI / 180;

  window.PointsLayer = L.Layer.extend({
    // data: { n, lat: Float64Array, lon: Float64Array, pop: Float64Array }
    // opts: { palette: [renk...], tooltip: (i) => html }
    initialize(data, opts) {
      this._d = data;
      this._palette = opts.palette;
      this._tooltipFn = opts.tooltip;
      this._color = new Uint8Array(data.n);
      // Web Mercator koordinatları (zoom 0, 256 px dünya)
      this._mx = new Float64Array(data.n);
      this._my = new Float64Array(data.n);
      for (let i = 0; i < data.n; i++) {
        this._mx[i] = (256 * (data.lon[i] + 180)) / 360;
        this._my[i] = 256 * (0.5 - Math.log(Math.tan(Math.PI / 4 + (data.lat[i] * DEG) / 2)) / (2 * Math.PI));
      }
      this._sqrtPop = data.pop.map(Math.sqrt);
    },

    onAdd(map) {
      this._map = map;
      this._canvas = L.DomUtil.create("canvas", "leaflet-zoom-hide points-layer");
      this._canvas.style.pointerEvents = "none";
      map.getPane("overlayPane").appendChild(this._canvas);
      map.on("moveend zoomend resize viewreset", this.redraw, this);
      map.on("mousemove", this._onMove, this);
      map.on("mouseout zoomstart", this._hideTip, this);
      this.redraw();
    },

    onRemove(map) {
      L.DomUtil.remove(this._canvas);
      map.off("moveend zoomend resize viewreset", this.redraw, this);
      map.off("mousemove", this._onMove, this);
      map.off("mouseout zoomstart", this._hideTip, this);
      this._hideTip();
    },

    // colorIndex: Uint8Array (palet indeksi); büyük indeks üstte çizilir
    setColors(colorIndex) {
      this._color = colorIndex;
      if (this._map) this.redraw();
    },

    _radius(i, zoom) {
      const s = 0.012 * Math.pow(2, (zoom - 6) * 0.6);
      return Math.min(16, Math.max(zoom >= 9 ? 2 : 1.3, this._sqrtPop[i] * s));
    },

    redraw() {
      const map = this._map;
      if (!map) return;
      const size = map.getSize();
      const dpr = window.devicePixelRatio || 1;
      const c = this._canvas;
      L.DomUtil.setPosition(c, map.containerPointToLayerPoint([0, 0]));
      c.width = size.x * dpr;
      c.height = size.y * dpr;
      c.style.width = size.x + "px";
      c.style.height = size.y + "px";
      const ctx = c.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const zoom = map.getZoom();
      const scale = Math.pow(2, zoom);
      const min = map.getPixelBounds().min;
      const n = this._d.n;
      const px = (this._px = new Float32Array(n));
      const py = (this._py = new Float32Array(n));
      const pr = (this._pr = new Float32Array(n));
      const buckets = this._palette.map(() => []);
      for (let i = 0; i < n; i++) {
        const x = this._mx[i] * scale - min.x, y = this._my[i] * scale - min.y;
        px[i] = x; py[i] = y;
        if (x < -20 || y < -20 || x > size.x + 20 || y > size.y + 20) { pr[i] = 0; continue; }
        pr[i] = this._radius(i, zoom);
        buckets[this._color[i]].push(i);
      }
      // Fare ile arama için ızgara
      const CELL = 16;
      const grid = (this._grid = new Map());
      ctx.lineWidth = zoom >= 9 ? 0.8 : 0.5;
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      buckets.forEach((idx, b) => {
        if (!idx.length) return;
        ctx.fillStyle = this._palette[b];
        ctx.beginPath();
        // küçükler önce, büyükler üstte kalmasın diye nüfusa göre azalan sırada
        idx.sort((a, c2) => pr[c2] - pr[a]);
        for (const i of idx) {
          ctx.moveTo(px[i] + pr[i], py[i]);
          ctx.arc(px[i], py[i], pr[i], 0, 2 * Math.PI);
          const key = ((px[i] / CELL) | 0) * 4096 + ((py[i] / CELL) | 0);
          let a = grid.get(key);
          if (!a) grid.set(key, (a = []));
          a.push(i);
        }
        ctx.fill();
        if (zoom >= 7) ctx.stroke();
      });
    },

    _onMove(e) {
      if (this._moveRaf) return;
      const p = e.containerPoint;
      this._moveRaf = requestAnimationFrame(() => {
        this._moveRaf = null;
        const i = this._nearest(p.x, p.y);
        if (i < 0) return this._hideTip();
        if (i === this._tipIndex) return;
        this._tipIndex = i;
        const ll = [this._d.lat[i], this._d.lon[i]];
        if (!this._tip) this._tip = L.tooltip({ direction: "top", offset: [0, -6], className: "point-tip" });
        this._tip.setLatLng(ll).setContent(this._tooltipFn(i));
        if (!this._map.hasLayer(this._tip)) this._tip.addTo(this._map);
      });
    },

    _nearest(x, y) {
      if (!this._grid) return -1;
      const CELL = 16, cx = (x / CELL) | 0, cy = (y / CELL) | 0;
      let best = -1, bd = Infinity;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const a = this._grid.get((cx + dx) * 4096 + (cy + dy));
        if (!a) continue;
        for (const i of a) {
          const d = Math.hypot(this._px[i] - x, this._py[i] - y);
          if (d <= Math.max(this._pr[i] + 2, 6) && d < bd) { bd = d; best = i; }
        }
      }
      return best;
    },

    _hideTip() {
      this._tipIndex = -1;
      if (this._tip && this._map && this._map.hasLayer(this._tip)) this._map.removeLayer(this._tip);
    },
  });
})();
