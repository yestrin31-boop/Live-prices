const { spFind } = await import('./sp.mjs?' + Date.now());
for (const q of ['עוף','לבן','שוקו','בייגלה','курица','دجاج','לחם','חומוס','tahina','humus']) { const b = await spFind(q, null); console.log(q, '→', b ? b.n + ' (' + Object.keys(b.c).length + ')  sc ' + b._sc.toFixed(2) : null); }
