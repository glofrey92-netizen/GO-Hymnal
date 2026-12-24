const h = require('./sss_catalogue.json');
const m = new Map();

for (const x of h.hymns) {
  const k = x.title.toLowerCase();
  if (!m.has(k)) m.set(k, []);
  m.get(k).push(x.number);
}

for (const [t, n] of m) {
  if (n.length > 1) console.log(n.join(', '), '—', t);
}

console.log('\nLast title:', JSON.stringify(h.hymns[1199].title));
