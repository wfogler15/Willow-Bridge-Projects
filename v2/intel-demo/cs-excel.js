/* Comp set workbook (Dec 2026): a formatted Excel file with live formulas, built in the browser with ExcelJS.
   Summary · Rent comps · Unit type rents · Lease-up · Pipeline · Sale comps · Unit mix (floor plans + saturation by bucket).
   Inputs (pace, concession weeks, inventory) are blue cells the reader can change; everything derived is a formula.
   Rent per SF leads, monthly rent second; concessions in weeks free. Data comes from compsets.js (window.wbCsReport). */
(function () {
  'use strict';
  const LIB = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js';
  let libP = null;
  const loadLib = () => libP || (libP = new Promise((res, rej) => { if (window.ExcelJS) return res(); const s = document.createElement('script'); s.src = LIB; s.onload = () => res(); s.onerror = () => { libP = null; rej(new Error('Excel library did not load')); }; document.head.appendChild(s); }));

  const MID = 'FF1D1247', PUR = 'FF432890', GRAY = 'FF7D7994', LINE = 'FFE3E1EA', TINT = 'FFF6F4FB', BLUE = 'FF0000FF';
  const FONT = 'Aptos';
  const F = { usd0: '$#,##0;($#,##0);"–"', usd2: '$#,##0.00;($#,##0.00);"–"', int: '#,##0;(#,##0);"–"', pct1: '0.0%;(0.0%);"–"', dec1: '0.0;(0.0);"–"', dec2: '0.00', date: 'mmm yyyy', day: 'mmm d, yyyy', cap: '0.00%;;"–"', mi: '0.0 "mi"' };
  const ok = (v) => v != null && v !== '' && !isNaN(v);
  const nz = (v) => (ok(v) ? +v : null);
  const col = (n) => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };   // 0 → A

  // one sheet = title block, then a table; returns helpers to write rows
  function sheet(wb, name, title, sub, cols, opts = {}) {
    const ws = wb.addWorksheet(name, { views: [{ showGridLines: false, state: 'frozen', ySplit: 5 }], properties: { defaultRowHeight: 18 } });
    ws.columns = cols.map((c) => ({ width: c.w || 12 }));
    ws.getCell('A1').value = title; ws.getCell('A1').font = { name: FONT, size: 16, bold: true, color: { argb: MID } };
    ws.getCell('A2').value = sub; ws.getCell('A2').font = { name: FONT, size: 10, color: { argb: GRAY } };
    if (opts.note) { ws.getCell('A3').value = opts.note; ws.getCell('A3').font = { name: FONT, size: 9, italic: true, color: { argb: GRAY } }; }
    const hr = ws.getRow(5);
    cols.forEach((c, i) => {
      const cell = hr.getCell(i + 1); cell.value = c.h;
      cell.font = { name: FONT, size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MID } };
      cell.alignment = { horizontal: c.left ? 'left' : 'right', vertical: 'middle', wrapText: true };
    });
    hr.height = 30;
    let r = 6;
    const put = (vals, style = {}) => {
      const row = ws.getRow(r);
      vals.forEach((v, i) => {
        const c = cols[i], cell = row.getCell(i + 1);
        if (v && typeof v === 'object' && !(v instanceof Date) && 'f' in v) cell.value = { formula: v.f }; else cell.value = v == null || v === '' ? null : v;
        cell.font = { name: FONT, size: 10, color: { argb: style.input && c.input ? BLUE : 'FF1D1247' }, bold: !!style.bold };
        if (c.fmt) cell.numFmt = c.fmt;
        cell.alignment = { horizontal: c.left ? 'left' : 'right', vertical: 'middle' };
        cell.border = style.total ? { top: { style: 'medium', color: { argb: MID } } } : { bottom: { style: 'thin', color: { argb: LINE } } };
        if (style.total || c.tint) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: style.total ? 'FFF0EEF7' : TINT } };
      });
      return r++;
    };
    return { ws, put, row: () => r, skip: (n = 1) => { r += n; } };
  }
  const label = (ws, ref, text, opts = {}) => { const c = ws.getCell(ref); c.value = text; c.font = { name: FONT, size: opts.size || 10, bold: !!opts.bold, color: { argb: opts.color || MID } }; return c; };
  const inputCell = (ws, ref, v, fmt, note) => { const c = ws.getCell(ref); c.value = v; c.numFmt = fmt; c.font = { name: FONT, size: 10, bold: true, color: { argb: BLUE } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF7D6' } }; c.border = { top: { style: 'thin', color: { argb: LINE } }, bottom: { style: 'thin', color: { argb: LINE } }, left: { style: 'thin', color: { argb: LINE } }, right: { style: 'thin', color: { argb: LINE } } }; if (note) c.note = note; return c; };

  window.wbCsExcel = async function (cs) {
    if (!cs || typeof window.wbCsReport !== 'function') return;
    const toast = (t) => { try { if (window.WB && WB.toast) WB.toast(t); } catch (e) {} };
    toast('Building the Excel workbook…');
    let R;
    try { [R] = await Promise.all([window.wbCsReport(cs), loadLib()]); } catch (e) { toast('Couldn’t build the workbook: ' + (e.message || e)); return; }
    const W = window.__WBD || {};
    const today = new Date(), todayS = today.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    const wb = new ExcelJS.Workbook(); wb.creator = 'Willow Bridge'; wb.created = today; wb.calcProperties.fullCalcOnLoad = true;
    const SUB = `${W.title || ''} · Willow Bridge Property Company · ${todayS}`;
    const rent = R.ex.slice().sort((a, b) => (b.p.avgAskingSF || 0) - (a.p.avgAskingSF || 0));
    const sm = wb.addWorksheet('Summary', { views: [{ showGridLines: false }] });   // first tab; filled in at the end

    // ---------- Rent comps ----------
    const RC = [{ h: '#', w: 5 }, { h: 'Property', w: 30, left: true }, { h: 'Address', w: 26, left: true }, { h: 'Owner', w: 22, left: true }, { h: 'Type', w: 12, left: true }, { h: 'Status', w: 13, left: true }, { h: 'Built', w: 7 },
      { h: 'Units', w: 8, fmt: F.int }, { h: 'Avg SF', w: 8, fmt: F.int }, { h: 'Occupancy', w: 10, fmt: F.pct1 }, { h: 'Asking $/SF', w: 11, fmt: F.usd2, tint: true }, { h: 'Asking $/mo', w: 11, fmt: F.usd0 }, { h: 'Effective $/SF', w: 12, fmt: F.usd2, tint: true }, { h: 'Effective $/mo', w: 12, fmt: F.usd0 }, { h: 'Weeks free', w: 9, fmt: F.dec1 }];
    const rc = sheet(wb, 'Rent Comps', cs.name + ' · Rent comps', SUB, RC, { note: '$/SF columns are monthly rent ÷ average unit size. Totals weight by units; $/SF weights by square feet.' });
    const r0 = rc.row();
    rent.forEach((x, i) => {
      const p = x.p, r = rc.row();
      rc.put([i + 1, p.name, p.address, p.owner, p.style, x.pre ? 'Pre-leasing' : x.lease ? 'Lease-up' : 'Stabilized', p.yearBuilt, nz(p.units), nz(p.avgUnitSF),
        x.pre ? (ok(p.preLeasing) ? p.preLeasing / 100 : null) : (ok(x.occ) ? x.occ / 100 : null),
        ok(p.avgAskingUnit) && ok(p.avgUnitSF) ? { f: `IFERROR(L${r}/I${r},"")` } : nz(p.avgAskingSF), nz(p.avgAskingUnit),
        ok(p.avgEffectiveUnit) && ok(p.avgUnitSF) ? { f: `IFERROR(N${r}/I${r},"")` } : nz(p.avgEffectiveSF), nz(p.avgEffectiveUnit), ok(x.wks) ? +(+x.wks).toFixed(2) : null]);
    });
    const r1 = rc.row() - 1, rcT = rc.row();
    const wavg = (c) => ({ f: `IFERROR(SUMPRODUCT(${c}${r0}:${c}${r1},$H$${r0}:$H$${r1})/SUMPRODUCT(--(${c}${r0}:${c}${r1}<>""),$H$${r0}:$H$${r1}),"")` });
    if (rent.length) rc.put(['', 'Set total / weighted average', '', '', '', '', { f: `IFERROR(ROUND(SUMPRODUCT(G${r0}:G${r1},H${r0}:H${r1})/SUMPRODUCT(--(G${r0}:G${r1}<>""),H${r0}:H${r1}),0),"")` }, { f: `SUM(H${r0}:H${r1})` }, wavg('I'), wavg('J'),
      { f: `IFERROR(SUMPRODUCT(L${r0}:L${r1},H${r0}:H${r1})/SUMPRODUCT(--(L${r0}:L${r1}<>""),I${r0}:I${r1},H${r0}:H${r1}),"")` }, wavg('L'),
      { f: `IFERROR(SUMPRODUCT(N${r0}:N${r1},H${r0}:H${r1})/SUMPRODUCT(--(N${r0}:N${r1}<>""),I${r0}:I${r1},H${r0}:H${r1}),"")` }, wavg('N'), wavg('O')], { total: true, bold: true });
    rc.ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5, column: RC.length } };

    // ---------- Unit type rents ----------
    const T = [['Studio', 'unitsStudio', 'studioSF', 'studioRent'], ['1 bed', 'units1Bed', 'oneSF', 'oneRent'], ['2 bed', 'units2Bed', 'twoSF', 'twoRent'], ['3 bed', 'units3Bed', 'threeSF', 'threeRent']];
    const UTc = [{ h: 'Property', w: 30, left: true }].concat(...T.map(([t]) => [{ h: t + ' units', w: 8, fmt: F.int }, { h: t + ' SF', w: 8, fmt: F.int }, { h: t + ' $/mo', w: 10, fmt: F.usd0 }, { h: t + ' $/SF', w: 9, fmt: F.usd2, tint: true }]));
    const ut = sheet(wb, 'Unit Type Rents', cs.name + ' · Asking rent by unit type', SUB, UTc);
    const u0 = ut.row();
    rent.forEach((x) => { const p = x.p, r = ut.row(); ut.put([p.name].concat(...T.map((t, k) => { const c = 1 + k * 4; return [nz(p[t[1]]), nz(p[t[2]]), nz(p[t[3]]), ok(p[t[3]]) && ok(p[t[2]]) ? { f: `IFERROR(${col(c + 2)}${r}/${col(c + 1)}${r},"")` } : null]; }))); });
    const u1 = ut.row() - 1;
    if (rent.length) ut.put(['Weighted average'].concat(...T.map((t, k) => { const c = 1 + k * 4, U = col(c), S = col(c + 1), M = col(c + 2);
      return [{ f: `SUM(${U}${u0}:${U}${u1})` }, { f: `IFERROR(SUMPRODUCT(${S}${u0}:${S}${u1},${U}${u0}:${U}${u1})/SUMPRODUCT(--(${S}${u0}:${S}${u1}<>""),${U}${u0}:${U}${u1}),"")` }, { f: `IFERROR(SUMPRODUCT(${M}${u0}:${M}${u1},${U}${u0}:${U}${u1})/SUMPRODUCT(--(${M}${u0}:${M}${u1}<>""),${U}${u0}:${U}${u1}),"")` },
        { f: `IFERROR(SUMPRODUCT(${M}${u0}:${M}${u1},${U}${u0}:${U}${u1})/SUMPRODUCT(--(${M}${u0}:${M}${u1}<>""),${S}${u0}:${S}${u1},${U}${u0}:${U}${u1}),"")` }]; })), { total: true, bold: true });

    // ---------- Lease-up ----------
    const O = R.O;
    const LUc = [{ h: 'Property', w: 30, left: true }, { h: 'Stage', w: 16, left: true }, { h: 'Units', w: 8, fmt: F.int }, { h: 'Leasing from', w: 12, fmt: F.date }, { h: 'Occupancy', w: 10, fmt: F.pct1 }, { h: 'Leases / mo', w: 10, fmt: F.dec1 },
      { h: 'Units to 95%', w: 11, fmt: F.int }, { h: '95% at own pace', w: 13, fmt: F.date }, { h: '95% at assumed pace', w: 15, fmt: F.date, tint: true }];
    const lu = sheet(wb, 'Lease-Up', cs.name + ' · Lease-up outlook', SUB, LUc, { note: 'Change the assumed pace (blue) and the stabilization dates update. Under construction starts leasing at delivery.' });
    label(lu.ws, 'K5', 'Assumed pace (leases/mo)', { bold: true }); inputCell(lu.ws, 'K6', R.V || 25, '0');
    label(lu.ws, 'K8', 'As of', { bold: true }); inputCell(lu.ws, 'K9', today, F.day);
    lu.ws.getColumn(11).width = 24;
    if (O) {
      O.cur.forEach((x) => { const r = lu.row(); lu.put([x.p.name, 'Leasing now', nz(x.p.units), x.start || null, ok(x.l.o) ? x.l.o / 100 : null, ok(x.l.v) ? +x.l.v.toFixed(2) : null,
        { f: `MAX(0,ROUND(C${r}*0.95-C${r}*E${r},0))` }, { f: `IF(OR(G${r}=0,F${r}=""),"",EDATE($K$9,G${r}/F${r}))` }, { f: `IF(G${r}=0,"Stabilized",EDATE($K$9,G${r}/$K$6))` }]); });
      O.fut.forEach((x) => { const r = lu.row(); lu.put([x.p.name, 'Under construction', nz(x.p.units), x.dv || x.start || null, null, null,
        { f: `ROUND(C${r}*0.95,0)` }, '', { f: `IF(D${r}="","",EDATE(MAX(D${r},$K$9),G${r}/$K$6))` }]); });
    }

    // ---------- Pipeline ----------
    const PIc = [{ h: 'Project', w: 30, left: true }, { h: 'Address', w: 26, left: true }, { h: 'Developer', w: 24, left: true }, { h: 'Type', w: 12, left: true }, { h: 'Stage', w: 16, left: true }, { h: 'Units', w: 8, fmt: F.int }, { h: 'Stories', w: 8 }, { h: 'Start', w: 10, fmt: F.date }, { h: 'Completion', w: 11, fmt: F.date }];
    const pi = sheet(wb, 'Pipeline', cs.name + ' · Pipeline', SUB, PIc, { note: 'Under construction counts as supply; proposed is listed below it and does not.' });
    const p0 = pi.row();
    R.pipe.uc.forEach((x) => pi.put([x.p.name, x.p.address, x.p.developer, x.p.style, 'Under construction', nz(x.p.units), nz(x.p.stories), x.begun || null, x.dl || null]));
    const p1 = pi.row() - 1, pT = pi.row();
    pi.put(['Total under construction', '', '', '', '', { f: R.pipe.uc.length ? `SUM(F${p0}:F${p1})` : '0' }, '', '', ''], { total: true, bold: true });
    label(pi.ws, 'K5', `Inventory (${R.pipe.bl || 'submarket'})`, { bold: true }); inputCell(pi.ws, 'K6', R.pipe.base || 0, F.int, 'Existing units in the baseline submarket');
    label(pi.ws, 'K8', 'UC as % of inventory', { bold: true }); const kc = pi.ws.getCell('K9'); kc.value = { formula: `IFERROR(F${pT}/K6,"")` }; kc.numFmt = F.pct1; kc.font = { name: FONT, bold: true, color: { argb: MID } };
    pi.ws.getColumn(11).width = 26;
    if (R.pipe.pr.length) { pi.skip(); R.pipe.pr.forEach((x) => pi.put([x.p.name, x.p.address, x.p.developer, x.p.style, 'Proposed', nz(x.p.units), nz(x.p.stories), null, x.dl || null])); }

    // ---------- Sale comps ----------
    const SCc = [{ h: 'Sold', w: 11, fmt: F.day }, { h: 'Type', w: 11, left: true }, { h: 'Property', w: 30, left: true }, { h: 'Address', w: 26, left: true }, { h: 'Units', w: 8, fmt: F.int }, { h: 'Built', w: 7 }, { h: 'Acres', w: 8, fmt: F.dec2 },
      { h: 'Price', w: 14, fmt: F.usd0 }, { h: '$/unit', w: 11, fmt: F.usd0, tint: true }, { h: '$/land SF', w: 10, fmt: F.usd2 }, { h: 'Cap rate', w: 9, fmt: F.cap }, { h: 'Buyer', w: 26, left: true }, { h: 'Seller', w: 26, left: true }, { h: 'Distance', w: 9, fmt: F.mi }];
    const sc = sheet(wb, 'Sale Comps', cs.name + ' · Sale comps', SUB, SCc, { note: 'Closed sales only. $/unit uses planned units for land. Distance from ' + (R.site ? (R.site.name || 'the site') : 'the center of the set') + '.' });
    R.sales.slice().sort((a, b) => (a.x.comp_type > b.x.comp_type ? 1 : a.x.comp_type < b.x.comp_type ? -1 : String(b.x.sale_date).localeCompare(String(a.x.sale_date)))).forEach((s) => {
      const x = s.x, r = sc.row(), units = nz(x.units) || nz(x.proposed_units);
      sc.put([x.sale_date ? new Date(x.sale_date + 'T12:00:00') : null, x.comp_type === 'land' ? 'Land' : 'Investment', x.name || x.address, x.address, units, nz(x.year_built), nz(x.acres) || null, nz(x.sale_price),
        { f: `IFERROR(H${r}/E${r},"")` }, x.comp_type === 'land' && ok(x.price_per_land_sf) ? +x.price_per_land_sf : null, ok(s.cap) ? s.cap / 100 : null, x.buyer, x.seller, ok(s.d) ? +s.d.toFixed(2) : null]);
    });
    sc.ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5, column: SCc.length } };

    // ---------- Unit mix: every floor plan, then saturation by bucket with SUMIFS ----------
    const M = R.ums;
    const FPc = [{ h: 'Source', w: 10, left: true }, { h: 'Property', w: 28, left: true }, { h: 'Floor plan', w: 22, left: true }, { h: 'Beds', w: 6 }, { h: 'Bucket', w: 24, left: true }, { h: 'Units', w: 8, fmt: F.int }, { h: 'SF', w: 8, fmt: F.int },
      { h: 'Asking $/mo', w: 11, fmt: F.usd0 }, { h: 'Asking $/SF', w: 11, fmt: F.usd2, tint: true }, { h: 'Effective $/mo', w: 12, fmt: F.usd0 }, { h: 'Effective $/SF', w: 12, fmt: F.usd2, tint: true }, { h: 'Note', w: 30, left: true }];
    const fp = sheet(wb, 'Floor Plans', cs.name + ' · Floor plans', SUB, FPc, { note: `Comp floor plans from CoStar (type averages where a comp has none), plus ${M.name}'s plans. Our effective rent uses the lease-up concession on the Unit Mix sheet.` });
    const f0 = fp.row();
    const rows = M.comps.map((c) => ({ src: 'Comp', name: c.name, plan: c.plan + (c.fp ? '' : ' (type avg)'), b: c.b, sf: c.sf, u: c.u, a: c.a, e: c.e })).concat(M.ours.map((o) => ({ src: M.name, name: M.name, plan: o.n || 'Plan', b: o.b, sf: o.sf, u: o.u, a: o.r, e: null, note: o.note, ours: true })))
      .sort((a, b) => (M.bucketOf(a.b, a.sf) - M.bucketOf(b.b, b.sf)) || ((a.sf || 0) - (b.sf || 0)));
    rows.forEach((x) => { const r = fp.row(); fp.put([x.src, x.name, x.plan, x.b, M.buckets[M.bucketOf(x.b, x.sf)], nz(x.u), nz(x.sf), nz(x.a), { f: `IFERROR(H${r}/G${r},"")` },
      x.ours ? { f: `IF(H${r}="","",H${r}*(1-'Unit Mix'!$C$4/52))` } : nz(x.e), { f: `IFERROR(J${r}/G${r},"")` }, x.note || ''], x.ours ? { bold: true } : {}); if (x.ours) fp.ws.getRow(r).eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFECF8' } }; }); });
    const f1 = Math.max(f0, fp.row() - 1);
    fp.ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5, column: FPc.length } };
    const um = wb.addWorksheet('Unit Mix', { views: [{ showGridLines: false, state: 'frozen', ySplit: 7 }] });
    [26, 9, 8, 9, 11, 11, 11, 3, 9, 8, 11, 11, 11, 11].forEach((w, i) => { um.getColumn(i + 1).width = w; });
    label(um, 'A1', cs.name + ' · Unit mix saturation', { size: 16, bold: true }); label(um, 'A2', SUB, { color: GRAY });
    label(um, 'A4', 'Lease-up concession (weeks free) for our effective rents', { bold: true }); inputCell(um, 'C4', M.wks || 0, '0.0');
    const hdr = ['Unit type', 'Comp units', 'Mix', 'Avg SF', 'Asking $/mo', 'Asking $/SF', 'Effective $/SF', '', 'Our units', 'Our mix', 'Our asking $/mo', 'Our $/SF', 'vs comp $/SF', 'Mix vs comps'];
    const grp = um.getRow(6); grp.getCell(2).value = 'COMPS'; grp.getCell(9).value = (M.name || 'SUBJECT').toUpperCase(); [2, 9].forEach((c) => { grp.getCell(c).font = { name: FONT, size: 9, bold: true, color: { argb: c === 9 ? PUR : GRAY } }; });
    const hr = um.getRow(7); hdr.forEach((h, i) => { if (!h) return; const c = hr.getCell(i + 1); c.value = h; c.font = { name: FONT, size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: i >= 8 ? PUR : MID } }; c.alignment = { horizontal: i ? 'right' : 'left', vertical: 'middle', wrapText: true }; }); hr.height = 30;
    const FP = (c) => `'Floor Plans'!$${c}$${f0}:$${c}$${f1}`;
    const b0 = 8;
    M.buckets.forEach((b, i) => {
      const r = b0 + i, row = um.getRow(r);
      const cu = `SUMIFS(${FP('F')},${FP('E')},$A${r},${FP('A')},"Comp")`, ou = `SUMIFS(${FP('F')},${FP('E')},$A${r},${FP('A')},"<>Comp")`;
      const sumprod = (val, src) => `SUMPRODUCT((${FP('E')}=$A${r})*(${FP('A')}${src})*${FP(val)}*${FP('F')})`;
      const vals = [b, { formula: cu }, { formula: `IFERROR(B${r}/B$${b0 + M.buckets.length},"")` }, { formula: `IFERROR(${sumprod('G', '="Comp"')}/B${r},"")` }, { formula: `IFERROR(${sumprod('H', '="Comp"')}/B${r},"")` },
        { formula: `IFERROR(${sumprod('H', '="Comp"')}/${sumprod('G', '="Comp"')},"")` }, { formula: `IFERROR(${sumprod('J', '="Comp"')}/${sumprod('G', '="Comp"')},"")` }, null,
        { formula: ou }, { formula: `IFERROR(I${r}/I$${b0 + M.buckets.length},"")` }, { formula: `IFERROR(${sumprod('H', '<>"Comp"')}/I${r},"")` }, { formula: `IFERROR(${sumprod('H', '<>"Comp"')}/${sumprod('G', '<>"Comp"')},"")` },
        { formula: `IF(OR(L${r}="",F${r}=""),"",L${r}-F${r})` }, { formula: `IF(I${r}=0,"",J${r}-C${r})` }];
      const fm = [null, F.int, F.pct1, F.int, F.usd0, F.usd2, F.usd2, null, F.int, F.pct1, F.usd0, F.usd2, '+$0.00;-$0.00;"–"', '+0.0%;-0.0%;"–"'];
      vals.forEach((v, k) => { const c = row.getCell(k + 1); c.value = v; if (fm[k]) c.numFmt = fm[k]; c.font = { name: FONT, size: 10, color: { argb: MID } }; c.alignment = { horizontal: k ? 'right' : 'left' }; c.border = { bottom: { style: 'thin', color: { argb: LINE } } }; if (k >= 8) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TINT } }; });
    });
    const t = b0 + M.buckets.length, tr = um.getRow(t);
    const tot = ['Total / average', { formula: `SUM(B${b0}:B${t - 1})` }, { formula: 'IF(B' + t + '=0,"",1)' }, { formula: `IFERROR(SUMPRODUCT(${FP('G')}*${FP('F')}*(${FP('A')}="Comp"))/B${t},"")` }, { formula: `IFERROR(SUMPRODUCT(${FP('H')}*${FP('F')}*(${FP('A')}="Comp"))/B${t},"")` },
      { formula: `IFERROR(SUMPRODUCT(${FP('H')}*${FP('F')}*(${FP('A')}="Comp"))/SUMPRODUCT(${FP('G')}*${FP('F')}*(${FP('A')}="Comp")),"")` }, { formula: `IFERROR(SUMPRODUCT(${FP('J')}*${FP('F')}*(${FP('A')}="Comp"))/SUMPRODUCT(${FP('G')}*${FP('F')}*(${FP('A')}="Comp")),"")` }, null,
      { formula: `SUM(I${b0}:I${t - 1})` }, { formula: 'IF(I' + t + '=0,"",1)' }, { formula: `IFERROR(SUMPRODUCT(${FP('H')}*${FP('F')}*(${FP('A')}<>"Comp"))/I${t},"")` }, { formula: `IFERROR(SUMPRODUCT(${FP('H')}*${FP('F')}*(${FP('A')}<>"Comp"))/SUMPRODUCT(${FP('G')}*${FP('F')}*(${FP('A')}<>"Comp")),"")` }, { formula: `IF(OR(L${t}="",F${t}=""),"",L${t}-F${t})` }, null];
    const fmT = [null, F.int, F.pct1, F.int, F.usd0, F.usd2, F.usd2, null, F.int, F.pct1, F.usd0, F.usd2, '+$0.00;-$0.00;"–"', null];
    tot.forEach((v, k) => { const c = tr.getCell(k + 1); c.value = v; if (fmT[k]) c.numFmt = fmT[k]; c.font = { name: FONT, size: 10, bold: true, color: { argb: MID } }; c.alignment = { horizontal: k ? 'right' : 'left' }; c.border = { top: { style: 'medium', color: { argb: MID } } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0EEF7' } }; });
    label(um, `A${t + 2}`, 'Every comp and subject floor plan is on the Floor Plans sheet. Add or change our plans there (Source = ' + M.name + ') and this table follows.', { color: GRAY, size: 9 });

    // ---------- Summary (first sheet) ----------
    [30, 16, 34].forEach((w, i) => { sm.getColumn(i + 1).width = w; });
    label(sm, 'A1', 'WILLOW BRIDGE PROPERTY COMPANY', { size: 9, bold: true, color: PUR });
    label(sm, 'A2', cs.name, { size: 22, bold: true }); label(sm, 'A3', `Rent comp set · ${W.title || ''} · ${todayS}`, { color: GRAY });
    if (R.site) label(sm, 'A4', `Site: ${R.site.name || 'Site'} (${(+R.site.lat).toFixed(5)}, ${(+R.site.lng).toFixed(5)})`, { color: GRAY });
    const kp = [
      ['Rent comps', { f: `COUNTA('Rent Comps'!B${r0}:B${Math.max(r0, r1)})` }, F.int, 'properties'],
      ['Units', { f: `'Rent Comps'!H${rcT}` }, F.int, 'in the rent comps'],
      ['Asking rent per SF', { f: `'Rent Comps'!K${rcT}` }, F.usd2, 'weighted by square feet'],
      ['Asking rent per month', { f: `'Rent Comps'!L${rcT}` }, F.usd0, 'weighted by units'],
      ['Effective rent per SF', { f: `'Rent Comps'!M${rcT}` }, F.usd2, 'net of concessions'],
      ['Effective rent per month', { f: `'Rent Comps'!N${rcT}` }, F.usd0, ''],
      ['Concessions', { f: `'Rent Comps'!O${rcT}` }, '0.0 "wks free"', 'weighted by units'],
      ['Occupancy', { f: `'Rent Comps'!J${rcT}` }, F.pct1, 'stabilized and leasing up'],
      ['Average unit size', { f: `'Rent Comps'!I${rcT}` }, '#,##0 "SF"', ''],
      ['Under construction', { f: `'Pipeline'!F${pT}` }, '#,##0 "units"', R.pipe.bl ? 'pipeline area' : ''],
      ['UC as % of inventory', { f: `'Pipeline'!K9` }, F.pct1, R.pipe.bl || ''],
    ];
    const hh = sm.getRow(6); ['Figure', 'Value', 'Basis'].forEach((h, i) => { const c = hh.getCell(i + 1); c.value = h; c.font = { name: FONT, size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MID } }; c.alignment = { horizontal: i === 1 ? 'right' : 'left' }; });
    kp.forEach(([l, v, fmt, b], i) => { const row = sm.getRow(7 + i);
      const a = row.getCell(1); a.value = l; a.font = { name: FONT, size: 10.5, color: { argb: MID } };
      const c = row.getCell(2); c.value = { formula: v.f }; c.numFmt = fmt; c.font = { name: FONT, size: 11, bold: true, color: { argb: MID } }; c.alignment = { horizontal: 'right' };
      const d = row.getCell(3); d.value = b; d.font = { name: FONT, size: 9.5, color: { argb: GRAY } }; d.alignment = { indent: 2 };
      [a, c, d].forEach((x) => { x.border = { bottom: { style: 'thin', color: { argb: LINE } } }; });
    });
    label(sm, `A${8 + kp.length}`, 'Sheets: Rent Comps · Unit Type Rents · Lease-Up · Pipeline · Sale Comps · Floor Plans · Unit Mix. Blue cells are assumptions you can change.', { color: GRAY, size: 9 });
    label(sm, `A${9 + kp.length}`, 'Source: CoStar, RealPage, brokers and Willow Bridge research. Confidential.', { color: GRAY, size: 9 });

    // page setup for printing every sheet: landscape, fit to one page wide
    wb.worksheets.forEach((s) => { s.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } }; s.headerFooter = { oddFooter: '&L&8Willow Bridge · Confidential&R&8&P of &N' }; });

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `Willow Bridge - ${cs.name.replace(/[^\w .-]+/g, '')} comp set ${today.toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    toast('Excel workbook downloaded');
  };
})();
