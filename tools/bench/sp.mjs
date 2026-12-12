// Offline benchmark for the app's supermarket search (spFind in index.html), on the real daily data files.
import fs from 'fs';
const html = fs.readFileSync(process.env.HTML, 'utf8');
const a = html.indexOf('const spNorm='), b = html.indexOf('/* price per 100 g');
const code = html.slice(a, b);
const D = process.env.SPDATA || '/tmp/spdata/';
const cache = {};
globalThis.spGet = async (p) => { if (!(p in cache)) { try { cache[p] = JSON.parse(fs.readFileSync(D + p, 'utf8')); } catch { cache[p] = {}; } } return cache[p]; };
const mod = new Function('spGet', code + '\nreturn {spFind, spTok, spNorm, spIx: typeof spIx === "function" ? spIx : null};');
const { spFind, spNorm, spIx } = mod(globalThis.spGet);
export { spFind, spNorm, spIx };
