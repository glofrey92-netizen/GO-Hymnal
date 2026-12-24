const decode = s => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&')
  .replace(/&quot;/g, '"')
  .replace(/&nbsp;/g, ' ')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>');

async function extract(number) {
  const response = await fetch(
    `https://pcnnewhavenenugu.org/hymn_sss?id=${number}`
  );

  if (!response.ok) throw new Error(`Hymn ${number}: HTTP ${response.status}`);

  const html = await response.text();
  const start = html.indexOf('id="wrap"');
  const end = html.indexOf('</div>', start);

  if (start < 0 || end < 0) throw new Error(`Hymn ${number}: lyrics not found`);

  let text = html.slice(start + 'id="wrap">'.length, end);
  text = decode(text.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();

  const stanzas = text.split(/\s+(?=[2-9]\d?\s+[A-Z])/);

  console.log(`\n========== HYMN ${number} ==========`);
  stanzas.forEach((stanza, i) => {
    console.log(`\nSTANZA ${i + 1}: ${stanza}`);
  });
}

(async () => {
  for (const n of [9, 10, 11, 20, 100]) {
    await extract(n);
  }
})().catch(console.error);
