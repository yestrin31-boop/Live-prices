# Chipi supermarket promotions.
# The same price-transparency law makes every big chain publish its promotions (PromoFull files) next to its prices.
# This script reads them for a few stores of each chain and writes, per product code, the chain's current promotions:
# out/promo/<last two digits of the code>.json = {code: {chainKey: [[text, min_qty, total_price, end_date, club]]}}
# club: 0 = every customer, 1 = club members, 2 = a credit card or another condition.
# Only promotions with a fixed price for a quantity are kept (e.g. "2 for 10"); the app shows one only when it is really
# cheaper than the chain's usual price. Runs on GitHub Actions after build.py; a failure here never stops the prices.
import collections, json, os, re, sys, time
import requests
from build import text_of, UA, CERBERUS, SHUFERSAL_SUB, SKIP_SUB, log

OUT = sys.argv[1] if len(sys.argv) > 1 else 'out'
STORES_PER_GROUP = int(os.environ.get('STORES_PER_GROUP', '2'))
MAX_ITEMS = 40          # a promotion on more products than this is a store-wide sale, not a product deal


def pick(files):
    best = {}
    for name, url in files:
        m = re.search(r'PromoFull(\d+)-(\d+)-(\d+)-(\d{8})-?(\d{4,6})?', name, re.I)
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


DROP = collections.Counter()
CLUB_RAW = collections.Counter()   # raw ClubId values per chain, to check what 0/1/2/3 mean in each chain's files
SEEN_KEYS = {}


def promos_of(xml_text, today, chain=''):
    """[(codes, text, min_qty, total_price, end, club)] from one PromoFull file."""
    import xml.etree.ElementTree as ET
    xml_text = re.sub(r'^\s*<\?xml[^>]*\?>', '', xml_text.lstrip('﻿'))
    root = ET.fromstring(xml_text)
    out = []
    for el in root.iter():
        if el.tag.lower() not in ('promotion', 'sale'):
            continue
        DROP['seen'] += 1
        f = {}
        for c in el.iter():
            t = c.tag.lower()
            if t not in f and c.text and c.text.strip():
                f[t] = c.text.strip()
        codes = [re.sub(r'\D', '', c.text or '').lstrip('0') for c in el.iter() if c.tag.lower() == 'itemcode']
        codes = [c for c in codes if len(c) >= 7]
        if chain and chain not in SEEN_KEYS:
            SEEN_KEYS[chain] = sorted(f)[:40]
        if not codes:
            DROP['no codes'] += 1
            continue
        if len(codes) > MAX_ITEMS:
            DROP['too many items'] += 1
            continue
        if f.get('additionaliscoupon') == '1':
            DROP['coupon'] += 1
            continue
        end = (f.get('promotionenddate') or f.get('promotionenddatetime') or '')[:10]
        if not re.match(r'\d{4}-\d{2}-\d{2}$', end) or end < today:
            DROP['ended or no date'] += 1
            continue
        start = (f.get('promotionstartdate') or f.get('promotionstartdatetime') or '')[:10]
        if re.match(r'\d{4}-\d{2}-\d{2}$', start) and start > today:
            continue
        try:
            qty = float(f.get('minqty') or 1)
            price = float(f.get('discountedprice') or 0)
        except ValueError:
            continue
        if price <= 0 or qty <= 0 or qty > 20:
            DROP['no fixed price'] += 1
            continue
        club = f.get('clubid', '0').strip()
        CLUB_RAW[(chain or '?') + ':' + club[:12]] += 1
        # The chains write e.g. '0 - כלל הלקוחות' (everyone), '1 - המועדון', '1=', '(3=פלטינום)'. The first number decides:
        # 0 or none = open to everyone, any other number = a club deal. (Before, '0 - כלל הלקוחות' was wrongly shown as 'on condition'.)
        mnum = re.search(r'\d+', club)
        club = 0 if not mnum or int(mnum.group()) == 0 else 1
        text = (f.get('promotiondescription') or '').strip()[:60]
        out.append((codes, text, round(qty, 2), round(price, 2), end, club))
    return out


def cerberus_promos(user):
    s = requests.Session()
    s.headers['User-Agent'] = UA
    base = 'https://url.publishedprices.co.il'
    r = s.get(base + '/login', timeout=40)
    tok = re.search(r'name="csrftoken" content="([^"]+)"', r.text).group(1)
    r = s.post(base + '/login/user', data={'username': user, 'password': '', 'Submit': 'Sign in', 'r': '', 'csrftoken': tok}, timeout=40)
    t2 = re.search(r'name="csrftoken" content="([^"]+)"', r.text)
    j = s.post(base + '/file/json/dir', data={'iDisplayLength': 100000, 'sSearch': 'PromoFull', 'cd': '/', 'csrftoken': (t2 or re.search(r'(.*)', tok)).group(1)}, timeout=90).json()
    return s, pick([(x['name'], base + '/file/d/' + x['name']) for x in j.get('aaData', [])])


def shufersal_promos():
    s = requests.Session()
    s.headers['User-Agent'] = UA
    files = []
    for page in range(1, 40):
        h = s.get(f'https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=4&storeId=0&page={page}', timeout=40).text
        urls = [u.replace('&amp;', '&') for u in re.findall(r'https://pricesprodpublic[^"]+', h)]
        if not urls:
            break
        files += [(re.search(r'/(PromoFull[^?]+)', u).group(1), u) for u in urls if re.search(r'/(PromoFull[^?]+)', u)]
    return s, pick(files)


def main():
    today = time.strftime('%Y-%m-%d')
    best = collections.defaultdict(dict)     # code -> chainKey -> {(text, qty, price, end, club)}
    jobs = [('shufersal', None)] + [('cerberus', u) for u in CERBERUS]
    for kind, user in jobs:
        try:
            s, chosen = shufersal_promos() if kind == 'shufersal' else cerberus_promos(user)
        except Exception as e:
            log('skip promos', kind, user, e)
            continue
        log('promos', kind, user or '', 'stores', len(chosen))
        for sub, name, url in chosen:
            if kind == 'shufersal' and sub.lstrip('0') in SKIP_SUB:
                continue
            key = 'sh' + sub if kind == 'shufersal' else user.lower()
            try:
                items = promos_of(text_of(s.get(url, timeout=120).content), today, key)
            except Exception as e:
                log('  bad promo file', name, e)
                continue
            for codes, text, qty, price, end, club in items:
                for c in codes:
                    best[c].setdefault(key, set()).add((text, qty, price, end, club))
            time.sleep(0.3)
    shards = collections.defaultdict(dict)
    for code, per in best.items():
        # per chain: the cheapest price per unit first, at most 2
        shards[code[-2:]][code] = {k: sorted(v, key=lambda p: p[2] / p[1])[:2] for k, v in per.items()}
    os.makedirs(OUT + '/promo', exist_ok=True)
    for k, v in shards.items():
        with open(f'{OUT}/promo/{k}.json', 'w', encoding='utf-8') as f:
            json.dump({c: {ch: [list(p) for p in ps] for ch, ps in d.items()} for c, d in v.items()}, f, ensure_ascii=False, separators=(',', ':'))
    log('promo products', len(best))
    log('promo drops', dict(DROP))
    log('promo club ids', dict(CLUB_RAW.most_common(40)))
    for k, v in SEEN_KEYS.items():
        log('promo fields', k, v)


if __name__ == '__main__':
    main()
