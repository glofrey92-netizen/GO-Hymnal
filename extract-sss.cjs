const fs = require('fs');

const TOTAL = 1200;
const results = new Array(TOTAL);
const errors = [];
let next = 1;

function decode(s) {
  const named = {
    amp: '&', quot: '"', apos: "'", '#039': "'",
    nbsp: ' ', lt: '<', gt: '>', rsquo: '’',
    lsquo: '‘', rdquo: '”', ldquo: '“',
    ndash: '–', mdash: '—', hellip: '…'
  };

  return s
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] === '#') {
        const n = e[1].toLowerCase() === 'x'
          ? parseInt(e.slice(2), 16)
          : parseInt(e.slice(1), 10);
        return Number.isFinite(n) ? String.fromCodePoint(n) : m;
      }
      return named[e] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

async function getHymn(id) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(
        `https://pcnnewhavenenugu.org/hymn_sss?id=${id}`
      );

      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const html = await response.text();
      const match = html.match(
        /<b[^>]*color:#ab3335[^>]*>([\s\S]*?)<\/b>/i
      );

      if (!match) throw new Error('Title not found');

      const title = decode(match[1]);
      if (!title) throw new Error('Empty title');

      return { number: id, title };
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise(r => setTimeout(r, 1000 * attempt));
    }
  }
}

async function worker() {
  while (true) {
    const id = next++;
    if (id > TOTAL) return;

    try {
      results[id - 1] = await getHymn(id);
    } catch (e) {
      errors.push(`${id}: ${e.message}`);
    }

    if (id % 100 === 0 || id === TOTAL) {
      console.log(`Checked through hymn ${id}/${TOTAL}`);
    }
  }
}

(async () => {
  console.log('Starting SS&S extraction...');
  await Promise.all(Array.from({ length: 6 }, () => worker()));

  const missing = results
    .map((h, i) => h ? null : i + 1)
    .filter(Boolean);

  const titles = results.filter(Boolean).map(h => h.title);
  const duplicates = titles.filter((t, i) => titles.indexOf(t) !== i);

  console.log('\nEXTRACTION REPORT');
  console.log('Successfully extracted:', titles.length);
  console.log('Missing numbers:', missing.length);
  console.log('Duplicate titles:', duplicates.length);

  if (errors.length) console.log('Errors:', errors.join('\n'));
  if (missing.length) console.log('Missing:', missing.join(', '));

  if (missing.length || errors.length || results.length !== TOTAL) {
    console.log('\nVerification failed. No catalogue file saved.');
    process.exitCode = 1;
    return;
  }

  const catalogue = {
    collection: 'Sacred Songs and Solos',
    abbreviation: 'SS&S',
    hymns: results
  };

  fs.writeFileSync(
    'sss_catalogue.json',
    JSON.stringify(catalogue, null, 2) + '\n'
  );

  console.log('\nFirst hymn:', results[0].number, results[0].title);
  console.log('Hymn 3:', results[2].number, results[2].title);
  console.log('Last hymn:', results[1199].number, results[1199].title);
  console.log('Saved: sss_catalogue.json');
})();
