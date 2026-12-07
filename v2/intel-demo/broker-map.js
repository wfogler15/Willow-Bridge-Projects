/* Sale comps from any spreadsheet (usually a broker's list): the user matches its columns to ours once,
   the layout is remembered for the next file with the same headers, and rows come out in the same shape
   as WBUpload.parseSaleComps so they go through the same check and load.
   window.WBBroker = { guess, toRows, readSheet, saveLayout, loadLayout, FIELDS, locate } */
(function (root) {
  'use strict';
  const isBlank = (v) => v == null || (typeof v === 'string' && v.trim() === '') || (typeof v === 'number' && isNaN(v));
  const str = (v) => { if (isBlank(v)) return null; if (v instanceof Date) return isoDate(v); const s = String(v).trim(); return s || null; };
  const pad = (n) => String(n).padStart(2, '0');
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  function isoDate(v) {
    if (isBlank(v)) return null;
    if (v instanceof Date) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
    if (typeof v === 'number') { if (v > 20000 && v < 80000 && root.XLSX) { const d = root.XLSX.SSF.parse_date_code(v); return d ? `${d.y}-${pad(d.m)}-${pad(d.d)}` : null; } return null; }
    const s = String(v).trim(); let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
    if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/))) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${pad(m[1])}-${pad(m[2])}`; }
    if ((m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/))) { const mo = MON[m[1].slice(0, 4).toLowerCase()] || MON[m[1].slice(0, 3).toLowerCase()]; if (mo) return `${m[3]}-${pad(mo)}-${pad(m[2])}`; }
    if ((m = s.match(/^([A-Za-z]{3,9})[-\s']+(\d{2,4})$/)) && MON[m[1].slice(0, 3).toLowerCase()]) { const y = m[2].length === 2 ? '20' + m[2] : m[2]; return `${y}-${pad(MON[m[1].slice(0, 3).toLowerCase()])}-01`; }   // "Mar-24" → first of the month
    if ((m = s.match(/^Q([1-4])\s*'?(\d{2,4})$/i))) { const y = m[2].length === 2 ? '20' + m[2] : m[2]; return `${y}-${pad((+m[1] - 1) * 3 + 2)}-15`; }   // "Q2 2025" → mid-quarter
    return null;
  }
  /** "$62.5M", "62,500,000", "$1.2B", "350K", "(1,000)" → number */
  function money(v) {
    if (isBlank(v)) return null; if (typeof v === 'number') return v;
    let s = String(v).trim().toLowerCase().replace(/[$,\s]/g, '').replace(/^\((.*)\)$/, '-$1');
    const m = s.match(/^(-?\d*\.?\d+)(k|m|mm|b|bn)?$/); if (!m) return null;
    const mult = { k: 1e3, m: 1e6, mm: 1e6, b: 1e9, bn: 1e9 }[m[2]] || 1;
    return Number(m[1]) * mult;
  }
  const num = (v) => { if (isBlank(v)) return null; if (typeof v === 'number') return v; const n = Number(String(v).replace(/[$,%\s]/g, '')); return isNaN(n) ? null : n; };
  const int = (v) => { const n = num(v); return n == null ? null : Math.round(n); };
  const pct = (v) => { const n = num(v); if (n == null) return null; return Math.abs(n) < 1 ? +(n * 100).toFixed(3) : n; };   // 0.0525 or 5.25 → 5.25

  // Our fields, in the order the matcher shows them. need: must be matched to load.
  const FIELDS = [
    { k: 'name', label: 'Property name', hint: ['property name', 'property', 'name', 'asset', 'community', 'project'] },
    { k: 'address', label: 'Address', hint: ['address', 'street', 'location'] },
    { k: 'city', label: 'City', hint: ['city', 'municipality', 'submarket city'] },
    { k: 'state', label: 'State', hint: ['state', 'st'] },
    { k: 'sale_date', label: 'Sale date', need: true, hint: ['sale date', 'close date', 'closing date', 'date sold', 'closed', 'sold', 'date', 'coe'] },
    { k: 'sale_price', label: 'Sale price', hint: ['sale price', 'purchase price', 'price', 'consideration', 'total price'] },
    { k: 'units', label: 'Units', hint: ['units', 'unit count', '# units', 'number of units', 'no. units', 'doors'] },
    { k: 'price_per_unit', label: 'Price / unit', hint: ['price/unit', 'price per unit', '$/unit', 'per unit', 'ppu', '$/door', 'per door'] },
    { k: 'year_built', label: 'Year built', hint: ['year built', 'yr built', 'built', 'vintage', 'yob'] },
    { k: 'acres', label: 'Acres', hint: ['acres', 'acreage', 'land area', 'site size', 'ac'] },
    { k: 'cap_rate', label: 'Cap rate', hint: ['cap rate', 'cap', 'going-in cap', 'in-place cap'] },
    { k: 'buyer', label: 'Buyer', hint: ['buyer', 'purchaser', 'acquirer'] },
    { k: 'seller', label: 'Seller', hint: ['seller', 'vendor'] },
    { k: 'broker', label: 'Broker', hint: ['broker', 'listing broker', 'brokerage'] },
    { k: 'type', label: 'Investment or land', hint: ['type', 'property type', 'sale type', 'asset type', 'deal type'] },
    { k: 'lat', label: 'Latitude', hint: ['latitude', 'lat'] },
    { k: 'lng', label: 'Longitude', hint: ['longitude', 'lng', 'lon', 'long'] },
    { k: 'notes', label: 'Notes', hint: ['notes', 'comments', 'remarks', 'comment'] },
  ];

  /** First sheet and row that looks like a header (3+ text cells, one of them a date or price word). */
  function readSheet(wb, sheetName) {
    const X = root.XLSX;
    const names = sheetName ? [sheetName] : wb.SheetNames;
    for (const nm of names) {
      const rows = X.utils.sheet_to_json(wb.Sheets[nm], { header: 1, raw: true, defval: null, blankrows: false });
      for (let i = 0; i < Math.min(rows.length, 25); i++) {
        const r = rows[i] || []; const txt = r.filter((c) => typeof c === 'string' && c.trim());
        if (txt.length >= 3 && txt.some((c) => /date|price|sold|closed|units|property|address/i.test(c))) {
          const head = r.map((c, j) => (c == null || String(c).trim() === '' ? `Column ${j + 1}` : String(c).replace(/\s+/g, ' ').trim()));
          const body = rows.slice(i + 1).filter((x) => x && x.some((c) => !isBlank(c)));
          return { sheet: nm, head, body, headerRow: i };
        }
      }
    }
    return null;
  }

  /** Best guess for each field: an exact header match beats a contains match; each column used once. */
  function guess(head) {
    const low = head.map((h) => h.toLowerCase().replace(/[^a-z0-9$#/%. ]/g, ' ').replace(/\s+/g, ' ').trim());
    const used = new Set(), map = {};
    for (const pass of ['exact', 'contains']) {
      for (const f of FIELDS) {
        if (map[f.k] != null) continue;
        for (const h of f.hint) {
          const j = low.findIndex((c, i) => !used.has(i) && (pass === 'exact' ? c === h : (h.length > 3 ? c.includes(h) : c.split(' ').includes(h))));
          if (j >= 0) { map[f.k] = j; used.add(j); break; }
        }
      }
    }
    return map;
  }

  const sig = (head) => 'wbBrokerLayout:' + head.map((h) => h.toLowerCase()).join('|');
  function saveLayout(head, layout) { try { localStorage.setItem(sig(head), JSON.stringify(layout)); } catch (e) {} }
  function loadLayout(head) { try { return JSON.parse(localStorage.getItem(sig(head)) || 'null'); } catch (e) { return null; } }

  const LAND = /land|site|dev|entitled|ground|acre/i;
  /** layout: { map: {field: colIndex}, kind: 'investment'|'land'|'column', file } → { rows, skipped } */
  function toRows(sheet, layout, opts = {}) {
    const m = layout.map || {}, get = (r, k) => (m[k] == null || m[k] === '' ? null : r[+m[k]]);
    const rows = [], skipped = [];
    sheet.body.forEach((r, i) => {
      const name = str(get(r, 'name')), address = str(get(r, 'address'));
      const label = name || address || `Row ${sheet.headerRow + i + 2}`;
      const sale_date = isoDate(get(r, 'sale_date'));
      if (!name && !address) { skipped.push({ id: '', name: label, reason: 'No property name or address' }); return; }
      if (!sale_date) { skipped.push({ id: '', name: label, reason: `No sale date${get(r, 'sale_date') != null ? ` (couldn't read "${get(r, 'sale_date')}")` : ''}` }); return; }
      if (/total|average|median/i.test(name || '') && !address) { skipped.push({ id: '', name: label, reason: 'Looks like a total row' }); return; }
      const typeTxt = str(get(r, 'type')) || '';
      const units = int(get(r, 'units')), acres = num(get(r, 'acres'));
      const isLand = layout.kind === 'land' ? true : layout.kind === 'investment' ? false : (LAND.test(typeTxt) || (!units && !!acres));
      const price = money(get(r, 'sale_price'));
      let ppu = money(get(r, 'price_per_unit'));
      if (ppu == null && price && units) ppu = Math.round(price / units);
      const salePrice = price != null ? price : (ppu && units ? ppu * units : null);
      let yb = int(get(r, 'year_built')); if (yb != null && (yb < 1800 || yb > 2100)) yb = null;
      const lat = num(get(r, 'lat')), lng = num(get(r, 'lng'));
      rows.push({
        comp_type: isLand ? 'land' : 'investment', name: name || address, address, city: str(get(r, 'city')),
        lat: lat != null && Math.abs(lat) <= 90 ? lat : null, lng: lng != null && Math.abs(lng) <= 180 ? lng : null, sale_date,
        sale_price: salePrice, units, year_built: isLand ? null : yb, acres, price_per_unit: ppu,
        cap_rate: isLand ? null : pct(get(r, 'cap_rate')), buyer: str(get(r, 'buyer')), seller: str(get(r, 'seller')), broker: str(get(r, 'broker')),
        portfolio: false, source: 'broker',
        notes: [`From ${layout.file || 'a broker file'} (uploaded ${opts.asOf || isoDate(new Date())})`, str(get(r, 'notes')), typeTxt && layout.kind === 'column' ? typeTxt : null].filter(Boolean).join(' · '),
        legacy: { source_file: layout.file || null, state: str(get(r, 'state')) },
      });
    });
    return { rows, skipped };
  }

  // ---------- location for rows without lat/lng ----------
  const normAddr = (a) => (a || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[.,#]/g, ' ')
    .replace(/\b(street)\b/g, 'st').replace(/\b(avenue)\b/g, 'ave').replace(/\b(road)\b/g, 'rd').replace(/\b(drive)\b/g, 'dr')
    .replace(/\b(boulevard)\b/g, 'blvd').replace(/\b(parkway)\b/g, 'pkwy').replace(/\bnorth\b/g, 'n').replace(/\bsouth\b/g, 's')
    .replace(/\beast\b/g, 'e').replace(/\bwest\b/g, 'w').replace(/\s+/g, ' ').trim();
  const STOP = new Set(['the', 'at', 'apartments', 'apartment', 'apts', 'homes', 'residences', 'of', 'on', 'and', 'luxury', 'living', 'lofts', 'flats']);
  const toks = (n) => new Set((n || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((t) => t && !STOP.has(t)));
  const jac = (a, b) => { if (!a.size || !b.size) return 0; let i = 0; a.forEach((t) => { if (b.has(t)) i++; }); return i / (a.size + b.size - i); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /** Fill lat/lng: first from a property we already have (same address, or same name in the same city), then OpenStreetMap.
      props: [{name,address,city,lat,lng}]. state: default state for the search. onStep(text). Returns counts. */
  async function locate(rows, { props = [], state = '', onStep = () => {} } = {}) {
    const byAddr = new Map(), withTok = [];
    props.forEach((p) => { if (p.lat == null || p.lng == null) return; if (p.address) byAddr.set(normAddr(p.address), p); withTok.push([toks(p.name), p]); });
    const out = { matched: 0, geocoded: 0, missing: 0 };
    const need = rows.filter((r) => (r.lat == null || r.lng == null) && !r._tried);
    need.forEach((r) => Object.defineProperty(r, '_tried', { value: true, enumerable: false }));   // don't search twice if Check runs again
    for (const r of need) {
      let p = r.address && byAddr.get(normAddr(r.address));
      if (!p && r.name) {
        const t = toks(r.name); let best = null, bs = 0;
        for (const [pt, pp] of withTok) { const s = jac(t, pt); if (s > bs && (!r.city || !pp.city || pp.city.toLowerCase() === r.city.toLowerCase())) { bs = s; best = pp; } }
        if (bs >= 0.8) p = best;
      }
      if (p) { r.lat = p.lat; r.lng = p.lng; r.legacy.geocode = 'matched property'; out.matched++; }
    }
    const still = need.filter((r) => r.lat == null && r.address);
    let i = 0;
    for (const r of still) {
      i++; onStep(`Finding locations on the map: ${i} of ${still.length}`);
      const q = [r.address, r.city, r.legacy.state || state].filter(Boolean).join(', ');
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&countrycodes=us&limit=1&q=${encodeURIComponent(q)}`, { headers: { Accept: 'application/json' } });
        const j = await res.json();
        if (j && j[0]) { r.lat = +j[0].lat; r.lng = +j[0].lon; r.legacy.geocode = 'openstreetmap'; out.geocoded++; }
      } catch (e) {}
      await sleep(1100);   // OpenStreetMap asks for no more than one search a second
    }
    out.missing = rows.filter((r) => r.lat == null || r.lng == null).length;
    return out;
  }

  root.WBBroker = { FIELDS, readSheet, guess, toRows, saveLayout, loadLayout, locate, isoDate, money };
})(typeof window !== 'undefined' ? window : globalThis);
