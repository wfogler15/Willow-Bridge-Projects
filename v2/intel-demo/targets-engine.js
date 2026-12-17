/* Submarket Targets: the engine (no DOM). Browser: window.WBTargets.score(...). Node: require() for testing.
   Five metrics, each shown as forecast + 10-year history (RealPage annual), and each also ranked 0–100 among the metro's submarkets:
     rent  effective rent growth: forecast (today → the year after delivery) and the last 10 years, per year
     occ   occupancy: forecast in the delivery year and the 10-year average
     sd    supply vs demand: units absorbed minus units delivered, as % of inventory, forecast (to delivery) and last 10 years
     lu    lease-up velocity: occupied units ÷ months since first move-in (RealPage's date) for buildings with a first move-in in the last 36 months; blended with 5 buildings of metro average
     feas  feasibility: Class A effective rent/SF today vs the rent the YOC matrix needs for the product built there; clears when ≥ needed
   Each input is scored against the whole market (RealPage's 'Market' row, same math): matching the market = 50, `band` better = 100,
   `band` worse = 0, straight line, clamped. Feasibility is the exception: it's absolute (clears or not), 30% short = 0, clears = 100.
   Blends: rent 70% forecast / 30% history, occupancy 65 / 35, net absorption 50 / 50.
   Score = the weighted average of the five metric scores (DEFAULT_WEIGHTS) + the team's ±10. Tiers: ≥ 75 Target, 65–74 Watch, below Pass. */
