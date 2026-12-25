/* Regime engine. Pure functions over window.RD, no dependencies.
   Used by the pages in the browser and by tools/verify.py through Node, so both read the same maths. */
(function (root) {
  var D = root.RD, A = D.assets, K = A.map(function (a) { return a.k; }), M = D.months, N = M.length, IX = {};
  A.forEach(function (a, i) { IX[a.k] = i; });
  var REG = D.reg;

  /* ---------- basics ---------- */
  function rng(seed) { var s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function mean(v) { var s = 0; for (var i = 0; i < v.length; i++) s += v[i]; return s / v.length; }
  function sd(v) { var m = mean(v), s = 0; for (var i = 0; i < v.length; i++) s += (v[i] - m) * (v[i] - m); return Math.sqrt(s / (v.length - 1)); }
  function cov(a, b) { var ma = mean(a), mb = mean(b), s = 0; for (var i = 0; i < a.length; i++) s += (a[i] - ma) * (b[i] - mb); return s / (a.length - 1); }
  function corr(a, b) { return cov(a, b) / sd(a) / sd(b); }
  function grow(r) { var v = 1; for (var i = 0; i < r.length; i++) v *= 1 + r[i]; return v; }
  function ann(r) { return r.length ? Math.pow(grow(r), 12 / r.length) - 1 : null; }
  function quant(sorted, q) { var p = (sorted.length - 1) * q, i = Math.floor(p), f = p - i; return sorted[i] + (f ? f * (sorted[i + 1] - sorted[i]) : 0); }
  function norm(w) { var s = 0, o = {}; K.forEach(function (k) { s += Math.max(0, w[k] || 0); }); K.forEach(function (k) { o[k] = s ? Math.max(0, w[k] || 0) / s : 0; }); return o; }
  function R(k, ccy) { return A[IX[k]][ccy]; }

  /* ---------- portfolio path: weights drift between rebalancing dates; the fee is taken monthly ---------- */
  var EVERY = { m: 1, q: 3, y: 12, n: 1e9 };
  function run(sets, w, reb, fee) {            // sets: array of return arrays, w: aligned weights
    var n = sets[0].length, h = w.slice(), out = new Array(n), f = Math.pow(1 - (fee || 0), 1 / 12), step = EVERY[reb || 'y'], turn = 0;
    for (var t = 0; t < n; t++) {
      if (t && t % step === 0) for (var j = 0; j < h.length; j++) { turn += Math.abs(h[j] - w[j]) / 2; h[j] = w[j]; }
      var tot = 0; for (var i = 0; i < h.length; i++) { h[i] *= 1 + sets[i][t]; tot += h[i]; }
      out[t] = tot * f - 1; for (i = 0; i < h.length; i++) h[i] /= tot;
    }
    out.turnover = turn / (n / 12); return out;
  }
  function series(w, o) { o = o || {}; var x = norm(w), ks = K.filter(function (k) { return x[k] > 0; }); return run(ks.map(function (k) { return R(k, o.ccy || 'usd'); }), ks.map(function (k) { return x[k]; }), o.reb, o.fee); }

  function drawdown(r, ms) {
    var v = 1, pk = 1, pi = -1, path = [], mx = 0, a = null, b = null, under = 0, longest = 0, li = null, start = -1;
    for (var i = 0; i < r.length; i++) {
      v *= 1 + r[i]; if (v >= pk) { pk = v; pi = i; under = 0; } else { under++; if (under > longest) { longest = under; li = pi; } }
      var d = v / pk - 1; path.push(d); if (d < mx) { mx = d; a = pi; b = i; }
    }
    return { path: path, max: mx, from: a == null ? null : (a < 0 ? null : ms[a]), to: b == null ? null : ms[b], longest: longest, longestFrom: li == null || li < 0 ? null : ms[li], now: path[path.length - 1], underNow: under };
  }
  function stats(r, cash, infl, bench, ms) {
    ms = ms || M; var d = drawdown(r, ms), ex = r.map(function (x, i) { return x - cash[i]; }), dn = 0, s = r.slice().sort(function (a, b) { return a - b; }), n = r.length, k = Math.max(1, Math.round(n * .05)), w12 = 9, w12i = 0;
    ex.forEach(function (x) { if (x < 0) dn += x * x; });
    for (var i = 11; i < n; i++) { var g = grow(r.slice(i - 11, i + 1)) - 1; if (g < w12) { w12 = g; w12i = i; } }
    var a = ann(r);
    return { ann: a, vol: sd(r) * Math.sqrt(12), sharpe: sd(ex) > 1e-3 ? mean(ex) * 12 / (sd(ex) * Math.sqrt(12)) : null, sortino: mean(ex) * 12 / (Math.sqrt(dn / n) * Math.sqrt(12)), dd: d, mdd: d.max,
      worst: s[0], worstAt: ms[r.indexOf(s[0])], var95: quant(s, .05), cvar95: mean(s.slice(0, k)), w12: w12, w12at: ms[w12i], real: (1 + a) / (1 + ann(infl)) - 1, cash: ann(cash), growth: grow(r),
      beta: bench ? cov(r, bench) / cov(bench, bench) : null };
  }
  function analyse(w, o) { o = o || {}; var r = series(w, o), c = o.ccy || 'usd', s = stats(r, R('cash', c), D.infl[c], R('us', c)); s.r = r; s.turnover = r.turnover; return s; }

  /* ---------- where the risk sits: share of portfolio variance by holding ---------- */
  function riskShare(w, ccy) {
    var x = norm(w), ks = K.filter(function (k) { return x[k] > 0; }), tot = 0, o = ks.map(function (k) { var s = 0; ks.forEach(function (j) { s += x[j] * cov(R(k, ccy), R(j, ccy)); }); s *= x[k]; tot += s; return { k: k, w: x[k], v: s }; });
    o.forEach(function (q) { q.share = q.v / tot; }); return o;
  }

  /* ---------- regimes ---------- */
  function labels(region, lens) { var g = D[region], h = lens === 'real' ? g.real : g.hist, off = monthsBetween(g.first, M[0]); return M.map(function (_, i) { return h[i + off]; }); }
  function longLabels(lens) { return (lens === 'real' ? D.US.real : D.US.hist).slice(0, D.long.months.length); }
  function monthsBetween(a, b) { return (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5) - +a.slice(5)); }
  function byRegime(r, lab) { return REG.map(function (_, g) { var x = [], pos = 0; for (var i = 0; i < r.length; i++) if (lab[i] === g) { x.push(r[i]); if (r[i] > 0) pos++; } return { n: x.length, ann: x.length ? ann(x) : null, mean: x.length ? mean(x) * 12 : null, hit: x.length ? pos / x.length : null }; }); }
  /* Stationary block bootstrap (mean block 6 months) of months together with their label.
     Returns, per series and regime, the 90% interval of [mean in the regime - mean outside it], annualised. */
  function regimeTest(list, lab, reps, seed) {
    var n = lab.length, rnd = rng(seed || 7), S = list.length, G = 4, acc = [], idx = new Int32Array(n), i, s, g;
    for (s = 0; s < S; s++) { acc.push([]); for (g = 0; g < G; g++) acc[s].push([]); }
    for (var b = 0; b < (reps || 1000); b++) {
      var p = 0; for (i = 0; i < n; i++) { p = (i === 0 || rnd() < 1 / 6) ? Math.floor(rnd() * n) : (p + 1) % n; idx[i] = p; }
      for (s = 0; s < S; s++) {
        var sum = [0, 0, 0, 0], c = [0, 0, 0, 0], T = 0; for (i = 0; i < n; i++) { var l = lab[idx[i]], v = list[s][idx[i]]; sum[l] += v; c[l]++; T += v; }
        for (g = 0; g < G; g++) if (c[g] > 2 && n - c[g] > 2) acc[s][g].push((sum[g] / c[g] - (T - sum[g]) / (n - c[g])) * 12);
      }
    }
    return acc.map(function (row, s) { var tot = 0, sm = [0, 0, 0, 0], c = [0, 0, 0, 0]; for (var i = 0; i < n; i++) { sm[lab[i]] += list[s][i]; c[lab[i]]++; tot += list[s][i]; }
      return row.map(function (v, g) { v.sort(function (a, b) { return a - b; }); var lo = quant(v, .05), hi = quant(v, .95); return { diff: (sm[g] / c[g] - (tot - sm[g]) / (n - c[g])) * 12, lo: lo, hi: hi, sig: lo > 0 || hi < 0 }; }); });
  }
  /* Same bootstrap for a yes/no split of the months: mean when true minus mean when false, annualised. */
  function splitTest(r, yes, reps, seed) {
    var n = r.length, rnd = rng(seed || 11), v = [], f = function (ix) { var a = 0, b = 0, ca = 0, cb = 0; for (var i = 0; i < n; i++) { var j = ix ? ix[i] : i; if (yes[j]) { a += r[j]; ca++; } else { b += r[j]; cb++; } } return (a / ca - b / cb) * 12; }, idx = new Int32Array(n);
    for (var b = 0; b < (reps || 2000); b++) { var p = 0; for (var i = 0; i < n; i++) { p = (i === 0 || rnd() < 1 / 6) ? Math.floor(rnd() * n) : (p + 1) % n; idx[i] = p; } v.push(f(idx)); }
    v.sort(function (a, b) { return a - b; }); var T = r.filter(function (_, i) { return yes[i]; }), F = r.filter(function (_, i) { return !yes[i]; });
    return { diff: f(null), lo: quant(v, .05), hi: quant(v, .95), yes: ann(T), no: ann(F), nYes: T.length, nNo: F.length };
  }
  /* Would acting on the label have paid? Hold the portfolio while published inflation is falling, cash while it is rising.
     Uses the as-published labels, so every decision rests on data that was already out. cost: share of the portfolio lost per switch. */
  function signal(r, cash, lab, cost) {
    var out = [], sw = 0, inn = 0, was = null;
    for (var i = 0; i < r.length; i++) { var a = lab[i] === 0 || lab[i] === 3, x = a ? r[i] : cash[i]; if (was !== null && a !== was) { sw++; x = (1 + x) * (1 - cost) - 1; } was = a; if (a) inn++; out.push(x); }
    return { r: out, switches: sw, invested: inn / r.length };
  }
  /* The fair yardstick: the same average share invested all the time, the rest in cash, rebalanced monthly, no timing. */
  function fixedMix(r, cash, share) { return r.map(function (x, i) { return share * x + (1 - share) * cash[i]; }); }
  /* splitTest on the months from a to b only */
  function eraTest(r, yes, ms, a, b, reps) { var f = function (_, i) { return ms[i] >= a && ms[i] <= b; }; return splitTest(r.filter(f), yes.filter(f), reps); }
  /* Same calendar of switches, moved to every other starting month: how often does a shifted copy earn at least as much? */
  function luck(r, cash, lab, cost) {
    var n = lab.length, base = grow(signal(r, cash, lab, cost).r), k = 0, c = 0;
    for (var s = 13; s < n - 13; s++) { var l = new Array(n); for (var i = 0; i < n; i++) l[i] = lab[(i + s) % n]; if (grow(signal(r, cash, l, cost).r) >= base) k++; c++; }
    return k / c;
  }
  /* annualised return leaving one window out, to see whether a single crisis explains a result */
  function annWithout(r, ms, a, b) { var i = ms.indexOf(a) + 1, j = ms.indexOf(b); return ann(r.slice(0, i).concat(r.slice(j + 1))); }
  function transitions(h, step) { var m = REG.map(function () { return [0, 0, 0, 0]; }); for (var i = 0; i + step < h.length; i++) m[h[i]][h[i + step]]++; return m.map(function (r) { var s = r[0] + r[1] + r[2] + r[3]; return { n: s, p: r.map(function (x) { return s ? x / s : 0; }) }; }); }
  function spells(h) { var o = REG.map(function () { return []; }), c = 1; for (var i = 1; i <= h.length; i++) { if (i < h.length && h[i] === h[i - 1]) c++; else { o[h[i - 1]].push(c); c = 1; } } return o; }

  /* ---------- crisis replays: month-end to month-end ---------- */
  var CRISES = [
    { id: 'gfc', name: 'Global financial crisis', from: '2007-10', to: '2009-02' }, { id: 'euro', name: 'Euro debt crisis', from: '2011-04', to: '2011-09' },
    { id: 'taper', name: 'Taper tantrum', from: '2013-04', to: '2013-08' }, { id: 'china', name: 'China and oil slump', from: '2015-05', to: '2016-02' },
    { id: 'q418', name: 'Fed tightening sell-off', from: '2018-09', to: '2018-12' }, { id: 'covid', name: 'Covid crash', from: '2019-12', to: '2020-03' },
    { id: 'rates', name: 'Inflation and rate shock', from: '2021-12', to: '2022-09' }];
  var OLD = [{ id: 'oil', name: 'Oil shock and stagflation', from: '1972-12', to: '1974-09' }, { id: 'volcker', name: 'Volcker tightening', from: '1980-11', to: '1982-07' }, { id: 'black', name: 'Black Monday', from: '1987-08', to: '1987-12' }, { id: 'dotcom', name: 'Dot-com bust', from: '2000-08', to: '2003-02' }];
  function windowRet(r, a, b, ms) { ms = ms || M; var i = ms.indexOf(a) + 1, j = ms.indexOf(b), v = 1; if (j < 0) return null; for (; i <= j; i++) v *= 1 + r[i]; return v - 1; }

  /* ---------- hypothetical shocks ----------
     Rate sensitivity is estimated from the data, not assumed. Prices are month-end but yields are monthly averages, so a
     plain regression would understate it. This is the Scholes-Williams estimator: covariance with this month's and next
     month's yield change, divided by the variance of yield changes plus twice their first autocovariance. */
  function sensitivity(k, ccy, dy) {
    var y = R(k, ccy).slice(0, N - 1), x = dy.slice(0, N - 1), z = dy.slice(1, N);
    return { dur: -(cov(y, x) + cov(y, z)) / (cov(x, x) + 2 * cov(x, z)) * 100 };
  }
  function beta(k) { return { beta: cov(R(k, 'usd'), R('us', 'usd')) / cov(R('us', 'usd'), R('us', 'usd')) }; }
  var SENS = { ust: sensitivity('ust', 'usd', D.d10.us), tip: sensitivity('tip', 'usd', D.d10.us), eug: sensitivity('eug', 'eur', D.d10.de), re: beta('re'), em: beta('em'), cmd: beta('cmd') };
  /* shock: {us, ez, em: equity moves in local terms; yus, yez: yield changes in points; sp: credit spread change in points; fx: change in EUR/USD; gold, cmd} */
  function bondMove(dur, dy) { return -dur * dy / 100 + .5 * dur * dur * 1.1 * dy * dy / 1e4; }
  function shock(s, w, ccy) {
    var mx = D.worldMix[1], loc = { w: mx[0] * s.us + mx[1] * ((1 + s.ez) * (1 + s.fx) - 1) + mx[2] * s.em, us: s.us, ez: s.ez, em: s.em, re: Math.max(-.95, SENS.re.beta * s.us), ust: bondMove(SENS.ust.dur, s.yus), tip: bondMove(SENS.tip.dur, s.yus), eug: bondMove(SENS.eug.dur, s.yez),
      corp: Math.max(-.95, bondMove(SENS.ust.dur, s.yus + s.sp)), gold: s.gold, cmd: s.cmd, cash: 0 }, nat = { ez: 'eur', eug: 'eur' }, x = norm(w), tot = 0, o = [];
    K.forEach(function (k) { var c = nat[k] || 'usd', r = loc[k]; if (k !== 'cash') { if (c !== ccy) r = ccy === 'eur' ? (1 + r) / (1 + s.fx) - 1 : (1 + r) * (1 + s.fx) - 1; } o.push({ k: k, r: r, w: x[k], c: x[k] * r }); tot += x[k] * r; });
    return { total: tot, parts: o };
  }
  var SHOCKS = [
    { id: 'fed', name: 'Federal Reserve 2026, severely adverse', s: { us: -.58, ez: -.58, em: -.58, yus: -1.8, yez: 0, sp: 4.7, fx: -.13, gold: 0, cmd: Math.round(SENS.cmd.beta * -58) / 100 }, note: 'Published by the Fed for its 2026 bank stress test: US equities fall 58%, the 10-year Treasury yield falls 1.8 points, the BBB spread widens 4.7 points and the dollar gains about 15% against the euro. The Fed gives no euro area or emerging equity path, so the US fall is used for both. Commodities follow their past beta to US equities. Euro yields and gold are left unchanged.' },
    { id: 'eba', name: 'EBA and ESRB 2025, adverse', s: { us: -.61, ez: -.50, em: -.66, yus: 1.5, yez: 1.75, sp: 1.84, fx: 0, gold: 0, cmd: 0 }, note: 'Published for the 2025 EU-wide bank stress test, first year: EU equities fall 50%, US equities 61% and the rest of the world 66%, long-term yields rise 1.75 points in the euro area and 1.5 points in the US, and the iTraxx credit index widens 1.84 points. The scenario also assumes dearer energy, without a figure in the document, so commodities are left unchanged.' },
    { id: 'infl', name: 'Rates up 2 points, equities down 20%', s: { us: -.20, ez: -.20, em: -.20, yus: 2, yez: 2, sp: .5, fx: 0, gold: 0, cmd: .15 }, note: 'My own scenario. A repeat of the 2022 pattern, in which bonds and equities fall together.' },
    { id: 'usd', name: 'Dollar falls 15% against the euro', s: { us: 0, ez: 0, em: 0, yus: 0, yez: 0, sp: 0, fx: .176, gold: 0, cmd: 0 }, note: 'My own scenario. Nothing moves except the currency: the euro buys 17.6% more dollars. It isolates the unhedged currency risk of a European investor.' }];

  /* ---------- simulation: stationary block bootstrap of whole months, so assets keep moving together ---------- */
  function simulate(r, o) {
    var n = r.length, T = o.years * 12, P = o.paths || 4000, rnd = rng(o.seed || 2026), q = 1 / (o.block || 12), starts = null, cut = Math.pow(1 - (o.haircut || 0), 1 / 12), i, t, p;
    if (o.lab && o.start != null) { starts = []; for (i = 0; i < n; i++) if (o.lab[i] === o.start) starts.push(i); if (starts.length < 12) starts = null; }
    var bal = new Float64Array(P).fill(o.amount), nav = new Float64Array(P).fill(1), pk = new Float64Array(P).fill(1), mdd = new Float64Array(P), pos = new Int32Array(P), fan = [], Q = [.05, .25, .5, .75, .95];
    fan.push(Q.map(function () { return o.amount; }));
    for (t = 0; t < T; t++) {
      for (p = 0; p < P; p++) {
        if (t === 0) pos[p] = starts ? starts[Math.floor(rnd() * starts.length)] : Math.floor(rnd() * n); else pos[p] = rnd() < q ? Math.floor(rnd() * n) : (pos[p] + 1) % n;
        var g = (1 + r[pos[p]]) * cut; bal[p] = (bal[p] + (o.monthly || 0)) * g; nav[p] *= g; if (nav[p] > pk[p]) pk[p] = nav[p]; var d = nav[p] / pk[p] - 1; if (d < mdd[p]) mdd[p] = d;
      }
      if ((t + 1) % 12 === 0) { var s = Float64Array.from(bal).sort(); fan.push(Q.map(function (x) { return quant(s, x); })); }
    }
    var paid = o.amount + (o.monthly || 0) * T, end = Float64Array.from(bal).sort(), dds = Float64Array.from(mdd).sort(), navs = Float64Array.from(nav).sort(), c = function (a, f) { var k = 0; for (var i = 0; i < a.length; i++) if (f(a[i])) k++; return k / a.length; };
    var cnt = Math.round(P * .05), tail = 0; for (i = 0; i < cnt; i++) tail += end[i];
    return { fan: fan, paid: paid, end: end, median: quant(end, .5), p5: quant(end, .05), p95: quant(end, .95), es: tail / cnt, loss: c(bal, function (x) { return x < paid; }), dd20: c(mdd, function (x) { return x <= -.2; }), dd30: c(mdd, function (x) { return x <= -.3; }), dd50: c(mdd, function (x) { return x <= -.5; }), ddMed: quant(dds, .5), annMed: Math.pow(quant(navs, .5), 1 / o.years) - 1, annLo: Math.pow(quant(navs, .05), 1 / o.years) - 1, annHi: Math.pow(quant(navs, .95), 1 / o.years) - 1 };
  }

  /* ---------- half-century proxy: every holding is mapped to one of four long US series ---------- */
  function longMix(w) { var x = norm(w), o = { s: 0, b: 0, g: 0, c: 0 }; A.forEach(function (a) { o[a.bucket] += x[a.k]; }); return o; }
  function longSeries(w, o) { o = o || {}; var m = longMix(w), ks = ['s', 'b', 'g', 'c'].filter(function (k) { return m[k] > 0; }); return run(ks.map(function (k) { return D.long[k]; }), ks.map(function (k) { return m[k]; }), o.reb, o.fee); }

  var PRESETS = [
    { id: 'b6040', name: '60/40', d: '60% stocks, 40% bonds. The classic balanced fund.', w: { us: 40, ez: 12, em: 8, ust: 20, eug: 20 } },
    { id: 'world', name: 'World fund', d: 'One fund with companies from all over the world.', w: { w: 100 } },
    { id: 'aw', name: 'All-weather', d: 'A little of everything, built to hold up in any phase.', w: { us: 18, ez: 7, em: 5, ust: 25, tip: 15, eug: 10, gold: 10, cmd: 10 } },
    { id: 'perm', name: 'Permanent', d: 'A quarter each in stocks, bonds, gold and cash.', w: { us: 15, ez: 10, ust: 15, eug: 10, gold: 25, cash: 25 } },
    { id: 'def', name: 'Defensive', d: 'Mostly bonds and cash, with one fifth in stocks.', w: { us: 12, ez: 8, ust: 20, tip: 10, eug: 20, corp: 10, gold: 5, cash: 15 } }];

  root.RE = { D: D, K: K, A: A, M: M, N: N, REG: REG, IX: IX, R: R, norm: norm, run: run, series: series, stats: stats, analyse: analyse, riskShare: riskShare, labels: labels, longLabels: longLabels, byRegime: byRegime, regimeTest: regimeTest, splitTest: splitTest, signal: signal, fixedMix: fixedMix, eraTest: eraTest, luck: luck, annWithout: annWithout, transitions: transitions, spells: spells,
    CRISES: CRISES, OLD: OLD, windowRet: windowRet, SENS: SENS, shock: shock, SHOCKS: SHOCKS, simulate: simulate, longMix: longMix, longSeries: longSeries, PRESETS: PRESETS, corr: corr, ann: ann, sd: sd, mean: mean, grow: grow, quant: quant, drawdown: drawdown, monthsBetween: monthsBetween };
})(typeof window !== 'undefined' ? window : globalThis);
