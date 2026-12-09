# Once a day: download ATMs and fuel stations (with what each station has) for all of Israel
# from OpenStreetMap, and save them as small map tiles. The app reads a few tiles near the user,
# so these tools work at once and do not depend on the public map servers being free right now.
# If every map server fails, the tiles from the previous day are kept.
import json, math, os, sys, time
import requests

OUT = (sys.argv[1] if len(sys.argv) > 1 else 'out') + '/geo'
BBOX = '29.45,34.2,33.35,35.95'
SERVERS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]
PREV = 'https://raw.githubusercontent.com/yestrin31-boop/Live-prices/data/geo/'
UA = {'User-Agent': 'Chipi price app daily map build (github.com/yestrin31-boop/Live-prices)'}

ATM_KEYS = ['amenity', 'name', 'name:he', 'name:en', 'operator', 'operator:he', 'operator:en', 'brand', 'brand:he',
            'network', 'opening_hours', 'fee', 'cash_in', 'addr:street', 'addr:housenumber']
FUEL_KEYS = ['amenity', 'name', 'name:he', 'name:en', 'name:ru', 'name:ar', 'brand', 'brand:he', 'brand:en', 'brand:ru',
             'brand:ar', 'operator', 'car_wash', 'shop', 'compressed_air', 'toilets', 'fuel:electricity',
             'charging_station', 'fuel:diesel', 'opening_hours']
POI_KEYS = ['amenity', 'shop', 'name', 'name:he', 'name:en', 'name:ru', 'name:ar', 'brand', 'brand:he', 'brand:en',
            'compressed_air']


def overpass(q):
    for attempt in range(3):
        for url in SERVERS:
            try:
                r = requests.post(url, data={'data': q}, headers=UA, timeout=400)
                if r.status_code != 200:
                    print('  ', url, r.status_code); continue
                j = r.json()
                if j.get('remark') and any(w in j['remark'].lower() for w in ('error', 'timed out', 'runtime')):
                    print('  ', url, j['remark'][:80]); continue
                if j.get('elements'):
                    return j['elements']
            except Exception as e:
                print('  ', url, str(e)[:80])
        time.sleep(30)
    return None


def pt(e):
    if 'lat' in e: return e['lat'], e['lon']
    c = e.get('center') or {}
    return c.get('lat'), c.get('lon')


def tile(la, lo):
    return f'{math.floor(la * 5)}_{math.floor(lo * 5)}'


def sub(t, keys):
    return {k: t[k] for k in keys if k in t}


def save(kind, items):
    tiles = {}
    for it in items:
        tiles.setdefault(tile(it['la'], it['lo']), []).append(it)
    os.makedirs(f'{OUT}/{kind}', exist_ok=True)
    for k, v in tiles.items():
        with open(f'{OUT}/{kind}/{k}.json', 'w', encoding='utf-8') as f:
            json.dump(v, f, ensure_ascii=False, separators=(',', ':'))
    return sorted(tiles)


def keep_previous(kind):
    try:
        idx = requests.get(PREV + 'meta.json', timeout=30).json()
        names = idx.get(kind) or []
        os.makedirs(f'{OUT}/{kind}', exist_ok=True)
        for k in names:
            r = requests.get(f'{PREV}{kind}/{k}.json', timeout=30)
            if r.ok:
                with open(f'{OUT}/{kind}/{k}.json', 'w', encoding='utf-8') as f:
                    f.write(r.text)
        print(kind, 'kept from the previous day:', len(names), 'tiles')
        return names, idx.get(kind + '_t')
    except Exception as e:
        print(kind, 'no previous tiles', e)
        return [], None


def atms():
    el = overpass(f'[out:json][timeout:300];(nwr["amenity"="atm"]({BBOX});nwr["amenity"="bank"]["atm"="yes"]({BBOX}););out center tags;')
    if el is None: return None
    seen, out = set(), []
    for e in el:
        la, lo = pt(e)
        if la is None: continue
        k = f'{la:.4f},{lo:.4f}'
        if k in seen: continue
        seen.add(k)
        out.append({'la': round(la, 6), 'lo': round(lo, 6), 't': sub(e.get('tags') or {}, ATM_KEYS)})
    return out


def fuel():
    st = overpass(f'[out:json][timeout:300];nwr["amenity"="fuel"]({BBOX});out bb center tags;')
    if st is None: return None
    poi = overpass(f'[out:json][timeout:300];nwr["amenity"="fuel"]({BBOX})->.f;'
                   '(nwr(around.f:120)["amenity"~"^(fast_food|cafe|restaurant|car_wash|toilets|compressed_air|charging_station)$"];'
                   'nwr(around.f:120)["shop"~"^(convenience|kiosk|supermarket)$"];);out center tags;') or []
    grid = {}
    for e in poi:
        la, lo = pt(e)
        if la is None: continue
        grid.setdefault((round(la * 500), round(lo * 500)), []).append({'la': round(la, 6), 'lo': round(lo, 6), 't': sub(e.get('tags') or {}, POI_KEYS)})
    out, seen = [], set()
    for e in st:
        t = e.get('tags') or {}
        if t.get('amenity') != 'fuel': continue
        la, lo = pt(e)
        if la is None: continue
        k = f'{la:.5f},{lo:.5f}'
        if k in seen: continue
        seen.add(k)
        b = e.get('bounds')
        near = []
        gi, gj = round(la * 500), round(lo * 500)
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                near += grid.get((gi + di, gj + dj), [])
        near = [q for q in near if abs(q['la'] - la) < 0.0012 and abs(q['lo'] - lo) < 0.0014]
        near.sort(key=lambda q: (q['la'] - la) ** 2 + (q['lo'] - lo) ** 2)
        it = {'la': round(la, 6), 'lo': round(lo, 6), 't': sub(t, FUEL_KEYS), 'p': near[:25]}
        if b: it['bb'] = [b['minlat'], b['minlon'], b['maxlat'], b['maxlon']]
        out.append(it)
    return out


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    meta = {}
    now = time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime())
    for kind, fn in (('atm', atms), ('fuel', fuel)):
        items = fn()
        if items:
            meta[kind] = save(kind, items)
            meta[kind + '_t'] = now
            print(kind, len(items), 'places in', len(meta[kind]), 'tiles')
        else:
            meta[kind], meta[kind + '_t'] = keep_previous(kind)
    with open(f'{OUT}/meta.json', 'w', encoding='utf-8') as f:
        json.dump(meta, f, separators=(',', ':'))
