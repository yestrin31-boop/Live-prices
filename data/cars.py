# Once a day: the list of car makes, models, years and versions for the "My car" picker.
# Source: the Ministry of Transport's dataset "תוצרים ודגמים של כלי רכב פרטי ומסחרי" on data.gov.il
# (https://data.gov.il/dataset/degem-rechev-wltp). It describes models only: no plate numbers, no chassis
# numbers, no owners. The dataset carries data.gov.il's general licence ("Other (Open)"), whose "permitted uses"
# section allows commercial use with attribution. If the licence id changes, the list is not rebuilt and
# yesterday's files are kept, so nothing new is published without a check.
#
# Output (data branch, folder cars/):
#   index.json      makes with their file and number of active cars, the source, licence and build date
#   m<N>.json       one make: model -> year -> versions (engine size, fuel, trim, horsepower)
import json, os, sys, time
import requests

OUT = (sys.argv[1] if len(sys.argv) > 1 else 'out') + '/cars'
# Yesterday's files: from the separate public data repository once it exists (before the code repository goes private), else the old place.
PREV_NEXT = 'https://raw.githubusercontent.com/yestrin31-boop/chipi-data/data/cars/'
PREV = 'https://raw.githubusercontent.com/yestrin31-boop/Live-prices/data/cars/'
try:
    if requests.get(PREV_NEXT.rsplit('/', 2)[0] + '/meta.json', timeout=20).ok:
        PREV = PREV_NEXT
except Exception:
    pass
CKAN = 'https://data.gov.il/api/3/action/'
PKG = 'degem-rechev-wltp'
OK_LIC = {'other-open'}
UA = {'User-Agent': 'Chipi car picker daily build (github.com/yestrin31-boop/Live-prices)'}


def rows(res_id, fields):
    out, off = [], 0
    while True:
        j = requests.get(CKAN + 'datastore_search', params={'resource_id': res_id, 'limit': 32000, 'offset': off, 'fields': ','.join(fields)}, headers=UA, timeout=180).json()['result']
        recs = j.get('records') or []
        out += recs
        off += len(recs)
        if not recs or off >= (j.get('total') or 0):
            return out
        time.sleep(1)


def keep_previous(why):
    print('cars: keeping yesterday\'s files:', why)
    os.makedirs(OUT, exist_ok=True)
    try:
        idx = requests.get(PREV + 'index.json', headers=UA, timeout=60)
        if not idx.ok:
            return
        open(f'{OUT}/index.json', 'w', encoding='utf-8').write(idx.text)
        for m in idx.json().get('makes', []):
            r = requests.get(PREV + m[1] + '.json', headers=UA, timeout=60)
            if r.ok:
                open(f'{OUT}/{m[1]}.json', 'w', encoding='utf-8').write(r.text)
    except Exception as e:
        print('cars: no previous files', e)


def clean(s):
    return ' '.join(str(s or '').replace('‏', '').split()).strip()


def main():
    pk = requests.get(CKAN + 'package_show', params={'id': PKG}, headers=UA, timeout=60).json()['result']
    lic = pk.get('license_id')
    if lic not in OK_LIC:
        return keep_previous('licence is now ' + str(lic))
    res = [r for r in pk.get('resources', []) if r.get('datastore_active')]
    spec = next((r for r in res if 'WLTP' in (r.get('name') or '')), None)
    counts = next((r for r in res if 'כמויות' in (r.get('name') or '')), None)
    if not spec or not counts:
        return keep_previous('resources not found')
    key = ('tozeret_cd', 'degem_cd', 'shnat_yitzur')
    names = {}
    for r in rows(counts['id'], list(key) + ['tozar', 'kinuy_mishari', 'mispar_rechavim_pailim']):
        k = tuple(r.get(x) for x in key)
        names[k] = (clean(r.get('tozar')), clean(r.get('kinuy_mishari')), int(r.get('mispar_rechavim_pailim') or 0))
    makes = {}
    n = 0
    for r in rows(spec['id'], list(key) + ['tozar', 'nefah_manoa', 'delek_nm', 'ramat_gimur', 'koah_sus', 'automatic_ind']):
        k = tuple(r.get(x) for x in key)
        mk, model, act = names.get(k, (clean(r.get('tozar')), '', 0))
        if not mk or not model or not r.get('shnat_yitzur'):
            continue
        cc = int(r.get('nefah_manoa') or 0)
        v = ' · '.join(x for x in [
            (f'{cc / 1000:.1f}L' if cc else ''),
            clean(r.get('delek_nm')),
            ('אוטומטי' if r.get('automatic_ind') == 1 else ''),
            clean(r.get('ramat_gimur'))[:30],
            (f"{int(r['koah_sus'])} כ״ס" if r.get('koah_sus') else ''),
        ] if x)
        m = makes.setdefault(mk, {'n': 0, 'models': {}})
        m['n'] += act
        md = m['models'].setdefault(model, {'n': 0, 'y': {}})
        md['n'] += act
        vs = md['y'].setdefault(str(r['shnat_yitzur']), [])
        if v and v not in vs and len(vs) < 40:
            vs.append(v)
        n += 1
    if len(makes) < 20 or n < 20000:
        return keep_previous(f'too little data ({len(makes)} makes, {n} rows)')
    os.makedirs(OUT, exist_ok=True)
    index = []
    for i, (mk, m) in enumerate(sorted(makes.items(), key=lambda kv: -kv[1]['n'])):
        f = f'm{i}'
        models = {md: {y: sorted(vs) for y, vs in sorted(x['y'].items(), reverse=True)} for md, x in sorted(m['models'].items(), key=lambda kv: -kv[1]['n'])}
        with open(f'{OUT}/{f}.json', 'w', encoding='utf-8') as fh:
            json.dump(models, fh, ensure_ascii=False, separators=(',', ':'))
        index.append([mk, f, m['n']])
    meta = {'src': 'משרד התחבורה, data.gov.il: ' + clean(pk.get('title')), 'url': 'https://data.gov.il/dataset/' + PKG,
            'lic': lic, 'lic_t': 'רישיון השימוש של data.gov.il', 'upd': (pk.get('metadata_modified') or '')[:10],
            't': int(time.time()), 'makes': index}
    with open(f'{OUT}/index.json', 'w', encoding='utf-8') as fh:
        json.dump(meta, fh, ensure_ascii=False, separators=(',', ':'))
    print('cars:', len(index), 'makes,', n, 'rows, licence', lic)


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        keep_previous('error ' + str(e))
