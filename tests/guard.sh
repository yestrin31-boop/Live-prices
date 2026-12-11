#!/usr/bin/env bash
# Owner's protections must survive every change: if any of these disappears, CI fails and nothing is deployed.
set -e
fail() { echo "GUARD FAILED: $1"; exit 1; }
[ -f CLAUDE.md ] || fail "CLAUDE.md (standing rules) is missing"
for p in "100 ₪ בחודש" "ישראל בלבד" "approved until YYYY-MM-DD" "לא משיקים" "טבלת־אב" "tests/guard.sh"; do grep -qF "$p" CLAUDE.md || fail "CLAUDE.md lost the rule: $p"; done
W=worker/worker.js
for p in "const MONEY_VARS" "function moneyKind" "function moneyOpen" "gateway.ai.cloudflare.com" "ai_other" "const fetch = async (url, init)" "OWNER_SEED_ILS" "if (!moneyOpen(env, 'anthropic'))" "'src_admitad'" "phase === 'apply' && !env.ADMITAD_AUTO_APPLY"; do grep -qF "$p" $W || fail "worker lost: $p"; done
grep -q "globalThis.fetch(" $W && [ "$(grep -c 'globalThis.fetch(' $W)" = "1" ] || fail "a second direct call to the global fetch would bypass the money lock"
grep -qE "^\s*(self|globalThis)\.fetch\s*=|^\s*fetch\s*=" $W && fail "fetch is reassigned" || true
# Evidence of the privacy incident (CLAUDE.md §15) must not be deletable from code: no DELETE/DROP/TRUNCATE on reports,
# and the "forget me" loop must not list it.
grep -qiE "(DELETE FROM|DROP TABLE( IF EXISTS)?|TRUNCATE) reports\b" $W && fail "code can delete the privacy-incident evidence (reports)"
grep -qE "\['watches'[^]]*'reports'" $W && fail "forget-me deletes the privacy-incident evidence (reports)"
grep -qF "LEGAL HOLD" $W || fail "the legal hold on reports is gone"
echo "guard ok"
