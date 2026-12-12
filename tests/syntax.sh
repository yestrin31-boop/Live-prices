#!/bin/sh
# Every inline script of each page must parse, and the server must load as a module.
set -e
mkdir -p /tmp/chk
for page in index.html admin.html stores.html; do
  python3 - "$page" <<'PY'
import re,sys
p=sys.argv[1];s=open(p).read()
for i,b in enumerate(re.findall(r'<script(?![^>]*src)[^>]*>(.*?)</script>',s,re.S)):open(f'/tmp/chk/{p}.{i}.js','w').write(b)
PY
done
for f in /tmp/chk/*.html.*.js; do node --check "$f"; done
cp worker/worker.js /tmp/chk/worker.mjs && node --check /tmp/chk/worker.mjs
for f in quest.js quest-q1.js quest-q2.js; do node --check "$f"; done
echo syntax ok
# Two tools must never share one key (round 11: a new tool replaced "כמה יעלה לי לצאת?" because both were 'out').
dup=$(grep -oE "^TLS_HTML\.[a-z0-9]+=|^ *[a-z0-9]+:'<h1>" index.html | sed -E "s/^TLS_HTML\.//; s/=$//; s/^ *//; s/:'<h1>$//" | sort | uniq -d)
if [ -n "$dup" ]; then echo "duplicate tool key(s): $dup"; exit 1; fi
echo "tool keys unique"
