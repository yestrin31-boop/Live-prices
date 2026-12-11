# Once a day: build the map data the app uses, from the daily OpenStreetMap extract of Israel published by Geofabrik.
# A file download is allowed for any use, commercial included, under the ODbL licence (credit OpenStreetMap, keep the
# data open). The public Overpass servers are not used: their rules do not allow commercial apps.
#
# Output (in the data branch, folder geo/):
#   atm/<tile>.json, fuel/<tile>.json   ATMs and fuel stations by map tile (what each station has nearby)
#   chain/<key>.json                    every branch of a chain (KSP, Shufersal, Super-Pharm...), found by the chain's name
#   places.json                         towns and cities with their names in 4 languages, to find a destination without a server
#   meta.json                           which files exist and when they were built
# If the download fails, yesterday's files are kept.
import json, math, os, sys, time, re
import requests

OUT = (sys.argv[1] if len(sys.argv) > 1 else 'out') + '/geo'
PBF_URL = 'https://download.geofabrik.de/asia/israel-and-palestine-latest.osm.pbf'
PBF = '/tmp/il.osm.pbf'
# Yesterday's files: from the separate public data repository once it exists (before the code repository goes private), else the old place.
PREV_NEXT = 'https://raw.githubusercontent.com/yestrin31-boop/chipi-data/data/geo/'
PREV = 'https://raw.githubusercontent.com/yestrin31-boop/Live-prices/data/geo/'
try:
    if requests.get(PREV_NEXT.rsplit('/', 2)[0] + '/meta.json', timeout=20).ok:
        PREV = PREV_NEXT
except Exception:
    pass
UA = {'User-Agent': 'Chipi price app daily map build (github.com/yestrin31-boop/Live-prices)'}
BOX = (29.45, 34.2, 33.35, 35.95)

ATM_KEYS = ['amenity', 'name', 'name:he', 'name:en', 'operator', 'operator:he', 'operator:en', 'brand', 'brand:he',
            'network', 'opening_hours', 'fee', 'cash_in', 'addr:street', 'addr:housenumber']
FUEL_KEYS = ['amenity', 'name', 'name:he', 'name:en', 'name:ru', 'name:ar', 'brand', 'brand:he', 'brand:en', 'brand:ru',
             'brand:ar', 'operator', 'car_wash', 'shop', 'compressed_air', 'toilets', 'fuel:electricity',
             'charging_station', 'fuel:diesel', 'opening_hours']
POI_KEYS = ['amenity', 'shop', 'name', 'name:he', 'name:en', 'name:ru', 'name:ar', 'brand', 'brand:he', 'brand:en',
            'compressed_air']
SHOP_KEYS = ['shop', 'amenity', 'name', 'name:he', 'name:en', 'brand', 'brand:he', 'brand:en', 'addr:street',
             'addr:housenumber', 'addr:city', 'opening_hours', 'addr:place']
# "Food near me": places to eat. Only what the map itself says (kind, cuisine, kosher, vegan, hours, takeaway/delivery,
# website). No prices: the map has none, and Chipi never shows a price it has not read.
# Parking (with fee, size, covered, disabled spaces, height limit) and EV charging. Private and customers-only lots are left out.
PARK_KEYS = ['amenity', 'name', 'name:he', 'name:en', 'operator', 'parking', 'fee', 'charge', 'capacity', 'capacity:disabled',
             'covered', 'opening_hours', 'maxheight', 'maxstay', 'access', 'socket:type2', 'socket:type2_combo', 'socket:chademo']
# Leisure: free or cheap places to go (parks, beaches, playgrounds, nature, museums, viewpoints, picnic). Named places only.
FUN_KEYS = ['leisure', 'tourism', 'natural', 'amenity', 'historic', 'name', 'name:he', 'name:en', 'name:ru', 'name:ar', 'fee', 'charge',
            'opening_hours', 'website', 'phone', 'wheelchair', 'operator', 'description', 'drinking_water', 'toilets', 'access']
