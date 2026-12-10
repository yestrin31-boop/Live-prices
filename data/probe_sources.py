# Manual check (run by hand from GitHub Actions): what the official open datasets really contain, and their licence page.
# Prints only dataset names, field names, row counts and a few sample rows of businesses (public registry data).
import json, re, requests
UA = {'User-Agent': 'Chipi source check (github.com/yestrin31-boop/Live-prices)'}
CK = 'https://data.gov.il/api/3/action/'
for q in ('מוסכים', 'מכוני רישוי', 'מספרי רישוי כלי רכב'):
    try:
        res = requests.get(CK + 'package_search', params={'q': q, 'rows': 8}, headers=UA, timeout=60).json()['result']['results']
    except Exception as e:
        print('SEARCH FAIL', q, e); continue
    print('\n=== search:', q, len(res))
    for p in res:
        print('-- dataset:', p.get('name'), '|', p.get('title'), '| licence:', p.get('license_id'), p.get('license_title'), '| org:', (p.get('organization') or {}).get('title'))
        for r in p.get('resources') or []:
            if not r.get('datastore_active'): continue
            try:
                j = requests.get(CK + 'datastore_search', params={'resource_id': r['id'], 'limit': 3}, headers=UA, timeout=60).json()['result']
                print('   resource', r['id'], r.get('name'), 'rows', j.get('total'), 'modified', r.get('last_modified') or r.get('metadata_modified'))
                print('   fields', [f['id'] for f in j['fields']])
                for x in j['records']: print('   sample', json.dumps(x, ensure_ascii=False)[:400])
            except Exception as e:
                print('   resource fail', r['id'], e)
for u in ('https://data.gov.il/terms', 'https://data.gov.il/faq', 'https://data.gov.il/api/3/action/license_list'):
    try:
        t = requests.get(u, headers=UA, timeout=60).text
        t = re.sub(r'<[^>]+>', ' ', t); t = re.sub(r'\s+', ' ', t)
        for kw in ('מסחרי', 'רישיון', 'license', 'שימוש חוזר', 'ציון', 'commercial'):
            for m in re.finditer(kw, t):
                print('TERMS', u, '…' + t[max(0, m.start() - 160):m.start() + 220] + '…'); break
        print('LEN', u, len(t), t[:300])
    except Exception as e:
        print('TERMS FAIL', u, e)
