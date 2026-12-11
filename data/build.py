# Chipi supermarket prices.
# Every big food chain in Israel must publish the price of every product in every store, every day
# (the price-transparency law). This script downloads a few stores of each chain, keeps the usual
# price of each product in each chain, and writes small JSON files that the app reads directly.
# It runs once a day on GitHub Actions (.github/workflows/supermarket-prices.yml).
import gzip, io, json, os, re, sys, time, zipfile, collections, statistics
import xml.etree.ElementTree as ET
import requests

OUT = sys.argv[1] if len(sys.argv) > 1 else 'out'
UA = 'Mozilla/5.0 ChipiPriceCheck/1.0 (+https://yestrin31-boop.github.io/Live-prices/)'
STORES_PER_GROUP = int(os.environ.get('STORES_PER_GROUP', '3'))

# Chains on the shared "publishedprices" site: login name -> name shown in the app.
CERBERUS = {
    'RamiLevi': 'רמי לוי', 'osherad': 'אושר עד', 'yohananof': 'יוחננוף', 'TivTaam': 'טיב טעם',
    'doralon': 'AM:PM / אלונית', 'Keshet': 'קשת טעמים', 'freshmarket': 'פרשמרקט', 'Stop_Market': 'סטופ מרקט',
    'politzer': 'פוליצר', 'SalachD': 'סאלח דבאח',
    # Not added (11.12.2026): Cofix, Super Yuda and Yellow answer differently or need a published password; small chains.
}
# Chains on the Bina Projects platform (<prefix>.binaprojects.com): prefix -> name shown in the app. Added 11.12.2026.
# Good Pharm adds a pharm chain (cosmetics, toiletries, baby). All are files the chains must publish by law.
BINA = {
    'goodpharm': 'גוד פארם', 'zolvebegadol': 'זול ובגדול', 'kingstore': 'קינג סטור', 'superbareket': 'סופר ברקת',
    'shefabirkathashem': 'שפע ברכת השם', 'supersapir': 'סופר ספיר', 'shuk-hayir': 'שוק העיר', 'maayan2000': 'מעיין 2000',
}
# Wolt Market publishes its stores' files on a public index (Wolt is a large retailer under the law). Added 11.12.2026.
WOLT = 'https://wm-gateway.wolt.com/isr-prices/public/v1/'
# Chains that block access from outside Israel (where the daily build runs), so they are not in the data yet:
# Super-Pharm, Victory, Carrefour/Yeinot Bitan, Hazi Hinam, Mahsanei Hashuk, Nativ Hached, H. Cohen.
# Shufersal publishes on its own site; its formats have different prices.
SHUFERSAL_SUB = {'1': 'שופרסל שלי', '2': 'שופרסל דיל', '3': 'שערי רווחה', '5': 'Be', '6': 'יש חסד', '7': 'שופרסל אקספרס', '8': 'יוניברס', '15': 'יש בשכונה', '18': 'יש Good'}
SKIP_SUB = {'32'}   # Cash & Carry: wholesale

log = lambda *a: print(*a, flush=True)


def text_of(raw):
    """Bytes of a (maybe zipped/gzipped) XML file -> str, whatever the encoding."""
    if raw[:2] == b'\x1f\x8b':
        raw = gzip.decompress(raw)
    elif raw[:2] == b'PK':
        z = zipfile.ZipFile(io.BytesIO(raw))
        raw = z.read(z.namelist()[0])
    for bom, enc in ((b'\xff\xfe', 'utf-16-le'), (b'\xfe\xff', 'utf-16-be'), (b'\xef\xbb\xbf', 'utf-8')):
        if raw.startswith(bom):
            return raw[len(bom):].decode(enc, 'replace')
    try:
        return raw.decode('utf-8')
    except UnicodeDecodeError:
        return raw.decode('windows-1255', 'replace')


def items_of(xml_text):
    """All products in one PriceFull file: code, name, maker, size, price, weighted."""
    xml_text = re.sub(r'^\s*<\?xml[^>]*\?>', '', xml_text.lstrip('﻿'))
    root = ET.fromstring(xml_text)
    out = []
    for el in root.iter():
        if el.tag.lower() != 'item':
            continue
        f = {c.tag.lower(): (c.text or '').strip() for c in el}
        code = re.sub(r'\D', '', f.get('itemcode', ''))
        try:
            price = float(f.get('itemprice') or 0)
        except ValueError:
            continue
        if not code or price <= 0 or price > 5000:
            continue
        qty = f.get('quantity', '')
        unit = f.get('unitqty', '') or f.get('unitofmeasure', '')
        out.append({
            'code': code.lstrip('0') or code,
            'name': re.sub(r'[\u200e\u200f\u202a-\u202e\u2066-\u2069]', '', f.get('itemname', '')).strip(),   # Wolt names start with direction marks
            'maker': f.get('manufacturername', '') or f.get('manufacturename', ''),
            'size': (re.sub(r'\.0+$', '', qty) + ' ' + unit).strip() if qty and qty not in ('0', '0.00') else '',
            'price': round(price, 2),
            'w': f.get('biswEighted'.lower(), f.get('bisweighted', '0')) in ('1', 'true'),
        })
    return out