FUN_LEISURE = {'park', 'playground', 'nature_reserve', 'garden', 'beach_resort', 'water_park', 'picnic_table', 'dog_park', 'fitness_station', 'swimming_pool', 'sports_centre', 'bowling_alley', 'escape_game', 'amusement_arcade', 'miniature_golf'}
FUN_TOURISM = {'museum', 'attraction', 'viewpoint', 'zoo', 'theme_park', 'picnic_site', 'gallery', 'aquarium', 'camp_site'}
FUN_NATURAL = {'beach', 'spring', 'cave_entrance', 'peak'}
FUN_AMENITY = {'cinema', 'theatre', 'library', 'community_centre', 'arts_centre'}
FOOD_AMENITY = {'restaurant', 'fast_food', 'cafe', 'ice_cream', 'food_court', 'bakery'}
FOOD_KEYS = ['amenity', 'shop', 'name', 'name:he', 'name:en', 'name:ru', 'name:ar', 'brand', 'cuisine', 'diet:vegan',
             'diet:vegetarian', 'diet:kosher', 'kosher', 'diet:halal', 'opening_hours', 'takeaway', 'delivery',
             'website', 'contact:website', 'phone', 'contact:phone', 'addr:street', 'addr:housenumber', 'addr:city',
             'wheelchair']
# Pharmacies and health shops: pharmacies, pharm chains, natural/health food, medical supply, optician. Only what the map says
# (name, chain, hours, phone, wheelchair access, whether it dispenses prescriptions). No stock, no prices, no on-duty claims.
PHARM_KEYS = ['amenity', 'shop', 'healthcare', 'name', 'name:he', 'name:en', 'name:ru', 'name:ar', 'brand', 'brand:he', 'operator',
              'opening_hours', 'phone', 'contact:phone', 'website', 'wheelchair', 'dispensing', 'addr:street', 'addr:housenumber', 'addr:city']
PHARM_SHOP = {'chemist', 'medical_supply', 'health_food', 'nutrition_supplements', 'herbalist', 'optician', 'hearing_aids', 'cosmetics'}
# Car services from the map, used only to place an official garage at its exact spot and to add hours the map has.
CAR_KEYS = ['amenity', 'shop', 'name', 'name:he', 'name:en', 'opening_hours', 'phone', 'contact:phone', 'addr:street', 'addr:housenumber', 'addr:city']
POI_AMENITY = {'fast_food', 'cafe', 'restaurant', 'car_wash', 'toilets', 'compressed_air', 'charging_station'}
POI_SHOP = {'convenience', 'kiosk', 'supermarket'}
PLACE = {'city', 'town', 'village'}


def tile(la, lo):
    return f'{math.floor(la * 5)}_{math.floor(lo * 5)}'


def sub(t, keys):
    return {k: t[k] for k in keys if k in t}


# The same key in the app (index.html, chainKey) and in the server (worker.js, chainKey): keep the three identical.
def chain_key(name):
    k = re.sub(r'[^0-9a-z֐-׿]', '', str(name).lower())
    h = 0x811c9dc5
    for ch in k.encode('utf-8'):
        h = ((h ^ ch) * 0x01000193) & 0xffffffff
    return k, format(h, '08x')


