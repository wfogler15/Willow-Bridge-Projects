// Market Map upgrade (Dec 2026): modern base map, rent heat layer, sale comps layer, pin labels, and a draw tool
// that totals whatever is inside the outline (and can turn it into a comp set). All math runs in the browser.
(() => {
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const E = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const n0 = (v) => (v == null || isNaN(v) ? '—' : Math.round(v).toLocaleString('en-US'));
  const psf = (v) => (v == null || isNaN(v) ? '—' : '$' + (+v).toFixed(2));
  const usdK = (v) => (v == null || isNaN(v) ? '—' : v >= 1e6 ? '$' + (v / 1e6).toFixed(v >= 1e7 ? 0 : 1) + 'M' : '$' + Math.round(v / 1000) + 'K');
  const HEAT = ['#fbe7c6', '#f6c27f', '#ef9550', '#dc6236', '#b93a3a', '#86203f'];
  let M = null, built = false, heat = null, sales = null, labels = null, drawn = null, panel = null;

  // ---------- data on the map ----------
  const props = () => (typeof mmMarkers !== 'undefined' ? [...mmMarkers.values()].map((m) => m._wbP).filter(Boolean) : []);
  const occ = (p) => (p.vacancy == null ? null : 100 - p.vacancy);
  const isExisting = (p) => p.status === 'Existing';
  const isProp = (p) => typeof isPlannedProposed === 'function' && isPlannedProposed(p);
  const wksFree = (p) => { try { const c = concessionStats(p); return c && c.weeksFree != null ? c.weeksFree : null; } catch (e) { return null; } };
  const effSF = (p) => { try { const c = concessionStats(p); if (c.source === 'entered') return c.eff != null && p.avgUnitSF ? c.eff / p.avgUnitSF : null; } catch (e) {} return p.avgEffectiveSF; };
  const allSales = () => { try { return getAllComps('investment').filter((c) => c.lat != null && c.lng != null && !isNaN(c.lat)); } catch (e) { return []; } };
  const ym = (d) => { const s = String(d || '').slice(0, 7); const [y, m] = s.split('-'); return y && m ? MON[+m - 1] + ' ' + y : ''; };
  const ppu = (c) => c.pricePerUnit || (c.salePrice && c.units ? c.salePrice / c.units : null);

  // ---------- modern base map: OpenFreeMap Positron, quieter and cooler ----------
  function modernize(st) {
    const s = JSON.parse(JSON.stringify(st));
    s.layers = s.layers.filter((l) => !/poi|housenumber|aeroway|transit|rail|boundary_3|mountain_peak/.test(l.id));
    for (const l of s.layers) {
      const p = (l.paint = l.paint || {}), id = l.id;
      if (l.type === 'background') p['background-color'] = '#f4f4f7';
      else if (/water/.test(id) && l.type === 'fill') p['fill-color'] = '#dbe4ef';
      else if (/water/.test(id) && l.type === 'line') p['line-color'] = '#cfd9e6';
      else if (/park|landcover|landuse|wood|grass/.test(id) && l.type === 'fill') { p['fill-color'] = '#e8eee6'; p['fill-opacity'] = 0.7; }
      else if (/building/.test(id) && l.type === 'fill') { p['fill-color'] = '#e6e5ec'; p['fill-outline-color'] = '#d9d7e2'; }
      else if (/(road|highway|bridge|tunnel)/.test(id) && l.type === 'line') {
        const big = /motorway|trunk|primary/.test(id);
        p['line-color'] = /casing/.test(id) ? '#e1e0e8' : big ? '#ffffff' : '#fdfdfe';
        if (/casing/.test(id)) p['line-opacity'] = 0.9;
      }
      if (l.type === 'symbol' && l.layout && l.layout['text-field']) {
        p['text-color'] = /place|city|town/.test(id) ? '#4d4a5c' : '#8a8799';
        p['text-halo-color'] = 'rgba(244,244,247,0.95)'; p['text-halo-width'] = 1.4;
      }
    }
    return s;
  }
  function modernLayer() {
    if (!(typeof wbHasGL === 'function' && wbHasGL())) return wbLightLayer();
    const layer = wbGL(WB_OFM + 'positron');
    fetch(WB_OFM + 'positron').then((r) => r.json()).then((st) => {
      const style = modernize(st);
      const apply = () => { try { const gl = layer.getMaplibreMap && layer.getMaplibreMap(); if (gl) gl.setStyle(style); else setTimeout(apply, 300); } catch (e) {} };
      apply();
      layer.on && layer.on('add', apply);
    }).catch(() => {});
    return layer;
  }

  // ---------- rent heat: a smooth rent surface (unit-weighted kernel average of asking $/SF), faded where there's no data ----------
  const RAMP = [[0, [254, 240, 210]], [0.25, [250, 196, 120]], [0.5, [240, 135, 72]], [0.75, [208, 72, 62]], [1, [128, 26, 70]]];
  const rampAt = (t) => { t = Math.max(0, Math.min(1, t)); for (let i = 1; i < RAMP.length; i++) if (t <= RAMP[i][0]) { const [a0, c0] = RAMP[i - 1], [a1, c1] = RAMP[i], f = (t - a0) / (a1 - a0); return c0.map((v, k) => Math.round(v + (c1[k] - v) * f)); } return RAMP[RAMP.length - 1][1]; };
  let heatDom = null;
  const HeatLayer = L.Layer.extend({
    onAdd(map) { this._c = L.DomUtil.create('canvas', 'mmx-heat'); map.getPane('mmHeat').appendChild(this._c); map.on('moveend zoomend resize', this._draw, this); map.on('zoomstart', this._hide, this); this._draw(); },
    onRemove(map) { map.off('moveend zoomend resize', this._draw, this); map.off('zoomstart', this._hide, this); this._c.remove(); legend(); },
    _hide() { if (this._c) this._c.style.opacity = 0; },
    _draw() {
      const map = this._map; if (!map) return;
      const size = map.getSize(), c = this._c, tl = map.containerPointToLayerPoint([0, 0]);
      L.DomUtil.setPosition(c, tl); c.width = size.x; c.height = size.y; c.style.width = size.x + 'px'; c.style.height = size.y + 'px';
      const pts = [];
      for (const p of props()) {
        if (!isExisting(p) || !p.avgAskingSF || !p.units || p.lat == null) continue;
        const cp = map.latLngToContainerPoint([p.lat, p.lng]); pts.push({ x: cp.x, y: cp.y, v: +p.avgAskingSF, w: p.units * (p.avgUnitSF || 900) });
      }
      if (pts.length < 3) { legend(); return; }
      const vals = pts.map((q) => q.v).sort((a, b) => a - b), lo = vals[Math.floor(vals.length * 0.05)], hi = vals[Math.floor(vals.length * 0.95)] || lo + 0.01;
      // smoothing radius ~1.1 mi on the ground, kept between 14 and 70 screen pixels
      const mpp = 40075016.7 * Math.cos((map.getCenter().lat * Math.PI) / 180) / (256 * Math.pow(2, map.getZoom()));
      const sig = Math.max(9, Math.min(38, 1000 / mpp)), R = sig * 2.6, step = 3;
      const gw = Math.ceil(size.x / step), gh = Math.ceil(size.y / step), cell = R, buckets = new Map();
      for (const q of pts) { const k = Math.floor(q.x / cell) + ',' + Math.floor(q.y / cell); (buckets.get(k) || buckets.set(k, []).get(k)).push(q); }
      const off = document.createElement('canvas'); off.width = gw; off.height = gh;
      const ctx = off.getContext('2d'), img = ctx.createImageData(gw, gh), d = img.data, s2 = 2 * sig * sig;
      let wmax = 0; const W = new Float32Array(gw * gh), V = new Float32Array(gw * gh);
      for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
        const x = gx * step + step / 2, y = gy * step + step / 2, bx = Math.floor(x / cell), by = Math.floor(y / cell);
        let sw = 0, sv = 0;
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
          const arr = buckets.get((bx + i) + ',' + (by + j)); if (!arr) continue;
          for (const q of arr) { const dx = q.x - x, dy = q.y - y, dd = dx * dx + dy * dy; if (dd > R * R) continue; const w = q.w * Math.exp(-dd / s2); sw += w; sv += w * q.v; }
        }
        const k = gy * gw + gx; W[k] = sw; V[k] = sw ? sv / sw : 0; if (sw > wmax) wmax = sw;
      }
      const wref = wmax * 0.04;
      for (let k = 0; k < W.length; k++) {
        if (!W[k]) continue;
        const a = Math.min(1, W[k] / wref), t = Math.round(((V[k] - lo) / (hi - lo)) * 9) / 9, col = rampAt(t);   // 10 bands, like contour lines
        d[k * 4] = col[0]; d[k * 4 + 1] = col[1]; d[k * 4 + 2] = col[2]; d[k * 4 + 3] = a < 0.08 ? 0 : Math.round(205 * Math.pow(a, 0.45));
      }
      ctx.putImageData(img, 0, 0);
      const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.filter = 'blur(1.5px)'; g.drawImage(off, 0, 0, gw * step, gh * step); g.filter = 'none';
      c.style.opacity = 1;
      legend(lo, hi);
    },
  });
  function drawHeat() { if (heat && M.hasLayer(heat)) heat._draw(); }
  function legend(lo, hi) {
    let el = M.getContainer().querySelector('.mmx-heatkey');
    if (lo == null || !heat || !M.hasLayer(heat)) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.className = 'mmx-heatkey'; M.getContainer().appendChild(el); }
    const g = RAMP.map(([t, c]) => `rgb(${c.join(',')}) ${t * 100}%`).join(',');
    el.innerHTML = `<div class="t">Asking rent · $/SF</div><div class="bar" style="background:linear-gradient(90deg,${g})"></div><div class="ends"><span>${psf(lo)}</span><span>${psf((lo + hi) / 2)}</span><span>${psf(hi)}+</span></div><div class="s">Blended from nearby properties, weighted by size</div>`;
  }

  // ---------- sale comps ----------
  function drawSales() {
    if (!sales) return;
    sales.clearLayers();
    for (const c of allSales()) {
      const v = ppu(c), big = c.salePrice ? Math.min(18, Math.max(11, Math.sqrt(c.salePrice / 1e6) * 2.4)) : 13;
      const icon = L.divIcon({ className: 'mmx-sale', html: `<span style="width:${big}px;height:${big}px"></span>`, iconSize: [big, big], iconAnchor: [big / 2, big / 2] });
      const m = L.marker([c.lat, c.lng], { icon, pane: 'mmSales', keyboard: false });
      m.bindTooltip(`<div class="mmh-t">${E(c.name || 'Sale')}</div><div class="mmh-s">Sold ${E(ym(c.saleDate))}${c.buyer ? ' · ' + E(c.buyer) : ''}</div><div class="mmh-b"><b>${usdK(c.salePrice)}</b>${v ? ` <span>${usdK(v)}/unit</span>` : ''}${c.units ? ` <span>· ${n0(c.units)} units</span>` : ''}</div>`, { className: 'mm-hover', direction: 'top', offset: [0, -8], opacity: 1 });
      m.on('click', () => { try { const ref = c._isCustom ? { customId: c.id } : { builtinIdx: c._builtinIdx }; openSaleCompDetail('investment', ref); } catch (e) {} });
      m._wbSale = c; m.addTo(sales);
    }
    refreshLabels();
  }

  // ---------- labels on pins once zoomed in ----------
  function refreshLabels() {
    if (!labels) return;
    labels.clearLayers();
    if (!M.hasLayer(labels) || M.getZoom() < 15) return;
    const b = M.getBounds().pad(0.05); let n = 0;
    if (state.props) for (const m of mmMarkers.values()) {
      if (n > 220) break;
      const ll = m.getLatLng(); if (!b.contains(ll)) continue;
      if (propertyMarkerLayer && propertyMarkerLayer.getVisibleParent && propertyMarkerLayer.getVisibleParent(m) !== m) continue;
      const p = m._wbP, o = occ(p);
      const txt = isExisting(p) ? [p.avgAskingSF ? psf(p.avgAskingSF) : null, o != null ? Math.round(o) + '%' : null].filter(Boolean).join(' · ') : (isProp(p) ? 'Proposed' : 'UC') + (p.yearBuilt ? ' · ' + p.yearBuilt : '');
      const nm = String(p.name || '').length > 22 ? String(p.name).slice(0, 21) + '…' : p.name || '';
      L.marker(ll, { pane: 'mmLabels', interactive: false, keyboard: false, icon: L.divIcon({ className: 'mmx-lab', html: `<b>${E(nm)}</b>${txt ? `<span>${E(txt)}</span>` : ''}`, iconSize: null, iconAnchor: [-12, 14] }) }).addTo(labels); n++;
    }
    if (sales && M.hasLayer(sales)) for (const m of sales.getLayers()) {
      const c = m._wbSale; if (!c || !b.contains(m.getLatLng())) continue; const v = ppu(c);
      L.marker(m.getLatLng(), { pane: 'mmLabels', interactive: false, keyboard: false, icon: L.divIcon({ className: 'mmx-lab sale', html: `<b>Sold ${E(ym(c.saleDate))}</b><span>${v ? usdK(v) + '/unit' : usdK(c.salePrice)}</span>`, iconSize: null, iconAnchor: [-14, 14] }) }).addTo(labels);
    }
  }

  // ---------- draw an outline, get the numbers ----------
  function inPoly(ll, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.lat > ll.lat) !== (b.lat > ll.lat) && ll.lng < ((b.lng - a.lng) * (ll.lat - a.lat)) / (b.lat - a.lat) + a.lng) inside = !inside;
    }
    return inside;
  }
  function startDraw(btn) {
    clearDraw();
    const map = M, el = map.getContainer();
    el.classList.add('mmx-drawing'); btn.classList.add('on');
    map.dragging.disable(); map.doubleClickZoom.disable();
    let pts = [], line = null, down = false;
    const tip = document.createElement('div'); tip.className = 'mmx-tip'; tip.textContent = 'Press and drag to draw around an area'; el.appendChild(tip);
    const ll = (e) => map.mouseEventToLatLng(e.touches ? e.touches[0] : e);
    const onDown = (e) => { if (e.target.closest('.leaflet-control, .mm-search, .mmx-panel')) return; e.preventDefault(); down = true; pts = [ll(e)]; line = L.polyline(pts, { color: '#432890', weight: 2.5, dashArray: '6 6', pane: 'mmDraw' }).addTo(map); };
    const onMove = (e) => { if (!down) return; const p = ll(e); const last = pts[pts.length - 1]; if (map.latLngToContainerPoint(p).distanceTo(map.latLngToContainerPoint(last)) > 4) { pts.push(p); line.setLatLngs(pts); } };
    const onUp = () => {
      if (!down) return; down = false;
      cleanup();
      if (line) map.removeLayer(line);
      if (pts.length < 6) { tip.remove(); return; }
      drawn = L.polygon(pts, { color: '#432890', weight: 2, fillColor: '#432890', fillOpacity: 0.07, pane: 'mmDraw', interactive: false }).addTo(map);
      showStats(pts);
    };
    function cleanup() {
      el.removeEventListener('mousedown', onDown); el.removeEventListener('touchstart', onDown);
      window.removeEventListener('mousemove', onMove); window.removeEventListener('touchmove', onMove);
      window.removeEventListener('mouseup', onUp); window.removeEventListener('touchend', onUp);
      el.classList.remove('mmx-drawing'); btn.classList.remove('on'); tip.remove();
      map.dragging.enable(); map.doubleClickZoom.enable();
    }
    el.addEventListener('mousedown', onDown); el.addEventListener('touchstart', onDown, { passive: false });
    window.addEventListener('mousemove', onMove); window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('mouseup', onUp); window.addEventListener('touchend', onUp);
    startDraw.cancel = () => { cleanup(); if (line) map.removeLayer(line); };
  }
  function clearDraw() {
    if (startDraw.cancel) { startDraw.cancel(); startDraw.cancel = null; }
    if (drawn) { M.removeLayer(drawn); drawn = null; }
    if (panel) { panel.remove(); panel = null; }
    M.getContainer().classList.remove('mmx-has-panel');
  }
  function showStats(poly) {
    const inside = props().filter((p) => p.lat != null && inPoly(L.latLng(p.lat, p.lng), poly));
    const ex = inside.filter(isExisting), uc = inside.filter((p) => !isExisting(p) && !isProp(p)), pr = inside.filter((p) => !isExisting(p) && isProp(p));
    const lu = ex.filter((p) => (typeof wbIsLeaseUp === 'function' ? wbIsLeaseUp(p) : false)), stab = ex.filter((p) => !lu.includes(p));
    const u = (a) => a.reduce((t, p) => t + (p.units || 0), 0);
    const wav = (a, f) => { let s = 0, w = 0; a.forEach((p) => { const v = f(p); if (v != null && !isNaN(v) && p.units) { s += v * p.units; w += p.units; } }); return w ? s / w : null; };
    const askSF = typeof psfWeightedAvg === 'function' ? psfWeightedAvg(ex.filter((p) => p.avgAskingSF), 'avgAskingSF', 'units') : wav(ex, (p) => p.avgAskingSF);
    const effs = ex.map((p) => ({ ...p, _eff: effSF(p) })).filter((p) => p._eff != null);
    const effAvg = typeof psfWeightedAvg === 'function' ? psfWeightedAvg(effs, '_eff', 'units') : wav(effs, (p) => p._eff);
    const askU = wav(ex, (p) => p.avgAskingUnit), occS = wav(stab, occ), occA = wav(ex, occ), wk = wav(ex, wksFree), yr = wav(ex, (p) => p.yearBuilt);
    const cut = new Date(); cut.setFullYear(cut.getFullYear() - 3);
    const sl = allSales().filter((c) => inPoly(L.latLng(c.lat, c.lng), poly));
    const sl3 = sl.filter((c) => c.saleDate && new Date(String(c.saleDate).slice(0, 10)) >= cut);
    const ppus = sl3.map(ppu).filter(Boolean).sort((a, b) => a - b), med = ppus.length ? ppus[Math.floor(ppus.length / 2)] : null;
    const supply = u(ex) ? (u(uc) / u(ex)) * 100 : null;
    const fig = (v, l, s) => `<div class="f"><b>${v}</b><span>${l}</span>${s ? `<small>${s}</small>` : ''}</div>`;
    if (panel) panel.remove();
    panel = document.createElement('div'); panel.className = 'mmx-panel';
    panel.innerHTML = `<header><div><div class="k">Drawn area</div><b>${n0(ex.length)} properties · ${n0(u(ex))} units</b></div><button type="button" class="x" aria-label="Clear">×</button></header>
      <div class="g">
        ${fig(psf(askSF) + '<u>/SF</u>', 'Asking', askU ? '$' + n0(askU) + '/mo' : '')}
        ${fig(psf(effAvg) + '<u>/SF</u>', 'Effective', wk != null ? wk.toFixed(1) + ' wks free' : '')}
        ${fig(occS != null ? occS.toFixed(1) + '<u>%</u>' : '—', 'Occupancy', 'stabilized' + (occA != null && lu.length ? ` · ${occA.toFixed(1)}% all-in` : ''))}
        ${fig(yr ? Math.round(yr) : '—', 'Avg vintage', lu.length ? `${lu.length} in lease-up` : '')}
        ${fig(n0(u(uc)) + '<u> units</u>', 'Under construction', supply != null ? supply.toFixed(1) + '% of inventory' : '')}
        ${fig(n0(u(pr)) + '<u> units</u>', 'Proposed', `${pr.length} projects`)}
        ${fig(med ? usdK(med) + '<u>/unit</u>' : '—', 'Sales, last 3 yrs', `${sl3.length} sale${sl3.length === 1 ? '' : 's'} · median`)}
      </div>
      <p class="note">Counts what's shown on the map (current filters). Rents weighted by square feet.</p>
      <div class="acts"><button type="button" class="mk">Make comp set from these ${n0(ex.length)}</button><button type="button" class="redo">Redraw</button></div>`;
    M.getContainer().appendChild(panel); M.getContainer().classList.add('mmx-has-panel');
    ['mousedown', 'dblclick', 'wheel', 'touchstart'].forEach((ev) => panel.addEventListener(ev, (e) => e.stopPropagation()));
    panel.querySelector('.x').onclick = clearDraw;
    panel.querySelector('.redo').onclick = () => startDraw(M.getContainer().querySelector('.mmx-draw'));
    panel.querySelector('.mk').onclick = () => {
      if (!ex.length) return;
      const name = prompt('Name the comp set', 'Drawn area · ' + new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
      if (!name) return;
      if (typeof window.wbCsCreateFrom !== 'function') { alert('Comp sets are still loading. Try again in a moment.'); return; }
      const r = window.wbCsCreateFrom(name.trim(), ex.map((p) => p.id));
      if (r && r.error) alert(r.error);
    };
  }

  // ---------- controls: one Layers menu (closed by default) and the Draw button ----------
  const state = { base: 'streets', props: true, heat: false, sales: false, labels: true };
  let bases = {};
  function setBase(k) {
    Object.values(bases).forEach((l) => { if (M.hasLayer(l)) M.removeLayer(l); });
    bases[k].addTo(M); state.base = k; syncMenu();
  }
  function setProps(on) {
    state.props = on;
    if (propertyMarkerLayer) { if (on && !M.hasLayer(propertyMarkerLayer)) M.addLayer(propertyMarkerLayer); if (!on && M.hasLayer(propertyMarkerLayer)) M.removeLayer(propertyMarkerLayer); }
    const lg = document.querySelector('#view-submarkets .map-class-legend'); if (lg) lg.style.display = on ? '' : 'none';
    refreshLabels();
  }
  function toggle(k) {
    if (k === 'props') setProps(!state.props);
    else if (k === 'heat') { state.heat = !state.heat; state.heat ? heat.addTo(M) : M.removeLayer(heat); }
    else if (k === 'sales') { state.sales = !state.sales; if (state.sales) { sales.addTo(M); drawSales(); } else M.removeLayer(sales); refreshLabels(); }
    else if (k === 'labels') { state.labels = !state.labels; state.labels ? labels.addTo(M) : M.removeLayer(labels); refreshLabels(); }
    syncMenu();
  }
  function syncMenu() {
    const el = M.getContainer().querySelector('.mmx-menu'); if (!el) return;
    el.querySelectorAll('[data-base]').forEach((b) => b.classList.toggle('on', b.dataset.base === state.base));
    el.querySelectorAll('[data-lay]').forEach((b) => b.classList.toggle('on', !!state[b.dataset.lay]));
    const n = ['heat', 'sales'].filter((k) => state[k]).length + (state.props ? 0 : 0);
    const badge = M.getContainer().querySelector('.mmx-layers-btn .n'); if (badge) { badge.textContent = n; badge.hidden = !n; }
  }
  function tools() {
    const C = L.Control.extend({
      options: { position: 'topright' },
      onAdd() {
        const d = L.DomUtil.create('div', 'mmx-tools');
        const sw = (k, label, sub) => `<button type="button" class="mmx-sw" data-lay="${k}"><span class="mmx-txt"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span><i></i></button>`;
        d.innerHTML = `<div class="mmx-bar">
            <button type="button" class="mmx-draw" title="Draw around an area to total it"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 11.5c-1-2.5.5-6 4-7.2s6.5.4 6.3 3.2-3.4 4.6-6.2 4.4c-1.6-.1-2.2.8-1.7 2.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>Draw area</button>
            <button type="button" class="mmx-layers-btn" aria-expanded="false"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5l5.5 3L8 8.5 2.5 5.5z M2.5 8.2L8 11.2l5.5-3 M2.5 10.9L8 13.9l5.5-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>Layers<span class="n" hidden>0</span></button>
          </div>
          <div class="mmx-menu" hidden>
            <div class="h">Map</div>
            <div class="mmx-bases">
              <button type="button" data-base="streets"><span class="sw-streets"></span>Streets</button>
              <button type="button" data-base="light"><span class="sw-light"></span>Light</button>
              <button type="button" data-base="satellite"><span class="sw-sat"></span>Satellite</button>
            </div>
            <div class="h">Show</div>
            ${sw('props', 'Properties', 'Pins and clusters')}${sw('heat', 'Rent heat', 'Asking $/SF surface')}${sw('sales', 'Sale comps', 'Closed sales, $/unit')}${sw('labels', 'Labels', 'Name, rent and occupancy when zoomed in')}
          </div>`;
        L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
        const menu = d.querySelector('.mmx-menu'), lb = d.querySelector('.mmx-layers-btn');
        lb.onclick = () => { menu.hidden = !menu.hidden; lb.setAttribute('aria-expanded', String(!menu.hidden)); lb.classList.toggle('on', !menu.hidden); };
        d.querySelectorAll('[data-base]').forEach((b) => { b.onclick = () => setBase(b.dataset.base); });
        d.querySelectorAll('[data-lay]').forEach((b) => { b.onclick = () => toggle(b.dataset.lay); });
        d.querySelector('.mmx-draw').onclick = (e) => { const b = e.currentTarget; if (b.classList.contains('on')) { clearDraw(); return; } startDraw(b); };
        document.addEventListener('mousedown', (e) => { if (!menu.hidden && !d.contains(e.target)) { menu.hidden = true; lb.classList.remove('on'); } });
        return d;
      },
    });
    new C().addTo(M);
    syncMenu();
  }

  function build() {
    M = propertyMap; if (!M || built) return; built = true;
    ['mmHeat', 'mmDraw', 'mmSales', 'mmLabels'].forEach((n, i) => { const p = M.createPane(n); p.style.zIndex = [390, 395, 615, 640][i]; if (n === 'mmLabels' || n === 'mmDraw' || n === 'mmHeat') p.style.pointerEvents = 'none'; });
    M.getContainer().classList.add('mmx');
    if (window.__mmLayerCtl) { try { M.removeControl(window.__mmLayerCtl); } catch (e) {} }
    bases = { streets: window.__mmBase || wbStreetLayer(), light: modernLayer(), satellite: wbSatLayer() };
    if (!M.hasLayer(bases.streets)) bases.streets.addTo(M);
    heat = new HeatLayer(); sales = L.layerGroup(); labels = L.layerGroup().addTo(M);
    tools();
    M.on('zoomend', refreshLabels);
    M.on('moveend', refreshLabels);
  }
  // called by renderPropertyMap (app.js) after every redraw of the pins
  window.wbMapPlus = () => {
    try {
      build();
      if (propertyMarkerLayer && propertyMarkerLayer.on && !propertyMarkerLayer._mmx) { propertyMarkerLayer._mmx = true; propertyMarkerLayer.on('animationend', refreshLabels); }
      if (!state.props) setProps(false);
      drawHeat(); if (sales && M.hasLayer(sales)) drawSales(); refreshLabels();
    } catch (e) { console.warn('[map+]', e); }
  };
  if (typeof propertyMap !== 'undefined' && propertyMap) window.wbMapPlus();
})();
