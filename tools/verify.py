#!/usr/bin/env python3
"""Independent recount. Rebuilds the main results from data-raw/ with numpy, without importing build.py or engine.js,
then compares them with what the site's own engine reports through Node. Exits with an error on any mismatch."""
import csv, json, os, subprocess, sys
import numpy as np
H = os.path.dirname(os.path.abspath(__file__)); RAW = os.path.join(H, '..', 'data-raw'); fails = []; count = 0
def load(f): return list(csv.DictReader(open(os.path.join(RAW, f))))
def idx(m): return int(m[:4]) * 12 + int(m[5:7]) - 1
def ym(i): return '%04d-%02d' % (i // 12, i % 12 + 1)
def check(name, mine, theirs, tol=1e-4):
    global count; count += 1
    mine, theirs = np.asarray(mine, float), np.asarray(theirs, float)
    if mine.shape != theirs.shape or np.nanmax(np.abs(mine - theirs)) > tol: fails.append((name, mine.round(5).tolist() if mine.size < 12 else 'array', theirs.round(5).tolist() if theirs.size < 12 else 'array'))
JS = r'''
globalThis.window=globalThis;require(process.argv[1]+'/data.js');require(process.argv[1]+'/engine.js');const E=RE,D=RD,o={};
o.months=E.M;o.keys=E.K;o.w=E.PRESETS.map(p=>E.K.map(k=>p.w[k]||0));o.crises=E.CRISES;o.old=E.OLD;o.lm=D.long.months;
for(const c of ['usd','eur']){o[c]={ret:E.K.map(k=>E.R(k,c)),st:E.PRESETS.map(p=>{const s=E.analyse(p.w,{ccy:c,reb:'y',fee:.002});return [s.ann,s.vol,s.mdd,s.sharpe,s.real,s.cvar95,s.w12]}),cr:E.PRESETS.map(p=>{const r=E.series(p.w,{ccy:c,reb:'y',fee:.002});return E.CRISES.map(k=>E.windowRet(r,k.from,k.to))}),risk:E.riskShare(E.PRESETS[2].w,c).map(x=>[x.k,x.share])}}
o.lab={};for(const g of ['US','EA'])o.lab[g]={first:D[g].first,hist:D[g].hist,real:D[g].real,now:D[g].now.r};
o.reg=[['US','usd'],['EA','eur']].map(([g,c])=>['hist','real'].map(l=>E.K.map(k=>E.byRegime(E.R(k,c),E.labels(g,l)).map(x=>x.ann))));
o.long=E.PRESETS.map(p=>{const r=E.longSeries(p.w,{reb:'y'});return [E.ann(r),E.drawdown(r,D.long.months).max].concat(E.OLD.map(k=>E.windowRet(r,k.from,k.to,D.long.months)))});
const L=E.longSeries(E.PRESETS[0].w,{reb:'m'}),t=E.splitTest(L,E.longLabels('hist').map(g=>g===0||g===3));o.split=[t.yes,t.no,t.diff,t.lo,t.hi];
const r=E.series(E.PRESETS[0].w,{ccy:'eur',reb:'y',fee:.002}),q=E.simulate(r,{years:15,amount:10000,monthly:0,paths:20000});o.sim=[q.median,q.p5,q.p95,q.dd20,q.ddMed];o.simr=r;o.sens=E.SENS;
o.mix=D.worldMix;o.checks=D.checks;const sg=(x,k,l,ms)=>{const g=E.signal(x,k,l,.001);return [E.ann(g.r),E.drawdown(g.r,ms).max,g.switches,g.invested,E.annWithout(g.r,ms,'2007-10','2009-02'),E.annWithout(x,ms,'2007-10','2009-02')]},mixd=(x,k,l,ms)=>{const m=E.fixedMix(x,k,E.signal(x,k,l,.001).invested);return [E.ann(m),E.drawdown(m,ms).max]};const eu=E.series(E.PRESETS[0].w,{ccy:'eur',reb:'m'});
o.sig=[sg(L,D.long.c,E.longLabels('real'),D.long.months),sg(eu,E.R('cash','eur'),E.labels('EA','real'),E.M)];o.fix=[mixd(L,D.long.c,E.longLabels('real'),D.long.months),mixd(eu,E.R('cash','eur'),E.labels('EA','real'),E.M)];o.eras=['hist','real'].flatMap(l=>[['1972-01','1999-12'],['2000-01','9999-12']].map(([a,b])=>{const t=E.eraTest(L,E.longLabels(l).map(g=>g===0||g===3),D.long.months,a,b,1);return [t.yes,t.no,t.diff,t.nYes,t.nNo]}));o.luck=E.luck(L,D.long.c,E.longLabels('real'),.001);o.shw=['usd','eur'].map(c=>E.shock(E.SHOCKS[0].s,{w:100},c).total);
o.shock=['usd','eur'].map(c=>E.shock(E.SHOCKS[1].s,E.PRESETS[0].w,c).total);
console.log(JSON.stringify(o));'''
T = json.loads(subprocess.run(['node', '-e', JS, os.path.abspath(os.path.join(H, '..'))], capture_output=True, text=True, check=True).stdout)
months = np.array([idx(m) for m in T['months']]); K = T['keys']

# ---- returns
fx = {idx(r['date']): 1 / float(r['eur_per_usd']) for r in load('eurusd.csv')}; ex = np.array([fx[m] / fx[m - 1] for m in months])
def fund(sym):
    r = sorted(load(sym + '.csv'), key=lambda x: x['timestamp']); c = np.array([float(x['close']) for x in r]); a = np.array([float(x['adjusted close']) for x in r]); d = np.array([float(x['dividend amount']) for x in r]); t = [idx(x['timestamp']) for x in r]
    adj, raw = a[1:] / a[:-1] - 1, (c[1:] + d[1:]) / c[:-1] - 1
    use = np.where((np.abs(adj - raw) > .004) & (np.abs(adj - raw) < .2), raw, adj)          # splits differ by far more than 20 points
    return dict(zip(t[1:], use))
rates = load('rates.csv')
def rate(iso, col): 
    d = {idx(r['date']): float(r[col]) for r in rates if r['iso3'] == iso and r[col]}
    for m in range(min(d), max(d)): d.setdefault(m, (d.get(m - 1, np.nan) + d.get(m + 1, np.nan)) / 2)
    return d
def bond(y, m):                                       # ten-year par bond priced coupon by coupon instead of in closed form
    c, i = y[m - 1] / 100, y[m] / 100; n = 2 * (10 - 1 / 12); whole = int(np.floor(n)); frac = n - whole
    return c / i * (1 - (1 + i / 2) ** -n) + (1 + i / 2) ** -n - 1 + c / 12
syms = dict(w='ACWI', us='SPY', ez='EZU', em='EEM', re='VNQ', ust='IEF', tip='TIP', corp='LQD', gold='GLD', cmd='DBC'); F = {k: fund(s) for k, s in syms.items()}; bx = fund('DBXN'); de = rate('DEU', 'long')
eug = np.array([bx[m] if m in bx else bond(de, m) for m in months]); su, se = rate('USA', 'short'), rate('EA20', 'short')
def fit(ms):                                          # the same least-squares mix, solved on a grid with numpy
    y = np.array([F['w'][m] for m in ms]); X = np.array([[F[k][m] for m in ms] for k in ('us', 'ez', 'em')]); g = np.array([(a, b, 100 - a - b) for a in range(101) for b in range(101 - a)]) / 100
    return g[((y - g @ X) ** 2).sum(axis=1).argmin()]
f0, f1 = min(F['w']), max(m for m in F['w'] if m <= months[-1]); mx = [fit(range(f0, f0 + 36)), fit(range(f1 - 35, f1 + 1))]; check('world fund mixes', mx, T['mix'][:2], 1e-9)
for m in months:
    if m < f0: F['w'][m] = mx[0] @ [F[k][m] for k in ('us', 'ez', 'em')]
R = {'usd': [], 'eur': []}
for k in K:
    if k == 'cash': R['usd'].append([su[m - 1] / 1200 for m in months]); R['eur'].append([se[m - 1] / 1200 for m in months])
    elif k == 'eug': R['usd'].append((1 + eug) * ex - 1); R['eur'].append(eug)
    else: v = np.array([F[k][m] for m in months]); R['usd'].append(v); R['eur'].append((1 + v) / ex - 1)
R = {c: np.array(v) for c, v in R.items()}
for c in R: check('asset returns ' + c, R[c], T[c]['ret'], 2e-6)

# ---- portfolios
def path(X, w, every, fee=0.):
    w = np.array(w, float) / np.sum(w); n = X.shape[1]; nav = np.empty(n); val = 1.0
    for s in range(0, n, every):
        block = np.cumprod(1 + X[:, s:s + every], axis=1); v = val * (w @ block); nav[s:s + every] = v; val = v[-1]
    r = nav / np.r_[1.0, nav[:-1]]; return r * (1 - fee) ** (1 / 12) - 1
def ann(r): return np.exp(np.log1p(r).mean() * 12) - 1
def mdd(r): v = np.r_[1, np.cumprod(1 + r)]; return (v / np.maximum.accumulate(v) - 1).min()
cpi = {idx(r['date']): float(r['index']) for r in load('us_cpi.csv') if r['index']}
for m in range(min(cpi), max(cpi)): cpi.setdefault(m, np.sqrt(cpi.get(m - 1, np.nan) * cpi.get(m + 1, np.nan)))
hx = {idx(r['date']): float(r['index']) for r in load('eu_hicp.csv') if r['geo'] == 'EA' and r['cat'] == 'all' and r['index']}
infl = {'usd': np.array([cpi[m] / cpi[m - 1] - 1 for m in months]), 'eur': np.array([hx[m] / hx[m - 1] - 1 for m in months])}
def win(r, ms, a, b): return np.prod(1 + r[(ms > idx(a)) & (ms <= idx(b))]) - 1
for c in R:
    S, C = [], []
    for w in T['w']:
        r = path(R[c], w, 12, .002); e = r - R[c][K.index('cash')]; roll = np.array([np.prod(1 + r[i:i + 12]) - 1 for i in range(len(r) - 11)])
        S.append([ann(r), r.std(ddof=1) * 12 ** .5, mdd(r), e.mean() / e.std(ddof=1) * 12 ** .5, (1 + ann(r)) / (1 + ann(infl[c])) - 1, np.sort(r)[:round(len(r) * .05)].mean(), roll.min()]); C.append([win(r, months, q['from'], q['to']) for q in T['crises']])
    check('portfolio statistics ' + c, S, T[c]['st']); check('crisis replays ' + c, C, T[c]['cr'])
    w = np.array(T['w'][2]) / 100; cv = np.cov(R[c]); sh = w * (cv @ w) / (w @ cv @ w); check('risk shares ' + c, [sh[K.index(k)] for k, _ in T[c]['risk']], [v for _, v in T[c]['risk']])

# ---- regimes
def labels(u, p, m, lu=0, lp=0):
    q = lambda k: (lambda v: sum(v) / len(v) if v else np.nan)([u[k - j] for j in range(3) if k - j in u]); a, b, c, d = q(m - lu), q(m - lu - 12), p.get(m - lp, np.nan), p.get(m - lp - 6, np.nan)
    return 2 * int(a > b + .05 + 1e-9) + (int(c > d) if a <= b + .05 + 1e-9 else int(c <= d))
uu = {idx(r['timestamp']): float(r['value']) for r in load('UNRATE.csv') if r['value'] not in ('', '.')}; pu = {m: (cpi[m] / cpi[m - 12] - 1) * 100 for m in cpi if m - 12 in cpi}
ue = {idx(r['date']): float(r['rate']) for r in load('eu_unemp.csv') if r['geo'] == 'EA21' and r['rate']}; pe = {idx(r['date']): float(r['yoy']) for r in load('eu_hicp.csv') if r['geo'] == 'EA' and r['cat'] == 'all' and r['yoy']}
for g, u, p, lag in (('US', uu, pu, (2, 2)), ('EA', ue, pe, (3, 2))):
    f = idx(T['lab'][g]['first']); n = len(T['lab'][g]['hist']); last = max(u)
    h = [labels(u, p, m) if m <= last else None for m in range(f, f + n)]
    for i in range(1, n): h[i] = h[i - 1] if h[i] is None else h[i]
    check('labels as it happened ' + g, h, T['lab'][g]['hist'], 0); check('labels as published ' + g, [labels(u, p, m, *lag) for m in range(f, f + n)], T['lab'][g]['real'], 0)
    check('label today ' + g, labels(u, p, max(u), 0, max(u) - max(p)), T['lab'][g]['now'], 0)
for i, (g, c) in enumerate((('US', 'usd'), ('EA', 'eur'))):
    for j, l in enumerate(('hist', 'real')):
        lab = np.array(T['lab'][g][l])[months[0] - idx(T['lab'][g]['first']):]; check('regime averages %s %s' % (g, l), [[ann(x[lab == q]) for q in range(4)] for x in R[c]], T['reg'][i][j])
common = [m for m in pe if m in hx and m - 12 in hx]; check('Eurostat annual rate against its own index', [round((hx[m] / hx[m - 12] - 1) * 100, 1) for m in common], [pe[m] for m in common], .11)

# ---- half century
lm = np.array([idx(m) for m in T['lm']]); sh = {idx(r['date']): (float(r['price']), float(r['dividend'] or 0)) for r in load('shiller.csv')}; ld = sh[max(m for m, v in sh.items() if v[1])][1]
gd = {idx(r['date']): float(r['price']) for r in load('gold.csv')}; ty = rate('USA', 'long')
X = np.array([[(sh[m][0] + (sh[m][1] or ld) / 12) / sh[m - 1][0] - 1 for m in lm], [bond(ty, m) for m in lm], [gd[m] / gd[m - 1] - 1 for m in lm], [su[m - 1] / 1200 for m in lm]])
bk = dict(w=0, us=0, ez=0, em=0, re=0, ust=1, tip=1, eug=1, corp=1, gold=2, cmd=2, cash=3); LG = []
for w in T['w']:
    q = np.zeros(4)
    for k, v in zip(K, w): q[bk[k]] += v
    r = path(X, q, 12); LG.append([ann(r), mdd(r)] + [win(r, lm, o['from'], o['to']) for o in T['old']])
check('half-century results', LG, T['long'])
r = path(X, [60, 40, 0, 0], 1); y = np.isin(T['lab']['US']['hist'][:len(lm)], (0, 3)); d = (r[y].mean() - r[~y].mean()) * 12
check('main finding', [ann(r[y]), ann(r[~y]), d], T['split'][:3])
def rest(z, ms): return ann(z[(ms <= idx('2007-10')) | (ms > idx('2009-02'))])
def follow(x, cash, lab):                               # hold after published inflation fell, cash otherwise, 0.1% per switch
    a = np.isin(lab, (0, 3)); z = np.where(a, x, cash); sw = np.r_[False, a[1:] != a[:-1]]; return np.where(sw, (1 + z) * .999 - 1, z), sw.sum(), a.mean()
lr = np.array(T['lab']['US']['real'][:len(lm)]); g, k, inv = follow(r, X[3], lr); check('following the signal, US since 1972', [ann(g), mdd(g), k, inv, rest(g, lm), rest(r, lm)], T['sig'][0])
check('shifted calendars that earn as much', np.mean([follow(r, X[3], np.roll(lr, -q))[0].__add__(1).prod() >= (1 + g).prod() for q in range(13, len(lm) - 13)]), T['luck'], 1e-9)
le = np.array(T['lab']['EA']['real'])[months[0] - idx(T['lab']['EA']['first']):][:len(months)]; xe = path(R['eur'], T['w'][0], 1); g, k, inv = follow(xe, R['eur'][K.index('cash')], le); check('following the signal, euro since 2006', [ann(g), mdd(g), k, inv, rest(g, months), rest(xe, months)], T['sig'][1])
def fixed(x, cash, lab): s = np.isin(lab, (0, 3)).mean(); z = s * x + (1 - s) * cash; return [ann(z), mdd(z)]
check('same share invested without timing', [fixed(r, X[3], lr), fixed(xe, R['eur'][K.index('cash')], le)], T['fix'])
def era(lab, s): q = np.isin(lab, (0, 3)); a, b = r[q & s], r[~q & s]; return [ann(a), ann(b), (a.mean() - b.mean()) * 12, len(a), len(b)]
check('main finding by period', [era(np.array(T['lab']['US'][l][:len(lm)]), s) for l in ('hist', 'real') for s in (lm < idx('2000-01'), lm >= idx('2000-01'))], T['eras'])
rng = np.random.default_rng(1); n = len(r); B = []
for _ in range(4000):
    jump = rng.random(n) < 1 / 6; jump[0] = True; start = rng.integers(0, n, n); at = np.maximum.accumulate(np.where(jump, np.arange(n), 0)); ix = (start[at] + np.arange(n) - at) % n; rr, yy = r[ix], y[ix]; B.append((rr[yy].mean() - rr[~yy].mean()) * 12)
check('main finding, 90% interval (another random draw)', np.quantile(B, [.05, .95]), T['split'][3:], .008)

# ---- simulation and shocks
r = np.array(T['simr']); P, M = 20000, 180; n = len(r); pos = rng.integers(0, n, P); nav = np.ones(P); pk = np.ones(P); dd = np.zeros(P)
for t in range(M):
    if t: pos = np.where(rng.random(P) < 1 / 12, rng.integers(0, n, P), (pos + 1) % n)
    nav *= 1 + r[pos]; pk = np.maximum(pk, nav); dd = np.minimum(dd, nav / pk - 1)
a = [np.median(nav) * 1e4, *(np.quantile(nav, [.05, .95]) * 1e4)]; check('simulated balances (another random draw)', np.array(a) / np.array(T['sim'][:3]), [1, 1, 1], .03); check('simulated falls (another random draw)', [(dd <= -.2).mean(), np.median(dd)], T['sim'][3:], .02)
def dur(x, y): dy = np.array([y[m] - y[m - 1] for m in months]); a, b = dy[:-1], dy[1:]; z = x[:-1]; c = lambda p, q: np.cov(p, q)[0, 1]; return -(c(z, a) + c(z, b)) / (a.var(ddof=1) + 2 * c(a, b)) * 100
check('rate sensitivities', [dur(R['usd'][K.index('ust')], ty), dur(R['usd'][K.index('tip')], ty), dur(R['eur'][K.index('eug')], de)], [T['sens'][k]['dur'] for k in ('ust', 'tip', 'eug')], .01)
mv = lambda D, y: -D * y / 100 + .55 * D * D * y * y / 1e4; s = [-.61 * .4 - .50 * .12 - .66 * .08 + .2 * mv(T['sens']['ust']['dur'], 1.5) + .2 * mv(T['sens']['eug']['dur'], 1.75)] * 2; check('EBA shock on 60/40', s, T['shock'])
print('%d checks, %d failed' % (count, len(fails)))
if count != T['checks']: fails.append(('the site says %d checks' % T['checks'], count, ''))
for f in fails: print('FAILED', *f)
sys.exit(1 if fails else 0)
