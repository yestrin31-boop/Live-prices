# Gate: every outside address the app, the server or the data build talks to or links to must be on the
# approved list (tests/approved_sources.json) with its licence or terms checked. A new address fails the tests,
# so nothing new reaches users before it has been checked and the owner has approved it.
import json, re, sys, glob, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILES = ['index.html', 'admin.html', 'stores.html', 'embed.html', 'sw.js', 'manifest.json', 'worker/worker.js'] + glob.glob(os.path.join(ROOT, 'data', '*.py')) + glob.glob(os.path.join(ROOT, 'i18n-*.js'))
approved = json.load(open(os.path.join(ROOT, 'tests', 'approved_sources.json'), encoding='utf-8'))
ok_hosts = set(approved['hosts'].keys())
IGNORE = re.compile(r'^(localhost|127\.0\.0\.1|example\.(com|org)|.*\.example|store-site|cache\.chipi|cache\.live|chipi\.cache|osm-cache\.chipi|mechiron\..*)$')
found = {}
for f in FILES:
    p = f if os.path.isabs(f) else os.path.join(ROOT, f)
    if not os.path.exists(p): continue
    for h in re.findall(r'https?://([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})', open(p, encoding='utf-8', errors='replace').read()):
        h = h.lower().rstrip('.')
        if IGNORE.match(h): continue
        found.setdefault(h, set()).add(os.path.relpath(p, ROOT))
new = sorted(h for h in found if h not in ok_hosts)
import datetime
problems = []
today = datetime.date.today()
for h, v in approved['hosts'].items():
    if v.get('kind') not in ('data', 'service', 'affiliate', 'infra', 'link'): problems.append(f'{h}: unknown kind')
    try:
        age = (today - datetime.date.fromisoformat(v.get('checked', ''))).days
        if age > 180: problems.append(f'{h}: terms last checked {age} days ago, read them again')
    except ValueError: problems.append(f'{h}: no "checked" date')
    if v.get('kind') in ('data', 'service', 'affiliate', 'infra') and str(v.get('status', '')).startswith('on') and not v.get('permission'):
        problems.append(f'{h}: switched on without a stated permission')
if problems:
    print('SOURCES REGISTRY PROBLEMS:'); [print('  ', x) for x in problems]; sys.exit(1)
if new:
    print('NOT APPROVED (check licence/terms, add to tests/approved_sources.json with the owner\'s approval):')
    for h in new: print('  ', h, '<-', ', '.join(sorted(found[h])))
    sys.exit(1)
print('sources gate ok:', len(found), 'addresses, all approved')