def download():
    for attempt in range(3):
        try:
            with requests.get(PBF_URL, headers=UA, stream=True, timeout=600) as r:
                r.raise_for_status()
                with open(PBF, 'wb') as f:
                    for c in r.iter_content(1 << 20):
                        f.write(c)
            print('downloaded', os.path.getsize(PBF) // (1 << 20), 'MB')
            return True
        except Exception as e:
            print('download failed', e)
            time.sleep(60)
    return False


def read():
    import osmium
    atm, fuel, poi, shops, places, food, park, fun, pharm, car, exch = [], [], [], [], [], [], [], [], [], [], []
    fp = (osmium.FileProcessor(PBF, osmium.osm.NODE | osmium.osm.WAY)
          .with_locations()
          .with_filter(osmium.filter.KeyFilter('amenity', 'shop', 'place', 'leisure', 'tourism', 'natural')))
    for o in fp:
        t = {tg.k: tg.v for tg in o.tags}
        if o.is_node():
            if not o.location.valid():
                continue
            la, lo, bb = o.location.lat, o.location.lon, None
        else:
            pts = [(n.location.lat, n.location.lon) for n in o.nodes if n.location.valid()]
            if not pts:
                continue
            las, los = [p[0] for p in pts], [p[1] for p in pts]
            bb = [min(las), min(los), max(las), max(los)]
            la, lo = (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2
        if not (BOX[0] <= la <= BOX[2] and BOX[1] <= lo <= BOX[3]):
            continue
        a, s = t.get('amenity'), t.get('shop')
        it = {'la': round(la, 6), 'lo': round(lo, 6)}
        if a == 'atm' or (a == 'bank' and t.get('atm') == 'yes'):
            atm.append(dict(it, t=sub(t, ATM_KEYS)))
        if a == 'fuel':
            f = dict(it, t=sub(t, FUEL_KEYS))
            if bb: f['bb'] = [round(x, 6) for x in bb]
            fuel.append(f)
        if a in ('parking', 'charging_station') and t.get('access', 'yes') not in ('private', 'customers', 'no', 'permit', 'residents') and t.get('parking') not in ('garage_boxes', 'carports', 'street_side'):
            if a == 'charging_station' or t.get('name') or t.get('fee') or int(re.sub(r'\D', '', t.get('capacity', '0') or '0') or 0) >= 20 or (bb and (bb[2] - bb[0]) * (bb[3] - bb[1]) > 4e-7):
                park.append(dict(it, t=sub(t, PARK_KEYS)))
        lz, tr, na = t.get('leisure'), t.get('tourism'), t.get('natural')
        if t.get('name') and t.get('access') not in ('private', 'no') and (lz in FUN_LEISURE or tr in FUN_TOURISM or na in FUN_NATURAL or a in FUN_AMENITY):
            fun.append(dict(it, t=sub(t, FUN_KEYS)))
        if (a in FOOD_AMENITY or s in ('bakery', 'pastry')) and (t.get('name') or t.get('brand')):
            food.append(dict(it, t=sub(t, FOOD_KEYS)))
        if (a == 'pharmacy' or s in PHARM_SHOP or t.get('healthcare') == 'pharmacy') and (t.get('name') or t.get('brand')):
            pharm.append(dict(it, t=sub(t, PHARM_KEYS)))
        # exchange: private bureaus, Israel Post branches (sell foreign cash) and banks (mostly for their own customers). The app labels each kind.
        if a in ('bureau_de_change', 'post_office', 'bank'):
            exch.append(dict(it, t=sub(t, CAR_KEYS + ['amenity', 'operator', 'brand', 'website', 'currency_exchange', 'wheelchair'])))
        if a == 'vehicle_inspection' or s in ('car_repair', 'tyres'):
            car.append(dict(it, t=sub(t, CAR_KEYS)))
        if a in POI_AMENITY or s in POI_SHOP:
            poi.append(dict(it, t=sub(t, POI_KEYS)))
        if (s or a == 'pharmacy') and (t.get('name') or t.get('brand')):
            shops.append(dict(it, t=sub(t, SHOP_KEYS)))
        if o.is_node() and t.get('place') in PLACE and t.get('name'):
            places.append({'la': round(la, 5), 'lo': round(lo, 5), 'p': t['place'],
                           'n': {k: t[k] for k in ('name', 'name:he', 'name:en', 'name:ar', 'name:ru') if k in t}})
    return atm, fuel, poi, shops, places, food, park, fun, pharm, car, exch


def dedupe(items, digits):
    seen, out = set(), []
    for it in items:
        k = (round(it['la'], digits), round(it['lo'], digits), it['t'].get('name', ''))
        if k in seen: continue
        seen.add(k); out.append(it)
    return out


def near_fuel(fuel, poi):
    grid = {}
    for q in poi:
        grid.setdefault((round(q['la'] * 500), round(q['lo'] * 500)), []).append(q)
    for f in fuel:
        la, lo = f['la'], f['lo']
        near = []
        gi, gj = round(la * 500), round(lo * 500)
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                near += grid.get((gi + di, gj + dj), [])
        near = [q for q in near if abs(q['la'] - la) < 0.0012 and abs(q['lo'] - lo) < 0.0014 and q is not f]
        near.sort(key=lambda q: (q['la'] - la) ** 2 + (q['lo'] - lo) ** 2)
        f['p'] = near[:25]
    return fuel


# Official park-and-ride lots (Ministry of Transport, data.gov.il, CC BY): free or paid, number of places.
# Coordinates are in the Israeli grid (ITM); converted here to latitude/longitude (accurate to a few metres).
MOT_PNR = 'https://data.gov.il/api/3/action/datastore_search?resource_id=e1666064-8b58-41ec-b770-c909a5075134&limit=1000'
def itm_to_wgs(x, y):
    a, f = 6378137.0, 1 / 298.257222101
    e2 = f * (2 - f); ep2 = e2 / (1 - e2)
    k0, lat0, lon0, FE, FN = 1.0000067, math.radians(31.7343936111111), math.radians(35.2045169444444), 219529.584, 626907.390
    def M(p): return a * ((1 - e2 / 4 - 3 * e2**2 / 64 - 5 * e2**3 / 256) * p - (3 * e2 / 8 + 3 * e2**2 / 32 + 45 * e2**3 / 1024) * math.sin(2 * p) + (15 * e2**2 / 256 + 45 * e2**3 / 1024) * math.sin(4 * p) - (35 * e2**3 / 3072) * math.sin(6 * p))
    m = M(lat0) + (y - FN) / k0; mu = m / (a * (1 - e2 / 4 - 3 * e2**2 / 64 - 5 * e2**3 / 256))
    e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    p1 = mu + (3 * e1 / 2 - 27 * e1**3 / 32) * math.sin(2 * mu) + (21 * e1**2 / 16 - 55 * e1**4 / 32) * math.sin(4 * mu) + (151 * e1**3 / 96) * math.sin(6 * mu)
    C1 = ep2 * math.cos(p1)**2; T1 = math.tan(p1)**2; N1 = a / math.sqrt(1 - e2 * math.sin(p1)**2); R1 = a * (1 - e2) / (1 - e2 * math.sin(p1)**2)**1.5
    D = (x - FE) / (N1 * k0)
    lat = p1 - (N1 * math.tan(p1) / R1) * (D**2 / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1**2 - 9 * ep2) * D**4 / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1**2 - 252 * ep2 - 3 * C1**2) * D**6 / 720)
    lon = lon0 + (D - (1 + 2 * T1 + C1) * D**3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1**2 + 8 * ep2 + 24 * T1**2) * D**5 / 120) / math.cos(p1)
    return round(math.degrees(lat), 5), round(math.degrees(lon), 5)

