# Regime

Where are the US and the euro area in the macro cycle, and what has each phase meant for a portfolio?

**Live:** https://angelrabasa.github.io/regime/

| Page | What it does |
| --- | --- |
| Today | Current regime of both economies, every month since 1972, and the main finding |
| Macro | Readings behind the regime, what tended to follow, asset returns by regime with 90% intervals, map of the 21 euro countries |
| Portfolio lab | Twelve assets in euros or dollars, a world fund included: seven crises, Federal Reserve and EBA scenarios, custom shocks, block-bootstrap simulation, test back to 1972, and whether stepping aside on the signal would have paid |
| Factsheet | One printable page for any portfolio |
| Method | Rule, sources, robustness, data errors found, limits |

## The rule

Growth holds up when the 3-month average unemployment rate is at most 0.05 points above its level 12 months earlier. Inflation is rising when year-on-year inflation is above its level 6 months earlier. The two answers give four regimes: Goldilocks, Overheating, Stagflation and Slowdown.

The names describe direction, not level. Stagflation here means unemployment and inflation are both rising, even from a low base.

## What is different here

- **It tests itself.** Moving a 60/40 portfolio to cash whenever published inflation was rising would have earned less than staying invested, with much smaller falls. It is also compared with a fixed mix that keeps the same share invested, and the main finding is shown by period. The site says so on its first page.
- **Averages come with a margin of error**, from a block bootstrap, and labels can be limited to data that was already out.
- **The euro area is not one economy.** Its 21 members are placed one by one.
- **Bank stress scenarios on an ordinary portfolio**, from the Federal Reserve and the EBA.
- **A public record.** `data-raw/log.csv` gets a dated line each time a reading changes. Lines are never edited.

Sorting the economy by growth and inflation is not a new idea. It goes back to Merrill Lynch's Investment Clock (2004) and Bridgewater's All Weather portfolio.

## How it is built

Static HTML, CSS and plain JavaScript, no framework and no external requests.

```
tools/fetch_macro.py   macro series (Eurostat, OECD, BIS, BLS, Federal Reserve, Shiller) from open DataHub mirrors
tools/update.py        fund prices from Alpha Vantage, then fetch, build, pages, verify
tools/build.py         data-raw/ to data.js: returns, currency conversion, regimes, long history, robustness
tools/pages.py         HTML, with headline text rendered from the data
tools/verify.py        independent recount in numpy; any mismatch stops the publication
engine.js              portfolio maths, bootstrap intervals, shocks and simulation, run in the browser
```

A GitHub Action runs `tools/update.py` every Sunday. It needs the repository secret `ALPHAVANTAGE_KEY`.

Rebuild without downloading: `python tools/build.py && python tools/pages.py && python tools/verify.py`

## Limits

Educational only, not investment advice. Funds are unhedged, costs other than a yearly fee and all taxes are left out, and twenty years of funds cover only a handful of cycles.

Data belongs to its publishers. Eurostat and OECD have no responsibility for how it is used here.
