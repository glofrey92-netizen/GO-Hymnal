import data from "./src/data/sss.json" with { type: "json" };

const marker = /^[ \t]*(\d{1,2})[ \t]+(?=[A-ZÀ-ÖØ-Þ'‘“’&])/;

const results = [];
let failures = 0;

for (let start = 1; start <= 1200; start += 4) {
  const batch = [];

  for (let id = start; id < Math.min(start + 4, 1201); id++) {
    batch.push((async () => {
      try {
        const response = await fetch(
          `https://pcnnewhavenenugu.org/hymn_sss?id=${id}`
        );

        if (!response.ok) {
          return { number: id, status: "HTTP_ERROR", detail: response.status };
        }

        const html = await response.text();
        const a = html.indexOf('id="wrap">');
        const b = html.indexOf("</div>", a);

        if (a < 0 || b < 0) {
          return { number: id, status: "NO_LYRICS_CONTAINER" };
        }

        const raw = html.slice(a + 10, b).trim();

        if (!raw) {
          return { number: id, status: "EMPTY" };
        }

        const lines = raw.split(/\r?\n/);
        const markers = lines.filter(line => marker.test(line)).length;

        return {
          number: id,
          status: "OK",
          markers,
          hasLyrics: true
        };
      } catch (error) {
        return { number: id, status: "FETCH_ERROR", detail: error.message };
      }
    })());
  }

  results.push(...await Promise.all(batch));
  process.stdout.write(`Checked ${Math.min(start + 3, 1200)} / 1200\r`);
}

const ok = results.filter(x => x.status === "OK");
const empty = results.filter(x => x.status === "EMPTY");
const missing = results.filter(x => x.status === "NO_LYRICS_CONTAINER");
const errors = results.filter(x => x.status === "HTTP_ERROR" || x.status === "FETCH_ERROR");

console.log("\n\n========== SS&S EXTRACTION AUDIT ==========");
console.log("Catalogue entries:", data.hymns.length);
console.log("Pages checked:", results.length);
console.log("Pages with lyrics:", ok.length);
console.log("Empty pages:", empty.length);
console.log("Missing lyrics containers:", missing.length);
console.log("Fetch/HTTP errors:", errors.length);
console.log("Pages with no numbered stanza markers:", ok.filter(x => x.markers === 0).length);
console.log("Pages with one or more numbered markers:", ok.filter(x => x.markers > 0).length);

console.log("\n========== PAGES REQUIRING ATTENTION ==========");
for (const item of [...empty, ...missing, ...errors]) {
  console.log(JSON.stringify(item));
}

console.log("\n========== FIRST 30 PAGES WITHOUT NUMBERED MARKERS ==========");
for (const item of ok.filter(x => x.markers === 0).slice(0, 30)) {
  console.log("Hymn", item.number);
}

console.log("\n========== AUDIT COMPLETE ==========");