def mot_park_ride():
    try:
        r = requests.get(MOT_PNR, headers=UA, timeout=60).json()['result']['records']
    except Exception as e:
        print('park and ride skipped', e); return []
    out = []
    for x in r:
        try:
            if x.get('STATUS') not in ('קיים',) or not x.get('X'): continue
            la, lo = itm_to_wgs(float(x['X']), float(x['Y']))
            if not (BOX[0] < la < BOX[2] and BOX[1] < lo < BOX[3]): continue
            pay = {'לא': 'no', 'כן': 'yes'}.get((x.get('PAY') or '').strip(), '')
            t = {'amenity': 'parking', 'name': 'חנה וסע ' + str(x.get('NAME') or '').strip(), 'park_ride': 'yes', 'src': 'mot', 'src_date': str(x.get('D_UPDATE') or '')[:10]}
            if pay: t['fee'] = pay
            if x.get('PARK_N'): t['capacity'] = str(int(float(x['PARK_N'])))
            out.append({'la': la, 'lo': lo, 't': t})
        except Exception:
            continue
    print('park and ride', len(out))
    return out


# Authorized garages and licensing institutes: the Ministry of Transport's open dataset on data.gov.il
# (free reuse under the government open-data licence; the app names the site, the dataset and its update date).
# The dataset has an address and a town but no map position, so each one is placed at the centre of its town, or at its
# exact spot when the map has the same business (same phone, or a shared name word, within 6 km). Hours come only from the map.
CKAN = 'https://data.gov.il/api/3/action/'
GOV_GARAGES = 'https://www.gov.il/he/departments/dynamiccollectors/garages-and-licensing-institutes'
CAR_STOP = {'מוסך', 'מוסכי', 'מוסכים', 'בעמ', 'בע"מ', 'מכון', 'רישוי', 'שירותי', 'רכב', 'ובניו', 'את', 'בע', 'מ', 'ltd', 'garage'}


