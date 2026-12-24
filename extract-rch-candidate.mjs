import fs from 'node:fs/promises';

const sourceFile = 'src/data/rch.json';
const candidateFile = 'rch_lyrics_candidate_v1.json';
const reportFile = 'rch_extraction_report_v1.json';

const catalogue = JSON.parse(await fs.readFile(sourceFile, 'utf8'));

function decodeEntities(text) {
  const named = {
    amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' '
  };

  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (match, entity) => {
      if (entity[0] === '#') {
        const hex = entity[1]?.toLowerCase() === 'x';
        const number = parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
        try {
          return String.fromCodePoint(number);
        } catch {
          return match;
        }
      }
      return named[entity] ?? match;
    }
  );
}

function extractStanzas(raw) {
  const text = decodeEntities(raw)
    .replace(/\r\n?/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p\s*>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/\u00a0/g, ' ');

  const lines = text.split('\n').map(line => line.trim());

  const numberedLines = lines.filter(line =>
    /^\d{1,2}[.)]?\s+\S/.test(line)
  );

  if (numberedLines.length >= 2) {
    const stanzas = [];
    let current = [];

    for (const line of lines) {
      const match = line.match(/^(\d{1,2})[.)]?\s+(.+)$/);

      if (match) {
        if (current.length) {
          stanzas.push(current.join('\n').trim());
        }
        current = [match[2]];
      } else if (line) {
        current.push(line);
      } else if (current.length) {
        current.push('');
      }
    }

    if (current.length) {
      stanzas.push(current.join('\n').trim());
    }

    return stanzas.filter(Boolean);
  }

  return text
    .split(/\n\s*\n+/)
    .map(block => block.trim())
    .filter(Boolean)
    .map(block => block.replace(/^\s*\d{1,2}[.)]?\s+/, ''));
}

const candidate = {
  ...catalogue,
  hymns: catalogue.hymns.map(hymn => ({ ...hymn }))
};

const report = {
  source: 'https://pcnnewhavenenugu.org/hymn?id=N',
  totalCatalogueEntries: catalogue.hymns.length,
  fetched: 0,
  failed: [],
  missingLyrics: [],
  emptyStanzas: [],
  shortHymns: [],
  longHymns: [],
  stanzaCounts: {},
  totalStanzas: 0,
  totalCharacters: 0,
  pages: []
};

console.log('\n========== RCH FULL EXTRACTION ==========');

for (let index = 0; index < candidate.hymns.length; index++) {
  const hymn = candidate.hymns[index];
  const id = hymn.number;

  try {
    const response = await fetch(`https://pcnnewhavenenugu.org/hymn?id=${id}`);
    const html = await response.text();

    const start = html.indexOf('id="wrap">');
    const end = start >= 0 ? html.indexOf('</div>', start) : -1;

    if (!response.ok || start < 0 || end < 0) {
      report.failed.push({
        number: id,
        title: hymn.title,
        status: response.status,
        reason: start < 0 || end < 0
          ? 'Lyrics container not found'
          : 'HTTP request failed'
      });
      continue;
    }

    const raw = html.slice(start + 10, end).trim();
    const verses = extractStanzas(raw);

    report.fetched++;

    if (!verses.length) {
      report.missingLyrics.push({ number: id, title: hymn.title });
    }

    verses.forEach((verse, verseIndex) => {
      if (!verse.trim()) {
        report.emptyStanzas.push({
          number: id,
          stanza: verseIndex + 1
        });
      }
    });

    const characterCount = verses.join('\n').length;

    if (characterCount < 100) {
      report.shortHymns.push({
        number: id,
        title: hymn.title,
        characters: characterCount
      });
    }

    if (characterCount > 3000) {
      report.longHymns.push({
        number: id,
        title: hymn.title,
        characters: characterCount
      });
    }

    hymn.verses = verses;

    report.stanzaCounts[id] = verses.length;
    report.totalStanzas += verses.length;
    report.totalCharacters += characterCount;

    report.pages.push({
      number: id,
      title: hymn.title,
      stanzaCount: verses.length,
      characterCount,
      lineBreaks: verses.reduce(
        (total, verse) => total + (verse.match(/\n/g) || []).length,
        0
      )
    });

    if (id % 50 === 0 || index === candidate.hymns.length - 1) {
      console.log(
        `Processed ${index + 1}/${candidate.hymns.length} catalogue entries`
      );
    }

    await new Promise(resolve => setTimeout(resolve, 150));
  } catch (error) {
    report.failed.push({
      number: id,
      title: hymn.title,
      reason: error.message
    });
  }
}

await fs.writeFile(candidateFile, JSON.stringify(candidate, null, 2) + '\n');
await fs.writeFile(reportFile, JSON.stringify(report, null, 2) + '\n');

console.log('\n========== EXTRACTION SUMMARY ==========');
console.log('Catalogue entries:', report.totalCatalogueEntries);
console.log('Pages fetched:', report.fetched);
console.log('Failed pages:', report.failed.length);
console.log('Missing lyrics:', report.missingLyrics.length);
console.log('Empty stanzas:', report.emptyStanzas.length);
console.log('Total stanzas:', report.totalStanzas);
console.log('Total lyric characters:', report.totalCharacters);
console.log('Short hymns flagged:', report.shortHymns.length);
console.log('Long hymns flagged:', report.longHymns.length);
console.log('\nCandidate:', candidateFile);
console.log('Report:', reportFile);

console.log('\n========== REVIEW FLAGS ==========');
console.log('Failed:', JSON.stringify(report.failed, null, 2));
console.log('Missing lyrics:', JSON.stringify(report.missingLyrics, null, 2));
console.log('Short hymns:', JSON.stringify(report.shortHymns, null, 2));
console.log('\nMain catalogue was not modified.');