def pick(files):
    """Newest PriceFull per store, then a few stores of each sub-chain (spread over the list)."""
    best = {}
    for name, url in files:
        m = re.search(r'PriceFull(\d+)-(\d+)-(\d+)-(\d{8})-?(\d{4,6})?', name, re.I)
        if not m:
            continue
        key = (m.group(2), m.group(3))
        stamp = m.group(4) + (m.group(5) or '')
        if key not in best or stamp > best[key][0]:
            best[key] = (stamp, name, url)
    groups = collections.defaultdict(list)
    for (sub, store), v in sorted(best.items()):
        groups[sub].append(v)
    chosen = []
    for sub, lst in groups.items():
        step = max(1, len(lst) // STORES_PER_GROUP)
        chosen += [(sub,) + x[1:] for x in lst[::step][:STORES_PER_GROUP]]
    return chosen


def cerberus(user):
    s = requests.Session()
    s.headers['User-Agent'] = UA
    base = 'https://url.publishedprices.co.il'
    r = s.get(base + '/login', timeout=40)
    tok = re.search(r'name="csrftoken" content="([^"]+)"', r.text).group(1)
    r = s.post(base + '/login/user', data={'username': user, 'password': '', 'Submit': 'Sign in', 'r': '', 'csrftoken': tok}, timeout=40)
    t2 = re.search(r'name="csrftoken" content="([^"]+)"', r.text)
    j = s.post(base + '/file/json/dir', data={'iDisplayLength': 100000, 'sSearch': 'PriceFull', 'cd': '/', 'csrftoken': (t2 or re.search(r'(.*)', tok)).group(1)}, timeout=90).json()
    files = [(x['name'], base + '/file/d/' + x['name']) for x in j.get('aaData', [])]
    return s, pick(files)


def shufersal():
    s = requests.Session()
    s.headers['User-Agent'] = UA
    files = []
    for page in range(1, 40):
        h = s.get(f'https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=2&storeId=0&page={page}', timeout=40).text
        urls = [u.replace('&amp;', '&') for u in re.findall(r'https://pricesprodpublic[^"]+', h)]
        if not urls:
            break
        files += [(re.search(r'/(PriceFull[^?]+)', u).group(1), u) for u in urls]
    return s, pick(files)



def bina(prefix):
    s = requests.Session()
    s.headers['User-Agent'] = UA
    base = f'https://{prefix}.binaprojects.com/'
    lst = s.post(base + 'MainIO_Hok.aspx', data={'WStore': '', 'WDate': '', 'WFileType': '0'}, timeout=60).json()
    names = [x['FileNm'] for x in lst if str(x.get('FileNm', '')).lower().startswith('pricefull')]
    return s, [(sub, name, ('bina', base, name)) for sub, name, _ in pick([(n, n) for n in names])]


def bina_url(s, base, name):
    j = s.get(base + 'Download.aspx', params={'FileNm': name}, timeout=60).json()
    return j[0]['SPath'].replace('\\', '/')


def wolt():
    s = requests.Session()
    s.headers['User-Agent'] = UA
    idx = s.get(WOLT + 'index.html', timeout=60).text
    day = re.findall(r'href="(\d{4}-\d{2}-\d{2})\.html"', idx)[0]
    h = s.get(WOLT + day + '.html', timeout=60).text
    files = [(re.search(r'(PriceFull[^/"]+)$', u).group(1), WOLT + u) for u in re.findall(r'href="(download/[^"]*PriceFull[^"]+)"', h)]
    return s, pick(files)


MAX_FILES_PER_CHAIN = int(os.environ.get('MAX_FILES_PER_CHAIN', '6'))


def collect():
    named = set()
    data = {}      # code -> {'names': Counter, 'maker', 'size', 'w', 'p': {chainKey: [prices]}}
    chains = {}
    jobs = [('shufersal', None)] + [('cerberus', u) for u in CERBERUS] + [('bina', b) for b in BINA] + [('wolt', 'wolt')]
    for kind, user in jobs:
        try:
            s, chosen = (shufersal() if kind == 'shufersal' else cerberus(user) if kind == 'cerberus'
                         else bina(user) if kind == 'bina' else wolt())
        except Exception as e:
            log('skip', kind, user, e)
            continue
        # one chain must not outvote the others: a few chains list every branch as its own sub-chain (Super Sapir: 32 files)
        if kind != 'shufersal':   # Shufersal's job holds 9 separate sub-chains, each already limited
            chosen = chosen[:MAX_FILES_PER_CHAIN]
        log(kind, user or '', 'stores', len(chosen))
        for sub, name, url in chosen:
            if kind == 'shufersal' and sub.lstrip('0') in SKIP_SUB:
                continue
            if kind == 'shufersal':
                key, label = 'sh' + sub, SHUFERSAL_SUB.get(sub.lstrip('0'), 'שופרסל')
            elif kind == 'cerberus':
                key, label = user.lower(), CERBERUS[user]
            elif kind == 'bina':
                key, label = user.replace('-', ''), BINA[user]
            else:
                key, label = 'wolt', 'וולט מרקט'
            chains[key] = label
            try:
                if isinstance(url, tuple):
                    url = bina_url(s, url[1], url[2])
                raw = s.get(url, timeout=120).content
                items = items_of(text_of(raw))
            except Exception as e:
                log('  bad file', name, e)
                continue
            for it in items:
                if len(it['code']) < 7 and it['w']:
                    pk = produce_key(it['name'])
                    if pk:
                        d = data.setdefault(PRODUCE_CODE[pk], {'names': collections.Counter(), 'maker': '', 'size': '1 קילוגרם', 'w': True, 'p': collections.defaultdict(list)})
                        d['names'][pk] += 1
                        d['p'][key].append(it['price'])
                    continue
                d = data.setdefault(it['code'], {'names': collections.Counter(), 'maker': '', 'size': '', 'w': it['w'], 'p': collections.defaultdict(list)})
                if (it['code'], key) not in named:   # each chain votes once for a product's name, however many of its stores were read
                    named.add((it['code'], key))
                    d['names'][it['name']] += 1
                d['maker'] = d['maker'] or it['maker']
                d['size'] = d['size'] or it['size']
                d['p'][key].append(it['price'])
            time.sleep(0.3)
    return data, chains


HEB_FINAL = str.maketrans('ךםןףץ', 'כמנפצ')
STOP_WORDS = ['גרם', 'גר', 'ג', 'קג', 'ק"ג', 'מל', 'מ"ל', 'ליטר', 'ל', 'יח', 'יחידות', 'של', 'עם', 'בטעם', 'מארז', 'x']


def norm(t):
    return re.sub(r'[\u0591-\u05C7"\'\u05f4\u05f3`]', '', t.lower()).translate(HEB_FINAL)


STOP = {norm(w) for w in STOP_WORDS}


def tokens(name):
    """Words of a product name, in a fixed form; numbers split from the words stuck to them (330מל -> 330 מל)."""
    t = norm(name)
    t = re.sub(r'(\d)([^\d\s.,%])', r'\1 \2', t)
    t = re.sub(r'([^\d\s.,])(\d)', r'\1 \2', t)
    return [w for w in re.split(r'[^0-9a-z\u05d0-\u05ea]+', t) if len(w) >= 2 and w not in STOP]


# Fruit and vegetables have store-internal codes that differ between chains, so they are matched by name instead,
# only for these common items, sold by weight, and only when the name is the plain item (not cherry, organic, packed...).
PRODUCE = {'עגבניה': ['עגבניה', 'עגבניות'], 'מלפפון': ['מלפפון', 'מלפפונים'], 'בננה': ['בננה', 'בננות'], 'תפוח אדמה': ['תפוח אדמה', 'תפוחי אדמה', 'תפודים'],
           'בצל יבש': ['בצל', 'בצל יבש'], 'גזר': ['גזר'], 'פלפל אדום': ['פלפל אדום'], 'אבוקדו': ['אבוקדו'], 'לימון': ['לימון', 'לימונים'],
           'תפוז': ['תפוז', 'תפוזים'], 'קישוא': ['קישוא', 'קישואים'], 'חציל': ['חציל', 'חצילים'], 'תפוח עץ': ['תפוח עץ', 'תפוחי עץ'],
           'אגס': ['אגס', 'אגסים'], 'בטטה': ['בטטה', 'בטטות'], 'כרוב לבן': ['כרוב לבן', 'כרוב'], 'אבטיח': ['אבטיח'], 'קלמנטינה': ['קלמנטינה', 'קלמנטינות']}
PRODUCE_NOT = re.compile(r'שרי|אורגני|ארוז|מארז|מוכן|קלוף|חתוך|קפוא|מיובש|מבושל|תינוק|בייבי|שימורי|רסק|מיץ|ממרח|סלט|צ\'?יפס|פירה|מטוגן|חטיף|במבה|ביסלי|מגורד|קוביות')
PRODUCE_NORM = {}
PRODUCE_CODE = {k: 'p%02d' % i for i, k in enumerate(PRODUCE)}   # ASCII codes, so they share the normal shard files
for k, names in PRODUCE.items():
    for n in names:
        PRODUCE_NORM[re.sub(r'\s+', ' ', n).translate(HEB_FINAL)] = k


def produce_key(name):
    t = re.sub(r'[֑-ׇ"\'״׳`]', '', name.lower()).translate(HEB_FINAL)
    if PRODUCE_NOT.search(t.translate(str.maketrans('כמנפצ', 'ךםןףץ'))) or PRODUCE_NOT.search(t):
        return None
    t = re.sub(r'\b(טרי|טריים|טריה|במשקל|לפי משקל|מחיר לק"?ג|לק"?ג|ק"?ג|ישראלי|מובחר|יבוא|סוג א|ארצי)\b', ' ', t)
    t = re.sub(r'[^א-ת ]+', ' ', t)
    t = re.sub(r'\s+', ' ', t).strip()
    return PRODUCE_NORM.get(t)



def write(data, chains):
    os.makedirs(OUT + '/p', exist_ok=True)
    os.makedirs(OUT + '/i', exist_ok=True)
    shards = collections.defaultdict(dict)
    index = collections.defaultdict(lambda: collections.defaultdict(list))
    kept = 0
    for code, d in data.items():
        if len(code) < 7 and not code.startswith('p'):          # store-internal codes (fruit, bakery) differ between chains
            continue
        prices = {}
        for key, ps in d['p'].items():
            try:
                mode = statistics.mode(ps)
            except statistics.StatisticsError:
                mode = sorted(ps)[len(ps) // 2]
            prices[key] = [mode, min(ps)] if min(ps) != mode else [mode]
        if not prices:
            continue
        name = d['names'].most_common(1)[0][0]
        shards[code[-2:]][code] = {'n': name, 'm': d['maker'][:40], 's': d['size'], 'w': 1 if d['w'] else 0, 'c': prices}
        size_nums = [w for w in tokens(d['size']) if w[0].isdigit()]
        extra = [t for k, c in PRODUCE_CODE.items() if c == code for n in PRODUCE[k] for t in tokens(n)]
        for t in set(tokens(name) + tokens(d['maker'])[:2] + size_nums + extra):
            index[t[:2]][t].append(code)
        kept += 1
    for k, v in shards.items():
        with open(f'{OUT}/p/{k}.json', 'w', encoding='utf-8') as f:
            json.dump(v, f, ensure_ascii=False, separators=(',', ':'))
    # The same products in 1,000 small files (last 3 digits of the code) instead of 100: a search downloads about a
    # tenth as much (measured 11.12.2026). p/ stays for app versions still in phones' cache; meta.json says p3 exists.
    os.makedirs(OUT + '/p3', exist_ok=True)
    small = collections.defaultdict(dict)
    for v in shards.values():
        for code, x in v.items():
            small[code[-3:].rjust(3, '_')][code] = x
    for k, v in small.items():
        with open(f'{OUT}/p3/{k}.json', 'w', encoding='utf-8') as f:
            json.dump(v, f, ensure_ascii=False, separators=(',', ':'))
    pop = {c: len(d) for sh in shards.values() for c, d in ((c, x['c']) for c, x in sh.items())}
    for k, v in index.items():
        # very common words (more than 4000 products) do not help to find a product.
        # Each word's products are listed most-sold first (most chains), so a short search ("חלב 3%") looks at the usual products first.
        v = {t: sorted(codes, key=lambda c: -pop.get(c, 0)) for t, codes in v.items() if len(codes) <= 4000}
        safe = re.sub(r'[^0-9a-zא-ת]', '_', k)
        with open(f'{OUT}/i/{safe}.json', 'w', encoding='utf-8') as f:
            json.dump(v, f, ensure_ascii=False, separators=(',', ':'))
    with open(f'{OUT}/chains.json', 'w', encoding='utf-8') as f:
        json.dump(chains, f, ensure_ascii=False)
    with open(f'{OUT}/meta.json', 'w', encoding='utf-8') as f:
        json.dump({'date': time.strftime('%Y-%m-%d'), 'products': kept, 'chains': len(chains), 'p3': 1}, f)
    log('products', kept, 'chains', len(chains))


if __name__ == '__main__':
    d, c = collect()
    write(d, c)