def norm_town(x):
    x = re.sub(r'["\'׳״()\-]', ' ', str(x or '')).strip()
    x = re.sub(r'\s+', ' ', x)
    return x.replace('יפו', '').strip() if x.startswith('תל אביב') else x


GARAGE_PKG, GARAGE_RES = 'musachim', 'bb68386a-a331-4bbc-b668-bba2766d517d'
GARAGE_OK_LIC = {'cc-by'}   # explicit open licence that allows commercial use with credit; anything else is not published


def ckan_find(q='מוסכים', skip=()):
    try:
        res = requests.get(CKAN + 'package_search', params={'q': q, 'rows': 20}, headers=UA, timeout=60).json()['result']['results']
    except Exception as e:
        print('garages: search failed', q, e); return None
    for p in res:
        for r in p.get('resources') or []:
            if not r.get('datastore_active') or r['id'] in skip: continue
            try:
                f = requests.get(CKAN + 'datastore_search', params={'resource_id': r['id'], 'limit': 1}, headers=UA, timeout=60).json()['result']['fields']
            except Exception:
                continue
            ids = [x['id'] for x in f]
            if any('shem' in i.lower() for i in ids) and any('yishuv' in i.lower() for i in ids):
                return {'id': r['id'], 'title': p.get('title') or '', 'res': r.get('name') or '', 'date': (r.get('last_modified') or r.get('metadata_modified') or '')[:10], 'fields': ids}
    return None


def pick(row, *keys):
    for k in keys:   # an exact field name first (cod_sug_mosah must not win over sug_mosah)
        v = str(row.get(k) or '').strip()
        if v and v.lower() not in ('none', 'nan'): return v
    for k in row:
        kl = k.lower()
        if any(x in kl for x in keys):
            v = str(row[k] or '').strip()
            if v and v.lower() not in ('none', 'nan'): return v
    return ''


