// Fails the build when the JavaScript bundles grow past the budget.
// Vite writes every chunk to build/assets; the entry chunk is the one that
// build/index.html loads, so it is read from there instead of guessed.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const buildDir = path.resolve(__dirname, '../build');
const dir = path.join(buildDir, 'assets');
if (!fs.existsSync(dir)) throw new Error('Build output not found');

const html = fs.readFileSync(path.join(buildDir, 'index.html'), 'utf8');
const entryMatch = html.match(/<script[^>]+type="module"[^>]+src="\/assets\/([^"]+\.js)"/);
if (!entryMatch) throw new Error('Entry script not found in build/index.html');
const entryFile = entryMatch[1];

const rows = fs
  .readdirSync(dir)
  .filter((x) => x.endsWith('.js'))
  .map((file) => {
    const data = fs.readFileSync(path.join(dir, file));
    return { file, raw: data.length, gzip: zlib.gzipSync(data, { level: 9 }).length };
  })
  .sort((a, b) => b.gzip - a.gzip);

const main = rows.find((x) => x.file === entryFile);
// total counts every lazy chunk, including admin-only editors that public
// visitors never load. It was raised from 700 kB to 720 kB for the Settings
// tabs (email templates, notifications, localization, partner API) and
// their texts in three languages, all loaded only by administrators or by
// visitors who choose Arabic or French; main, what every visitor loads,
// keeps its limit.
const limits = { main: 220000, chunk: 250000, total: 720000 };
const total = rows.reduce((n, x) => n + x.gzip, 0);
const report = { main, largest: rows.slice(0, 10), totalGzip: total, chunks: rows.length, limits };
console.log(JSON.stringify(report, null, 2));
if (!main || main.gzip > limits.main || rows[0].gzip > limits.chunk || total > limits.total) {
  process.exit(1);
}
