// Browser audit: load, console errors, failed requests, axe (WCAG 2.1 AA), screenshots, 4 languages x phone/desktop.
import { chromium } from '/home/claude/.npm-global/lib/node_modules/playwright/index.mjs';
import fs from 'fs';
const BASE = 'https://live-prices.chipiapp1.workers.dev/';
const LOCAL = process.env.LOCAL; // path to a local index.html served in place of the live one
const TAG = process.env.TAG || 'live';
const axe = fs.readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const out = [];
fs.mkdirSync('shots', { recursive: true });
for (const lang of ['he', 'ar', 'ru', 'en']) for (const [dev, vp] of [['phone', { width: 360, height: 740 }], ['desktop', { width: 1280, height: 800 }]]) {
  const ctx = await browser.newContext({ viewport: vp, locale: lang, deviceScaleFactor: 1, isMobile: dev === 'phone', hasTouch: dev === 'phone', ignoreHTTPSErrors: false });
  await ctx.addInitScript((l) => { try { const s = JSON.parse(localStorage.getItem('mh_set') || '{}'); s.lang = l; localStorage.setItem('mh_set', JSON.stringify(s)); localStorage.setItem('mh_onb', '1'); localStorage.setItem('mh_tourSeen', '1'); } catch (e) {} }, lang);
  const page = await ctx.newPage();
  if (process.env.LOCAL) { await page.route(BASE, r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(process.env.LOCAL) })); await page.route(/\/i18n-(en|ru|ar)\.js/, r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: fs.readFileSync('/home/claude/live-prices/' + new URL(r.request().url()).pathname.slice(1)) })); }
  const errs = [], bad = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  page.on('pageerror', e => errs.push('PAGEERROR ' + String(e).slice(0, 200)));
  page.on('requestfailed', r => bad.push(r.url().slice(0, 120) + ' ' + (r.failure() || {}).errorText));
  page.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url().slice(0, 120)); });
  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: 'load', timeout: 60000 });
  const loadMs = Date.now() - t0;
  await page.waitForTimeout(2500);
  const info = await page.evaluate(() => ({ dir: document.documentElement.dir, lang: document.documentElement.lang, title: document.title, scrollW: document.documentElement.scrollWidth, w: innerWidth,
    smallTargets: [...document.querySelectorAll('button,a,[role=button],input,select')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.width < 24 || r.height < 24) && getComputedStyle(e).visibility !== 'hidden'; }).map(e => (e.id || e.className || e.tagName) + ':' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height)).slice(0, 12),
    hebLeft: (document.body.innerText.match(/[א-ת]{3,}/g) || []).length }));
  await page.addScriptTag({ content: axe });
  const ax = await page.evaluate(async () => { const r = await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] }); return r.violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, ex: v.nodes.slice(0, 2).map(n => n.target.join(' ')) })); });
  await page.screenshot({ path: `shots/${TAG}_${lang}_${dev}.png` });
  out.push({ lang, dev, loadMs, ...info, errs: [...new Set(errs)].slice(0, 6), bad: [...new Set(bad)].slice(0, 6), axe: ax });
  await ctx.close();
}
await browser.close();
fs.writeFileSync(`audit_${TAG}.json`, JSON.stringify(out, null, 1));
for (const r of out) console.log(r.lang, r.dev, 'load', r.loadMs + 'ms', 'dir', r.dir, 'hscroll', r.scrollW > r.w, 'errs', r.errs.length, 'bad', r.bad.length, 'axe', r.axe.map(v => v.id + '(' + v.impact + ')x' + v.n).join(' '), r.lang !== 'he' ? 'hebrew-words-left ' + r.hebLeft : '');
