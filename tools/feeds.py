#!/usr/bin/env python3
"""Daily pipeline for big store catalogues (round 18). Free: runs on GitHub Actions (.github/workflows/feeds.yml).

For each live store with a product feed (a URL the store gave in the portal), it downloads the feed, reads it as XML
(RSS / Atom / Google Merchant) or CSV, and sends it to the worker 100 products at a time (admin action 'feedpart').
When the whole feed was sent, it asks which product codes the store has (feedskus) and removes the ones the feed
no longer has (feeddel). If the day's share of database writes runs out, it stops and continues the next day:
products already saved and unchanged cost nothing, so the next run moves on quickly.

Needs FEED_KEY (the same value in Cloudflare and in the GitHub repository secrets). Without it, it does nothing.
Test locally: python3 tools/feeds.py --parse FILE   (prints how many products the file has, sends nothing)
"""
import csv, io, json, os, sys, time, urllib.request
import xml.etree.ElementTree as ET

API = os.environ.get('WORKER_URL', 'https://live-prices.chipiapp1.workers.dev') + '/admin'
ORIGIN = 'https://yestrin31-boop.github.io'
PART = 100
MAX_BYTES = 200_000_000
MAX_ITEMS = 100_000

CSV_KEYS = {
    'name': ('name', 'title', 'שם', 'מוצר'), 'price': ('price', 'מחיר'), 'sale_price': ('sale_price', 'מחיר מבצע'),
    'url': ('url', 'link', 'קישור'), 'sku': ('sku', 'id', 'מקט', 'מק"ט'), 'barcode': ('barcode', 'gtin', 'ean', 'ברקוד'),
    'brand': ('brand', 'מותג', 'יצרן'), 'model': ('model', 'mpn', 'דגם'), 'stock': ('stock', 'availability', 'מלאי'),
    'ship': ('ship', 'shipping', 'משלוח'),
}
XML_KEYS = {
    'name': ('title', 'name'), 'price': ('price',), 'sale_price': ('sale_price',), 'url': ('link', 'url'),
    'sku': ('id', 'sku'), 'barcode': ('gtin', 'barcode', 'ean'), 'brand': ('brand', 'vendor'), 'model': ('mpn', 'model'),
    'stock': ('availability', 'stock'), 'ship': ('shipping_price',),
}


def local(tag):
    return tag.rsplit('}', 1)[-1].split(':')[-1].lower()


def xml_rows(data):
    rows = []
    for _, el in ET.iterparse(io.BytesIO(data), events=('end',)):   # no entity expansion of external files (expat default)
        if local(el.tag) not in ('item', 'entry', 'product', 'offer'):
            continue
        kids = {}
        for c in el:
            k = local(c.tag)
            v = (c.text or '').strip() or c.attrib.get('href', '')
            if v and k not in kids:
                kids[k] = v
        r = {}
        for key, names in XML_KEYS.items():
            for n in names:
                if kids.get(n):
                    r[key] = kids[n]; break
        if r.get('name'):
            rows.append(r)
        el.clear()
        if len(rows) >= MAX_ITEMS:
            break
    return rows


def csv_rows(text):
    sample = text[:5000]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=',;\t')
    except csv.Error:
        dialect = csv.excel
    rd = csv.reader(io.StringIO(text), dialect)
    head = next(rd, [])
    low = [h.strip().lower() for h in head]
    ix = {}
    for key, names in CSV_KEYS.items():
        for i, h in enumerate(low):
            if any(h == n or n in h for n in names):
                ix[key] = i; break
    rows = []
    for line in rd:
        r = {k: line[i].strip() for k, i in ix.items() if i < len(line) and line[i].strip()}
        if r.get('name'):
            rows.append(r)
        if len(rows) >= MAX_ITEMS:
            break
    return rows


def parse(data):
    head = data[:2000].lstrip()
    if head.startswith(b'<'):
        return xml_rows(data)
    return csv_rows(data.decode('utf-8-sig', errors='replace'))


def call(key, body):
    req = urllib.request.Request(API, data=json.dumps(body).encode(), method='POST',
                                 headers={'content-type': 'application/json', 'Origin': ORIGIN, 'x-admin-key': key})
    for i in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read())
        except Exception as e:
            if i == 2:
                return {'error': 'network', 'why': str(e)[:120]}
            time.sleep(5 * (i + 1))


def download(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'ChipiFeedReader/1.0 (+https://live-prices.chipiapp1.workers.dev/stores)'})
    with urllib.request.urlopen(req, timeout=120) as r:
        data = r.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError('feed larger than 200 MB')
    return data


def run_store(key, s, max_requests):
    used = 0
    rows = parse(download(s['feed']))
    print(f"{s['host']}: {len(rows)} products in the feed")
    seen, sent, tot = set(), set(), {'added': 0, 'changed': 0, 'removed': 0}
    uniq = []
    for r in rows:   # one row per code, as the worker would keep it
        k = r.get('sku') or r.get('barcode') or r.get('url')
        if k and k not in seen:
            seen.add(k); uniq.append(r)
    sample = None
    for i in range(0, len(uniq), PART):
        if used >= max_requests:
            print('  request share for today used; continuing tomorrow'); return used, False
        res = call(key, {'action': 'feedpart', 'id': s['id'], 'rows': uniq[i:i + PART], 'first': i == 0}); used += 1
        if res.get('error'):
            print('  stopped:', res.get('error'), res.get('why', '')); return used, False
        sent.update(res.get('skus') or [])
        tot['added'] += res.get('added', 0); tot['changed'] += res.get('changed', 0)
        if i == 0: sample = res.get('sample')
    after, gone = '', []
    while True:
        res = call(key, {'action': 'feedskus', 'id': s['id'], 'after': after}); used += 1
        page = res.get('skus') or []
        gone += [k for k in page if k not in sent]
        if len(page) < 5000: break
        after = page[-1]
    if rows and len(sent) == 0:
        print('  no product was accepted; nothing removed'); return used, False
    for i in range(0, len(gone), 500):
        res = call(key, {'action': 'feeddel', 'id': s['id'], 'skus': gone[i:i + 500]}); used += 1
        if res.get('error'): print('  stopped while removing:', res.get('error')); return used, False
        tot['removed'] += res.get('removed', 0)
    tot['sample'] = sample
    call(key, {'action': 'feeddone', 'id': s['id'], 'report': tot}); used += 1
    print('  done:', tot)
    return used, True


def main():
    if len(sys.argv) == 3 and sys.argv[1] == '--parse':
        rows = parse(open(sys.argv[2], 'rb').read()); print(len(rows), rows[:2]); return
    key = os.environ.get('FEED_KEY', '')
    if len(key) < 24:
        print('FEED_KEY is not set: nothing to do.'); return
    st = call(key, {'action': 'feeds'})
    if st.get('error'):
        print('::error::worker refused:', st); sys.exit(1)
    budget = 20000   # worker requests this job may use today (of the free 100,000 a day)
    for s in st.get('stores', []):
        try:
            used, _ = run_store(key, s, budget)
            budget -= used
        except Exception as e:
            print(f"{s.get('host')}: could not read the feed: {str(e)[:150]}")
        if budget <= 0: break


if __name__ == '__main__':
    main()
