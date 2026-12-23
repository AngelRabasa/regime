#!/usr/bin/env python3
"""Weekly refresh: fund prices and US unemployment from Alpha Vantage (12 calls), the rest from open data files.
A series that fails to download keeps its previous file. verify.py then decides whether the result may be published."""
import os, subprocess, sys, time, urllib.parse, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); RAW = os.path.join(HERE, '..', 'data-raw'); KEY = os.environ.get('ALPHAVANTAGE_KEY')
if not KEY: sys.exit('ALPHAVANTAGE_KEY is not set')
FUNDS = {s: s for s in 'ACWI SPY EZU EEM VNQ IEF TIP LQD GLD DBC'.split()}; FUNDS['DBXN'] = 'DBXN.DEX'
JOBS = [(n + '.csv', dict(function='TIME_SERIES_MONTHLY_ADJUSTED', symbol=s)) for n, s in FUNDS.items()] + [('UNRATE.csv', dict(function='UNEMPLOYMENT'))]
kept = []
for name, q in JOBS:
    url = 'https://www.alphavantage.co/query?' + urllib.parse.urlencode(dict(q, apikey=KEY, datatype='csv')); old = open(os.path.join(RAW, name)).read(); txt = ''
    for _ in range(3):
        try: txt = urllib.request.urlopen(url, timeout=60).read().decode().replace('\r\n', '\n')
        except Exception: txt = ''
        if txt.startswith('timestamp,'): break
        time.sleep(20)
    if txt.startswith('timestamp,') and txt.count('\n') >= old.count('\n') - 1: open(os.path.join(RAW, name), 'w').write(txt)
    else: kept.append(name)
    time.sleep(2)
print('funds updated:', len(JOBS) - len(kept), '| kept as they were:', ', '.join(kept) or 'none')
if subprocess.call([sys.executable, os.path.join(HERE, 'fetch_macro.py')]): print('macro download failed, previous files kept where they were not replaced')
for step in ('build.py', 'pages.py', 'verify.py'): subprocess.check_call([sys.executable, os.path.join(HERE, step)])
