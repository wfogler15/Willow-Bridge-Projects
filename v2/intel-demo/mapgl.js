// Market Map on Mapbox GL (Dec 2026): Mapbox Standard (3D buildings, day / dusk / satellite), properties as GPU-drawn
// pins and clusters, rent heat surface, sale comps, labels, Draw area with totals, and search with fly-to.
// Free trial token (no card on the account, so nothing can be billed), stored in core.public_settings. If Mapbox refuses (limit reached, token removed,
// old browser), the Market Map falls back to the free Leaflet map automatically.
(() => {
  let TOKEN = null;   // read from core.public_settings after sign-in (kept out of the public repo)
  const LIB = 'vendor/mapbox-gl-3.36.0';
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const E = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const n0 = (v) => (v == null || isNaN(v) ? '—' : Math.round(v).toLocaleString('en-US'));
  const psf = (v) => (v == null || isNaN(v) ? '—' : '$' + (+v).toFixed(2));
  const usdK = (v) => (v == null || isNaN(v) ? '—' : v >= 1e6 ? '$' + (v / 1e6).toFixed(v >= 1e7 ? 0 : 1) + 'M' : '$' + Math.round(v / 1000) + 'K');
  const FONT = ['DIN Pro Medium', 'Arial Unicode MS Regular'], FONT_B = ['DIN Pro Bold', 'Arial Unicode MS Bold'];
  let map = null, failed = false, loading = false, styleReady = false, data = [], byId = new Map(), hoverPop = null, clickPop = null;
  const S = { base: 'day', props: true, heat: false, sales: false, labels: true, three: false };   // flat by default (Dec 2); the 3D button turns buildings on
  window.__mmGL = () => map;

  // ---------- helpers on the dashboard's data ----------
  const occ = (p) => (p.vacancy == null ? null : 100 - p.vacancy);
  const isEx = (p) => p.status === 'Existing';
  const isProp = (p) => typeof isPlannedProposed === 'function' && isPlannedProposed(p);
  const colorOf = (p) => (isProp(p) ? '#9a8fb0' : p.status === 'Under Construction' ? '#d39b16' : '#432890');   // by status only, no CoStar classes
  const wksFree = (p) => { try { const c = concessionStats(p); return c && c.weeksFree != null ? c.weeksFree : null; } catch (e) { return null; } };
  const effSF = (p) => { try { const c = concessionStats(p); if (c.source === 'entered') return c.eff != null && p.avgUnitSF ? c.eff / p.avgUnitSF : null; } catch (e) {} return p.avgEffectiveSF; };
  // Investment AND land sales (Dec 3); _kind tells them apart on the map
  const allSales = () => { try { const ok = (c) => c.lat != null && c.lng != null && !isNaN(c.lat);
    return [...getAllComps('investment').filter(ok).map((c) => ({ ...c, _kind: 'investment' })), ...getAllComps('land').filter(ok).map((c) => ({ ...c, _kind: 'land' }))]; } catch (e) { return []; } };
  const isLand = (c) => c._kind === 'land';
  const landPPU = (c) => c.pricePerUnit || (c.salePrice && c.proposedUnits ? c.salePrice / c.proposedUnits : null);
  const perAcre = (c) => (c.salePrice && c.acreage ? c.salePrice / c.acreage : null);
  const ym = (d) => { const [y, m] = String(d || '').slice(0, 7).split('-'); return y && m ? MON[+m - 1] + ' ' + y : ''; };
  const ppu = (c) => c.pricePerUnit || (c.salePrice && c.units ? c.salePrice / c.units : null);
  const geo = () => data.filter((p) => p.lat != null && p.lng != null && !isNaN(p.lat) && !isNaN(p.lng));

  function propsGeoJSON() {
    return { type: 'FeatureCollection', features: geo().map((p) => {
      const o = occ(p), sub = isEx(p) ? [p.avgAskingSF ? psf(p.avgAskingSF) : null, o != null ? Math.round(o) + '%' : null].filter(Boolean).join(' · ') : (isProp(p) ? 'Proposed' : 'UC') + (p.yearBuilt ? ' · ' + p.yearBuilt : '');
      return { type: 'Feature', geometry: { type: 'Point', coordinates: [+p.lng, +p.lat] }, properties: { id: String(p.id), color: colorOf(p), units: p.units || 0, name: String(p.name || '').slice(0, 26), sub } };
    }) };
  }
  function salesGeoJSON() {
    return { type: 'FeatureCollection', features: allSales().map((c, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [+c.lng, +c.lat] },
      properties: { i, land: isLand(c) ? 1 : 0, size: c.salePrice ? Math.min(1, Math.max(0.55, Math.sqrt(c.salePrice / 1e6) / 8)) : 0.6,
        lab: isLand(c) ? `Land sale · ${ym(c.saleDate)} · ${landPPU(c) ? usdK(landPPU(c)) + '/door' : perAcre(c) ? usdK(perAcre(c)) + '/acre' : usdK(c.salePrice)}`
                       : `Investment sale · ${ym(c.saleDate)} · ${ppu(c) ? usdK(ppu(c)) + '/unit' : usdK(c.salePrice)}` } })) };
  }

  let tokenP = null;
  function getToken() {
    if (TOKEN) return Promise.resolve(TOKEN);
    if (!tokenP) tokenP = (async () => { try { const { data } = await WB.sb.schema('core').from('public_settings').select('value').eq('key', 'mapbox_token').maybeSingle(); return data && data.value; } catch (e) { return null; } })();
    return tokenP;
  }
  // ---------- load the library on first use ----------
  function loadLib(cb) {
    if (window.mapboxgl) return cb();
    if (loading) return; loading = true;
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = LIB + '.css'; document.head.appendChild(css);
    const js = document.createElement('script'); js.src = LIB + '.js';
    js.onload = () => { loading = false; cb(); };
    js.onerror = () => { loading = false; fail('library did not load'); };
    document.head.appendChild(js);
  }

  // ---------- fall back to the free map ----------
  function fail(why) {
    if (failed) return; failed = true;
    console.warn('[map] Mapbox unavailable, using the free map:', why);
    try { if (map) map.remove(); } catch (e) {}
    map = null;
    const el = document.getElementById('property-map'); if (el) { el.innerHTML = ''; el.className = ''; el.classList.remove('mmgl'); }
    document.querySelectorAll('#view-submarkets .mmgl-ui').forEach((x) => x.remove());
    if (typeof renderPropertyMap === 'function') renderPropertyMap(data);
  }

  // ---------- entry point: called by renderPropertyMap (app.js) with the filtered properties ----------
  window.wbMapGL = function (d) {
    if (failed) return false;
    if (!(window.mapboxgl ? window.mapboxgl.supported ? window.mapboxgl.supported() : true : true)) { failed = true; return false; }
    data = d || []; byId = new Map(data.map((p) => [String(p.id), p]));
    const countEl = document.getElementById('map-prop-count');
    if (countEl) { const g = geo().length, miss = data.length - g; countEl.innerHTML = `<strong style="color:var(--ink-1);">${g.toLocaleString()}</strong> properties plotted${miss > 0 ? ` · ${miss} missing coordinates` : ''} · Click a pin for details`; }
    if (map) { refresh(); if (panel && lastPoly) stats(lastPoly); return true; }
    const el = document.getElementById('property-map'); if (!el) return false;
    if (typeof propertyMap !== 'undefined' && propertyMap) { try { propertyMap.remove(); } catch (e) {} propertyMap = null; el.innerHTML = ''; }   // the free map was up first: take over
    el.classList.add('mmgl');
    getToken().then((t) => { if (!t) { fail('no Mapbox token'); return; } TOKEN = t; loadLib(create); });
    return true;
  };

  function create() {
    if (map || failed) return;
    const el = document.getElementById('property-map');
    try {
      mapboxgl.accessToken = TOKEN;
      const c = (window.__WBD && window.__WBD.center) || [33.45, -112.07];
      map = new mapboxgl.Map({
        container: el, style: 'mapbox://styles/mapbox/standard', center: [c[1], c[0]], zoom: 10, pitch: 0, bearing: 0,
        config: { basemap: { lightPreset: 'day', showPointOfInterestLabels: false, showTransitLabels: false, show3dObjects: true } },
        attributionControl: true, cooperativeGestures: false, maxPitch: 70,
      });
    } catch (e) { fail(e.message); return; }
    let everLoaded = false; map.once('idle', () => { everLoaded = true; });
    map.on('error', (e) => {
      const st = e && e.error && (e.error.status || 0), msg = String((e && e.error && e.error.message) || '');
      const refused = [401, 402, 403, 429].includes(st) || /unauthori|forbidden|access token|rate limit|exceeded/i.test(msg);
      if (refused && !everLoaded) fail(msg || 'HTTP ' + st);
      else if (refused) console.warn('[map] Mapbox refused part of the map:', msg || st);
    });
    map.addControl(new mapboxgl.NavigationControl({ visualizePitch: true }), 'top-left');
    setTimeout(() => { if (!styleReady && !failed) fail('the map style did not load'); }, 10000);
    map.on('style.load', () => { styleReady = true; addLayers(); });
    ui();
    try { new ResizeObserver(() => map && map.resize()).observe(el); } catch (e) {}
  }

  // ---------- layers ----------
  function diamond() {
    const s = 44, cv = document.createElement('canvas'); cv.width = cv.height = s; const g = cv.getContext('2d');
    g.translate(s / 2, s / 2); g.rotate(Math.PI / 4);
    g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(-14, -14, 28, 28, 6); g.fill();
    g.fillStyle = '#0f8b7d'; g.beginPath(); g.roundRect(-10.5, -10.5, 21, 21, 4); g.fill();
    return g.getImageData(0, 0, s, s);
  }
  function landSq() {   // land sales: amber square (investment sales are the teal diamond)
    const s = 44, cv = document.createElement('canvas'); cv.width = cv.height = s; const g = cv.getContext('2d');
    g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(5, 5, 34, 34, 7); g.fill();
    g.fillStyle = '#b7791f'; g.beginPath(); g.roundRect(9.5, 9.5, 25, 25, 4); g.fill();
    return g.getImageData(0, 0, s, s);
  }
  function addLayers() {
    if (!map.getSource('wb-props')) {   // first load, or after a style switch (switching drops our sources)
      map.addSource('wb-props', { type: 'geojson', data: propsGeoJSON(), cluster: true, clusterRadius: 46, clusterMaxZoom: 14, clusterProperties: { units: ['+', ['get', 'units']] } });
      map.addSource('wb-sales', { type: 'geojson', data: salesGeoJSON() });
      map.addSource('wb-draw', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      if (!map.hasImage('wb-diamond')) map.addImage('wb-diamond', diamond(), { pixelRatio: 2 });
      if (!map.hasImage('wb-landsq')) map.addImage('wb-landsq', landSq(), { pixelRatio: 2 });
    }
    const std = S.base !== 'satellite';
    const add = (l) => { if (!map.getLayer(l.id)) map.addLayer(std ? { slot: 'top', ...l } : (({ slot, ...r }) => r)(l)); };
    if (!map.getSource('wb-streets')) map.addSource('wb-streets', { type: 'vector', url: 'mapbox://mapbox.mapbox-streets-v8' });
    add(bldg(S.base, std));   // satellite keeps them at every zoom
    add({ id: 'wb-draw-fill', type: 'fill', source: 'wb-draw', paint: { 'fill-color': '#432890', 'fill-opacity': 0.08, 'fill-emissive-strength': 1 } });
    add({ id: 'wb-draw-line', type: 'line', source: 'wb-draw', paint: { 'line-color': '#432890', 'line-width': 2.5, 'line-emissive-strength': 1 } });
    add({ id: 'wb-clusters', type: 'circle', source: 'wb-props', filter: ['has', 'point_count'],
      paint: { 'circle-color': ['step', ['get', 'point_count'], '#6A4FC0', 25, '#432890', 100, '#1D1247'], 'circle-radius': ['step', ['get', 'point_count'], 15, 25, 19, 100, 24],
        'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5, 'circle-emissive-strength': 1, 'circle-opacity': 0.95 } });
    add({ id: 'wb-cluster-n', type: 'symbol', source: 'wb-props', filter: ['has', 'point_count'],
      layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': FONT_B, 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': '#ffffff', 'text-emissive-strength': 1 } });
    add({ id: 'wb-points', type: 'circle', source: 'wb-props', filter: ['!', ['has', 'point_count']],
      paint: { 'circle-color': ['get', 'color'], 'circle-radius': ['interpolate', ['linear'], ['get', 'units'], 0, 5, 150, 6.5, 400, 9, 900, 12],
        'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2, 'circle-emissive-strength': 1, 'circle-pitch-alignment': 'viewport' } });
    add({ id: 'wb-labels', type: 'symbol', source: 'wb-props', filter: ['!', ['has', 'point_count']], minzoom: 14.5,
      layout: { 'text-field': ['format', ['get', 'name'], { 'font-scale': 1, 'text-font': ['literal', FONT_B] }, '\n', {}, ['get', 'sub'], { 'font-scale': 0.88, 'text-color': '#432890' }],
        'text-font': FONT, 'text-size': 12.5, 'text-anchor': 'left', 'text-offset': [1.1, 0], 'text-justify': 'left', 'text-optional': true },
      paint: { 'text-color': '#1D1247', 'text-halo-color': 'rgba(255,255,255,0.95)', 'text-halo-width': 1.6, 'text-emissive-strength': 1 } });
    add({ id: 'wb-sales', type: 'symbol', source: 'wb-sales',
      layout: { 'icon-image': ['case', ['==', ['get', 'land'], 1], 'wb-landsq', 'wb-diamond'], 'icon-size': ['get', 'size'], 'icon-allow-overlap': true,
        'text-field': ['step', ['zoom'], '', 14, ['get', 'lab']], 'text-font': FONT, 'text-size': 11.5, 'text-anchor': 'left', 'text-offset': [1.2, 0], 'text-optional': true },
      paint: { 'text-color': ['case', ['==', ['get', 'land'], 1], '#8a5a12', '#0b6f64'], 'text-halo-color': 'rgba(255,255,255,0.95)', 'text-halo-width': 1.5, 'icon-emissive-strength': 1, 'text-emissive-strength': 1 } });
    wire(); applyToggles(); if (S.heat) drawHeat();
  }
  function refresh() {
    if (!map || !styleReady) return;
    const s = map.getSource('wb-props'); if (s) s.setData(propsGeoJSON());
    const t = map.getSource('wb-sales'); if (t) t.setData(salesGeoJSON());
    if (S.heat) drawHeat();
  }
  function vis(id, on) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'); }
  function applyToggles() {
    if (!map || !styleReady) return;
    ['wb-clusters', 'wb-cluster-n', 'wb-points'].forEach((id) => vis(id, S.props));
    vis('wb-labels', S.props && S.labels);
    vis('wb-sales', S.sales); vis('wb-3d', S.three);
    if (map.getLayer('wb-sales')) map.setLayoutProperty('wb-sales', 'text-field', S.labels ? ['step', ['zoom'], '', 14, ['get', 'lab']] : '');
    if (S.base !== 'satellite') { try { map.setConfigProperty('basemap', 'show3dObjects', S.three); } catch (e) {} }
    if (!S.heat) { if (map.getLayer('wb-heat')) map.removeLayer('wb-heat'); if (map.getSource('wb-heat')) map.removeSource('wb-heat'); legend(); }
    const lg = document.querySelector('#view-submarkets .map-class-legend'); if (lg) lg.style.display = S.props ? '' : 'none';
  }

  // ---------- hover, click, clusters ----------
  let wired = false;
  function wire() {
    if (wired) return; wired = true;
    hoverPop = new mapboxgl.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: 'mmgl-hover', maxWidth: '280px' });
    map.on('mouseenter', 'wb-points', (e) => {
      map.getCanvas().style.cursor = 'pointer';
      const f = e.features[0], p = byId.get(f.properties.id); if (!p || (clickPop && clickPop.isOpen())) return;
      hoverPop.setLngLat(f.geometry.coordinates).setHTML(typeof mapHoverHtml === 'function' ? mapHoverHtml(p) : E(p.name)).addTo(map);
    });
    map.on('mouseleave', 'wb-points', () => { map.getCanvas().style.cursor = ''; hoverPop.remove(); });
    map.on('click', 'wb-points', (e) => { const f = e.features[0]; openCard(byId.get(f.properties.id), f.geometry.coordinates); });
    map.on('mouseenter', 'wb-clusters', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'wb-clusters', () => { map.getCanvas().style.cursor = ''; });
    map.on('click', 'wb-clusters', (e) => {
      const f = e.features[0];
      map.getSource('wb-props').getClusterExpansionZoom(f.properties.cluster_id, (err, z) => { if (!err) map.easeTo({ center: f.geometry.coordinates, zoom: z + 0.3, duration: 600 }); });
    });
    map.on('mouseenter', 'wb-sales', (e) => {
      map.getCanvas().style.cursor = 'pointer';
      const c = allSales()[e.features[0].properties.i]; if (!c) return;
      const kind = isLand(c) ? '<div class="mmh-kind land">Land sale</div>' : '<div class="mmh-kind inv">Investment sale</div>';
      const body = isLand(c)
        ? `<b>${usdK(c.salePrice)}</b>${landPPU(c) ? ` <span>${usdK(landPPU(c))}/door</span>` : ''}${c.acreage ? ` <span>· ${(+c.acreage).toFixed(2)} ac${perAcre(c) ? ' · ' + usdK(perAcre(c)) + '/ac' : ''}</span>` : ''}${c.proposedUnits ? ` <span>· ${n0(c.proposedUnits)} units planned</span>` : ''}`
        : `<b>${usdK(c.salePrice)}</b>${ppu(c) ? ` <span>${usdK(ppu(c))}/unit</span>` : ''}${c.units ? ` <span>· ${n0(c.units)} units</span>` : ''}`;
      hoverPop.setLngLat(e.features[0].geometry.coordinates).setHTML(`${kind}<div class="mmh-t">${E(c.name || 'Sale')}</div><div class="mmh-s">Sold ${E(ym(c.saleDate))}${c.buyer ? ' · ' + E(c.buyer) : ''}</div><div class="mmh-b">${body}</div>`).addTo(map);
    });
    map.on('mouseleave', 'wb-sales', () => { map.getCanvas().style.cursor = ''; hoverPop.remove(); });
    map.on('click', 'wb-sales', (e) => { const c = allSales()[e.features[0].properties.i]; if (!c) return; try { openSaleCompDetail(c._kind, c._isCustom ? { customId: c.id } : { builtinIdx: c._builtinIdx }); } catch (er) {} });
    map.on('moveend', () => { if (S.heat) drawHeat(); });
  }
  function openCard(p, ll) {
    if (!p) return; hoverPop.remove();
    if (clickPop) clickPop.remove();
    clickPop = new mapboxgl.Popup({ offset: 12, maxWidth: '320px', className: 'mmgl-card' }).setLngLat(ll || [p.lng, p.lat]).setHTML(typeof mmPopupHtml === 'function' ? mmPopupHtml(p) : E(p.name)).addTo(map);
    fitPopup(clickPop);
  }
  // slide the map so the whole details card (and its "Full details" button) is inside the map
  function fitPopup(pop) {
    requestAnimationFrame(() => {
      const el = pop.getElement(); if (!el) return;
      const a = el.getBoundingClientRect(), c = map.getContainer().getBoundingClientRect(), pad = 14;
      let dx = 0, dy = 0;
      if (a.bottom > c.bottom - pad) dy = a.bottom - (c.bottom - pad); else if (a.top < c.top + pad) dy = a.top - (c.top + pad);
      if (a.right > c.right - pad) dx = a.right - (c.right - pad); else if (a.left < c.left + pad) dx = a.left - (c.left + pad);
      if (dy > 0 && a.top - dy < c.top + pad) dy = a.top - (c.top + pad);   // taller than the map: keep the top in view
      if (dx || dy) map.panBy([dx, dy], { duration: 450 });
    });
  }
  window.closeMapPopupAndOpenDetail = function (pid) { if (clickPop) clickPop.remove(); try { if (typeof propertyMap !== 'undefined' && propertyMap) propertyMap.closePopup(); } catch (e) {} openDetail(pid); };

  // ---------- rent heat: smooth, banded surface of asking $/SF (same math as the free map) ----------
  const RAMP = [[0, [254, 240, 210]], [0.25, [250, 196, 120]], [0.5, [240, 135, 72]], [0.75, [208, 72, 62]], [1, [128, 26, 70]]];
  const rampAt = (t) => { t = Math.max(0, Math.min(1, t)); for (let i = 1; i < RAMP.length; i++) if (t <= RAMP[i][0]) { const [a0, c0] = RAMP[i - 1], [a1, c1] = RAMP[i], f = (t - a0) / (a1 - a0); return c0.map((v, k) => Math.round(v + (c1[k] - v) * f)); } return RAMP[4][1]; };
  function drawHeat() {
    if (!map || !styleReady) return;
    const cv = map.getCanvas(), w = cv.clientWidth, h = cv.clientHeight;
    if (map.getPitch() > 45) { if (map.getLayer('wb-heat')) map.setLayoutProperty('wb-heat', 'visibility', 'none'); return; }
    const pts = [];
    for (const p of geo()) { if (!isEx(p) || !p.avgAskingSF || !p.units) continue; const q = map.project([+p.lng, +p.lat]); if (q.x < -200 || q.y < -200 || q.x > w + 200 || q.y > h + 200) continue; pts.push({ x: q.x, y: q.y, v: +p.avgAskingSF, w: p.units * (p.avgUnitSF || 900) }); }
    if (pts.length < 3) { legend(); return; }
    const vals = pts.map((q) => q.v).sort((a, b) => a - b), lo = vals[Math.floor(vals.length * 0.05)], hi = vals[Math.floor(vals.length * 0.95)] || lo + 0.01;
    const mpp = 40075016.7 * Math.cos((map.getCenter().lat * Math.PI) / 180) / (512 * Math.pow(2, map.getZoom()));
    const sig = Math.max(9, Math.min(38, 1000 / mpp)), R = sig * 2.6, step = 3, gw = Math.ceil(w / step), gh = Math.ceil(h / step), buckets = new Map();
    for (const q of pts) { const k = Math.floor(q.x / R) + ',' + Math.floor(q.y / R); (buckets.get(k) || buckets.set(k, []).get(k)).push(q); }
    const W = new Float32Array(gw * gh), V = new Float32Array(gw * gh), s2 = 2 * sig * sig; let wmax = 0;
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      const x = gx * step + 1.5, y = gy * step + 1.5, bx = Math.floor(x / R), by = Math.floor(y / R); let sw = 0, sv = 0;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const arr = buckets.get((bx + i) + ',' + (by + j)); if (!arr) continue; for (const q of arr) { const dx = q.x - x, dy = q.y - y, dd = dx * dx + dy * dy; if (dd > R * R) continue; const ww = q.w * Math.exp(-dd / s2); sw += ww; sv += ww * q.v; } }
      const k = gy * gw + gx; W[k] = sw; V[k] = sw ? sv / sw : 0; if (sw > wmax) wmax = sw;
    }
    const off = document.createElement('canvas'); off.width = gw; off.height = gh; const ctx = off.getContext('2d'), img = ctx.createImageData(gw, gh), d = img.data, wref = wmax * 0.04;
    for (let k = 0; k < W.length; k++) { if (!W[k]) continue; const a = Math.min(1, W[k] / wref), col = rampAt(Math.round(((V[k] - lo) / (hi - lo)) * 9) / 9); d[k * 4] = col[0]; d[k * 4 + 1] = col[1]; d[k * 4 + 2] = col[2]; d[k * 4 + 3] = a < 0.08 ? 0 : Math.round(215 * Math.pow(a, 0.45)); }
    ctx.putImageData(img, 0, 0);
    const big = document.createElement('canvas'); big.width = gw * step; big.height = gh * step; const g2 = big.getContext('2d'); g2.imageSmoothingEnabled = true; g2.filter = 'blur(1.5px)'; g2.drawImage(off, 0, 0, big.width, big.height);
    const corners = [[0, 0], [big.width, 0], [big.width, big.height], [0, big.height]].map((c) => { const ll = map.unproject(c); return [ll.lng, ll.lat]; });
    const url = big.toDataURL('image/png'), src = map.getSource('wb-heat');
    if (src) src.updateImage({ url, coordinates: corners });
    else { map.addSource('wb-heat', { type: 'image', url, coordinates: corners }); map.addLayer({ id: 'wb-heat', type: 'raster', source: 'wb-heat', ...(S.base !== 'satellite' ? { slot: 'middle' } : {}), paint: { 'raster-opacity': 0.78, 'raster-fade-duration': 0, 'raster-emissive-strength': 1 } }); }
    map.setLayoutProperty('wb-heat', 'visibility', 'visible');
    legend(lo, hi);
  }
  function legend(lo, hi) {
    const host = document.querySelector('#view-submarkets .map-container'); if (!host) return;
    let el = host.querySelector('.mmx-heatkey');
    if (lo == null || !S.heat) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.className = 'mmx-heatkey mmgl-ui'; host.appendChild(el); }
    const g = RAMP.map(([t, c]) => `rgb(${c.join(',')}) ${t * 100}%`).join(',');
    el.innerHTML = `<div class="t">Asking rent · $/SF</div><div class="bar" style="background:linear-gradient(90deg,${g})"></div><div class="ends"><span>${psf(lo)}</span><span>${psf((lo + hi) / 2)}</span><span>${psf(hi)}+</span></div><div class="s">Blended from nearby properties, weighted by size</div>`;
  }

  // ---------- base maps ----------
  // 3D buildings from Mapbox Streets footprints. On the street map they fade out past zoom ~15.5 where Mapbox's own
  // detailed buildings take over (fade = true); on satellite and the page maps they stay at every zoom.
  function bldg(base, fade, id) {
    const sat = base === 'satellite';
    return { id: id || 'wb-3d', type: 'fill-extrusion', source: 'wb-streets', 'source-layer': 'building', minzoom: 12.5, ...(fade ? { maxzoom: 15.6 } : {}), slot: 'middle',
      filter: ['all', ['!=', ['get', 'underground'], 'true'], ['>', ['coalesce', ['get', 'height'], 0], 0]],
      paint: { 'fill-extrusion-color': sat ? '#e6e3ee' : base === 'dusk' ? '#59607e' : '#e3e1ea', 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 12.5, 0, 13.2, ['get', 'height']], 'fill-extrusion-base': ['coalesce', ['get', 'min_height'], 0],
        'fill-extrusion-opacity': fade ? ['interpolate', ['linear'], ['zoom'], 12.5, 0, 13.2, 0.9, 15.2, 0.9, 15.6, 0] : (sat ? 0.85 : 0.92), 'fill-extrusion-vertical-gradient': true } };
  }
  // Satellite: Esri imagery (Mapbox's own satellite is over the trial's limit) with crisp vector roads and names on top.
  // On sharp screens the imagery is fetched one zoom level deeper so it isn't blurry.
  const HD = (window.devicePixelRatio || 1) > 1.25;
  const LBL = { 'text-color': '#ffffff', 'text-halo-color': 'rgba(10,8,25,.82)', 'text-halo-width': 1.4, 'text-halo-blur': 0.4 };
  const SFONT = ['Open Sans Semibold', 'Arial Unicode MS Bold'];
  const SAT_STYLE = {
    version: 8, glyphs: 'mapbox://fonts/mapbox/{fontstack}/{range}.pbf',
    sources: {
      img: { type: 'raster', tileSize: 128, maxzoom: 19, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'] },
      st: { type: 'vector', url: 'mapbox://mapbox.mapbox-streets-v8' },
    },
    layers: [
      { id: 'img', type: 'raster', source: 'img', paint: { 'raster-contrast': 0.16, 'raster-saturation': 0.18, 'raster-brightness-max': 0.96, 'raster-resampling': 'linear', 'raster-fade-duration': 150 } },
      // main roads traced faintly so the grid reads at a glance
      { id: 'sat-roads', type: 'line', source: 'st', 'source-layer': 'road', filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary'], true, false],
        paint: { 'line-color': 'rgba(255,255,255,.42)', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.6, 13, 1.4, 16, 3] } },
      { id: 'sat-road-names', type: 'symbol', source: 'st', 'source-layer': 'road', minzoom: 12,
        filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'street'], true, false],
        layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': SFONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10, 16, 13], 'text-letter-spacing': 0.02 }, paint: LBL },
      { id: 'sat-poi', type: 'symbol', source: 'st', 'source-layer': 'poi_label', minzoom: 15, filter: ['<=', ['get', 'filterrank'], 2],
        layout: { 'text-field': ['get', 'name'], 'text-font': SFONT, 'text-size': 11.5, 'text-max-width': 8 }, paint: { ...LBL, 'text-color': '#f3f0ff' } },
      { id: 'sat-places', type: 'symbol', source: 'st', 'source-layer': 'place_label', filter: ['match', ['get', 'class'], ['settlement', 'settlement_subdivision'], true, false],
        layout: { 'text-field': ['get', 'name'], 'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 8, 11, 13, 15], 'text-transform': ['case', ['==', ['get', 'class'], 'settlement_subdivision'], 'uppercase', 'none'], 'text-letter-spacing': ['case', ['==', ['get', 'class'], 'settlement_subdivision'], 0.12, 0.01] }, paint: LBL },
    ],
  };
  function setBase(k) {
    if (k === S.base) return;
    const was = S.base; S.base = k; sync();
    if (k === 'satellite' || was === 'satellite') {
      styleReady = false;
      map.setStyle(k === 'satellite' ? SAT_STYLE : 'mapbox://styles/mapbox/standard', k === 'satellite' ? {} : { config: { basemap: { lightPreset: k === 'dusk' ? 'dusk' : 'day', showPointOfInterestLabels: false, showTransitLabels: false, show3dObjects: S.three } } });
      return;   // style.load re-adds the layers
    }
    try { map.setConfigProperty('basemap', 'lightPreset', k === 'dusk' ? 'dusk' : 'day'); } catch (e) {}
    if (map.getLayer('wb-3d')) map.setPaintProperty('wb-3d', 'fill-extrusion-color', k === 'dusk' ? '#59607e' : '#e3e1ea');
  }

  // ---------- Draw area: totals for whatever is inside the outline ----------
  function inPoly(pt, poly) { let inside = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside; } return inside; }
  let drawCancel = null, panel = null;
  function startDraw(btn) {
    clearDraw();
    const box = map.getCanvasContainer(), tip = document.createElement('div');
    tip.className = 'mmx-tip mmgl-ui'; tip.textContent = 'Press and drag to draw around an area'; map.getContainer().appendChild(tip);
    btn.classList.add('on'); box.style.cursor = 'crosshair'; map.dragPan.disable(); map.dragRotate.disable(); map.touchZoomRotate.disable();
    let pts = [], down = false;
    const pos = (e) => { const r = box.getBoundingClientRect(), t = e.touches ? e.touches[0] : e; return [t.clientX - r.left, t.clientY - r.top]; };
    const setLine = (closed) => { const ring = pts.map((p) => { const ll = map.unproject(p); return [ll.lng, ll.lat]; }); map.getSource('wb-draw').setData({ type: 'FeatureCollection', features: ring.length > 1 ? [{ type: 'Feature', geometry: closed ? { type: 'Polygon', coordinates: [ring.concat([ring[0]])] } : { type: 'LineString', coordinates: ring }, properties: {} }] : [] }); return ring; };
    const onDown = (e) => { e.preventDefault(); down = true; pts = [pos(e)]; };
    const onMove = (e) => { if (!down) return; const p = pos(e), l = pts[pts.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 4) { pts.push(p); setLine(false); } };
    const onUp = () => { if (!down) return; down = false; cleanup(); if (pts.length < 6) { map.getSource('wb-draw').setData({ type: 'FeatureCollection', features: [] }); return; } stats(setLine(true)); };
    function cleanup() {
      box.removeEventListener('mousedown', onDown); box.removeEventListener('touchstart', onDown); window.removeEventListener('mousemove', onMove); window.removeEventListener('touchmove', onMove); window.removeEventListener('mouseup', onUp); window.removeEventListener('touchend', onUp);
      btn.classList.remove('on'); box.style.cursor = ''; tip.remove(); map.dragPan.enable(); map.dragRotate.enable(); map.touchZoomRotate.enable(); drawCancel = null;
    }
    box.addEventListener('mousedown', onDown); box.addEventListener('touchstart', onDown, { passive: false }); window.addEventListener('mousemove', onMove); window.addEventListener('touchmove', onMove, { passive: false }); window.addEventListener('mouseup', onUp); window.addEventListener('touchend', onUp);
    drawCancel = cleanup;
  }
  function clearDraw() {
    if (drawCancel) drawCancel();
    if (map && map.getSource('wb-draw')) map.getSource('wb-draw').setData({ type: 'FeatureCollection', features: [] });
    if (panel) { panel.remove(); panel = null; }
    lastPoly = null;
    const lg = document.querySelector('#view-submarkets .map-class-legend'); if (lg) lg.style.visibility = '';
  }
  let lastPoly = null;
  function stats(poly) {
    lastPoly = poly;
    const inside = geo().filter((p) => inPoly([+p.lng, +p.lat], poly));
    const ex = inside.filter(isEx), uc = inside.filter((p) => !isEx(p) && !isProp(p)), pr = inside.filter((p) => !isEx(p) && isProp(p));
    const lu = ex.filter((p) => (typeof wbIsLeaseUp === 'function' ? wbIsLeaseUp(p) : false)), stab = ex.filter((p) => !lu.includes(p));
    const u = (a) => a.reduce((t, p) => t + (p.units || 0), 0);
    const wav = (a, f) => { let s = 0, w = 0; a.forEach((p) => { const v = f(p); if (v != null && !isNaN(v) && p.units) { s += v * p.units; w += p.units; } }); return w ? s / w : null; };
    const askSF = typeof psfWeightedAvg === 'function' ? psfWeightedAvg(ex.filter((p) => p.avgAskingSF), 'avgAskingSF', 'units') : wav(ex, (p) => p.avgAskingSF);
    const effs = ex.map((p) => ({ ...p, _eff: effSF(p) })).filter((p) => p._eff != null);
    const effAvg = typeof psfWeightedAvg === 'function' ? psfWeightedAvg(effs, '_eff', 'units') : wav(effs, (p) => p._eff);
    const askU = wav(ex, (p) => p.avgAskingUnit), occS = wav(stab, occ), occA = wav(ex, occ), wk = wav(ex, wksFree), yr = wav(ex, (p) => p.yearBuilt);
    const cut = new Date(); cut.setFullYear(cut.getFullYear() - 3);
    const sAll = allSales().filter((c) => inPoly([+c.lng, +c.lat], poly) && c.saleDate && new Date(String(c.saleDate).slice(0, 10)) >= cut);
    const sl3 = sAll.filter((c) => !isLand(c)), ld3 = sAll.filter(isLand);
    const ppus = sl3.map(ppu).filter(Boolean).sort((a, b) => a - b), med = ppus.length ? ppus[Math.floor(ppus.length / 2)] : null;
    const supply = u(ex) ? (u(uc) / u(ex)) * 100 : null;
    const fig = (v, l, s) => `<div class="f"><b>${v}</b><span>${l}</span>${s ? `<small>${s}</small>` : ''}</div>`;
    if (panel) panel.remove();
    panel = document.createElement('div'); panel.className = 'mmx-panel mmgl-ui';
    panel.innerHTML = `<header><div><div class="k">Drawn area</div><b>${n0(ex.length)} properties · ${n0(u(ex))} units</b></div><button type="button" class="x" aria-label="Clear">×</button></header>
      <div class="g">
        ${fig(psf(askSF) + '<u>/SF</u>', 'Asking', askU ? '$' + n0(askU) + '/mo' : '')}
        ${fig(psf(effAvg) + '<u>/SF</u>', 'Effective', wk != null ? wk.toFixed(1) + ' wks free' : '')}
        ${fig(occS != null ? occS.toFixed(1) + '<u>%</u>' : '—', 'Occupancy', 'stabilized' + (occA != null && lu.length ? ` · ${occA.toFixed(1)}% all-in` : ''))}
        ${fig(yr ? Math.round(yr) : '—', 'Avg vintage', lu.length ? `${lu.length} in lease-up` : '')}
        ${fig(n0(u(uc)) + '<u> units</u>', 'Under construction', supply != null ? supply.toFixed(1) + '% of inventory' : '')}
        ${fig(n0(u(pr)) + '<u> units</u>', 'Proposed', `${pr.length} projects`)}
        ${fig(med ? usdK(med) + '<u>/unit</u>' : '—', 'Sales, last 3 yrs', `${sl3.length} investment sale${sl3.length === 1 ? '' : 's'} · median${ld3.length ? ` · ${ld3.length} land sale${ld3.length === 1 ? '' : 's'}` : ''}`)}
      </div>
      <p class="note">Counts what's shown on the map (current filters). Rents weighted by square feet.</p>
      <div class="acts"><button type="button" class="mk">Make comp set from these ${n0(ex.length)}</button><button type="button" class="redo">Redraw</button></div>`;
    map.getContainer().appendChild(panel);
    const lg = document.querySelector('#view-submarkets .map-class-legend'); if (lg) lg.style.visibility = 'hidden';
    panel.querySelector('.x').onclick = clearDraw;
    panel.querySelector('.redo').onclick = () => startDraw(map.getContainer().querySelector('.mmx-draw'));
    panel.querySelector('.mk').onclick = () => {
      if (!ex.length) return;
      const name = prompt('Name the comp set', 'Drawn area · ' + new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })); if (!name) return;
      if (typeof window.wbCsCreateFrom !== 'function') { alert('Comp sets are still loading. Try again in a moment.'); return; }
      const r = window.wbCsCreateFrom(name.trim(), ex.map((p) => p.id)); if (r && r.error) alert(r.error);
    };
  }

  // ---------- on-map UI: search (left), Draw area + Layers (right) ----------
  function ui() {
    const host = map.getContainer(); host.classList.add('mmx');
    // search
    const sw = document.createElement('div'); sw.className = 'mm-search mmgl-ui';
    sw.innerHTML = '<input type="search" placeholder="Search properties…" aria-label="Search properties on the map" autocomplete="off"><div class="mm-search-list" role="listbox" hidden></div>';
    host.appendChild(sw);
    const inp = sw.querySelector('input'), list = sw.querySelector('.mm-search-list'); let hits = [], sel = 0;
    const show = () => {
      const q = inp.value.trim().toLowerCase(); if (q.length < 2) { list.hidden = true; return; }
      const pool = RAW_DATA.map(applyUserEdits).filter((p) => p.lat != null && !isNaN(p.lat));
      const sc = (p) => { const n = String(p.name || '').toLowerCase(), a = String(p.address || '').toLowerCase(); return n.startsWith(q) ? 0 : n.includes(q) ? 1 : a.includes(q) ? 2 : 9; };
      hits = pool.map((p) => [sc(p), p]).filter((x) => x[0] < 9).sort((x, y) => x[0] - y[0] || (y[1].units || 0) - (x[1].units || 0)).slice(0, 8).map((x) => x[1]); sel = 0;
      list.innerHTML = hits.length ? hits.map((p, i) => `<button type="button" data-i="${i}" class="${i === 0 ? 'on' : ''}"><b>${E(p.name || 'Unnamed')}</b><span>${E([p.address, p.submarket].filter(Boolean).join(' · '))}${byId.has(String(p.id)) ? '' : ' · hidden by filters'}</span></button>`).join('') : '<div class="mm-search-none">No matches</div>';
      list.hidden = false;
    };
    const go = (p) => {
      if (!p) return; list.hidden = true; inp.value = p.name || ''; inp.blur();
      map.flyTo({ center: [+p.lng, +p.lat], zoom: 16.2, pitch: map.getPitch(), bearing: map.getBearing(), speed: 1.8, curve: 1.3, maxDuration: 1600, essential: true, offset: [0, -Math.round(map.getContainer().clientHeight * 0.3)] });   // pin in the upper part so its card fits below
      map.once('moveend', () => { if (byId.has(String(p.id))) openCard(byId.get(String(p.id)), [+p.lng, +p.lat]); });
    };
    inp.addEventListener('input', show); inp.addEventListener('focus', show);
    inp.addEventListener('keydown', (e) => {
      if (list.hidden || !hits.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; list.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', i === sel)); }
      else if (e.key === 'Enter') { e.preventDefault(); go(hits[sel]); } else if (e.key === 'Escape') list.hidden = true;
    });
    list.addEventListener('mousedown', (e) => { const b = e.target.closest('button[data-i]'); if (b) { e.preventDefault(); go(hits[+b.dataset.i]); } });
    inp.addEventListener('blur', () => setTimeout(() => { list.hidden = true; }, 150));
    // tools
    const t = document.createElement('div'); t.className = 'mmx-tools mmgl-tools mmgl-ui';
    const tg = (k, label, sub) => `<button type="button" class="mmx-sw" data-lay="${k}"><span class="mmx-txt"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span><i></i></button>`;
    t.innerHTML = `<div class="mmx-bar">
        <button type="button" class="mmx-tilt" title="Tilt for a 3D view">3D</button>
        <button type="button" class="mmx-draw" title="Draw around an area to total it"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 11.5c-1-2.5.5-6 4-7.2s6.5.4 6.3 3.2-3.4 4.6-6.2 4.4c-1.6-.1-2.2.8-1.7 2.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>Draw area</button>
        <button type="button" class="mmx-layers-btn" aria-expanded="false"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5l5.5 3L8 8.5 2.5 5.5z M2.5 8.2L8 11.2l5.5-3 M2.5 10.9L8 13.9l5.5-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>Layers<span class="n" hidden>0</span></button>
      </div>
      <div class="mmx-menu" hidden>
        <div class="h">Map</div>
        <div class="mmx-bases">
          <button type="button" data-base="day"><span class="sw-streets"></span>Day</button>
          <button type="button" data-base="dusk"><span class="sw-dusk"></span>Dusk</button>
          <button type="button" data-base="satellite"><span class="sw-sat"></span>Satellite</button>
        </div>
        <div class="h">Show</div>
        ${tg('props', 'Properties', 'Pins and clusters')}${tg('heat', 'Rent heat', 'Asking $/SF surface')}${tg('sales', 'Sale comps', 'Investment ◆ and land ■ sales')}${tg('labels', 'Labels', 'Name, rent and occupancy when zoomed in')}${tg('three', '3D buildings', 'Shown when you tilt the map')}
      </div>`;
    host.appendChild(t);
    const menu = t.querySelector('.mmx-menu'), lb = t.querySelector('.mmx-layers-btn');
    lb.onclick = () => { menu.hidden = !menu.hidden; lb.classList.toggle('on', !menu.hidden); };
    t.querySelectorAll('[data-base]').forEach((b) => { b.onclick = () => setBase(b.dataset.base); });
    t.querySelectorAll('[data-lay]').forEach((b) => { b.onclick = () => { const k = b.dataset.lay; S[k] = !S[k]; applyToggles(); if (k === 'heat' && S.heat) drawHeat(); sync(); }; });
    t.querySelector('.mmx-draw').onclick = (e) => { const b = e.currentTarget; if (b.classList.contains('on')) { clearDraw(); return; } startDraw(b); };
    t.querySelector('.mmx-tilt').onclick = (e) => { const flat = map.getPitch() < 10; S.three = flat; applyToggles(); sync(); map.easeTo({ pitch: flat ? 50 : 0, bearing: flat ? map.getBearing() : 0, duration: 900 }); e.currentTarget.textContent = flat ? '2D' : '3D'; view.hidden = !flat; };
    // turn and tilt without a right mouse button
    const view = document.createElement('div'); view.className = 'mmgl-view mmgl-ui'; view.hidden = true;
    view.innerHTML = '<button type="button" data-v="l" title="Turn left">⟲</button><button type="button" data-v="u" title="Tilt more">▲</button><button type="button" data-v="d" title="Tilt less">▼</button><button type="button" data-v="r" title="Turn right">⟳</button><button type="button" data-v="n" title="Face north, flat">N</button>';
    host.appendChild(view);
    view.addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (!b) return; const v = b.dataset.v;
      if (v === 'l' || v === 'r') map.easeTo({ bearing: map.getBearing() + (v === 'l' ? -30 : 30), duration: 500 });
      else if (v === 'u' || v === 'd') map.easeTo({ pitch: Math.max(0, Math.min(70, map.getPitch() + (v === 'u' ? 12 : -12))), duration: 400 });
      else map.easeTo({ bearing: 0, pitch: 0, duration: 700 }); });
    ['mousedown', 'dblclick', 'wheel', 'touchstart'].forEach((ev) => view.addEventListener(ev, (e) => e.stopPropagation()));
    map.on('pitchend', () => { const b = t.querySelector('.mmx-tilt'), flat = map.getPitch() < 10; if (b) b.textContent = flat ? '3D' : '2D'; const v = host.querySelector('.mmgl-view'); if (v) v.hidden = flat; });
    ['mousedown', 'dblclick', 'wheel', 'touchstart'].forEach((ev) => { t.addEventListener(ev, (e) => e.stopPropagation()); sw.addEventListener(ev, (e) => e.stopPropagation()); });
    document.addEventListener('mousedown', (e) => { if (!menu.hidden && !t.contains(e.target)) { menu.hidden = true; lb.classList.remove('on'); } });
    sync();
  }
  function sync() {
    const t = map && map.getContainer().querySelector('.mmgl-tools'); if (!t) return;
    t.querySelectorAll('[data-base]').forEach((b) => b.classList.toggle('on', b.dataset.base === S.base));
    t.querySelectorAll('[data-lay]').forEach((b) => b.classList.toggle('on', !!S[b.dataset.lay]));
    const n = ['heat', 'sales'].filter((k) => S[k]).length, badge = t.querySelector('.mmx-layers-btn .n'); badge.textContent = n; badge.hidden = !n;
  }
  // loaded after the free map was already drawn on the Market Map: take over now
  try { if (typeof getActiveView === 'function' && getActiveView() === 'submarkets' && typeof renderSubmarkets === 'function') renderSubmarkets(); } catch (e) {}

  // ---------- shared Mapbox maps for property and sale comp pages (Dec 2) ----------
  // One map per kind of page, re-used every time a page opens: a Mapbox map load per visit, not one per property.
  const minis = {};
  function miniLayers(m) {
    const mp = m.map; if (!mp.getSource('wb-pin')) mp.addSource('wb-pin', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    const std = m.base !== 'satellite';
    if (!mp.getSource('wb-streets')) mp.addSource('wb-streets', { type: 'vector', url: 'mapbox://mapbox.mapbox-streets-v8' });
    if (!mp.getLayer('wb-3d')) { const b = bldg(m.base, false); mp.addLayer(std ? b : (({ slot, ...x }) => x)(b)); }
    mp.setLayoutProperty('wb-3d', 'visibility', m.three ? 'visible' : 'none');
    // the property's building outline (found under the pin once the map has drawn)
    const sat = m.base === 'satellite';
    const HL = [
      { id: 'wb-bldg-hit', type: 'fill', source: 'wb-streets', 'source-layer': 'building', paint: { 'fill-opacity': 0 } },
      { id: 'wb-bldg-sel-f', type: 'fill', source: 'wb-streets', 'source-layer': 'building', filter: ['in', ['id'], ['literal', []]], paint: { 'fill-color': sat ? '#ffd54a' : '#432890', 'fill-opacity': sat ? 0.16 : 0.12 } },
      { id: 'wb-bldg-sel', type: 'line', source: 'wb-streets', 'source-layer': 'building', filter: ['in', ['id'], ['literal', []]], paint: { 'line-color': sat ? '#ffd54a' : '#432890', 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 1.2, 17, 2.6], 'line-blur': 0.3 } },
    ];
    HL.forEach((l) => { if (!mp.getLayer(l.id)) mp.addLayer(std ? { slot: 'middle', ...l } : l); });
    mp.once('idle', () => miniOutline(m));
    const L1 = { id: 'wb-pin-halo', type: 'circle', source: 'wb-pin', paint: { 'circle-radius': 22, 'circle-color': ['get', 'color'], 'circle-opacity': 0.18, 'circle-emissive-strength': 1, 'circle-pitch-alignment': 'map' } };
    const L2 = { id: 'wb-pin', type: 'circle', source: 'wb-pin', paint: { 'circle-radius': 10, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 3, 'circle-emissive-strength': 1 } };
    [L1, L2].forEach((l) => { if (!mp.getLayer(l.id)) mp.addLayer(std ? { slot: 'top', ...l } : l); });
    if (m.pin) mp.getSource('wb-pin').setData(m.pin);
    m.ready = true;
  }
  function miniOutline(m) {
    const mp = m.map; if (!m.at || m.at.approx || !mp.getLayer('wb-bldg-hit')) return;
    const p = mp.project([m.at.lng, m.at.lat]);
    let fs = mp.queryRenderedFeatures([[p.x - 3, p.y - 3], [p.x + 3, p.y + 3]], { layers: ['wb-bldg-hit'] });
    if (!fs.length) fs = mp.queryRenderedFeatures([[p.x - 14, p.y - 14], [p.x + 14, p.y + 14]], { layers: ['wb-bldg-hit'] }).slice(0, 1);
    const ids = [...new Set(fs.map((f) => f.id).filter((x) => x != null))];
    ['wb-bldg-sel', 'wb-bldg-sel-f'].forEach((id) => mp.setFilter(id, ['in', ['id'], ['literal', ids]]));
  }
  function miniBaseSet(m, k) {
    if (k === m.base) return; m.base = k; m.ready = false;
    m.map.setStyle(k === 'satellite' ? SAT_STYLE : 'mapbox://styles/mapbox/standard', k === 'satellite' ? {} : { config: { basemap: { lightPreset: 'day', showPointOfInterestLabels: true, showTransitLabels: false, show3dObjects: false } } });
    m.box.querySelectorAll('.mmgl-mini-base button[data-b]').forEach((b) => b.classList.toggle('on', b.dataset.b === k));
    if (m.at && !m.at.approx) m.map.easeTo({ center: [m.at.lng, m.at.lat], zoom: k === 'satellite' ? 17.2 : 16.3, duration: 700 });
  }
  function miniThree(m, on) {
    m.three = on; m.box.querySelector('[data-b3]').classList.toggle('on', on);
    if (m.map.getLayer('wb-3d')) m.map.setLayoutProperty('wb-3d', 'visibility', on ? 'visible' : 'none');
    m.map.easeTo({ pitch: on ? 55 : 0, bearing: on ? -15 : 0, duration: 900 });
  }
  // ---------- comp set map (Dec 9): same Mapbox map as the Market Map, Map / Satellite, the set's pins and an optional site pin ----------
  // o: { pts: [{ lat, lng, n, ph, name, tip }], site: {lat,lng,name}|null, canEdit, onSite(v|null), view: {c:[lng,lat], z}|null, onView(v) }
  let csM = null;
  const escH = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  window.wbMapboxToken = () => getToken();
  window.wbSetMapGL = async function (host, o) {
    if (failed || !host) return false;
    const t = await getToken(); if (!t) return false; TOKEN = t;
    await new Promise((res) => (window.mapboxgl ? res() : loadLib(res)));
    if (!window.mapboxgl || failed) return false;
    if (!host.isConnected) return 'retry';   // the panel is still being moved into place: not a failure
    try {
      let m = csM;
      if (!m) {
        const box = document.createElement('div'); box.className = 'mmgl-mini mmx csgl';
        box.innerHTML = '<div class="mmgl-mini-map"></div><div class="mmgl-mini-base"><button type="button" data-b="day" class="on">Map</button><button type="button" data-b="satellite">Satellite</button><button type="button" class="csgl-fs" title="Full screen" aria-label="Full screen">⤢</button></div><div class="cs-site-ctl csgl-ctl" hidden></div>';
        box.querySelector('.csgl-fs').onclick = () => { try { if (document.fullscreenElement) document.exitFullscreen(); else box.requestFullscreen(); } catch (e) {} };
        document.addEventListener('fullscreenchange', () => { const on = document.fullscreenElement === box; box.classList.toggle('csgl-full', on); const b = box.querySelector('.csgl-fs'); b.textContent = on ? '✕' : '⤢'; b.title = on ? 'Exit full screen' : 'Full screen'; setTimeout(() => m.map && m.map.resize(), 60); });
        host.appendChild(box);
        mapboxgl.accessToken = TOKEN;
        const c0 = o.pts[0] || o.site || { lat: 39.74, lng: -104.99 };
        m = csM = { box, base: 'day', marks: [] };
        m.map = new mapboxgl.Map({ container: box.querySelector('.mmgl-mini-map'), style: 'mapbox://styles/mapbox/standard', center: [c0.lng, c0.lat], zoom: 13,
          config: { basemap: { lightPreset: 'day', showPointOfInterestLabels: false, showTransitLabels: false, show3dObjects: false } }, attributionControl: true });
        m.map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-left');
        m.map.on('error', (e) => { const st = e && e.error && e.error.status; if ([401, 402, 403, 429].includes(st)) { try { m.map.remove(); } catch (er) {} box.remove(); csM = null; failed = true; } });
        m.map.on('moveend', () => { if (m.o && m.o.onView && !m.framing) { const c = m.map.getCenter(); m.o.onView({ c: [c.lng, c.lat], z: m.map.getZoom() }); } });
        box.querySelectorAll('.mmgl-mini-base button[data-b]').forEach((b) => {
          b.onclick = () => {
            const k = b.dataset.b; if (k === m.base) return; m.base = k;
            m.map.setStyle(k === 'satellite' ? SAT_STYLE : 'mapbox://styles/mapbox/standard', k === 'satellite' ? {} : { config: { basemap: { lightPreset: 'day', showPointOfInterestLabels: false, showTransitLabels: false, show3dObjects: false } } });
            box.querySelectorAll('.mmgl-mini-base button[data-b]').forEach((x) => x.classList.toggle('on', x.dataset.b === k));
            box.classList.toggle('sat', k === 'satellite');
          };
        });
        try { new ResizeObserver(() => m.map && m.map.resize()).observe(box); } catch (e) {}
      } else host.appendChild(m.box);
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
      host.style.overflow = 'hidden';
      m.o = o;
      const map = m.map;
      // pins (HTML markers, so they stay crisp and above the 3D map in either style)
      m.marks.forEach((mk) => mk.remove()); m.marks = [];
      o.pts.forEach((p) => {
        const el = document.createElement('div'); el.className = 'cm-pin csgl-pin ph-' + p.ph;
        el.innerHTML = `<span>${p.n}</span><b class="csgl-lab">${escH(p.name)}</b>`;
        const mk = new mapboxgl.Marker({ element: el, anchor: 'center' }).setLngLat([p.lng, p.lat])
          .setPopup(new mapboxgl.Popup({ offset: 14, closeButton: false, className: 'csgl-pop' }).setHTML(p.tip)).addTo(map);
        m.marks.push(mk);
      });
      const site = o.site && o.site.lat != null ? o.site : null;
      if (site) {
        const el = document.createElement('div'); el.className = 'cs-site-pin csgl-site';
        el.innerHTML = `<span>★</span><b class="csgl-lab">${escH(site.name || 'Site')}</b>`;
        if (o.canEdit) el.title = 'Drag to move the site';
        const mk = new mapboxgl.Marker({ element: el, anchor: 'center', draggable: !!o.canEdit }).setLngLat([site.lng, site.lat]).addTo(map);
        mk.on('dragend', () => { const ll = mk.getLngLat(); o.onSite({ ...site, lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6) }); });
        m.marks.push(mk);
      }
      // site control, top right under Map / Satellite
      const ctl = m.box.querySelector('.csgl-ctl');
      let placing = null;
      const stopPlacing = () => { if (placing) { map.off('click', placing); placing = null; } map.getCanvas().style.cursor = ''; };
      let offDoc = null;
      const closePop = () => { if (offDoc) { document.removeEventListener('mousedown', offDoc, true); document.removeEventListener('keydown', offDoc, true); offDoc = null; } const pp = ctl.querySelector('.cs-site-pop'); if (pp) pp.remove(); };
      const startPlacing = (name) => {
        closePop();
        ctl.innerHTML = '<span class="cs-site-hint">Click the map where the site is</span><button type="button" data-a="x">Cancel</button>';
        ctl.querySelector('[data-a=x]').onclick = (e2) => { e2.stopPropagation(); paint(); };
        map.getCanvas().style.cursor = 'crosshair';
        // wait a beat so the click on the button itself can't land on the map
        setTimeout(() => { placing = (e) => { stopPlacing(); o.onSite({ lat: +e.lngLat.lat.toFixed(6), lng: +e.lngLat.lng.toFixed(6), name: name || 'Site' }); }; map.once('click', placing); }, 50);
      };
      // pinned: one small chip with the site's name; name, move and remove sit in a popover behind it
      const paint = () => {
        stopPlacing(); closePop();
        ctl.innerHTML = site ? `<button type="button" class="cs-site-chip" data-a="menu" title="${escH(site.name || 'Site')}"${o.canEdit ? ' aria-haspopup="true"' : ' disabled'}><span class="cs-site-k">★</span><span class="cs-site-nm">${escH(site.name || 'Site')}</span>${o.canEdit ? '<i>▾</i>' : ''}</button>`
          : (o.canEdit ? '<button type="button" data-a="add">★ Pin site</button>' : '');
        ctl.hidden = !ctl.innerHTML;
        const add = ctl.querySelector('[data-a=add]'); if (add) add.onclick = (ev) => { ev.stopPropagation(); startPlacing('Site'); };
        const chip = ctl.querySelector('[data-a=menu]');
        if (chip && o.canEdit) chip.onclick = (ev) => {
          ev.stopPropagation();
          if (ctl.querySelector('.cs-site-pop')) { closePop(); return; }
          const pop = document.createElement('div'); pop.className = 'cs-site-pop'; pop.setAttribute('role', 'dialog');
          pop.innerHTML = `<label>Name<input class="cs-site-name" value="${escH(site.name || 'Site')}" maxlength="40"></label><div class="cs-site-acts"><button type="button" data-a="mv">Move pin</button><button type="button" data-a="rm" class="danger">Remove</button></div>`;
          ctl.appendChild(pop);
          const nm = pop.querySelector('.cs-site-name'); nm.focus(); nm.select();
          const saveName = () => { const v = nm.value.trim() || 'Site'; if (v !== (site.name || 'Site')) o.onSite({ ...site, name: v }); else closePop(); };
          nm.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); saveName(); } };
          pop.querySelector('[data-a=mv]').onclick = (e) => { e.stopPropagation(); startPlacing(nm.value.trim() || site.name); };
          pop.querySelector('[data-a=rm]').onclick = (e) => { e.stopPropagation(); closePop(); o.onSite(null); };
          offDoc = (e) => { if (e.type === 'keydown') { if (e.key === 'Escape') closePop(); return; } if (!ctl.contains(e.target)) saveName(); };
          document.addEventListener('mousedown', offDoc, true); document.addEventListener('keydown', offDoc, true);
        };
      };
      paint();
      // frame: the remembered view for this set, else everything on it
      m.framing = true;
      requestAnimationFrame(() => {
        map.resize();
        const all = o.pts.map((p) => [p.lng, p.lat]).concat(site ? [[site.lng, site.lat]] : []);
        if (o.view) map.jumpTo({ center: o.view.c, zoom: o.view.z });
        else if (all.length > 1) { const b = new mapboxgl.LngLatBounds(all[0], all[0]); all.forEach((x) => b.extend(x)); map.fitBounds(b, { padding: 60, maxZoom: 15, duration: 0 }); }
        else if (all.length) map.jumpTo({ center: all[0], zoom: 14 });
        setTimeout(() => { m.framing = false; }, 50);
      });
      return true;
    } catch (e) { console.warn('[map] comp set map unavailable', e); return false; }
  };

  // host: the page's map box; o: { lng, lat, color, approx }; key: 'prop' or 'sc'. Resolves true when Mapbox drew it.
  window.wbMiniGL = async function (host, o, key) {
    key = key || 'prop';
    if (failed || !host || o == null || o.lat == null) return false;
    const t = await getToken(); if (!t) return false; TOKEN = t;
    await new Promise((res) => (window.mapboxgl ? res() : loadLib(res)));
    if (!window.mapboxgl || failed) return false;
    try {
      let m = minis[key];
      if (!m) {
        const box = document.createElement('div'); box.className = 'mmgl-mini mmx';
        box.innerHTML = '<div class="mmgl-mini-map"></div><div class="mmgl-mini-base"><button type="button" data-b="day" class="on">Map</button><button type="button" data-b="satellite">Satellite</button><button type="button" data-b3>3D</button></div><div class="mmgl-mini-hint" hidden>Approximate location</div>';
        host.appendChild(box);
        mapboxgl.accessToken = TOKEN;
        m = minis[key] = { box, base: 'day', ready: false, pin: null, three: false };
        m.map = new mapboxgl.Map({ container: box.querySelector('.mmgl-mini-map'), style: 'mapbox://styles/mapbox/standard', center: [o.lng, o.lat], zoom: 16, pitch: 0, bearing: 0,
          config: { basemap: { lightPreset: 'day', showPointOfInterestLabels: true, showTransitLabels: false, show3dObjects: false } }, attributionControl: true });
        m.map.addControl(new mapboxgl.NavigationControl({ visualizePitch: true }), 'top-left');
        m.map.on('style.load', () => miniLayers(m));
        m.map.on('error', (e) => { const st = e && e.error && e.error.status; if ([401, 402, 403, 429].includes(st) && !m.ready) { try { m.map.remove(); } catch (er) {} box.remove(); delete minis[key]; } });
        box.querySelectorAll('.mmgl-mini-base button[data-b]').forEach((b) => { b.onclick = () => miniBaseSet(m, b.dataset.b); });
        box.querySelector('[data-b3]').onclick = () => miniThree(m, !m.three);
        try { new ResizeObserver(() => m.map && m.map.resize()).observe(box); } catch (e) {}
      } else host.appendChild(m.box);
      // keep the map inside its card: the box fills the host, so the host has to be the positioned, clipped parent
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
      host.style.overflow = 'hidden';
      m.pin = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [o.lng, o.lat] }, properties: { color: o.color || '#432890' } }] };
      if (m.ready && m.map.getSource('wb-pin')) m.map.getSource('wb-pin').setData(m.pin);
      m.box.querySelector('.mmgl-mini-hint').hidden = !o.approx;
      m.at = { lng: o.lng, lat: o.lat, approx: !!o.approx };
      requestAnimationFrame(() => { m.map.resize(); m.map.once('idle', () => miniOutline(m)); m.map.jumpTo({ center: [o.lng, o.lat], zoom: o.approx ? 12 : 16.3, pitch: m.three && !o.approx ? 55 : 0, bearing: m.three && !o.approx ? -15 : 0 }); });
      return true;
    } catch (e) { console.warn('[map] page map unavailable', e); return false; }
  };
})();
