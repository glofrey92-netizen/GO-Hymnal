const d = require('./src/data/sss.json');
const b = require('./src/data/sss.json.backup');

const same = (a, c) => JSON.stringify(a) === JSON.stringify(c);
const nums = d.hymns.map(h => h.number);

const checks = {
  'Total hymns': d.hymns.length === 1200,
  'Unique numbers': new Set(nums).size === 1200,
  'No missing titles': d.hymns.every(h => h.title && h.title.trim()),
  'Hymn 1 unchanged': same(d.hymns[0], b.hymns.find(h => h.number === 1)),
  'Hymn 2 unchanged': same(d.hymns[1], b.hymns.find(h => h.number === 2)),
  'Numbering valid': nums.every((n, i) => n === i + 1)
};

for (const [name, passed] of Object.entries(checks)) {
  console.log(name + ':', passed ? 'PASSED' : 'FAILED');
}

console.log('\nDATA INTEGRITY:',
  Object.values(checks).every(Boolean) ? 'PASSED' : 'FAILED'
);
