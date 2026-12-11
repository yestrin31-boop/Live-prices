# Manual, read-only (approved by the owner 11.12.2026 20:46): look for official open datasets on data.gov.il through its public CKAN API.
# Prints titles, licences, resources and field names only. Nothing is saved or published.
import json, re, requests
UA = {'User-Agent': 'Chipi source check (github.com/yestrin31-boop/Live-prices)'}
CK = 'https://data.gov.il/api/3/action/'
seen = {}
for q in ('מחיר', 'מחירים', 'מחירון', 'פיקוח', 'תעריף', 'תרופות', 'דלק', 'חשמל', 'תחבורה ציבורית', 'זכויות', 'הנחות', 'צרכן', 'עסקים', 'רשם החברות', 'price'):
    try:
        res = requests.get(CK + 'package_search', params={'q': q, 'rows': 50}, headers=UA, timeout=60).json()['result']['results']
        print('\n=== search', q, len(res))
        for p in res:
            print('  ', p.get('name'), '|', p.get('title'), '|', p.get('license_id'), '|', (p.get('organization') or {}).get('title'), '|', (p.get('metadata_modified') or '')[:10])
            seen[p.get('name')] = p
    except Exception as e: print('search fail', q, e)
print('\n\n##### fields of candidate packages')
for name, p in seen.items():
    t = (p.get('title') or '') + ' ' + (p.get('notes') or '')
    if not re.search(r'מחיר|תעריף|פיקוח|price', t, re.I): continue
    print('\n===', name, '|', p.get('title'), '| lic:', p.get('license_id'), p.get('license_title'), '|', re.sub(r'\s+', ' ', p.get('notes') or '')[:300])
    for r in (p.get('resources') or [])[:4]:
        line = '   res: %s %s %s active=%s' % (r.get('id'), r.get('name'), r.get('format'), r.get('datastore_active'))
        if r.get('datastore_active'):
            try:
                j = requests.get(CK + 'datastore_search', params={'resource_id': r['id'], 'limit': 2}, headers=UA, timeout=60).json()['result']
                line += ' | total=%s | fields=%s | sample=%s' % (j.get('total'), [f['id'] for f in j.get('fields', [])][:25], json.dumps(j.get('records', [])[:1], ensure_ascii=False)[:400])
            except Exception as e: line += ' | ds fail %s' % e
        print(line)
