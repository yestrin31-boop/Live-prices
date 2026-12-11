# Manual check (run by hand from GitHub Actions): the exact licence metadata of the official vehicle datasets.
import json, re, requests
UA = {'User-Agent': 'Chipi source check (github.com/yestrin31-boop/Live-prices)'}
CK = 'https://data.gov.il/api/3/action/'
for pid in ('private-and-commercial-vehicles', 'musachim', 'private_vehicle_history_1', 'degem-rechev-wltp', 'recall'):
    try:
        p = requests.get(CK + 'package_show', params={'id': pid}, headers=UA, timeout=60).json().get('result') or {}
        print('\n=== package', pid, '| title:', p.get('title'), '| license_id:', p.get('license_id'), '| license_title:', p.get('license_title'), '| license_url:', p.get('license_url'))
        print('   org:', (p.get('organization') or {}).get('title'), '| author:', p.get('author'), p.get('author_email'), '| maintainer:', p.get('maintainer'), p.get('maintainer_email'))
        print('   notes:', re.sub(r'\s+', ' ', p.get('notes') or '')[:900])
        for x in p.get('extras') or []: print('   extra:', x)
        for r in p.get('resources') or []: print('   res:', r.get('id'), r.get('name'), r.get('format'), r.get('datastore_active'))
    except Exception as e:
        print('FAIL', pid, e)
try:
    L = requests.get(CK + 'license_list', headers=UA, timeout=60).json()['result']
    for l in L:
        if l.get('id') in ('other-open', 'cc-by', 'odc-odbl', 'other-at', 'notspecified', 'gov-il'): print('LICENSE', json.dumps(l, ensure_ascii=False)[:600])
except Exception as e: print('license_list fail', e)
for q in ('רכב', 'דגמי רכב', 'ריקול', 'צמיגים'):
    try:
        res = requests.get(CK + 'package_search', params={'q': q, 'rows': 30}, headers=UA, timeout=60).json()['result']['results']
        print('\n=== search', q, len(res))
        for p in res: print('  ', p.get('name'), '|', p.get('title'), '|', p.get('license_id'), '|', (p.get('organization') or {}).get('title'))
    except Exception as e: print('search fail', q, e)
# Model catalogues (no plates, no owners): fields, size and a few sample rows.
for pid in ('degem-rechev-wltp', 'degem-rechev', 'mehirim-rechev', 'tozeret-rechev'):
    try:
        p = requests.get(CK + 'package_show', params={'id': pid}, headers=UA, timeout=60).json().get('result') or {}
        if not p: print('\n=== no package', pid); continue
        print('\n=== catalogue', pid, '|', p.get('title'), '|', p.get('license_id'), '| modified', p.get('metadata_modified'))
        for r in p.get('resources') or []:
            if not r.get('datastore_active'): continue
            d = requests.get(CK + 'datastore_search', params={'resource_id': r['id'], 'limit': 3}, headers=UA, timeout=60).json()['result']
            print('  res', r['id'], r.get('name'), 'total', d.get('total'))
            print('  fields', [f['id'] for f in d.get('fields', [])])
            for row in d.get('records', []): print('  row', json.dumps(row, ensure_ascii=False)[:700])
    except Exception as e: print('catalogue fail', pid, e)
for q in ('דגם', 'WLTP', 'תוצר'):
    try:
        res = requests.get(CK + 'package_search', params={'q': q, 'rows': 20}, headers=UA, timeout=60).json()['result']['results']
        print('\n=== search', q, len(res))
        for p in res: print('  ', p.get('name'), '|', p.get('title'), '|', p.get('license_id'))
    except Exception as e: print('search fail', q, e)
