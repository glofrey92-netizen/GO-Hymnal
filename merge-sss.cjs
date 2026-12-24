const fs = require('fs');

const path = 'src/data/sss.json';
const old = JSON.parse(fs.readFileSync(path, 'utf8'));
const fresh = JSON.parse(fs.readFileSync('sss_catalogue.json', 'utf8'));

const existing = new Map(old.hymns.map(h => [h.number, h]));

for (const hymn of fresh.hymns) {
  if (!existing.has(hymn.number)) {
    existing.set(hymn.number, hymn);
  }
}

old.hymns = Array.from(existing.values())
  .sort((a, b) => a.number - b.number);

old.hymns[1199].title = old.hymns[1199].title.replace(' !', '!');

const numbers = old.hymns.map(h => h.number);
const complete = numbers.length === 1200 &&
  numbers.every((n, i) => n === i + 1);

if (!complete) {
  console.log('ERROR: Catalogue numbering is incomplete.');
  process.exit(1);
}

fs.writeFileSync(path, JSON.stringify(old, null, 2) + '\n');

console.log('Total hymns:', old.hymns.length);
console.log('Hymn 1 lyrics:', !!(old.hymns[0].verses || old.hymns[0].stanzas));
console.log('Hymn 2 lyrics:', !!(old.hymns[1].verses || old.hymns[1].stanzas));
console.log('First:', old.hymns[0].title);
console.log('Last:', old.hymns[1199].title);
console.log('Numbering complete:', complete);