def mot_garages(places, car):
    try:
        pk = requests.get(CKAN + 'package_show', params={'id': GARAGE_PKG}, headers=UA, timeout=60).json()['result']
    except Exception as e:
        print('garages: package_show failed', e); return [], None
    if pk.get('license_id') not in GARAGE_OK_LIC:
        print('garages: licence is now', pk.get('license_id'), '- not published until checked again'); return [], None
    r0 = next((r for r in pk.get('resources') or [] if r.get('id') == GARAGE_RES), None) or next((r for r in pk.get('resources') or [] if r.get('datastore_active')), None)
    if not r0:
        print('garages: no table'); return [], None
    ds = {'id': r0['id'], 'title': pk.get('title') or '', 'res': r0.get('name') or '', 'date': (r0.get('last_modified') or r0.get('metadata_modified') or '')[:10], 'lic': pk.get('license_id'), 'lic_t': pk.get('license_title') or ''}
    lic = None
    rows = []
    for d in [ds] + ([lic] if lic else []):
        off = 0
        while True:
            try:
                j = requests.get(CKAN + 'datastore_search', params={'resource_id': d['id'], 'limit': 5000, 'offset': off}, headers=UA, timeout=120).json()['result']
            except Exception as e:
                print('garages: page failed', e); break
            for r in j['records']:
                if d is lic: r['_lic'] = 1
            rows += j['records']; off += 5000
            if off >= j.get('total', 0) or not j['records']: break
    towns = {}
    for pl in places:
        for n in pl['n'].values():
            towns.setdefault(norm_town(n), (pl['la'], pl['lo']))
    grid = {}
    for c in car:
        grid.setdefault((round(c['la'], 1), round(c['lo'], 1)), []).append(c)
    by, miss = {}, 0
    for r in rows:
        nm, town = pick(r, 'shem'), pick(r, 'yishuv')
        if not nm or not town: continue
        addr = pick(r, 'ktovet', 'address')
        key = pick(r, 'mispar_mosah', 'mispar') or (nm + '|' + addr + '|' + town)
        kind = (pick(r, 'sug_mosah', 'sug') + ' ' + pick(r, 'miktzoa')).strip()
        g = by.get(key)
        if not g:
            g = by[key] = {'n': nm, 'a': addr, 'c': town, 'p': pick(r, 'telephone', 'phone', 'tel'), 'm': [], 'k': 'gar'}
        for part in (pick(r, 'sug_mosah'), pick(r, 'miktzoa')):
            if part and part not in g['m']: g['m'].append(part)
        if pick(r, 'sug_mosah') == 'מכון רישוי' or r.get('_lic'): g['k'] = 'lic'   # test centres only (not 'מוסך רישוי' for new or farm vehicles)
    out = []
    for g in by.values():
        t = norm_town(g['c']); ll = towns.get(t)
        if not ll:
            ll = next((v for k, v in towns.items() if len(t) > 2 and (k.startswith(t) or t.startswith(k)) and len(k) > 2), None)
        if not ll:
            miss += 1; continue
        la, lo, best = ll[0], ll[1], None
        ph = re.sub(r'\D', '', g['p'])[-7:]
        words = {w for w in re.sub(r'["\'׳״.,()\-]', ' ', g['n']).split() if len(w) > 2 and w not in CAR_STOP}
        for dx in (-0.1, 0, 0.1):
            for dy in (-0.1, 0, 0.1):
                for c in grid.get((round(la + dx, 1), round(lo + dy, 1)), []):
                    if abs(c['la'] - la) > 0.06 or abs(c['lo'] - lo) > 0.07: continue
                    ct = c['t']; cp = re.sub(r'\D', '', ct.get('phone') or ct.get('contact:phone') or '')[-7:]
                    cw = set(re.sub(r'["\'׳״.,()\-]', ' ', ct.get('name:he') or ct.get('name') or '').split())
                    if (ph and len(ph) == 7 and ph == cp) or (words & cw):
                        best = c; break
                if best: break
            if best: break
        t2 = {'n': g['n'], 'c': g['c'], 'k': g['k']}
        if g['a'] and re.search(r'\d', g['a']) and not re.search(r'ד\.?\s?נ\.?|ת\.?\s?ד\.?|אזור תעשיה$', g['a']): t2['s'] = 1
        for k in ('a', 'p'):
            if g[k]: t2[k] = g[k]
        if g['m']: t2['m'] = g['m'][:6]
        if best:
            la, lo = best['la'], best['lo']; t2['x'] = 1
            if best['t'].get('opening_hours'): t2['h'] = best['t']['opening_hours']
        out.append({'la': round(la, 5), 'lo': round(lo, 5), 't': t2})
    print('garages', len(rows), 'rows', len(out), 'placed', sum(1 for o in out if o['t'].get('x')), 'exact', miss, 'no town')
    from collections import Counter
    print('garages: types', Counter(r.get('sug_mosah') for r in rows).most_common(15))
    print('garages: licensing', sum(1 for o in out if o['t']['k'] == 'lic'), 'with street number', sum(1 for o in out if o['t'].get('s')))
    src = {'site': 'data.gov.il', 'lic': ds['lic'], 'lic_t': ds['lic_t'], 'title': ds['title'], 'res': ds['res'], 'date': ds['date'], 'gov': GOV_GARAGES,
           'url': 'https://data.gov.il/dataset/' + GARAGE_PKG}
    return out, src


