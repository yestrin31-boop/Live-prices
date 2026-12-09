# Once a day: find which Israeli online stores have an open product search that answers a normal request
# (WooCommerce Store API), and that robots.txt allows. The worker searches these directly, for free, before any AI.
# A store that answers with a bot check, a login or an error is left out: we never get around a block.
# Candidates: data/store_candidates.txt (one domain per line). Output: stores.json in the data branch.
import concurrent.futures, json, os, re, sys, urllib.request, urllib.error

OUT = sys.argv[1] if len(sys.argv) > 1 else 'out'
UA = 'Mozilla/5.0 (Linux; Android 14) ChipiPriceCheck/1.0 (+https://live-prices.chipiapp1.workers.dev/)'


def get(u, t=8):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA, 'Accept': 'application/json,text/html'}), timeout=t)
        return r.status, r.read(300000).decode('utf-8', 'replace'), r.headers.get('content-type', '')
    except urllib.error.HTTPError as e:
        return e.code, '', ''
    except Exception:
        return 0, '', ''


def allowed(robots, path):
    mine, dis, alw = False, [], []
    for line in robots.splitlines():
        m = re.match(r'([a-zA-Z-]+)\s*:\s*(.*)', line.split('#')[0].strip())
        if not m: continue
        k, v = m.group(1).lower(), m.group(2).strip()
        if k == 'user-agent': mine = v == '*' or 'chipi' in v.lower(); continue
        if mine and k == 'disallow' and v: dis.append(v)
        if mine and k == 'allow' and v: alw.append(v)
    hit = lambda L: max([len(r) for r in L if re.match('^' + re.escape(r).replace(r'\*', '.*').replace(r'\$', '$'), path)] or [-1])
    return hit(alw) >= hit(dis)


def probe(d):
    for base in ('https://www.' + d, 'https://' + d):
        st, robots, _ = get(base + '/robots.txt', 6)
        if st not in (200, 404): continue
        rb = robots if st == 200 else ''
        # WooCommerce: the store's own public product API
        path = '/wp-json/wc/store/v1/products'
        if allowed(rb, path):
            st2, body, ct = get(base + path + '?per_page=1&search=a')
            if st2 == 200 and 'json' in ct and body.strip().startswith('['):
                return {'host': d, 'kind': 'woo', 'base': base}
        # Shopify: the storefront's public search suggestions, only for a store that sells in shekels
        path = '/search/suggest.json'
        if allowed(rb, path):
            st2, body, ct = get(base + path + '?q=a&resources[type]=product&resources[limit]=1')
            if st2 == 200 and 'json' in ct and '"resources"' in body:
                st3, cart, _ = get(base + '/cart.js', 6)
                if st3 == 200 and '"currency":"ILS"' in cart.replace(' ', ''):
                    return {'host': d, 'kind': 'shopify', 'base': base}
        return None
    return None


if __name__ == '__main__':
    doms = [l.strip() for l in open(os.path.join(os.path.dirname(__file__), 'store_candidates.txt')) if l.strip() and not l.startswith('#')]
    with concurrent.futures.ThreadPoolExecutor(24) as ex:
        ok = [r for r in ex.map(probe, doms) if r]
    os.makedirs(OUT, exist_ok=True)
    json.dump({'stores': ok, 'checked': len(doms)}, open(os.path.join(OUT, 'stores.json'), 'w'))
    print(len(ok), 'stores with an open search, of', len(doms), 'checked:', sum(1 for x in ok if x['kind'] == 'woo'), 'woo,', sum(1 for x in ok if x['kind'] == 'shopify'), 'shopify')
