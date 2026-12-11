const { spFind } = await import('./sp.mjs?' + Date.now());
const Q = ['айфон 16','ايفون 16','16','1.5','iphone 16 128','גלקסי S24 256','PS5','אוזניות 5'];
for (const q of Q) { const b = await spFind(q, null).catch(() => null); console.log(q.padEnd(16), '→', b ? b.n : 'לא נמצא (נכון)'); }