def save_tiles(kind, items):
    tiles = {}
    for it in items:
        tiles.setdefault(tile(it['la'], it['lo']), []).append(it)
    os.makedirs(f'{OUT}/{kind}', exist_ok=True)
    for k, v in tiles.items():
        with open(f'{OUT}/{kind}/{k}.json', 'w', encoding='utf-8') as f:
            json.dump(v, f, ensure_ascii=False, separators=(',', ':'))
    return sorted(tiles)


def save_chains(shops):
    groups = {}
    for s in shops:
        t = s['t']
        keys = set()
        for n in (t.get('name'), t.get('name:he'), t.get('name:en'), t.get('brand'), t.get('brand:he'), t.get('brand:en')):
            if n:
                k, h = chain_key(n)
                if len(k) >= 2: keys.add(h)
                # "שופרסל דיל" and "שופרסל אקספרס" are also branches of "שופרסל": the first word of a longer name counts too
                w = str(n).split()
                if len(w) >= 2:
                    k1, h1 = chain_key(w[0])
                    if len(k1) >= 3: keys.add(h1)
        for h in keys:
            groups.setdefault(h, []).append(s)
    os.makedirs(f'{OUT}/chain', exist_ok=True)
    names = []
    for h, v in groups.items():
        if len(v) < 2: continue  # a single shop is not a chain
        with open(f'{OUT}/chain/{h}.json', 'w', encoding='utf-8') as f:
            json.dump(v[:3000], f, ensure_ascii=False, separators=(',', ':'))
        names.append(h)
    return sorted(names)


def keep_kind(kind):
    # One kind failed today: keep yesterday's files for it only.
    try:
        idx = requests.get(PREV + 'meta.json', timeout=30).json()
        os.makedirs(f'{OUT}/{kind}', exist_ok=True)
        for k in idx.get(kind) or []:
            r = requests.get(f'{PREV}{kind}/{k}.json', timeout=30)
            if r.ok: open(f'{OUT}/{kind}/{k}.json', 'w', encoding='utf-8').write(r.text)
        return {x: idx[x] for x in (kind, kind + '_t', kind + '_src') if x in idx}
    except Exception as e:
        print('no previous', kind, e); return {}


