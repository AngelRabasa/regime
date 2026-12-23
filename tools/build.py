#!/usr/bin/env python3
"""Builds data.js from data-raw/. Standard library only.

Every rule used on the site lives here or in engine.js:
  * growth is expanding when the 3-month average unemployment rate is at most 0.05 points above its level 12 months earlier
  * inflation is rising when year-on-year inflation is above its level 6 months earlier
"""
import csv, datetime, json, math, os
HERE = os.path.dirname(os.path.abspath(__file__)); RAW = os.path.join(HERE, '..', 'data-raw')
TODAY = datetime.date.fromisoformat(os.environ.get('BUILD_DATE') or datetime.date.today().isoformat()); CUR = TODAY.strftime('%Y-%m')
REG = ['Goldilocks', 'Overheating', 'Stagflation', 'Slowdown']
def rows(f): return list(csv.DictReader(open(os.path.join(RAW, f))))
def num(v):
    v = (v or '').strip()
    return None if v in ('', '.') else float(v)
def add(m, n):
    k = int(m[:4]) * 12 + int(m[5:]) - 1 + n; return '%04d-%02d' % (k // 12, k % 12 + 1)
def span(a, b):
    o = [a]
    while o[-1] < b: o.append(add(o[-1], 1))
    return o
def series(f, val, date='date', **flt):
    return {r[date][:7]: num(r[val]) for r in rows(f) if num(r[val]) is not None and all(r[k] == v for k, v in flt.items())}
def fill(d):
    """Geometric interpolation of single missing months (US statistics for October 2025 were never published)."""
    for m in span(min(d), max(d)):
        if m not in d and add(m, -1) in d and add(m, 1) in d: d[m] = math.sqrt(d[add(m, -1)] * d[add(m, 1)])
    return d

def fill_linear(d):
    for m in span(min(d), max(d)):
        if m not in d and add(m, -1) in d and add(m, 1) in d: d[m] = (d[add(m, -1)] + d[add(m, 1)]) / 2
    return d

# ------------------------------------------------------------------ asset returns
fixes = []
def etf(sym):
    r = sorted(rows(sym + '.csv'), key=lambda x: x['timestamp']); r = [x for x in r if x['timestamp'][:7] < CUR]; o = {}
    for a, b in zip(r, r[1:]):
        adj = float(b['adjusted close']) / float(a['adjusted close']) - 1
        raw = (float(b['close']) + float(b['dividend amount'])) / float(a['close']) - 1
        split = any(abs((1 + adj) / (1 + raw) / k - 1) < .02 for k in (2, 3, 4, 5, 10, 1 / 2, 1 / 3, 1 / 4, 1 / 5, 1 / 10))
        if abs(adj - raw) > .004 and not split:      # vendor adjustment that no dividend or split explains
            fixes.append([sym, b['timestamp'][:7], round(adj * 100, 2), round(raw * 100, 2)]); adj = raw
        o[b['timestamp'][:7]] = adj
    return o
def par_bond(y, n=10.0):
    """Total return of a par bond bought at last month's yield and sold a month later at this month's yield."""
    o = {}
    for m in sorted(y):
        p = add(m, -1)
        if p not in y: continue
        c, i, t = y[p] / 100, y[m] / 100, n - 1 / 12
        price = (c / i) * (1 - (1 + i / 2) ** (-2 * t)) + (1 + i / 2) ** (-2 * t) if abs(i) > 1e-6 else 1 + c * t
        o[m] = price - 1 + c / 12
    return o
eurusd = {r['date']: 1 / float(r['eur_per_usd']) for r in rows('eurusd.csv')}          # month-end, dollars per euro
short_us, short_ea = (fill_linear(series('rates.csv', 'short', iso3=c)) for c in ('USA', 'EA20'))     # OECD has no US value for April 2020
long_us, long_ea, long_de = (series('rates.csv', 'long', iso3=c) for c in ('USA', 'EA20', 'DEU'))
bund = par_bond(long_de); dbxn = etf('DBXN'); first_dbxn = min(dbxn)
eug = {**{m: r for m, r in bund.items() if m < first_dbxn}, **dbxn}
def blend(target, parts, ms):
    """Weights in whole per cent, adding up to 100, that best reproduce the target over the months given."""
    best = None
    for a in range(101):
        for b in range(101 - a):
            w = (a / 100, b / 100, (100 - a - b) / 100); e = sum((target[m] - sum(x * p[m] for x, p in zip(w, parts))) ** 2 for m in ms)
            if best is None or e < best[0]: best = (e, w)
    return best[1]
acwi = etf('ACWI'); first_acwi = min(acwi); parts = [etf(s) for s in ('SPY', 'EZU', 'EEM')]; last_acwi = max(acwi)
mix_then, mix_now = blend(acwi, parts, span(first_acwi, add(first_acwi, 35))), blend(acwi, parts, span(add(last_acwi, -35), last_acwi))
world = {**{m: sum(x * p[m] for x, p in zip(mix_then, parts)) for m in parts[0] if m < first_acwi and all(m in p for p in parts)}, **acwi}
ASSETS = [  # key, name, short name, instrument, native currency, group, long-history bucket
 ('w', 'Global equities', 'Global eq.', 'ACWI', 'USD', 'Equity', 's'),
 ('us', 'US equities', 'US eq.', 'SPY', 'USD', 'Equity', 's'), ('ez', 'Euro area equities', 'Euro eq.', 'EZU', 'USD', 'Equity', 's'),
 ('em', 'Emerging market equities', 'EM eq.', 'EEM', 'USD', 'Equity', 's'), ('re', 'US real estate (REITs)', 'REITs', 'VNQ', 'USD', 'Real assets', 's'),
 ('ust', 'US Treasuries, 7-10y', 'Treasuries', 'IEF', 'USD', 'Bonds', 'b'), ('tip', 'US inflation-linked bonds', 'TIPS', 'TIP', 'USD', 'Bonds', 'b'),
 ('eug', 'Euro government bonds', 'Euro govt.', 'DBXN', 'EUR', 'Bonds', 'b'), ('corp', 'US corporate bonds (IG)', 'Corp. IG', 'LQD', 'USD', 'Bonds', 'b'),
 ('gold', 'Gold', 'Gold', 'GLD', 'USD', 'Real assets', 'g'), ('cmd', 'Commodities', 'Commod.', 'DBC', 'USD', 'Real assets', 'g')]
native = {k: (eug if k == 'eug' else world if k == 'w' else etf(s)) for k, _, _, s, *_ in ASSETS}
end = min(max(d) for d in native.values()); start = max(min(d) for d in native.values()); months = span(start, end)
def fx(m): return eurusd[m] / eurusd[add(m, -1)]        # >1 when the euro gains
def in_ccy(k, ccy, m):
    r = native[k][m]; nat = 'EUR' if k == 'eug' else 'USD'
    if nat == ccy: return r
    return (1 + r) / fx(m) - 1 if ccy == 'EUR' else (1 + r) * fx(m) - 1
def cash(d, m): return d[add(m, -1)] / 1200             # last month's 3-month rate, earned over this month
assets = [dict(k=k, name=n, short=s, etf=e, ccy=c, group=g, bucket=b,
               usd=[round(in_ccy(k, 'USD', m), 6) for m in months], eur=[round(in_ccy(k, 'EUR', m), 6) for m in months])
          for k, n, s, e, c, g, b in ASSETS]
assets.append(dict(k='cash', name='Cash (3-month rate)', short='Cash', etf='', ccy='', group='Cash', bucket='c',
                   usd=[round(cash(short_us, m), 6) for m in months], eur=[round(cash(short_ea, m), 6) for m in months]))

# ------------------------------------------------------------------ macro
us_cpi = fill(series('us_cpi.csv', 'index')); us_u = series('UNRATE.csv', 'value', 'timestamp')
def yoy_of(idx): return {m: (idx[m] / idx[add(m, -12)] - 1) * 100 for m in idx if add(m, -12) in idx}
hicp, hicp_i, core = {}, {}, {}
for r in rows('eu_hicp.csv'):
    v, i = num(r['yoy']), num(r['index'])
    if r['cat'] == 'all':
        if v is not None: hicp.setdefault(r['geo'], {})[r['date']] = v
        if i is not None: hicp_i.setdefault(r['geo'], {})[r['date']] = i
    elif v is not None: core.setdefault(r['geo'], {})[r['date']] = v
eu_u = {}
for r in rows('eu_unemp.csv'):
    if num(r['rate']) is not None: eu_u.setdefault(r['geo'], {})[r['date']] = num(r['rate'])
def ma3(u, m):
    v = [u[k] for k in (m, add(m, -1), add(m, -2)) if k in u]
    return sum(v) / len(v) if len(v) >= 2 else None
def state(u, p, mu, mp=None):
    """Regime from unemployment known to month mu and inflation known to month mp."""
    mp = mp or mu; u0, u1, p0, p1 = ma3(u, mu), ma3(u, add(mu, -12)), p.get(mp), p.get(add(mp, -6))
    if None in (u0, u1, p0, p1): return None
    g, i = u1 + 0.05 - u0, p0 - p1
    return dict(r=(0 if i <= 0 else 1) if g >= -1e-9 else (2 if i > 0 else 3), x=round(g, 3), y=round(i, 3), u=round(u0, 3), u12=round(u1, 3), p=round(p0, 3), p6=round(p1, 3))
us_p = yoy_of(us_cpi); ea_p, ea_u = hicp['EA'], eu_u['EA21']
def history(u, p, a, b, lag=None):
    """lag=None: the month's own data. lag=(lu, lp): only data already published before the month began."""
    o, last = [], None
    for m in span(a, b):
        s = state(u, p, m) if lag is None else state(u, p, add(m, -lag[0]), add(m, -lag[1]))
        last = s['r'] if s else last; o.append(last)
    return o
L0, LEND = '1972-01', end
E0 = '2001-03'
def region(name, u, p, a, lag, extra):
    lu, lp = max(m for m in u if m < CUR), max(m for m in p if m < CUR)
    now = state(u, p, lu, lp); ms = span(a, lp)
    path = []
    for m in span(add(lu, -24), lu):
        s = state(u, p, m)
        if s: path.append([m, s['r'], s['x'], s['y']])
    if lp > lu: path.append([lp, now['r'], now['x'], now['y']])
    prev = next((q for q in reversed(path[:-1])), None)
    return dict(name=name, first=a, now=now, mu=lu, mp=lp, changed=bool(prev and prev[1] != now['r']), prev=prev and prev[1],
                hist=history(u, p, a, LEND), real=history(u, p, a, LEND, lag), path=path,
                months=ms, u=[u.get(m) for m in ms], p=[round(p[m], 2) if m in p else None for m in ms], **extra)
def pick(d, ms, n=3): return [round(d[m], n) if m in d else None for m in ms]
pol_us, pol_ea = series('policy.csv', 'rate', area='US'), series('policy.csv', 'rate', area='XM')
usm, eam = span(L0, max(m for m in us_p if m < CUR)), span(E0, max(m for m in ea_p if m < CUR))
sahm = {}
for m in span('1971-01', max(us_u)):
    a = ma3(us_u, m); lo = [ma3(us_u, add(m, -k)) for k in range(0, 13)]; lo = [x for x in lo if x is not None]
    if a is not None: sahm[m] = a - min(lo)
sahm_ea = {}
for m in span('2001-03', max(ea_u)):
    a = ma3(ea_u, m); lo = [ma3(ea_u, add(m, -k)) for k in range(0, 13)]; lo = [x for x in lo if x is not None]
    if a is not None: sahm_ea[m] = a - min(lo)
US = region('United States', us_u, us_p, L0, (2, 2), dict(policy=pick(pol_us, usm), long=pick(long_us, usm), short=pick(short_us, usm), sahm=pick(sahm, usm), core=None))
EA = region('Euro area', ea_u, ea_p, E0, (3, 2), dict(policy=pick(pol_ea, eam), long=pick(long_ea, eam), short=pick(short_ea, eam), sahm=pick(sahm_ea, eam), core=pick(core['EA'], eam, 1)))
members = [r['geo'] for r in rows('euro_members.csv')]; names = {r['geo']: r['country'] for r in rows('euro_members.csv')}
countries = []
for g in members:
    if g not in eu_u or g not in hicp: continue
    lu, lp = max(eu_u[g]), max(hicp[g]); s = state(eu_u[g], hicp[g], lu, lp)
    if s: countries.append(dict(g=g, name=names[g], mu=lu, mp=lp, rate=eu_u[g][lu], **s))
spreads = {}
for iso, nm in (('ESP', 'Spain'), ('ITA', 'Italy'), ('FRA', 'France')):
    d = series('rates.csv', 'long', iso3=iso); m = max(k for k in d if k in long_de); spreads[nm] = [m, round((d[m] - long_de[m]) * 100), round((d[add(m, -12)] - long_de[add(m, -12)]) * 100)]
vix = series('vix.csv', 'close'); vm = max(m for m in vix if m < CUR)

# ------------------------------------------------------------------ half a century of proxies (US, monthly averages)
sh = {r['date']: (num(r['price']), num(r['dividend'])) for r in rows('shiller.csv')}
last_div = max(m for m, v in sh.items() if v[1]); stock = {}
for m in sorted(sh):
    p = add(m, -1)
    if p in sh and sh[m][0]: stock[m] = (sh[m][0] + (sh[m][1] or sh[last_div][1]) / 12) / sh[p][0] - 1
gold = series('gold.csv', 'price'); goldr = {m: gold[m] / gold[add(m, -1)] - 1 for m in gold if add(m, -1) in gold}
ustr = par_bond(long_us); lm = span(L0, min(LEND, max(goldr)))
longh = dict(months=lm, s=[round(stock[m], 6) for m in lm], b=[round(ustr[m], 6) for m in lm], g=[round(goldr[m], 6) for m in lm], c=[round(cash(short_us, m), 6) for m in lm],
             cpi=[round(us_cpi[m] / us_cpi[add(m, -1)] - 1, 6) for m in lm], divEnd=last_div)
# ------------------------------------------------------------------ does the result depend on the exact rule?
def label(u, p, m, gl, il):
    a, b, c, d = ma3(u, m), ma3(u, add(m, -gl)), p.get(m), p.get(add(m, -il))
    return None if None in (a, b, c, d) else (0 if c <= d else 1) if a <= b + 0.05 + 1e-9 else (2 if c > d else 3)
mix = [.6 * s + .4 * b for s, b in zip(longh['s'], longh['b'])]
def annual(v): return math.exp(sum(math.log(1 + x) for x in v) * 12 / len(v)) - 1
robust = []
for gl in (6, 12):
    for il in (3, 6, 12):
        lab = []
        for m in lm: lab.append(label(us_u, us_p, m, gl, il) if label(us_u, us_p, m, gl, il) is not None else (lab[-1] if lab else 0))
        fall, rise = [r for r, l in zip(mix, lab) if l in (0, 3)], [r for r, l in zip(mix, lab) if l in (1, 2)]
        up, down = [r for r, l in zip(mix, lab) if l < 2], [r for r, l in zip(mix, lab) if l > 1]
        robust.append(dict(gl=gl, il=il, same=round(sum(a == b for a, b in zip(lab, US['hist'])) / len(lm), 3), us=label(us_u, us_p, US['mu'], gl, il), ea=label(ea_u, ea_p, EA['mu'], gl, il),
                           fall=round(annual(fall), 4), rise=round(annual(rise), 4), up=round(annual(up), 4), down=round(annual(down), 4)))
hx = hicp_i['EA']
# ------------------------------------------------------------------ the public record: one line each time a reading changes, never rewritten
LOG = os.path.join(RAW, 'log.csv'); log = [list(r.values()) for r in csv.DictReader(open(LOG))] if os.path.exists(LOG) else []
for key, R in (('us', US), ('ea', EA)):
    line = [TODAY.isoformat(), R['name'], REG[R['now']['r']], R['mu'], R['mp'], str(sum(q[key] == R['now']['r'] for q in robust))]
    last = next((r for r in reversed(log) if r[1] == R['name']), None)
    if last is None or last[2:5] != line[2:5]: log.append(line)
out = dict(built=TODAY.isoformat(), months=months, assets=assets, reg=REG, US=US, EA=EA, countries=countries, spreads=spreads, vix=[vm, vix[vm]], long=longh, fixes=[f for i, f in enumerate(fixes) if f not in fixes[:i]], robust=robust, worldMix=[mix_then, mix_now, first_acwi], checks=30, log=log, firstDbxn=first_dbxn,
           infl=dict(usd=[round(us_cpi[m] / us_cpi[add(m, -1)] - 1, 6) for m in months], eur=[round(hx[m] / hx[add(m, -1)] - 1, 6) for m in months]),
           eurusd=[round(eurusd[m], 4) for m in months], d10=dict(us=[round(long_us[m] - long_us[add(m, -1)], 4) if add(m, -1) in long_us else None for m in span(months[0], add(end, 0))],
                                                                 de=[round(long_de[m] - long_de[add(m, -1)], 4) for m in months]))
if __name__ == '__main__':
    with open(LOG, 'w', newline='') as f: w = csv.writer(f, lineterminator='\n'); w.writerow(['recorded', 'economy', 'regime', 'unemployment_to', 'inflation_to', 'rules_agreeing_of_6']); w.writerows(log)
    open(os.path.join(HERE, '..', 'data.js'), 'w').write('window.RD=' + json.dumps(out, separators=(',', ':'), ensure_ascii=False) + ';\n')
    print('panel', months[0], months[-1], len(months), '| long', lm[0], lm[-1], len(lm), '| last dividend', last_div)
    for R in (US, EA): print(R['name'], REG[R['now']['r']], R['now'], 'u', R['mu'], 'p', R['mp'], 'changed', R['changed'], [R['hist'].count(i) for i in range(4)], [R['real'].count(i) for i in range(4)])
    print('world mix', mix_then, mix_now, first_acwi, '| log', log); print('vendor fixes', fixes); print([(c['g'], REG[c['r']]) for c in countries]); print('spreads', spreads, 'vix', out['vix'], os.path.getsize(os.path.join(HERE, '..', 'data.js')))
