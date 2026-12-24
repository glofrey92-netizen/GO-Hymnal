function decode(text) {
  return text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

const ids = [909, 944, 16, 66, 827, 868, 1198, 1200];

// Recognise numbered stanza beginnings, including HTML-encoded apostrophes.
const marker = /^[ \t]*(\d{1,2})[ \t]+(?=[A-ZÀ-ÖØ-Þ'‘“’&])/;

for (const id of ids) {
  try {
    const response = await fetch(
      `https://pcnnewhavenenugu.org/hymn_sss?id=${id}`
    );

    if (!response.ok) {
      console.log(`Hymn ${id}: HTTP error ${response.status}`);
      continue;
    }

    const html = await response.text();
    const start = html.indexOf('id="wrap">');
    const end = html.indexOf('</div>', start);

    if (start < 0 || end < 0) {
      console.log(`Hymn ${id}: Could not locate lyrics`);
      continue;
    }

    const raw = html.slice(start + 10, end);
    const lines = raw.split(/\r?\n/);
    const stanzas = [];
    let current = [];

    for (const line of lines) {
      const match = line.match(marker);

      if (match) {
        const previous = current.join(' ').replace(/\s+/g, ' ').trim();

        if (previous) stanzas.push(decode(previous));

        current = [line.replace(marker, '')];
      } else {
        current.push(line);
      }
    }

    const last = current.join(' ').replace(/\s+/g, ' ').trim();
    if (last) stanzas.push(decode(last));

    console.log(`\n========== HYMN ${id}: ${stanzas.length} STANZAS ==========`);

    stanzas.forEach((stanza, index) => {
      console.log(`\n${index + 1}. ${stanza}`);
    });
  } catch (error) {
    console.log(`Hymn ${id}: ${error.message}`);
  }
}
