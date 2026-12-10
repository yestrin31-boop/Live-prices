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
echo syntax ok
