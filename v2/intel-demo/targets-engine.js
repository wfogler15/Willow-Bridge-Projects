/* Submarket Targets: the scoring engine (no DOM). Browser: window.WBTargets.score(...). Node: require() for testing.
   Five pillars, each a 0–100 percentile rank among the metro's submarkets, read at the DELIVERY year:
     rent       forward effective rent growth (RealPage forecast, today → year after delivery) + Class A trailing growth
     occ        occupancy at delivery + its change from today
     supply     forecast supply to delivery, deliveries in the next 8 quarters, and the shadow pipeline (planned / pre-planned), each as % of inventory (less = better)
     demand     forecast absorption to delivery as % of inventory, absorption minus supply (% of inventory), and lease-up absorption per property per month (trailing 12 months)
     feasibility Class A effective rent/SF today vs the rent the YOC matrix needs for the product that gets built there
   Score = weighted pillars + the team's overlay (±10). Tiers by rank: top ~30% Target, next ~40% Watch, the rest Pass. */
(function (root) {
  'use strict';
  const DEFAULT_WEIGHTS = { rent: 20, occ: 15, supply: 25, demand: 20, feas: 20 };
  const PILLARS = [
    ['rent', 'Rent growth'], ['occ', 'Occupancy'], ['supply', 'Supply risk'], ['demand', 'Demand depth'], ['feas', 'Feasibility'],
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
   */
  function score(o) {
    const T = o.trends || {}, X = o.extras || {}, cfg = o.cfg || {};
    const now = o.now || new Date().getFullYear();
    const D = o.delivery || now + 3, D1 = Math.min(D + 1, 2030);
    const W = Object.assign({}, DEFAULT_WEIGHTS, cfg.weights || {});
    const geos = Object.keys(T).filter((g) => g !== 'Market' && T[g][String(now)] && (!X.zips || !X.zips.geos || X.zips.geos[g] || !Object.keys(X.zips.geos).length));
    const yr = (g, y, k) => { const r = T[g] && T[g][String(y)]; return r && nn(r[k]) ? r[k] : null; };
    const AC = (X.asset_class && X.asset_class.geos) || {}, LU = (X.leaseup && X.leaseup.geos) || {}, DL = X.deliveries || {}, PP = (X.pipeline && X.pipeline.projects) || [];
    // next 8 quarters of deliveries, from the first quarter after RealPage's as-of
    const qs = DL.quarters || [];
    const nowQ = (() => { const d = new Date(); return `${Math.floor(d.getMonth() / 3) + 1}Q${String(d.getFullYear()).slice(2)}`; })();
    let q0 = qs.indexOf(nowQ); if (q0 < 0) q0 = Math.max(0, qs.length - 8);
    const rows = geos.map((g) => {
      const eu = yr(g, now, 'eu');
      const eR0 = yr(g, now, 'eR'), eR1 = yr(g, D1, 'eR');
      const fwd = nn(eR0) && nn(eR1) && eR0 > 0 ? Math.pow(eR1 / eR0, 1 / (D1 - now)) - 1 : null;
      const A = AC[g] && AC[g].A, Tt = AC[g] && AC[g].T;
      const aTrail = A ? lastOf(A.yR) : null;
      const aRent = A ? lastOf(A.eS) : null, aRentU = A ? lastOf(A.eR) : null, aOcc = A ? lastOf(A.oc) : null, aConc = A ? lastOf(A.cR) : null;
      const ocD = yr(g, D, 'oc'), oc0 = yr(g, now, 'oc');
      let spTo = 0, dmTo = 0; for (let y = now + 1; y <= D; y++) { spTo += yr(g, y, 'sp') || 0; dmTo += yr(g, y, 'dm') || 0; }
      const dq = DL.geos && DL.geos[g] ? DL.geos[g].q.slice(q0, q0 + 8) : [];
      const near = sum(dq);
      const projs = PP.filter((p) => p.sm === g);
      const shadow = sum(projs.filter((p) => /pre-planned|^planned/i.test(p.st || '')).map((p) => (/pre/i.test(p.st) ? 0.35 : 0.7) * (p.u || 0)));
      const uc = sum(projs.filter((p) => /under construction/i.test(p.st || '')).map((p) => p.u || 0));
      const lu = LU[g] || {};
      const pp12 = lu.pp ? mean(lu.pp.slice(-12)) : null;
      const product = productFor(projs.filter((p) => !/pre-planned/i.test(p.st || '')).length ? projs.filter((p) => !/pre-planned/i.test(p.st || '')) : projs);
      const need = o.required ? o.required(product) : null;
      const gap = nn(aRent) && nn(need) && need > 0 ? aRent / need - 1 : null;
      return {
        geo: g, product,
        m: {
          fwd, aTrail, ocD, ocChg: nn(ocD) && nn(oc0) ? ocD - oc0 : null,
          spPct: eu ? spTo / eu : null, nearPct: eu ? near / eu : null, shadowPct: eu ? shadow / eu : null,
          dmPct: eu ? dmTo / eu : null, netPct: eu ? (dmTo - spTo) / eu : null, cover: spTo > 0 ? dmTo / spTo : null, pp12, gap,
        },
        d: { eu, eR0, eR1, oc0, ocD, spTo, dmTo, near, nearQ: dq, shadow, uc, aRent, aRentU, aOcc, aConc, need, pp12, projects: projs.length, D, D1, now },
      };
    });
    // pillar scores
    const P = {
      fwd: pctRank(rows, 'fwd'), aTrail: pctRank(rows, 'aTrail'), ocD: pctRank(rows, 'ocD'), ocChg: pctRank(rows, 'ocChg'),
      spPct: pctRank(rows, 'spPct', true), nearPct: pctRank(rows, 'nearPct', true), shadowPct: pctRank(rows, 'shadowPct', true),
      dmPct: pctRank(rows, 'dmPct'), netPct: pctRank(rows, 'netPct'), pp12: pctRank(rows, 'pp12'), gap: pctRank(rows, 'gap'),
    };
    const overlay = cfg.overlay || {}, buybox = new Set(cfg.buybox || []);
    rows.forEach((r) => {
      const g = r.geo;
      r.p = {
        rent: blend([[P.fwd[g], 0.7], [P.aTrail[g], 0.3]]),
        occ: blend([[P.ocD[g], 0.7], [P.ocChg[g], 0.3]]),
        supply: blend([[P.spPct[g], 0.4], [P.nearPct[g], 0.4], [P.shadowPct[g], 0.2]]),
        demand: blend([[P.dmPct[g], 0.4], [P.netPct[g], 0.3], [P.pp12[g], 0.3]]),
        feas: P.gap[g],
      };
      let s = 0, w = 0; PILLARS.forEach(([k]) => { if (nn(r.p[k]) && W[k] > 0) { s += r.p[k] * W[k]; w += W[k]; } });
      r.base = w ? s / w : null;
      r.overlay = +overlay[g] || 0;
      r.score = nn(r.base) ? Math.max(0, Math.min(100, r.base + r.overlay)) : null;
      r.buybox = buybox.has(g);
    });
    rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    const n = rows.filter((r) => nn(r.score)).length, nT = Math.max(1, Math.round(n * 0.3)), nW = Math.round(n * 0.4);
    rows.forEach((r, i) => { r.rank = i + 1; r.tier = !nn(r.score) ? 'na' : i < nT ? 'target' : i < nT + nW ? 'watch' : 'pass'; });
    const mk = T.Market || {};
    return {
      rows, weights: W, delivery: D, stabilized: D1, now,
      metro: { eR0: mk[now] && mk[now].eR, eR1: mk[D1] && mk[D1].eR, ocD: mk[D] && mk[D].oc, oc0: mk[now] && mk[now].oc,
        fwd: mk[now] && mk[D1] && mk[now].eR ? Math.pow(mk[D1].eR / mk[now].eR, 1 / (D1 - now)) - 1 : null },
      asOf: { annual: o.annualAsOf || null, asset: X.asset_class && X.asset_class.asOf, pipeline: X.pipeline && X.pipeline.asOf, leaseup: X.leaseup && X.leaseup.asOf, deliveries: X.deliveries && X.deliveries.asOf },
    };
  }

  const api = { score, DEFAULT_WEIGHTS, PILLARS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WBTargets = api;
})(typeof window !== 'undefined' ? window : globalThis);
