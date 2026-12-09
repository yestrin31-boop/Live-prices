# Once a day: a model-number index built from the sitemaps that stores publish for search engines.
# Only stores whose robots.txt allows us both the sitemap and the product pages, and whose product page
# answers a normal request with a readable price. A store that blocks us is left out: we never get around a block.
# Output (data branch): sm/<n>.json shards keyed by model code -> [[host, path, name], ...], and sm/meta.json.
# The worker looks up the model codes in a search (e.g. "wh1000xm5") and reads the price from those pages itself.
import concurrent.futures, gzip, json, os, re, sys, urllib.parse, urllib.request, urllib.error
from stores import allowed, UA

OUT = os.path.join(sys.argv[1] if len(sys.argv) > 1 else 'out', 'sm')
SHARDS = 512
MAX_URLS = 25000


def fnv(s):
    h = 0x811c9dc5
    for b in s.encode():
        h = ((h ^ b) * 0x01000193) & 0xffffffff
    return h


def get(u, t=10, n=8_000_000):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA, 'Accept': '*/*'}), timeout=t)
        b = r.read(n)
        if u.endswith('.gz') or b[:2] == b'\x1f\x8b':
            b = gzip.decompress(b)
        return r.status, b.decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, ''
    except Exception:
        return 0, ''


MODEL = re.compile(r'(?<![a-z0-9])([a-z]*\d+[a-z0-9]*|[a-z]+\d[a-z0-9]*)(?![a-z0-9])')


def codes(name):
    t = re.sub(r'(?<![a-z0-9])([a-z]+)[\s\-_/]+(?=\d)', r'\1', name.lower())   # "wh-1000xm5" -> "wh1000xm5", "flip 6" -> "flip6"
    t = re.sub(r'(?<=[a-z0-9])[-_./](?=[a-z0-9])', '', t)
    out = set()
    for c in MODEL.findall(t):
        if len(c) >= 3 and re.search(r'[a-z]', c) and re.search(r'\d', c) and not re.fullmatch(r'\d+(gb|tb|mb|ml|mm|cm|kg|w|v|mah|hz|inch|l|g)', c):
            out.add(c)
    return out


def name_of(url, title):
    if title:
        return title
    p = urllib.parse.unquote(urllib.parse.urlparse(url).path.rstrip('/').split('/')[-1])
    p = re.sub(r'\.(html?|aspx?|php)$', '', p)
    return re.sub(r'[-_+]+', ' ', p)


def page_price(html):
    if re.search(r'"@type"\s*:\s*"Product"', html) and re.search(r'"price"\s*:\s*"?\d', html):
        return True
    return bool(re.search(r'property="(product:price:amount|og:price:amount)"', html))


def store(d):
    for base in ('https://www.' + d, 'https://' + d):
        st, robots = get(base + '/robots.txt', 8, 200000)
        if st not in (200, 404):
            continue
        robots = robots if st == 200 else ''
        maps = re.findall(r'(?im)^\s*sitemap\s*:\s*(\S+)', robots) or [base + '/sitemap.xml', base + '/sitemap_index.xml']
        seen, urls, todo = set(), [], list(maps)[:6]
        while todo and len(urls) < MAX_URLS and len(seen) < 25:
            sm = todo.pop(0)
            if sm in seen:
                continue
            seen.add(sm)
            if not allowed(robots, urllib.parse.urlparse(sm).path):
                continue
            st2, x = get(sm)
            if st2 != 200 or '<' not in x:
                continue
            kids = re.findall(r'<sitemap>\s*<loc>\s*([^<\s]+)', x)
            if kids:
                # product sitemaps first; skip posts, pages, categories, images, tags
                kids = sorted([k for k in kids if not re.search(r'(post|page|categor|tag|author|blog|image|video|brand)', k, re.I)], key=lambda k: 0 if 'product' in k.lower() else 1)
                todo = kids[:20] + todo
                continue
            for m in re.finditer(r'<url>(.*?)</url>', x, re.S):
                blk = m.group(1)
                loc = re.search(r'<loc>\s*([^<\s]+)', blk)
                if not loc:
                    continue
                u = loc.group(1).replace('&amp;', '&')
                tt = re.search(r'<image:title>\s*(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?\s*</image:title>', blk, re.S)
                urls.append((u, (tt.group(1).strip() if tt else '')))
                if len(urls) >= MAX_URLS:
                    break
        items, seenp = [], set()
        for u, title in urls:
            if u in seenp:
                continue
            seenp.add(u)
            nm = name_of(u, title)
            cs = codes(nm)
            if cs and urllib.parse.urlparse(u).netloc.endswith(d) and allowed(robots, urllib.parse.urlparse(u).path):
                items.append((urllib.parse.urlparse(u).path + (('?' + urllib.parse.urlparse(u).query) if urllib.parse.urlparse(u).query else ''), nm[:120], cs))
        if not items:
            return None
        # one product page must answer us normally with a readable price, or the store is left out
        okp = False
        for pth, _, _ in items[:3]:
            st3, html = get(base + pth, 10, 1_500_000)
            if st3 == 200 and page_price(html):
                okp = True
                break
        if not okp:
            return {'host': d, 'blocked': True, 'urls': len(urls)}
        return {'host': d, 'base': base, 'items': items}
    return None


if __name__ == '__main__':
    only = sys.argv[2:] if len(sys.argv) > 2 else None
    doms = only or [l.strip() for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'store_candidates.txt')) if l.strip() and not l.startswith('#')]
    with concurrent.futures.ThreadPoolExecutor(16) as ex:
        res = [r for r in ex.map(store, doms) if r]
    shards, meta = {}, {'stores': [], 'blocked': []}
    for r in res:
        if r.get('blocked'):
            meta['blocked'].append(r['host'])
            continue
        meta['stores'].append({'host': r['host'], 'base': r['base'], 'products': len(r['items'])})
        for pth, nm, cs in r['items']:
            for c in cs:
                shards.setdefault(fnv(c) % SHARDS, {}).setdefault(c, []).append([r['base'], pth, nm])
    os.makedirs(OUT, exist_ok=True)
    for k, v in shards.items():
        for c in v:
            v[c] = v[c][:40]
        json.dump(v, open(os.path.join(OUT, '%d.json' % k), 'w'), ensure_ascii=False, separators=(',', ':'))
    meta['shards'] = SHARDS
    json.dump(meta, open(os.path.join(OUT, 'meta.json'), 'w'), ensure_ascii=False)
    print(len(meta['stores']), 'stores indexed,', sum(s['products'] for s in meta['stores']), 'products with a model code;', len(meta['blocked']), 'stores answer the sitemap but block product pages')
