import require_fs from 'fs';
import { chromium } from '/home/claude/.npm-global/lib/node_modules/playwright/index.mjs';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const [nm, lang, q] of [['visit, Hebrew: 1 grocery + 3 non-grocery searches', 'he', ['חלב 3%', 'אייפון 16', 'ספה תלת מושבית', 'נעלי ריצה']]]) {
  const ctx = await b.newContext({ viewport: { width: 360, height: 740 } });
  await ctx.addInitScript((l) => { localStorage.setItem('mh_set', JSON.stringify({ lang: l })); }, lang);
  const p = await ctx.newPage(); if (process.env.LOCAL) await p.route('https://live-prices.chipiapp1.workers.dev/', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: require_fs.readFileSync(process.env.LOCAL) })); const W = [], G = [], other = []; let bytesG = 0;
  p.on('response', async r => { const u = r.url(); if (u.includes('chipiapp1.workers.dev')) W.push(r.request().method() + ' ' + new URL(u).pathname); else if (u.includes('raw.githubusercontent')) { G.push(new URL(u).pathname.split('/').slice(-2).join('/') + ':' + Math.round((+(r.headers()['content-length'] || 0))/1024)); bytesG += +(r.headers()['content-length'] || 0); } else other.push(new URL(u).host); });
  await p.goto('https://live-prices.chipiapp1.workers.dev/'); await p.waitForTimeout(2500);
  const st = p.locator('button:visible', { hasText: /התחל|Начать/ }).first(); if (await st.count()) { await st.click().catch(() => {}); await p.waitForTimeout(1000); }
  for (const x of q) { await p.evaluate(x => { go('scan'); ask(x) }, x); await p.waitForTimeout(4000); }
  const wc = {}; W.forEach(x => wc[x] = (wc[x] || 0) + 1);
  console.log(nm, '· worker requests:', W.length, JSON.stringify(wc), '· GitHub data files:', G.length, Math.round(bytesG / 1024) + 'KB compressed · other hosts:', [...new Set(other)].join(','));
  await ctx.close(); }
await b.close();
