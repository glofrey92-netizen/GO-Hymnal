const d = require('./src/data/sss.json');
const nums = d.hymns.map(h => h.number);

const checks = {
  'Total hymns': d.hymns.length === 1200,
  'Unique numbers': new Set(nums).size === 1200,
  'No missing titles': d.hymns.every(h => h.title && h.title.trim()),
  'Numbering valid': nums.every((n, i) => n === i + 1),
  'Hymn 1 has lyrics': Boolean(d.hymns[0].verses || d.hymns[0].stanzas),
  'Hymn 2 has lyrics': Boolean(d.hymns[1].verses || d.hymns[1].stanzas)
};

for (const [name, passed] of Object.entries(checks)) {
  console.log(name + ': ' + (passed ? 'PASSED' : 'FAILED'));
}

console.log(
  '\nDATA INTEGRITY: ' +
  (Object.values(checks).every(Boolean) ? 'PASSED' : 'FAILED')
);
