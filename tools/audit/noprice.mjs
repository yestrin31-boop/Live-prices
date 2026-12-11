// Time until a non-grocery search shows its answer (price or the "no verified price" box), and what the box says.
import { chromium } from '/home/claude/.npm-global/lib/node_modules/playwright/index.mjs';
import fs from 'fs';
const BASE = 'https://live-prices.chipiapp1.workers.dev/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const L of (process.env.LNGS || 'he').split(',')) {
const ctx = await b.newContext({ viewport: { width: 360, height: 740 }, isMobile: true });
await ctx.addInitScript((l) => { localStorage.setItem('mh_set', JSON.stringify({ lang: l })); localStorage.setItem('mh_onb', '1'); localStorage.setItem('mh_tourSeen', '1'); }, L);
const p = await ctx.newPage();
if (process.env.LOCAL) { await p.route(BASE, r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(process.env.LOCAL) })); await p.route(/\/i18n-(en|ru|ar)\.js/, r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: fs.readFileSync('/home/claude/live-prices/' + new URL(r.request().url()).pathname.slice(1)) })); }
await p.goto(BASE); await p.waitForTimeout(1500);
for (const q of (process.env.QS || 'אייפון 16 128GB|מכונת קפה|ספה תלת מושבית').split('|')) {
  await p.evaluate(() => { go('scan'); try { setMode('txt') } catch (e) {} });
  const t0 = Date.now(); await p.evaluate(q => ask(q), q);
  let t = null, txt = '';
  for (let i = 0; i < 100; i++) { await p.waitForTimeout(200); txt = await p.evaluate(() => { const e = document.querySelector('.lvb'); return e ? e.innerText : ''; }); if (txt && !/בודק|Checking|Проверя|يفحص/.test(txt)) { t = Date.now() - t0; break; } }
  console.log(L, q, '→', t == null ? 'no answer in 20s' : t + 'ms', '·', txt.replace(/\s+/g, ' ').slice(0, 170));
  await p.evaluate(() => { try { closeRes() } catch (e) {} });
}
await ctx.close(); }
await b.close();