(function (root) {
  'use strict';
  // our assumptions: rents and the supply/demand balance drive a Class A lease-up the most; feasibility is the go/no-go
  const DEFAULT_WEIGHTS = { rent: 25, lvl: 15, occ: 15, sd: 25, lu: 5, feas: 15 };
  // fixed scales: a metric at `lo` scores 0, at `hi` scores 100, straight line between (clamped). Same in every market.
  // relative scales: score = 50 + (submarket − market) ÷ band × 50, clamped 0–100. `band` = how far from the market earns 0 or 100.
  const SCALES = {
    fwd: { band: 0.0125, label: 'Forecast rent growth', fmt: 'pts', rel: true },      // ±1.25 pts/yr vs market
    hist: { band: 0.015, label: '10-yr rent growth', fmt: 'pts', rel: true },          // ±1.5 pts/yr
    ocD: { band: 0.01, label: 'Occupancy at delivery', fmt: 'pts', rel: true },        // ±1.0 pt
    ocAvg: { band: 0.0075, label: '10-yr avg occupancy', fmt: 'pts', rel: true },      // ±0.75 pt
    netF: { band: 0.0075, label: 'Forecast demand − supply', fmt: 'pts', rel: true },  // ±0.75% of inventory
    netH: { band: 0.04, label: '10-yr demand − supply', fmt: 'pts', rel: true },       // ±4% of inventory
    // demand depth: units absorbed as a share of inventory, compared to the market as a ratio (±60% of the market's rate = 100 / 0)
    demF: { band: 0.6, label: 'Forecast absorption', fmt: 'pct', rel: 'ratio' },
    demH: { band: 0.6, label: '10-yr absorption', fmt: 'pct', rel: 'ratio' },
    // rent level: institutional asking rent per SF vs the metro's (unit-weighted, same comps as feasibility); ±12% = 100 / 0
    lvl: { band: 0.12, label: 'Asking rent vs market', fmt: 'psf', rel: 'ratio' },
    pp12: { band: 4, label: 'Lease-up velocity', fmt: 'num', rel: true },              // ±4 units/mo vs the metro average
    gap: { lo: -0.3, hi: 0, label: 'Comp rent vs needed', fmt: 'pct' },              // absolute: 30% short → 0, clears → 100
  };
  const LU_MIN_UNITS = 150;   // lease-up comps: buildings with 150+ units (smaller ones lease slower in units/mo and aren't our product)
  const CURVE_MID = 65, CURVE = 30 / 35;   // see the curve note in score()
  const TIERS = { target: 75, watch: 65 };   // score ≥ 75 Target, 65–74 Watch, below Pass
  const PILLARS = [
    ['rent', 'Rent growth'], ['lvl', 'Rent level'], ['occ', 'Occupancy'], ['sd', 'Demand'], ['lu', 'Lease-up velocity'], ['feas', 'Feasibility'],
  ];
  const nn = (v) => v != null && isFinite(v);
  const lastOf = (a) => { if (!a) return null; for (let i = a.length - 1; i >= 0; i--) if (nn(a[i])) return a[i]; return null; };
  const sum = (a) => a.reduce((s, v) => s + (nn(v) ? v : 0), 0);
  const mean = (a) => { const b = a.filter(nn); return b.length ? sum(b) / b.length : null; };

  // percentile rank 0–100 among the values present (ties share the average rank); higher input = higher score unless inverted
  function pctRank(rows, key, invert) {
    const vals = rows.map((r) => r.m[key]).filter(nn).sort((a, b) => a - b);
    const out = {};
    rows.forEach((r) => {
      const v = r.m[key]; if (!nn(v)) { out[r.geo] = null; return; }
      if (vals.length < 2) { out[r.geo] = 50; return; }
      let lo = 0, hi = 0; vals.forEach((x) => { if (x < v) lo++; if (x <= v) hi++; });
      let p = ((lo + hi - 1) / 2) / (vals.length - 1) * 100;
      if (invert) p = 100 - p;
      out[r.geo] = p;
    });
    return out;
  }
  const blend = (parts) => { let w = 0, s = 0; parts.forEach(([v, k]) => { if (nn(v)) { s += v * k; w += k; } }); return w ? s / w : null; };

  // which product gets built here: the pipeline's main structure, Garden by default
  function productFor(projects) {
    const by = { Garden: 0, 'Mid-Rise': 0, 'High-Rise': 0 };
    projects.forEach((p) => {
      const t = String(p.ty || '').toLowerCase(), u = p.u || 0;
      if (/high/.test(t) || (p.fl || 0) >= 11) by['High-Rise'] += u;
      else if (/podium|wrap|mid/.test(t) || (p.fl || 0) >= 6) by['Mid-Rise'] += u;
      else by.Garden += u;
    });
    const best = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
    return best[1] > 0 ? best[0] : 'Garden';
  }

  /**
   * @param o.trends   { geography: { 'YYYY': { eR, oc, sp, dm, eu, ... } } }   (RealPage annual)
   * @param o.extras   { asset_class, leaseup, deliveries, pipeline, zips }     (market.rp_extras)
   * @param o.required (product) → rent/SF the YOC matrix needs (today's terms, same as the matrix)
   * @param o.cfg      { weights, overlay: {geo: pts}, buybox: [geo] }
   * @param o.delivery delivery year (default: this year + 3)
   * @param o.now      current year (RealPage's estimate year)
   * @param o.rentToday (geo, product) → { psf, n, units, src: 'product'|'all' } from CoStar comps; null falls back to RealPage Class A
   * @param o.product  'Garden' | 'Mid-Rise' | 'High-Rise': compare every submarket's feasibility against this product
   */
  function score(o) {
    const T = o.trends || {}, X = o.extras || {}, cfg = o.cfg || {};
    const now = o.now || new Date().getFullYear();
    const D = o.delivery || now + 3, D1 = Math.min(D + 1, 2030);
    // weights saved before Dec 17 used supply / demand keys: carry them over (demand → demand vs supply, supply → lease-up)
    let saved = cfg.weights || {};
    if (saved.sd == null && (saved.supply != null || saved.demand != null)) saved = { rent: saved.rent, occ: saved.occ, sd: saved.demand, lu: saved.supply, feas: saved.feas };
    if (saved.lvl == null) saved = DEFAULT_WEIGHTS;   // saved before Rent level existed: use the new defaults (totals 100)
    const W = {}; PILLARS.forEach(([k]) => { W[k] = nn(+saved[k]) ? +saved[k] : DEFAULT_WEIGHTS[k]; });
    const geos = Object.keys(T).filter((g) => g !== 'Market' && T[g][String(now)] && (!X.zips || !X.zips.geos || X.zips.geos[g] || !Object.keys(X.zips.geos).length));
    const yr = (g, y, k) => { const r = T[g] && T[g][String(y)]; return r && nn(r[k]) ? r[k] : null; };
    const AC = (X.asset_class && X.asset_class.geos) || {}, LU = (X.leaseup && X.leaseup.geos) || {}, DL = X.deliveries || {}, PP = (X.pipeline && X.pipeline.projects) || [];
    // next 8 quarters of deliveries, from the first quarter after RealPage's as-of
    const qs = DL.quarters || [];
    const nowQ = (() => { const d = new Date(); return `${Math.floor(d.getMonth() / 3) + 1}Q${String(d.getFullYear()).slice(2)}`; })();
    let q0 = qs.indexOf(nowQ); if (q0 < 0) q0 = Math.max(0, qs.length - 8);
    const rowFor = (g) => {
      const eu = yr(g, now, 'eu');
      const eR0 = yr(g, now, 'eR'), eR1 = yr(g, D1, 'eR');
      const fwd = nn(eR0) && nn(eR1) && eR0 > 0 ? Math.pow(eR1 / eR0, 1 / (D1 - now)) - 1 : null;
      const h0 = now - 11, h1 = now - 1;   // the last 10 full years
      const eRh0 = yr(g, h0, 'eR'), eRh1 = yr(g, h1, 'eR');
      const hist = nn(eRh0) && nn(eRh1) && eRh0 > 0 ? Math.pow(eRh1 / eRh0, 1 / (h1 - h0)) - 1 : null;
      const ocs = []; for (let y = h0 + 1; y <= h1; y++) { const v = yr(g, y, 'oc'); if (nn(v)) ocs.push(v); }
      const ocAvg = mean(ocs), ocD = yr(g, D, 'oc'), oc0 = yr(g, now, 'oc');
      let spF = 0, dmF = 0; for (let y = now + 1; y <= D; y++) { spF += yr(g, y, 'sp') || 0; dmF += yr(g, y, 'dm') || 0; }
      let spH = 0, dmH = 0; for (let y = h0 + 1; y <= h1; y++) { spH += yr(g, y, 'sp') || 0; dmH += yr(g, y, 'dm') || 0; }
      const euH = yr(g, h0 + 1, 'eu') || eu;
      const A = AC[g] && AC[g].A;
      const rpRent = A ? lastOf(A.eS) : null, aRentU = A ? lastOf(A.eR) : null, aOcc = A ? lastOf(A.oc) : null, aConc = A ? lastOf(A.cR) : null;
      // today's rent: CoStar comps (same source as the YOC matrix) when the page supplies them; RealPage Class A only as a fallback
      const comp = typeof o.rentToday === 'function' ? o.rentToday(g, o.product) : null;
      const aRent = comp && nn(comp.psf) ? comp.psf : rpRent;
      const rentSrc = comp && nn(comp.psf) ? comp : { src: 'realpage', n: null };
      const dq = DL.geos && DL.geos[g] ? DL.geos[g].q.slice(q0, q0 + 8) : [];
      const projs = PP.filter((p) => p.sm === g);
      const uc = sum(projs.filter((p) => /under construction/i.test(p.st || '')).map((p) => p.u || 0));
      const lu = LU[g] || {};
      // lease-up pace: occupied units ÷ months since RealPage's First Move-In date, per building (to 85% occupied, or today if still
      // leasing), buildings with a first move-in in the last 36 months. Submarket = average of its buildings, blended with 5 buildings'
      // worth of the metro average, so one or two buildings can't carry the score.
      const LBs = (X.leaseup && X.leaseup.buildings) ? X.leaseup.buildings.filter((b) => (b.u || 0) >= LU_MIN_UNITS) : null;   // institutional-size buildings only
      const mine = LBs ? LBs.filter((b) => b.sm === g) : [];
      const metroPace = LBs && LBs.length ? mean(LBs.map((b) => b.pace)) : null, K = 5;
      const luRaw = mine.length ? mean(mine.map((b) => b.pace)) : null;
      const pp12 = LBs ? (mine.length ? (sum(mine.map((b) => b.pace)) + (nn(metroPace) ? K * metroPace : 0)) / (mine.length + (nn(metroPace) ? K : 0)) : metroPace) : (lu.pp ? mean(lu.pp.slice(-12)) : null);
      const luProps = mine.length, luN = mine.length, luB = mine;
      const built = projs.filter((p) => !/pre-planned/i.test(p.st || ''));
      const product = o.product || productFor(built.length ? built : projs);   // one product for every submarket when chosen
      const need = o.required ? o.required(product) : null;
      const gap = nn(aRent) && nn(need) && need > 0 ? aRent / need - 1 : null;
      return {
        geo: g, product,
        m: {
          fwd, hist, ocD, ocAvg,
          netF: eu ? (dmF - spF) / eu : null, netH: euH ? (dmH - spH) / euH : null,
          demF: eu ? dmF / eu : null, demH: euH ? dmH / euH : null, lvl: aRent,
          pp12, gap,
        },
        d: { eu, eR0, eR1, oc0, ocD, ocAvg, spF, dmF, spH, dmH, nearQ: dq, near: sum(dq), uc, aRent, rpRent, rentSrc, aRentU, aOcc, aConc, need, pp12, luProps, luN, luRaw, luB, metroPace,
          clears: nn(gap) ? gap >= 0 : null, projects: projs.length, D, D1, now, h0: h0 + 1, h1 },
      };
    };
    const rows = geos.map(rowFor);
    const MR = T.Market && T.Market[String(now)] ? rowFor('Market') : null;   // the whole market, same math
    // ranks
    // the market's own value for each input: RealPage's Market row; lease-up uses the metro average pace; fallback = mean of submarkets
    // the metro's institutional asking rent: unit-weighted across every submarket's comps
    const compAll = rows.map((r) => r.d.rentSrc).filter((x) => x && x.src !== 'realpage' && nn(x.psf) && x.units);
    const cU = sum(compAll.map((x) => x.units)), metroRent = cU ? sum(compAll.map((x) => x.psf * x.units)) / cU : null;
    const base = {}; Object.keys(SCALES).forEach((k) => {
      const mv = k === 'pp12' ? (rows[0] && rows[0].d.metroPace) : k === 'lvl' ? metroRent : MR && MR.m[k];
      base[k] = nn(mv) ? mv : mean(rows.map((r) => r.m[k]).filter(nn));
    });
    const P = {}; Object.keys(SCALES).forEach((k) => { const sc = SCALES[k]; P[k] = {}; rows.forEach((r) => { const v = r.m[k];
      const raw = !nn(v) ? null : sc.rel === 'ratio' ? (nn(base[k]) && base[k] > 0 ? 50 + (v / base[k] - 1) / sc.band * 50 : null)
        : sc.rel ? 50 + (v - base[k]) / sc.band * 50 : (v - sc.lo) / (sc.hi - sc.lo) * 100;
      P[k][r.geo] = nn(raw) ? Math.max(0, Math.min(100, raw)) : null; }); });
    const overlay = cfg.overlay || {}, buybox = new Set(cfg.buybox || []);
    rows.forEach((r) => {
      const g = r.geo;
      r.p = {
        rent: blend([[P.fwd[g], 0.7], [P.hist[g], 0.3]]),
        occ: blend([[P.ocD[g], 0.65], [P.ocAvg[g], 0.35]]),
        // demand: how much renters absorb (depth) and absorption net of new supply (tightness), forecast and 10-yr, 25% each
        sd: blend([[P.demF[g], 0.25], [P.demH[g], 0.25], [P.netF[g], 0.25], [P.netH[g], 0.25]]),
        lvl: P.lvl[g],
        lu: P.pp12[g],
        feas: P.gap[g],
      };
      let s = 0, w = 0; PILLARS.forEach(([k]) => { if (nn(r.p[k]) && W[k] > 0) { s += r.p[k] * W[k]; w += W[k]; } });
      r.base = w ? s / w : null;
      r.overlay = +overlay[g] || 0;
      r.buybox = buybox.has(g);
    });
    // Curve: a submarket that matches the market on every metric scores 65; each point of raw score above or below
    // the market moves it CURVE points (30 / 35: a raw 35 above the market = 95). Fixed, not anchored to the best
    // submarket, so a weak market doesn't get a 95 by default. Order is unchanged; the team's ±10 applies after.
    const feasMkt = mean(rows.map((r) => r.p.feas));
    let aS = 0, aW = 0; PILLARS.forEach(([k]) => { const v = k === 'feas' ? feasMkt : 50; if (nn(v) && W[k] > 0) { aS += v * W[k]; aW += W[k]; } });
    const anchor = aW ? aS / aW : 50;
    rows.forEach((r) => {
      r.raw = r.base;
      r.curved = nn(r.base) ? Math.max(0, Math.min(100, CURVE_MID + (r.base - anchor) * CURVE)) : null;
      r.score = nn(r.curved) ? Math.max(0, Math.min(100, r.curved + r.overlay)) : null;
    });
    rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    rows.forEach((r, i) => { r.rank = i + 1; r.tier = !nn(r.score) ? 'na' : Math.round(r.score) >= TIERS.target ? 'target' : Math.round(r.score) >= TIERS.watch ? 'watch' : 'pass'; });
    const mk = T.Market || {};
    return {
      rows, weights: W, base, marketRow: MR, anchor, metroRent, delivery: D, stabilized: D1, now,
      metro: { eR0: mk[now] && mk[now].eR, eR1: mk[D1] && mk[D1].eR, ocD: mk[D] && mk[D].oc, oc0: mk[now] && mk[now].oc,
        fwd: mk[now] && mk[D1] && mk[now].eR ? Math.pow(mk[D1].eR / mk[now].eR, 1 / (D1 - now)) - 1 : null },
      asOf: { annual: o.annualAsOf || null, asset: X.asset_class && X.asset_class.asOf, pipeline: X.pipeline && X.pipeline.asOf, leaseup: X.leaseup && X.leaseup.asOf, deliveries: X.deliveries && X.deliveries.asOf },
    };
  }

  const api = { score, DEFAULT_WEIGHTS, PILLARS, SCALES, TIERS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WBTargets = api;
})(typeof window !== 'undefined' ? window : globalThis);
