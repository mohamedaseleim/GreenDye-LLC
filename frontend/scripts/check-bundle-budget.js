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
// visitors never load.
const limits = { main: 220000, chunk: 250000, total: 700000 };
const total = rows.reduce((n, x) => n + x.gzip, 0);
const report = { main, largest: rows.slice(0, 10), totalGzip: total, chunks: rows.length, limits };
console.log(JSON.stringify(report, null, 2));
if (!main || main.gzip > limits.main || rows[0].gzip > limits.chunk || total > limits.total) {
  process.exit(1);
}