def keep_previous():
    # Nothing new: copy yesterday's files so the app keeps working.
    try:
        idx = requests.get(PREV + 'meta.json', timeout=30).json()
        for kind, lst in (('atm', 'atm'), ('fuel', 'fuel'), ('chain', 'chains'), ('food', 'food'), ('park', 'park'), ('fun', 'fun'), ('pharm', 'pharm'), ('garage', 'garage'), ('carsvc', 'carsvc'), ('exch', 'exch')):
            os.makedirs(f'{OUT}/{kind}', exist_ok=True)
            for k in idx.get(lst) or []:
                r = requests.get(f'{PREV}{kind}/{k}.json', timeout=30)
                if r.ok:
                    open(f'{OUT}/{kind}/{k}.json', 'w', encoding='utf-8').write(r.text)
        r = requests.get(PREV + 'places.json', timeout=60)
        if r.ok: open(f'{OUT}/places.json', 'w', encoding='utf-8').write(r.text)
        print('kept the previous day')
        return idx
    except Exception as e:
        print('no previous files', e)
        return {}


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    now = time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime())
    meta = None
    if download():
        try:
            atm, fuel, poi, shops, places, food, park, fun, pharm, car, exch = read()
            park = mot_park_ride() + park   # official first, so dedupe keeps the official one where both exist
            atm, fuel, shops, food, park, fun = dedupe(atm, 4), dedupe(fuel, 5), dedupe(shops, 5), dedupe(food, 5), dedupe(park, 4), dedupe(fun, 4)
            pharm = dedupe(pharm, 4)
            print('park', len(park), 'fun', len(fun), 'pharm', len(pharm))
            print('atm', len(atm), 'fuel', len(fuel), 'food', len(food), 'poi', len(poi), 'shops', len(shops), 'places', len(places))
            if len(atm) > 500 and len(fuel) > 300:
                meta = {'src': 'OpenStreetMap (Geofabrik extract), ODbL', 'atm': save_tiles('atm', atm), 'atm_t': now,
                        'fuel': save_tiles('fuel', near_fuel(fuel, poi)), 'fuel_t': now,
                        'chains': save_chains(shops), 'chain_t': now,
                        'food': save_tiles('food', food), 'food_t': now,
                        'park': save_tiles('park', park), 'park_t': now, 'fun': save_tiles('fun', fun), 'fun_t': now,
                        'pharm': save_tiles('pharm', pharm), 'pharm_t': now}
                try:
                    gar, gsrc = mot_garages(places, car)
                    meta.update({'exch': save_tiles('exch', dedupe(exch, 4)), 'exch_t': now}); print('exchange offices', len(exch))
                    svc = dedupe([c for c in car if c['t'].get('shop') == 'tyres'] + [dict(x) for x in poi if x['t'].get('amenity') == 'car_wash'], 4)
                    meta.update({'carsvc': save_tiles('carsvc', svc), 'carsvc_t': now})
                    print('tyres and car washes', len(svc))
                    if len(gar) > 200:
                        meta.update({'garage': save_tiles('garage', gar), 'garage_t': now, 'garage_src': gsrc})
                    else:
                        meta.update(keep_kind('garage'))
                except Exception as e:
                    print('garages failed', e); meta.update(keep_kind('garage'))
                with open(f'{OUT}/places.json', 'w', encoding='utf-8') as f:
                    json.dump(places, f, ensure_ascii=False, separators=(',', ':'))
                meta['places_t'] = now
        except Exception as e:
            print('build failed', e)
    if not meta:
        meta = keep_previous()
        # The map download failed: the official garages list does not depend on it, so build it anyway
        # (each garage at its town centre; exact spots come back with the next good map download).
        try:
            places = json.load(open(f'{OUT}/places.json', encoding='utf-8'))
            gar, gsrc = mot_garages(places, [])
            if len(gar) > 200:
                meta.update({'garage': save_tiles('garage', gar), 'garage_t': now, 'garage_src': gsrc})
        except Exception as e:
            print('garages without the map failed', e)
    with open(f'{OUT}/meta.json', 'w', encoding='utf-8') as f:
        json.dump(meta, f, separators=(',', ':'))
    # Licence notice for everyone who reuses these files (ODbL asks derived databases to say so).
    with open(f'{OUT}/LICENSE.txt', 'w', encoding='utf-8') as f:
        f.write('Map data in this folder (atm, fuel, chain, food, park, fun, pharm, carsvc, exch, places) is derived from '
                'OpenStreetMap, (c) OpenStreetMap contributors, and is available under the Open Database License (ODbL) 1.0: '
                'https://opendatacommons.org/licenses/odbl/1-0/ . Source extract: Geofabrik (https://download.geofabrik.de/).\n'
                'Garages and test centres (garage) come from the Israel Ministry of Transport dataset on data.gov.il, '
                'licensed CC BY: https://data.gov.il/dataset/musachim .\n'
                'Park-and-ride data comes from data.gov.il (Ministry of Transport), CC BY.\n')
    print('meta', {k: (len(v) if isinstance(v, list) else v) for k, v in meta.items()})
