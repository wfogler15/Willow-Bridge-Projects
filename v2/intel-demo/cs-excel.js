/* Comp set workbook (rebuilt Dec 18 2026, Will's market survey format).
   Tabs: Rent Comps (with the map) · Lease-Up · Pipeline · Forecast (RealPage) · Sale Comps.
   Willow Bridge formatting: Aptos Narrow, deep purple title, purple section bars, lavender header rows.
   Every derived number is a formula; blue cells are inputs. Rent per SF leads, monthly rent second; concessions in weeks.
   Data comes from compsets.js (window.wbCsReport). The map is a Mapbox static image (window.wbCsMapImage, shared with the PDF). */
(function () {
  'use strict';
  const LIB = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js';
  let libP = null;
  const loadLib = () => libP || (libP = new Promise((res, rej) => { if (window.ExcelJS) return res(); const s = document.createElement('script'); s.src = LIB; s.onload = () => res(); s.onerror = () => { libP = null; rej(new Error('Excel library did not load')); }; document.head.appendChild(s); }));

  // Willow Bridge palette (from the Centennial market survey)
  const MID = 'FF1D1247', PUR = 'FF432890', LAV = 'FFC7C9FE', LINE = 'FFD9D7E3', SOFT = 'FFF3F1FA', BLUE = 'FF0000FF', WHITE = 'FFFFFFFF', GOLD = 'FFD08A12';
  const FONT = 'Aptos Narrow';
  const F = {
    usd0: '$#,##0;($#,##0);"-"', usd2: '$#,##0.00;($#,##0.00);"-"',
    int: '#,##0;(#,##0);"-"', pct0: '0%', pct1: '0.0%', pct2: '0.00%', dec1: '0.0', mon: 'mmm yyyy', day: 'm/d/yyyy', mi: '0.0 "mi"',
  };
  const ok = (v) => v != null && v !== '' && !isNaN(v);
  const nz = (v) => (ok(v) ? +v : null);
  const col = (n) => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };   // 0 → A
  const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  const d12 = (s) => (s ? new Date(String(s).slice(0, 10) + 'T12:00:00') : null);
  const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const letter = (i) => (i < LETTERS.length ? LETTERS[i] : LETTERS[Math.floor(i / LETTERS.length) - 1] + LETTERS[i % LETTERS.length]);

  // ---------- the map: one static image with numbered comps, lettered pipeline, the site as a star ----------
  window.wbCsMapImage = async function (R, w = 1100, h = 640) {
    try {
      const tok = typeof window.wbMapboxToken === 'function' ? await window.wbMapboxToken() : null;
      if (!tok) return null;
      const o = [];
      (R._rent || []).forEach((r) => { if (r.p.lat != null && r.n <= 99) o.push(`pin-l-${r.n}+432890(${(+r.p.lng).toFixed(5)},${(+r.p.lat).toFixed(5)})`); });
      (R._uc || []).forEach((r) => { if (r.p.lat != null && /^[A-Z]$/.test(r.L)) o.push(`pin-l-${r.L.toLowerCase()}+d08a12(${(+r.p.lng).toFixed(5)},${(+r.p.lat).toFixed(5)})`); });
      if (R.site) o.push(`pin-l-star+e0245e(${(+R.site.lng).toFixed(5)},${(+R.site.lat).toFixed(5)})`);
      if (!o.length) return null;
      const enc = encodeURIComponent(o.join(',')).replace(/%2C/g, ',').replace(/%2B/g, '+').replace(/%28/g, '(').replace(/%29/g, ')');
      const url = `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${enc}/auto/${w}x${h}@2x?padding=70,70,70,70&logo=false&attribution=false&access_token=${tok}`;
      const res = await fetch(url); if (!res.ok) return null;
      const blob = await res.blob();
      return await new Promise((ok2) => { const fr = new FileReader(); fr.onload = () => ok2(fr.result); fr.onerror = () => ok2(null); fr.readAsDataURL(blob); });
    } catch (e) { console.warn('[cs map]', e); return null; }
  };

  // shared numbering so the map, the workbook and the PDF agree: comps 1…n by status then year built, pipeline A…Z by delivery
  window.wbCsNumber = function (R) {
    if (R._rent) return R;
    // status (pre-leasing, lease-up, stabilized), then newest first
    const rank = (r) => (r.pre ? 0 : r.lease ? 1 : 2);
    R._rent = R.ex.slice().sort((a, b) => rank(a) - rank(b) || (b.p.yearBuilt || 0) - (a.p.yearBuilt || 0) || (b.p.avgAskingSF || 0) - (a.p.avgAskingSF || 0));
    R._rent.forEach((r, i) => { r.n = i + 1; r.stat = r.pre ? 'Pre-Leasing' : r.lease ? 'Lease-Up' : 'Stabilized'; });
    R._uc = R.pipe.uc.slice().sort((a, b) => (a.dl || Infinity) - (b.dl || Infinity));
    R._uc.forEach((r, i) => { r.L = letter(i); });
    return R;
  };

  // ---------- sheet helpers ----------
  function newSheet(wb, name, widths) {
    const ws = wb.addWorksheet(name, { views: [{ showGridLines: false }], properties: { defaultRowHeight: 16 } });
    ws.getColumn(1).width = 2;
    widths.forEach((w, i) => { ws.getColumn(i + 2).width = w; });
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } };
    return ws;
  }
  const font = (o = {}) => ({ name: FONT, size: o.size || 11, bold: !!o.bold, italic: !!o.italic, color: { argb: o.color || 'FF000000' } });
  function title(ws, text, meta) {
    const c = ws.getCell('B1'); c.value = text; c.font = font({ size: 14, bold: true, color: MID });
    ws.getRow(1).height = 22;
    let r = 3;
    const narrow = (ws.getColumn(2).width || 10) < 14, vc = narrow ? 'D' : 'C';
    meta.forEach(([k, v, fmt, inp]) => {
      if (narrow) ws.mergeCells(`B${r}:C${r}`);
      const a = ws.getCell(`B${r}`); a.value = k; a.font = font({ bold: true, color: PUR });
      if (inp) input(ws, `${vc}${r}`, v, fmt);
      else { const b = ws.getCell(`${vc}${r}`); b.value = v; b.font = font(); if (fmt) b.numFmt = fmt; b.alignment = { horizontal: 'left' }; }
      r++;
    });
    return r + 1;   // first free row after a blank
  }
  // purple bar across the table
  function bar(ws, r, text, n) {
    for (let i = 0; i < n; i++) { const c = ws.getCell(r, i + 2); c.fill = fill(PUR); c.font = font({ bold: true, color: WHITE }); }
    ws.getCell(r, 2).value = text; ws.getRow(r).height = 18;
  }
  // lavender header row with a medium rule under it
  function head(ws, r, cols) {
    cols.forEach((c, i) => {
      const cell = ws.getCell(r, i + 2); cell.value = c.h;
      cell.font = font({ size: 10, bold: true }); cell.fill = fill(LAV);
      cell.alignment = { horizontal: c.left ? 'left' : 'center', vertical: 'middle', wrapText: true };
      cell.border = { bottom: { style: 'medium', color: { argb: MID } } };
    });
    ws.getRow(r).height = 30;
  }
  // one data row; values may be {f:'…'} formulas
  function row(ws, r, cols, vals, st = {}) {
    vals.forEach((v, i) => {
      const c = cols[i], cell = ws.getCell(r, i + 2);
      if (v && typeof v === 'object' && !(v instanceof Date) && 'f' in v) cell.value = { formula: v.f }; else cell.value = v == null || v === '' ? null : v;
      cell.font = font({ bold: !!st.bold, color: st.input && c.input ? BLUE : 'FF000000' });
      if (c.fmt) cell.numFmt = c.fmt;
      cell.alignment = { horizontal: c.left ? 'left' : 'center', vertical: 'middle' };
      cell.border = st.total ? { top: { style: 'thin', color: { argb: MID } }, bottom: { style: 'medium', color: { argb: MID } } } : { bottom: { style: 'thin', color: { argb: LINE } } };
      if (st.total) cell.fill = fill(SOFT);
    });
  }
  function input(ws, ref, v, fmt) {
    const c = ws.getCell(ref); c.value = v; if (fmt) c.numFmt = fmt; c.font = font({ bold: true, color: BLUE }); c.alignment = { horizontal: 'left' };
    return c;
  }

  window.wbCsExcel = async function (cs) {
    if (!cs || typeof window.wbCsReport !== 'function') return;
    const toast = (t) => { try { if (window.WB && WB.toast) WB.toast(t); } catch (e) {} };
    toast('Building the Excel workbook…');
    let R;
    try { [R] = await Promise.all([window.wbCsReport(cs), loadLib()]); } catch (e) { toast('Couldn’t build the workbook: ' + (e.message || e)); return; }
    window.wbCsNumber(R);
    const W = window.__WBD || {};
    const mkt = String(W.title || '').replace(/\s*(MSA|Metro)$/i, '').split(',')[0] || 'Market';
    const today = new Date(); today.setHours(12, 0, 0, 0);
    const subs = [...new Set(R._rent.map((r) => r.p.submarket).filter(Boolean))];
    const subText = subs.length ? subs.join(', ') : (R.pipe.bl || '');
    const mapP = window.__csxNoMap ? Promise.resolve(null) : window.wbCsMapImage(R);
    const wb = new ExcelJS.Workbook(); wb.creator = 'Willow Bridge Property Company'; wb.created = new Date(); wb.calcProperties.fullCalcOnLoad = true;
    const T = (what) => `${mkt} - ${cs.name} - ${what}`;

    // ================= Rent Comps =================
    const RC = [{ h: '#', w: 5 }, { h: 'Property Name', w: 30, left: true }, { h: 'Property Address', w: 26, left: true }, { h: 'Submarket', w: 18, left: true },
      { h: 'Units', w: 8, fmt: F.int }, { h: 'Year Built', w: 9 }, { h: 'Status', w: 12 }, { h: 'Style', w: 11 }, { h: 'Stories', w: 8 },
      { h: 'Avg Unit SF', w: 10, fmt: F.int }, { h: 'Occupancy', w: 11, fmt: F.pct1 },
      { h: 'Avg Asking / SF', w: 12, fmt: F.usd2 }, { h: 'Avg Asking / Unit', w: 13, fmt: F.usd0 },
      { h: 'Avg Effective / SF', w: 12, fmt: F.usd2 }, { h: 'Avg Effective / Unit', w: 13, fmt: F.usd0 }, { h: 'Concession (wks free)', w: 12, fmt: F.dec1 }];
    const rc = newSheet(wb, 'Rent Comps', RC.map((c) => c.w));
    let r = title(rc, T('Rent Comps'), [['Submarket', subText], ['Date', today, F.day]]);
    bar(rc, r, 'Competitive Set', RC.length); r++;
    head(rc, r, RC); r++;
    // subject site row: what we're underwriting and the rents we propose (blue = type over it); kept out of the comp averages
    {
      const ours = ((R.ums && R.ums.ours) || []).filter((o) => o.u > 0);
      const uT = ours.reduce((t, o) => t + o.u, 0);
      const sfA = uT ? Math.round(ours.reduce((t, o) => t + (o.sf || 0) * o.u, 0) / uT) : null;
      const rA = uT && ours.every((o) => ok(o.r)) ? Math.round(ours.reduce((t, o) => t + o.r * o.u, 0) / uT) : null;
      const nm = (R.site && R.site.name) || (R.ums && R.ums.name && R.ums.name !== 'Subject' ? R.ums.name : '') || 'Subject Site';
      row(rc, r, RC, ['S', nm, (R.site && R.site.address) || null, R.pipe.bl || null, uT || null, null, 'Proposed', null, null, sfA, null,
        { f: `IFERROR(N${r}/K${r},"")` }, rA, { f: `IFERROR(P${r}/K${r},"")` }, rA, { f: `IFERROR((N${r}-P${r})/N${r}*52,"")` }], { input: true, bold: true });
      ['C', 'D', 'E', 'F', 'G', 'I', 'J', 'K', 'N', 'P'].forEach((c) => { rc.getCell(`${c}${r}`).font = font({ bold: true, color: BLUE }); });
      for (let k = 0; k < RC.length; k++) { const c = rc.getCell(r, k + 2); c.fill = fill(SOFT); c.border = { bottom: { style: 'medium', color: { argb: MID } } }; }
      r++;
    }
    const r0 = r;
    // columns: B # · C name · D addr · E sub · F units · G yr · H status · I style · J stories · K SF · L occ · M ask/SF · N ask/mo · O eff/SF · P eff/mo · Q wks
    R._rent.forEach((x) => {
      const p = x.p, sf = nz(p.avgUnitSF), am = nz(p.avgAskingUnit), em = nz(p.avgEffectiveUnit);
      const occ = x.pre ? (ok(p.preLeasing) ? p.preLeasing / 100 : null) : (ok(x.occ) ? x.occ / 100 : null);
      row(rc, r, RC, [x.n, p.name, p.address, p.submarket, nz(p.units), nz(p.yearBuilt), x.stat, p.style || null, nz(p.stories), sf, occ,
        am != null && sf ? { f: `N${r}/K${r}` } : nz(p.avgAskingSF), am,
        em != null && sf ? { f: `P${r}/K${r}` } : nz(p.avgEffectiveSF), em,
        am != null && em != null && am > 0 ? { f: `(N${r}-P${r})/N${r}*52` } : (ok(x.wks) ? +(+x.wks).toFixed(1) : null)]);
      r++;
    });
    const r1 = r - 1;
    const rg = (c) => `${c}$${r0}:${c}$${r1}`;
    // weighted averages for one status (or all): units-weighted; $/SF = Σ rent·units ÷ Σ SF·units
    const tot = (label, st) => {
      const m = st ? `(${rg('H')}="${st}")*` : '';
      const wavg = (c) => ({ f: `IFERROR(SUMPRODUCT(${m}${rg(c)}*${rg('F')})/SUMPRODUCT(${m}(${rg(c)}<>"")*${rg('F')}),"")` });
      const psf = (c) => ({ f: `IFERROR(SUMPRODUCT(${m}${rg(c)}*${rg('F')})/SUMPRODUCT(${m}(${rg(c)}<>"")*${rg('K')}*${rg('F')}),"")` });
      row(rc, r, RC, ['', label, '', '', st ? { f: `SUMIF(${rg('H')},"${st}",${rg('F')})` } : { f: `SUM(${rg('F')})` },
        { f: `IFERROR(ROUND(SUMPRODUCT(${m}${rg('G')}*${rg('F')})/SUMPRODUCT(${m}(${rg('G')}<>"")*${rg('F')}),0),"")` }, '', '', '',
        wavg('K'), wavg('L'), psf('N'), wavg('N'), psf('P'), wavg('P'), wavg('Q')], { total: true, bold: true });
      r++;
    };
    if (R._rent.length) {
      if (R._rent.some((x) => x.stat === 'Stabilized')) tot('Avg / Totals (Stabilized)', 'Stabilized');
      if (R._rent.some((x) => x.stat === 'Lease-Up')) tot('Avg / Totals (Lease-Up)', 'Lease-Up');
      tot('Avg / Totals (All)', '');
    }
    const rcTot = r - 1;
    const mapRow = r + 2;

    // ================= Lease-Up =================
    const O = R.O || { cur: [], fut: [] };
    const LU = [{ h: 'Property Name', w: 30, left: true }, { h: 'Developer / Owner', w: 24, left: true }, { h: 'Style', w: 11 }, { h: 'Units', w: 8, fmt: F.int },
      { h: 'Occupancy', w: 11, fmt: F.pct1 }, { h: 'Occupied Units', w: 10, fmt: F.int }, { h: 'Vacant Units', w: 10, fmt: F.int }, { h: 'Leasing Start', w: 11, fmt: F.mon },
      { h: 'Months Leasing', w: 10, fmt: F.int }, { h: 'Avg Monthly Absorption', w: 12, fmt: F.dec1 }, { h: 'Units to 95%', w: 10, fmt: F.int },
      { h: 'Est. 95% (Own Pace)', w: 12, fmt: F.mon }, { h: 'Est. 95% (Assumed Pace)', w: 13, fmt: F.mon }];
    const lu = newSheet(wb, 'Lease-Up', LU.map((c) => c.w));
    r = title(lu, T('Lease-Up Analysis'), [['Submarket', subText], ['Date', today, F.day, true], ['Assumed Pace (Units/Mo)', R.V || 25, '0', true]]);
    const AS = '$C$4', PACE = '$C$5';
    bar(lu, r, 'Lease-Up Deals', LU.length); r++;
    head(lu, r, LU); r++;
    const l0 = r;
    // B name · C dev · D style · E units · F occ · G occupied · H vacant · I start · J months · K abs · L to95 · M own · N assumed
    O.cur.forEach((x) => {
      const p = x.p;
      row(lu, r, LU, [p.name, p.owner || p.developer || null, p.style || null, nz(p.units), ok(x.l.o) ? x.l.o / 100 : null,
        { f: `IF(F${r}="","",E${r}*F${r})` }, { f: `IF(F${r}="","",E${r}-G${r})` }, x.start || null,
        { f: `IF(I${r}="","",MAX(1,DATEDIF(I${r},${AS},"m")))` }, { f: `IFERROR(G${r}/J${r},"")` }, { f: `IF(F${r}="","",MAX(0,E${r}*0.95-G${r}))` },
        { f: `IF(L${r}="","",IF(L${r}=0,"Stabilized",IFERROR(EDATE(${AS},ROUNDUP(L${r}/K${r},0)),"")))` },
        { f: `IF(L${r}="","",IF(L${r}=0,"Stabilized",EDATE(${AS},ROUNDUP(L${r}/${PACE},0))))` }]);
      r++;
    });
    const l1 = r - 1;
    if (O.cur.length) {
      row(lu, r, LU, ['Total / Avg', '', '', { f: `SUM(E${l0}:E${l1})` }, { f: `IFERROR(G${r}/E${r},"")` }, { f: `SUM(G${l0}:G${l1})` }, { f: `SUM(H${l0}:H${l1})` }, '', '',
        { f: `IFERROR(SUMPRODUCT(K${l0}:K${l1},E${l0}:E${l1})/SUMIF(K${l0}:K${l1},"<>",E${l0}:E${l1}),"")` }, { f: `SUM(L${l0}:L${l1})` }, '', ''], { total: true, bold: true });
      r++;
    } else { lu.getCell(`B${r}`).value = 'No comps leasing up.'; lu.getCell(`B${r}`).font = font({ italic: true }); r++; }
    r++;
    const LP = [{ h: 'Property Name', w: 30, left: true }, { h: 'Developer', w: 24, left: true }, { h: 'Style', w: 11 }, { h: 'Units', w: 8, fmt: F.int },
      { h: 'Est. Delivery', w: 11, fmt: F.mon }, { h: 'Leasing Starts', w: 10, fmt: F.mon }, { h: 'Assumed Pace', w: 10, fmt: F.int }, { h: 'Months to 95%', w: 10, fmt: F.int },
      { h: 'Est. 95%', w: 11, fmt: F.mon }];
    bar(lu, r, 'Pipeline Deals (Under Construction)', LP.length); r++;
    head(lu, r, LP); r++;
    const q0 = r;
    O.fut.forEach((x) => {
      const p = x.p;
      row(lu, r, LP, [p.name, p.developer || p.owner || null, p.style || null, nz(p.units), x.dv || null, { f: `IF(F${r}="",${AS},MAX(F${r},${AS}))` },
        { f: `${PACE}` }, { f: `ROUNDUP(E${r}*0.95/H${r},0)` }, { f: `EDATE(G${r},I${r})` }]);
      r++;
    });
    if (O.fut.length) { row(lu, r, LP, ['Total', '', '', { f: `SUM(E${q0}:E${r - 1})` }, '', '', '', '', { f: `MAX(J${q0}:J${r - 1})` }], { total: true, bold: true }); r++; }
    else { lu.getCell(`B${r}`).value = 'No projects under construction in the set.'; lu.getCell(`B${r}`).font = font({ italic: true }); }

    // ================= Pipeline =================
    const PC = [{ h: 'Count', w: 7 }, { h: 'Property Address', w: 26, left: true }, { h: 'Property Name', w: 28, left: true }, { h: 'Developer', w: 24, left: true },
      { h: 'Units', w: 8, fmt: F.int }, { h: 'Stories', w: 8 }, { h: 'Style', w: 11 }, { h: 'Construction Start', w: 12, fmt: F.mon }, { h: 'Est. Completion', w: 12, fmt: F.mon }, { h: 'Map', w: 6 }];
    const pi = newSheet(wb, 'Pipeline', PC.map((c) => c.w));
    r = title(pi, T('Pipeline'), [['Submarket', R.pipe.bl || subText], ['Date', today, F.day]]);
    const ucBar = r;
    bar(pi, r, 'Under Construction Pipeline', PC.length); r++;
    head(pi, r, PC); r++;
    const u0 = r;
    R._uc.forEach((x, i) => { const p = x.p; row(pi, r, PC, [i + 1, p.address, p.name, p.developer || p.owner || null, nz(p.units), nz(p.stories), p.style || null, x.begun || null, x.dl || null, x.L]); r++; });
    const u1 = Math.max(u0, r - 1), ucT = r;
    row(pi, r, PC, [R._uc.length ? { f: `COUNT(B${u0}:B${u1})` } : 0, 'Total Under Construction', '', '', R._uc.length ? { f: `SUM(F${u0}:F${u1})` } : 0, '', '', '', '', ''], { total: true, bold: true }); r += 2;
    const pr = R.pipe.pr.slice().sort((a, b) => (a.dl || Infinity) - (b.dl || Infinity));
    bar(pi, r, 'Planned & Proposed Pipeline', PC.length); r++;
    head(pi, r, PC); r++;
    const v0 = r;
    pr.forEach((x, i) => { const p = x.p; row(pi, r, PC, [i + 1, p.address, p.name, p.developer || p.owner || null, nz(p.units), nz(p.stories), p.style || null, null, x.dl || null, '']); r++; });
    const v1 = Math.max(v0, r - 1), prT = r;
    row(pi, r, PC, [pr.length ? { f: `COUNT(B${v0}:B${v1})` } : 0, 'Total Planned & Proposed', '', '', pr.length ? { f: `SUM(F${v0}:F${v1})` } : 0, '', '', '', '', ''], { total: true, bold: true }); r += 2;
    row(pi, r, PC, ['', 'Combined Total (Under Construction & Proposed)', '', '', { f: `F${ucT}+F${prT}` }, '', '', '', '', ''], { total: true, bold: true }); r += 2;
    // delivery schedule by half-year (SUMIFS on the completion dates), to the right of the tables in its own columns
    const y0 = today.getFullYear(), halves = [];
    for (let k = (today.getMonth() < 6 ? 0 : 1); halves.length < 6; k++) { const y = y0 + Math.floor(k / 2), h = k % 2; halves.push({ label: `H${h + 1} ${y}`, a: [y, h ? 7 : 1, 1], b: h ? [y + 1, 1, 1] : [y, 7, 1] }); }
    const dsTop = r; r = ucBar;
    const off = 11;   // column L
    pi.getColumn(off + 1).width = 2; pi.getColumn(off + 2).width = 22; for (let k = 0; k < 7; k++) pi.getColumn(off + 3 + k).width = 10;
    const DS = [{ h: 'Status', left: true }, { h: 'Units', fmt: F.int }].concat(halves.map((x) => ({ h: x.label, fmt: F.int })));
    const at = (fn) => (...args) => { const ws2 = { getCell: (rr, cc) => pi.getCell(rr, cc + off), getRow: (rr) => pi.getRow(rr) }; return fn(ws2, ...args); };
    at(bar)(r, 'Delivery Schedule (Units)', DS.length); r++;
    at(head)(r, DS); r++;
    const sumifs = (a, b, h) => `SUMIFS($F$${a}:$F$${b},$J$${a}:$J$${b},">="&DATE(${h.a.join(',')}),$J$${a}:$J$${b},"<"&DATE(${h.b.join(',')}))`;
    const ds0 = r, drow = at(row);
    drow(r, DS, ['Under Construction', { f: `F${ucT}` }].concat(halves.map((h) => (R._uc.length ? { f: sumifs(u0, u1, h) } : 0)))); r++;
    drow(r, DS, ['Planned & Proposed', { f: `F${prT}` }].concat(halves.map((h) => (pr.length ? { f: sumifs(v0, v1, h) } : 0)))); r++;
    drow(r, DS, ['Total', { f: `SUM(${col(off + 2)}${ds0}:${col(off + 2)}${r - 1})` }].concat(halves.map((h, i) => ({ f: `SUM(${col(i + off + 3)}${ds0}:${col(i + off + 3)}${r - 1})` }))), { total: true, bold: true });
    r = dsTop;
    if (R.pipe.base) {
      pi.getCell(`B${r}`).value = `Existing inventory (${R.pipe.bl})`; pi.getCell(`B${r}`).font = font({ bold: true, color: PUR }); input(pi, `F${r}`, R.pipe.base, F.int); r++;
      pi.getCell(`B${r}`).value = 'Under construction as % of inventory'; pi.getCell(`B${r}`).font = font({ bold: true, color: PUR });
      const c = pi.getCell(`F${r}`); c.value = { formula: `IFERROR(F${ucT}/F${r - 1},"")` }; c.numFmt = F.pct1; c.font = font({ bold: true }); c.alignment = { horizontal: 'left' };
    }

    // ================= Forecast (RealPage) =================
    const fc = newSheet(wb, 'Forecast', [12, 11, 12, 11, 11, 13, 12, 12, 12, 4, 30, 12]);
    const RP = R.rp;
    r = title(fc, T('RealPage Forecast'), [['Submarket', RP ? RP.label : 'No RealPage submarket linked'], ['Date', today, F.day]]);
    if (RP) {
      const FC = [{ h: 'Year', w: 12 }, { h: 'Period', w: 11 }, { h: 'Occupancy', fmt: F.pct1 }, { h: 'Supply (Units)', fmt: F.int }, { h: 'Demand (Units)', fmt: F.int },
        { h: 'Net Absorption', fmt: F.int }, { h: 'Effective Rent / SF', fmt: F.usd2 }, { h: 'Effective Rent / Unit', fmt: F.usd0 }, { h: 'YoY Rent Change', fmt: F.pct1 }];
      bar(fc, r, RP.base, FC.length); r++;
      head(fc, r, FC); r++;
      const Y = RP.Y, ys = Object.keys(RP.f).map(Number).filter((y) => y >= Y - 10 && y <= Y + 5).sort((a, b) => a - b);
      const f0 = r;
      ys.forEach((y, i) => {
        const v = RP.f[y] || {};
        row(fc, r, FC, [String(y), y <= Y ? (y === Y ? 'Estimate' : 'Actual') : 'Forecast', nz(v.oc), nz(v.sp), nz(v.dm), { f: `F${r}-E${r}` }, nz(v.eS), nz(v.eR),
          i && ok(v.eR) ? { f: `IFERROR(I${r}/I${r - 1}-1,"")` } : (ok(v.yR) ? v.yR : null)]);
        if (y > Y) for (let k = 0; k < FC.length; k++) fc.getCell(r, k + 2).fill = fill(SOFT);
        r++;
      });
      const f1 = r - 1, fIdx = (y) => f0 + ys.indexOf(y);
      // headline figures to the right: forecast vs the last 10 years
      const nx = ys.filter((y) => y > Y && y <= Y + 3), hs = ys.filter((y) => y > Y - 10 && y <= Y);
      if (nx.length && hs.length) {
        const a = fIdx(nx[0]), b = fIdx(nx[nx.length - 1]), c = fIdx(hs[0]), d = fIdx(hs[hs.length - 1]);
        const K = [['Rent growth, next 3 yrs (avg/yr)', `AVERAGE(J${a}:J${b})`, F.pct1], ['Rent growth, last 10 yrs (avg/yr)', `AVERAGE(J${c}:J${d})`, F.pct1],
          ['Occupancy, ' + nx[nx.length - 1], `D${b}`, F.pct1], ['Occupancy, last 10 yrs (avg)', `AVERAGE(D${c}:D${d})`, F.pct1],
          ['Supply, next 3 yrs (units)', `SUM(E${a}:E${b})`, F.int], ['Demand, next 3 yrs (units)', `SUM(F${a}:F${b})`, F.int], ['Net absorption, next 3 yrs', `SUM(G${a}:G${b})`, F.int]];
        let kr = f0 - 1;
        const hk = fc.getCell(kr, 12); hk.value = 'Summary'; [12, 13].forEach((cc) => { const x = fc.getCell(kr, cc); x.fill = fill(LAV); x.font = font({ size: 10, bold: true }); x.border = { bottom: { style: 'medium', color: { argb: MID } } }; });
        K.forEach(([l, f, fmt]) => { kr++; const x = fc.getCell(kr, 12); x.value = l; x.font = font(); x.border = { bottom: { style: 'thin', color: { argb: LINE } } };
          const y = fc.getCell(kr, 13); y.value = { formula: `IFERROR(${f},"")` }; y.numFmt = fmt; y.font = font({ bold: true }); y.alignment = { horizontal: 'center' }; y.border = { bottom: { style: 'thin', color: { argb: LINE } } }; });
      }
      void f1;
    }

    // ================= Sale Comps =================
    const SC = [{ h: 'Property Name', w: 28, left: true }, { h: 'Property Address', w: 26, left: true }, { h: 'City', w: 14, left: true }, { h: 'Year Built', w: 9 },
      { h: 'Units', w: 8, fmt: F.int }, { h: 'Sale Date', w: 11, fmt: F.day }, { h: 'Sale Price', w: 15, fmt: F.usd0 }, { h: 'Price / Unit', w: 12, fmt: F.usd0 },
      { h: 'Price / SF', w: 10, fmt: F.usd2 }, { h: 'Cap Rate', w: 9, fmt: F.pct2 }, { h: 'Buyer', w: 26, left: true }, { h: 'Seller', w: 26, left: true }, { h: 'Distance', w: 9, fmt: F.mi }];
    const sc = newSheet(wb, 'Sale Comps', SC.map((c) => c.w));
    r = title(sc, T('Sale Comps'), [['Submarket', subText], ['Date', today, F.day]]);
    const inv = R.sales.filter((s) => s.x.comp_type !== 'land').sort((a, b) => String(b.x.sale_date).localeCompare(String(a.x.sale_date)));
    const land = R.sales.filter((s) => s.x.comp_type === 'land').sort((a, b) => String(b.x.sale_date).localeCompare(String(a.x.sale_date)));
    bar(sc, r, 'Investment Sales', SC.length); r++;
    head(sc, r, SC); r++;
    const s0 = r;
    // B name · C addr · D city · E yr · F units · G date · H price · I $/unit · J $/SF · K cap · L buyer · M seller · N dist
    inv.forEach((s) => { const x = s.x;
      row(sc, r, SC, [x.name || x.address, x.address, x.city || x.submarket || null, nz(x.year_built), nz(x.units), d12(x.sale_date), nz(x.sale_price),
        ok(x.sale_price) && ok(x.units) && +x.units ? { f: `H${r}/F${r}` } : nz(s.ppu), nz(x.price_per_sf), ok(s.cap) ? s.cap / 100 : null, x.buyer || null, x.seller || null, ok(s.d) ? +s.d.toFixed(1) : null]); r++; });
    if (inv.length) {
      const s1 = r - 1;
      row(sc, r, SC, ['Total / Avg', '', '', { f: `IFERROR(ROUND(AVERAGE(E${s0}:E${s1}),0),"")` }, { f: `SUM(F${s0}:F${s1})` }, '', { f: `SUM(H${s0}:H${s1})` },
        { f: `IFERROR(SUMIFS(H${s0}:H${s1},F${s0}:F${s1},">0")/SUMIFS(F${s0}:F${s1},H${s0}:H${s1},">0"),"")` }, { f: `IFERROR(AVERAGE(J${s0}:J${s1}),"")` }, { f: `IFERROR(AVERAGE(K${s0}:K${s1}),"")` }, '', '', ''], { total: true, bold: true });
      r++;
    } else { sc.getCell(`B${r}`).value = 'No investment sales in the set.'; sc.getCell(`B${r}`).font = font({ italic: true }); r++; }
    if (land.length) {
      r++;
      const LC = [{ h: 'Property Name', left: true }, { h: 'Property Address', left: true }, { h: 'City', left: true }, { h: 'Acres', fmt: '0.00' }, { h: 'Planned Units', fmt: F.int },
        { h: 'Sale Date', fmt: F.day }, { h: 'Sale Price', fmt: F.usd0 }, { h: 'Price / Unit', fmt: F.usd0 }, { h: 'Price / Land SF', fmt: F.usd2 }, { h: 'Units / Acre', fmt: F.dec1 },
        { h: 'Buyer', left: true }, { h: 'Seller', left: true }, { h: 'Distance', fmt: F.mi }];
      bar(sc, r, 'Land Sales', SC.length); r++;
      head(sc, r, LC); r++;
      const t0 = r;
      land.forEach((s) => { const x = s.x, un = nz(x.proposed_units) || nz(x.units);
        row(sc, r, LC, [x.name || x.address, x.address, x.city || x.submarket || null, nz(x.acres), un, d12(x.sale_date), nz(x.sale_price),
          { f: `IFERROR(H${r}/F${r},"")` }, { f: `IFERROR(H${r}/(E${r}*43560),"")` }, { f: `IFERROR(F${r}/E${r},"")` }, x.buyer || null, x.seller || null, ok(s.d) ? +s.d.toFixed(1) : null]); r++; });
      const t1 = r - 1;
      row(sc, r, LC, ['Total / Avg', '', '', { f: `SUM(E${t0}:E${t1})` }, { f: `SUM(F${t0}:F${t1})` }, '', { f: `SUM(H${t0}:H${t1})` },
        { f: `IFERROR(SUMIFS(H${t0}:H${t1},F${t0}:F${t1},">0")/SUMIFS(F${t0}:F${t1},H${t0}:H${t1},">0"),"")` }, { f: `IFERROR(SUMIFS(H${t0}:H${t1},E${t0}:E${t1},">0")/(SUMIFS(E${t0}:E${t1},H${t0}:H${t1},">0")*43560),"")` },
        { f: `IFERROR(F${r}/E${r},"")` }, '', '', ''], { total: true, bold: true });
    }

    // ================= map under the rent comps =================
    try {
      const png = await Promise.race([mapP, new Promise((res) => setTimeout(() => res(null), 12000))]);
      if (png) {
        const id = wb.addImage({ base64: png, extension: 'png' });
        bar(rc, mapRow, 'Map', RC.length);
        rc.addImage(id, { tl: { col: 1, row: mapRow }, ext: { width: 1100, height: 640 } });
        const lg = rc.getCell(`B${mapRow + 35}`);
        lg.value = `Numbers = rent comps above${R._uc.length ? ' · Gold letters = under construction (Pipeline tab)' : ''}${R.site ? ' · Star = ' + (R.site.name || 'site') : ''}`;
        lg.font = font({ size: 10, color: 'FF555555' });
      }
    } catch (e) { console.warn('[cs excel] map', e); }
    void rcTot;

    const buf = await wb.xlsx.writeBuffer();
    if (typeof window.__csxCapture === 'function') { window.__csxCapture(buf); return; }   // testing hook
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `${mkt} - ${cs.name.replace(/[^\w .-]+/g, '')} - Comp Set ${today.toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    toast('Excel workbook downloaded');
  };
  // for testing: build the workbook and hand back the buffer instead of downloading
  window.wbCsExcelBuffer = null;
})();
