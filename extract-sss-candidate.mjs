import fs from "node:fs";
import data from "./src/data/sss.json" with { type: "json" };

const TOTAL = 1200;
const CONCURRENCY = 4;
const RETRIES = 3;

const marker = /^[ \t]*(\d{1,2})[ \t]+(?=[A-ZÀ-ÖØ-Þ'‘“’&])/;

function decode(text) {
  return text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCodePoint(parseInt(n, 16))
    )
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function extractStanzas(raw) {
  const lines = raw.split(/\r?\n/);
  const stanzas = [];
  const labels = [];
  let current = [];

  for (const line of lines) {
    const match = line.match(marker);

    if (match) {
      const previous = decode(
        current.join(' ').replace(/\s+/g, ' ').trim()
      );

      if (previous) stanzas.push(previous);

      labels.push(Number(match[1]));
      current = [line.replace(marker, '')];
    } else {
      current.push(line);
    }
  }

  const last = decode(
    current.join(' ').replace(/\s+/g, ' ').trim()
  );

  if (last) stanzas.push(last);

  return { stanzas, labels };
}

async function fetchHymn(id) {
  let lastError;

  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      const response = await fetch(
        `https://pcnnewhavenenugu.org/hymn_sss?id=${id}`
      );

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const html = await response.text();
      const start = html.indexOf('id="wrap">');
      const end = html.indexOf('</div>', start);

      if (start < 0 || end < 0) {
        throw new Error("Lyrics container not found");
      }

      const raw = html.slice(start + 10, end).trim();

      if (!raw) {
        throw new Error("Empty lyrics");
      }

      return extractStanzas(raw);
    } catch (error) {
      lastError = error;

      if (attempt < RETRIES) {
        await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
      }
    }
  }

  throw new Error(`Hymn ${id}: ${lastError.message}`);
}

async function main() {
  if (!Array.isArray(data.hymns) || data.hymns.length !== TOTAL) {
    throw new Error(
      `Expected ${TOTAL} catalogue entries; found ${data.hymns?.length}`
    );
  }

  const candidate = structuredClone(data);
  const review = [];
  const failures = [];

  const ids = Array.from(
    { length: TOTAL - 2 },
    (_, index) => index + 3
  );

  for (let i = 0; i < ids.length; i += CONCURRENCY) {
    const batch = ids.slice(i, i + CONCURRENCY);

    const results = await Promise.all(
      batch.map(async id => {
        try {
          return {
            id,
            result: await fetchHymn(id)
          };
        } catch (error) {
          return { id, error: error.message };
        }
      })
    );

    for (const item of results) {
      if (item.error) {
        failures.push({
          number: item.id,
          error: item.error
        });
        continue;
      }

      const hymn = candidate.hymns.find(
        entry => entry.number === item.id
      );

      if (!hymn) {
        failures.push({
          number: item.id,
          error: "Hymn missing from catalogue"
        });
        continue;
      }

      const { stanzas, labels } = item.result;

      hymn.verses = stanzas;

      const sequential = labels.every(
        (label, index) => label === index + 1
      );

      const hasEmptyStanza = stanzas.some(
        stanza => !stanza.trim()
      );

      review.push({
        number: item.id,
        title: hymn.title,
        stanzaCount: stanzas.length,
        sourceNumbering: labels,
        numberingSequential: sequential,
        attentionRequired:
          !sequential || hasEmptyStanza || stanzas.length === 0
      });
    }

    process.stdout.write(
      `Processed ${Math.min(i + CONCURRENCY, ids.length)} / ${ids.length} additional hymns\r`
    );
  }

  if (failures.length > 0) {
    fs.writeFileSync(
      "sss_extraction_failures.json",
      JSON.stringify(failures, null, 2)
    );

    console.log("\nExtraction incomplete.");
    console.log("Failed hymns:", failures.length);
    console.log("See sss_extraction_failures.json");
    return;
  }

  const original12 = data.hymns
    .filter(h => h.number === 1 || h.number === 2);

  const candidate12 = candidate.hymns
    .filter(h => h.number === 1 || h.number === 2);

  const preserved =
    JSON.stringify(original12) === JSON.stringify(candidate12);

  if (!preserved) {
    throw new Error("Hymns 1 and 2 were unexpectedly changed.");
  }

  const totalWithLyrics = candidate.hymns.filter(
    hymn => Array.isArray(hymn.verses) && hymn.verses.length > 0
  ).length;

  const attention = review.filter(
    item => item.attentionRequired
  );

  const summary = {
    totalCatalogueEntries: candidate.hymns.length,
    hymnsFetched: review.length,
    hymnsWithLyrics: totalWithLyrics,
    hymnsPreservedUnchanged: [1, 2],
    failedPages: failures.length,
    pagesRequiringNumberingReview: attention.length,
    totalExtractedStanzas: review.reduce(
      (sum, item) => sum + item.stanzaCount, 0
    ),
    extractionDate: new Date().toISOString()
  };

  fs.writeFileSync(
    "sss_lyrics_candidate.json",
    JSON.stringify(candidate, null, 2)
  );

  fs.writeFileSync(
    "sss_extraction_review.json",
    JSON.stringify({ summary, hymns: review }, null, 2)
  );

  console.log("\n\n========== EXTRACTION SUMMARY ==========");
  console.log(JSON.stringify(summary, null, 2));

  console.log("\n========== NUMBERING REVIEW ==========");
  if (attention.length === 0) {
    console.log("No irregular source numbering detected.");
  } else {
    for (const item of attention) {
      console.log(
        `Hymn ${item.number}: ${item.title} | Source labels: ${item.sourceNumbering.join(", ")} | Extracted: ${item.stanzaCount} stanzas`
      );
    }
  }

  console.log("\n========== OUTPUT FILES ==========");
  console.log("sss_lyrics_candidate.json");
  console.log("sss_extraction_review.json");
  console.log("\nOriginal src/data/sss.json was not modified.");
  console.log("Extraction complete.");
}

main().catch(error => {
  console.error("\nFATAL ERROR:", error.message);
  process.exitCode = 1;
});
