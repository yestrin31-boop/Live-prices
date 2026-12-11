import { chromium } from '/home/claude/.npm-global/lib/node_modules/playwright/index.mjs';
import fs from 'fs';
const BASE = 'https://live-prices.chipiapp1.workers.dev/';
const axe = fs.readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const scheme of ['dark', 'light']) {
const ctx = await b.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme });
await ctx.addInitScript(() => { localStorage.setItem('mh_onb', '1'); localStorage.setItem('mh_tourSeen', '1'); });
const p = await ctx.newPage();
if (process.env.LOCAL) { await p.route(BASE, r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(process.env.LOCAL) })); await p.route(/\/i18n-(en|ru|ar)\.js/, r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: fs.readFileSync('/home/claude/live-prices/' + new URL(r.request().url()).pathname.slice(1)) })); }
await p.goto(BASE); await p.waitForTimeout(1500);
await p.addScriptTag({ content: axe });
for (const t of ['scan', 'tools', 'me']) { await p.evaluate(t => go(t), t); await p.waitForTimeout(700);
  const v = await p.evaluate(async () => (await axe.run(document, { runOnly: ['color-contrast'] })).violations.flatMap(v => v.nodes.map(n => n.target.join(' ') + ' :: ' + n.any[0].message.slice(0, 140) + ' :: "' + (document.querySelector(n.target[0]) || {}).textContent?.slice(0, 30) + '"')));
  console.log(scheme, t, v); }
await ctx.close(); }
await b.close();
