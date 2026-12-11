# Bank of Israel representative exchange rates, published daily with the data files (out/fx.json), so the app's
# currency tools keep working when the worker is unavailable (for example past the free daily request quota).
# Source: Bank of Israel public API (boi.org.il/PublicApi), the same source the worker uses. No key, no cost.
import json, sys, os, requests

out = sys.argv[1] if len(sys.argv) > 1 else 'out'
try:
    j = requests.get('https://boi.org.il/PublicApi/GetExchangeRates', timeout=30).json()
except Exception as e:
    print('fx: not available', e); sys.exit(0)
rates, upd = {}, ''
for x in j.get('exchangeRates') or []:
    try:
        v = float(x['currentExchangeRate']) / (float(x.get('unit') or 1))
        if x.get('key') and v > 0:
            rates[x['key']] = round(v, 6); upd = upd or (x.get('lastUpdate') or '')
    except Exception:
        pass
if len(rates) > 5:
    os.makedirs(out, exist_ok=True)
    json.dump({'rates': rates, 'date': upd[:10], 'src': 'בנק ישראל'}, open(os.path.join(out, 'fx.json'), 'w'), ensure_ascii=False)
    print('fx:', len(rates), 'rates', upd[:10])
else:
    print('fx: too few rates, skipped')
