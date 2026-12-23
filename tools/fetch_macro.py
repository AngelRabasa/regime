#!/usr/bin/env python3
"""Pulls the public macro series into data-raw/, trimmed to what the site uses.
Sources are the open DataHub mirrors of Eurostat, OECD, BIS, BLS, Federal Reserve and Shiller data."""
import csv, io, os, sys, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); RAW = os.path.join(HERE, '..', 'data-raw')
BASE = 'https://raw.githubusercontent.com/datasets/%s'
def get(path):
    with urllib.request.urlopen(BASE % path, timeout=90) as r:
        return list(csv.DictReader(io.StringIO(r.read().decode('utf-8-sig'))))
def put(name, head, rows, minimum):
    if len(rows) < minimum: sys.exit('refusing to write %s: only %d rows' % (name, len(rows)))
    with open(os.path.join(RAW, name), 'w', newline='') as f:
        w = csv.writer(f, lineterminator='\n'); w.writerow(head); w.writerows(rows)
    print('%-16s %6d rows, last %s' % (name, len(rows), rows[-1][0]))
def main():
    put('us_cpi.csv', ['date', 'index'], [[r['Date'][:7], r['Index']] for r in get('cpi-us/main/data/cpiai.csv') if r['Date'] >= '1968'], 600)
    hi = [r for r in get('eu-inflation-monthly/main/data/inflation-monthly.csv') if r['category'] in ('All items', 'Core (excluding energy and food)')]
    put('eu_hicp.csv', ['date', 'geo', 'cat', 'yoy', 'index'],
        sorted([r['date'][:7], r['geo'], 'all' if r['category'] == 'All items' else 'core', r['annual_rate_pct'], r['index_2025']] for r in hi), 9000)
    put('eu_unemp.csv', ['date', 'geo', 'rate'], sorted([r['date'], r['area_code'], r['rate']] for r in get('eu-unemployment-monthly/main/data/unemployment.csv')), 8000)
    keep = {'USA', 'EA20', 'DEU', 'ESP', 'ITA', 'FRA'}
    put('rates.csv', ['date', 'iso3', 'long', 'short'], sorted([r['date'][:7], r['iso3'], r['long_term_rate'], r['short_term_rate']]
        for r in get('long-term-interest-rates/main/data/interest-rates-monthly.csv') if r['iso3'] in keep), 2500)
    put('policy.csv', ['date', 'area', 'rate'], sorted([r['date'], r['country_code'], r['rate']]
        for r in get('central-bank-policy-rates/main/data/monthly.csv') if r['country_code'] in ('US', 'XM')), 700)
    fx = {}
    for r in get('exchange-rates/main/data/daily.csv'):
        if r['Country'] == 'Euro' and r['Exchange rate']: fx[r['Date'][:7]] = max(fx.get(r['Date'][:7], ('',)), (r['Date'], r['Exchange rate']))
    put('eurusd.csv', ['date', 'day', 'eur_per_usd'], [[m, d, v] for m, (d, v) in sorted(fx.items())], 300)
    put('shiller.csv', ['date', 'price', 'dividend'], [[r['Date'][:7], r['SP500'], r['Dividend']] for r in get('s-and-p-500/main/data/data.csv') if r['Date'] >= '1968'], 600)
    put('gold.csv', ['date', 'price'], [[r['Date'][:7], r['Price']] for r in get('gold-prices/main/data/monthly.csv') if r['Date'] >= '1968'], 600)
    put('vix.csv', ['date', 'close'], [[r['Date'][:7], r['Close']] for r in get('finance-vix/main/data/vix-monthly.csv')], 300)
if __name__ == '__main__': main()
