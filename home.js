(function () {
  var $ = UI.$, D = RD, E = RE, W0 = E.PRESETS[0].w, ccy = 'eur', named = { ES: 1, DE: 1, FR: 1, IT: 1, NL: 1 };
  $('reads').innerHTML = UI.reading('US') + UI.reading('EA'); $('key').innerHTML = UI.key4();
  function readout(name, n) { return '<b>' + name + ': ' + D.reg[n.r] + '</b><i><span>Unemployment, a year ago to now</span><b>' + n.u12.toFixed(1) + ' to ' + n.u.toFixed(1) + '%</b></i><i><span>Inflation, 6 months ago to now</span><b>' + n.p6.toFixed(1) + ' to ' + n.p.toFixed(1) + '%</b></i>'; }
  function points(only) {
    var pts = D.countries.map(function (c) { return { name: !only && named[c.g] ? c.name : '', x: c.x, y: c.y, r: c.r, html: readout(c.name, c) }; });
    [['EA', 'Euro area'], ['US', 'US']].forEach(function (q) { var R = D[q[0]]; pts.push({ name: q[1], x: R.now.x, y: R.now.y, r: R.now.r, big: 1, path: only ? null : R.path.slice(-7).map(function (p) { return [p[2], p[3]]; }), html: readout(R.name, R.now) }); }); return pts;
  }
  UI.onDraw(function () {
    UI.quad($('quad'), { x: 1.2, y: 2.8, pts: points(), label: 'Growth and inflation map with the US, the euro area and its 21 members', max: 600 });
    UI.strip($('strip'), [{ name: 'US', first: D.US.first, v: D.US.hist }, { name: 'Euro area', first: D.EA.first, v: D.EA.hist }], D.US.first, D.months[D.months.length - 1], [['1973-10', 'Oil shock', 1], ['1980-10', 'Volcker'], ['1987-10', 'Black Monday'], ['2000-03', 'Dot-com', 1], ['2008-09', 'Lehman', 1], ['2020-03', 'Covid', 1], ['2022-06', 'Rate shock']]);
  });
  var lab = E.longLabels('hist'), r = E.longSeries(W0, { reb: 'm' }), fall = function (g) { return g === 0 || g === 3; }, grow = function (g) { return g < 2; };
  var A = E.splitTest(r, lab.map(fall)), B = E.splitTest(r, lab.map(grow));
  function tip(n, v, k) { return '<b>' + n + '</b><i><span>Return a year</span><b>' + UI.p0(v, 1) + '</b></i><i><span>Months</span><b>' + k + '</b></i>'; }
  UI.onDraw(function () {
    UI.cols($('axes'), [{ title: 'Inflation', bars: [{ name: 'Falling', v: A.yes, color: 'var(--r0)', html: tip('Inflation falling', A.yes, A.nYes) }, { name: 'Rising', v: A.no, color: 'var(--r1)', html: tip('Inflation rising', A.no, A.nNo) }] }, { title: 'Unemployment', bars: [{ name: 'Steady', v: B.yes, color: 'var(--ref)', html: tip('Unemployment steady or falling', B.yes, B.nYes) }, { name: 'Rising', v: B.no, color: 'var(--ref)', html: tip('Unemployment rising', B.no, B.nNo) }] }], { h: innerWidth > 760 ? 540 : 300, label: 'Return of a 60/40 portfolio by condition' });
    UI.quad($('m1'), { x: 1.6, y: 2.8, pts: points(1), max: 900, ratio: 150 / Math.max(280, $('m1').clientWidth), bare: 1, label: 'Preview of the macro map' });
    var S = E.simulate(E.series(W0, { ccy: 'eur', reb: 'y', fee: .002 }), { years: 20, amount: 100, monthly: 0, haircut: .02, paths: 1200 }), el = $('m2'), w = Math.max(240, el.clientWidth), hi = S.fan[20][4], x = function (i) { return i / 20 * w; }, y = function (v) { return 146 - v / hi * 138; }, b = function (a, c) { return 'M' + S.fan.map(function (f, i) { return x(i) + ',' + y(f[a]); }).join('L') + 'L' + S.fan.map(function (f, i) { return x(i) + ',' + y(f[c]); }).reverse().join('L') + 'Z'; };
    el.innerHTML = '<svg viewBox="0 0 ' + w + ' 150" height="150" aria-hidden="true"><path d="' + b(0, 4) + '" fill="var(--acc)" fill-opacity=".18"/><path d="' + b(1, 3) + '" fill="var(--acc)" fill-opacity=".3"/><path d="M' + S.fan.map(function (f, i) { return x(i) + ',' + y(f[2]); }).join('L') + '" fill="none" stroke="var(--acc)" stroke-width="2.5"/></svg>';
    var q = D.robust, el3 = $('m3'), w3 = Math.max(240, el3.clientWidth), X = function (v) { return 14 + (v - .04) / .11 * (w3 - 28); }; el3.innerHTML = '<svg viewBox="0 0 ' + w3 + ' 150" height="150" aria-hidden="true">' + q.map(function (r, i) { var Y = 15 + i * 24; return '<path d="M' + X(r.rise) + ',' + Y + 'H' + X(r.fall) + '" stroke="var(--line-2)" stroke-width="2"/><circle cx="' + X(r.rise) + '" cy="' + Y + '" r="6" fill="var(--r1)"/><circle cx="' + X(r.fall) + '" cy="' + Y + '" r="6" fill="var(--r0)"/>'; }).join('') + '</svg>';
    [].forEach.call(document.querySelectorAll('.gates [data-i]'), function (n) { n.style.pointerEvents = 'none'; });
  });
  /* the same gap by period, under both labels */
  var ms = D.long.months, end = ms[ms.length - 1], real = E.longLabels('real'), eras = []; [['1972 to 1999', ms[0], '1999-12'], ['2000 to ' + end.slice(0, 4), '2000-01', end]].forEach(function (p) { [['own data', lab, 'var(--r0)'], ['published data', real, 'var(--acc)']].forEach(function (l) { eras.push({ p: p[0], l: l[0], c: l[2], t: E.eraTest(r, l[1].map(fall), ms, p[1], p[2]) }); }); });
  UI.onDraw(function () { UI.iv($('eras'), eras.map(function (e) { var t = e.t, P = function (v) { return UI.p0(v, 1); }; return { name: e.p + ', ' + e.l, v: t.diff, lo: t.lo, hi: t.hi, color: e.c, html: '<b>' + e.p + ', ' + e.l + '</b><i><span>Inflation falling</span><b>' + P(t.yes) + '</b></i><i><span>Inflation rising</span><b>' + P(t.no) + '</b></i><i><span>90% interval of the gap</span><b>' + P(t.lo) + ' to ' + P(t.hi) + '</b></i>' }; }), { lab: 230, label: 'Gap between falling and rising inflation by period, with 90% intervals' }); });
  $('en').textContent = eras.filter(function (e) { return e.t.lo <= 0 && e.t.hi >= 0; }).length + ' of the 4 lines cross zero. The size of the gap depends on the period and on which data you use, so read the average since 1972 as a rough guide, not a rule.';
  /* would acting on it have paid? */
  var where = 'us', memo = {};
  function follow() {
    var us = where === 'us', q = memo[where] || (memo[where] = (function () { var x = us ? r : E.series(W0, { ccy: 'eur', reb: 'm' }), k = us ? D.long.c : E.R('cash', 'eur'), l = us ? E.longLabels('real') : E.labels('EA', 'real'), ms = us ? D.long.months : E.M, g = E.signal(x, k, l, .001); var m = E.fixedMix(x, k, g.invested); return { c: E.ann(m), dc: E.drawdown(m, ms).max, xa: E.annWithout(g.r, ms, '2007-10', '2009-02'), xb: E.annWithout(x, ms, '2007-10', '2009-02'), a: E.ann(g.r), b: E.ann(x), da: E.drawdown(g.r, ms).max, db: E.drawdown(x, ms).max, n: g.switches, inv: g.invested, luck: E.luck(x, k, l, .001) }; })());
    var P = function (v) { return UI.p0(v, 1); }, Z = function (v) { return UI.p0(v); };
    $('sv').textContent = UI.verdict(q.a, q.b, q.da, q.db);
    UI.duel($('sd'), [{ name: 'Return a year', a: q.a, b: q.b, c: q.c, fmt: P }, { name: 'Worst fall', a: q.da, b: q.db, c: q.dc, fmt: Z }, { name: 'Time invested', a: q.inv, b: 1, c: q.inv, fmt: Z }]); $('st').textContent = UI.timing(q.a, q.c, q.inv);
    $('si').innerHTML = UI.i('A 60/40 portfolio that moves to cash after published data shows inflation rising, and back when it falls. ' + q.n + ' switches, each costing 0.1%. Taxes are not included and would hurt it.<br><br>The same calendar of switches moved to other dates earned as much in only ' + P(q.luck) + ' of cases, so the timing holds information' + (q.a < q.b ? '. It is still not enough to beat staying invested.' : '.') + '<br><br>Leaving out the 2008 crisis: ' + P(q.xa) + ' a year against ' + P(q.xb) + '.');
  }
  UI.seg($('sr'), [['us', 'US, 1972'], ['ea', 'Euro, 2006']], where, function (v) { where = v; follow(); }); setTimeout(follow, 0);
  function crises() {
    $('crises').innerHTML = '<thead><tr><th>Portfolio</th>' + E.CRISES.map(function (c) { return '<th>' + c.name.replace(' and ', ' and<br>').replace('Global financial ', 'Financial<br>').replace('Euro debt ', 'Euro debt<br>').replace('Fed tightening ', 'Fed tightening<br>') + '<br>' + UI.yrs(c) + '</th>'; }).join('') + '<th>Return<br>a year</th></tr></thead><tbody>' + E.PRESETS.map(function (P) { var s = E.series(P.w, { ccy: ccy, reb: 'y', fee: .002 }); return '<tr><th><a href="lab.html#' + ccy + '-' + P.id + '">' + P.name + '</a></th>' + E.CRISES.map(function (c) { var v = E.windowRet(s, c.from, c.to); return UI.heat(v, .3, 0, UI.pct(v, 0)); }).join('') + '<td>' + UI.pct(E.ann(s)) + '</td></tr>'; }).join('') + '</tbody>';
  }
  UI.seg($('ccy'), [['eur', 'Euro investor'], ['usd', 'Dollar investor']], ccy, function (v) { ccy = v; crises(); }); crises();
})();
