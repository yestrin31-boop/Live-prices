// How many bytes a phone downloads for one supermarket search (files not yet in its cache), on the real files.
import fs from 'fs';
const D = process.env.SPDATA || '/tmp/spdata/';
const html = fs.readFileSync(process.env.HTML, 'utf8');
const code = html.slice(html.indexOf('const spNorm='), html.indexOf('/* price per 100 g'));
let got = new Set();
const spGet = async (p) => { got.add(p); try { return JSON.parse(fs.readFileSync(D + p, 'utf8')); } catch { return {}; } };
const { spFind } = new Function('spGet', code + '\nreturn {spFind};')(spGet);
const Q = JSON.parse(fs.readFileSync('/tmp/bench/queries.json')).filter((x, i) => i % 5 === 0).map(x => x.q)
  .concat(['חלב 3%', 'במבה 80 גרם', 'קוקה קולה 1.5 ליטר', 'קוטג 5%', 'אוזניות Sony WH-1000XM5']);
const zlib = await import('zlib'); const sz = (p) => { try { const b = fs.readFileSync(D + p); return process.env.GZ ? zlib.gzipSync(b).length : b.length; } catch { return 0; } };
const per = [], files = [];
for (const q of Q) { got = new Set(); await spFind(q, null).catch(() => null); per.push([...got].reduce((s, p) => s + sz(p), 0)); files.push(got.size); }
per.sort((a, b) => a - b); const avg = per.reduce((a, b) => a + b, 0) / per.length;
console.log('searches', Q.length, 'first-time download per search: median', (per[per.length >> 1] / 1024).toFixed(0) + 'KB', 'avg', (avg / 1024).toFixed(0) + 'KB', 'p90', (per[Math.floor(per.length * 0.9)] / 1024).toFixed(0) + 'KB', 'max', (per[per.length - 1] / 1024).toFixed(0) + 'KB', 'files avg', (files.reduce((a, b) => a + b, 0) / files.length).toFixed(1));
