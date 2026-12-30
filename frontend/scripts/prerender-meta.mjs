// Writes one HTML file per public page (build/services.html,
// build/verify/certificate.html, ...) with that page's own <title>,
// description, canonical link and link-preview tags.
//
// Link-preview bots (WhatsApp, LinkedIn, Facebook, X) do not run
// JavaScript, so they only see what is in the HTML file. The page body is
// unchanged: the app still renders everything in the browser.
//
// nginx serves these files when its rule is
//   try_files $uri $uri.html $uri/ /index.html;
// Without $uri.html the files are simply not used and nothing breaks.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES, SITE_URL as SITE, SITE_NAME as NAME } from '../src/seo/pages.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const buildDir = path.resolve(here, '../build');

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const setMeta = (html, attr, key, value) => {
  const pattern = new RegExp(`(<meta ${attr}="${key}" content=")[^"]*(")`);
  if (!pattern.test(html)) {
    throw new Error(`index.html has no <meta ${attr}="${key}">`);
  }
  return html.replace(pattern, `$1${escapeHtml(value)}$2`);
};

export const renderPage = (template, page) => {
  const fullTitle = `${page.title} | ${NAME}`;
  const url = `${SITE}${page.path}`;
  let html = template.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(fullTitle)}</title>`);

  html = setMeta(html, 'name', 'description', page.description);
  html = setMeta(html, 'property', 'og:title', fullTitle);
  html = setMeta(html, 'property', 'og:description', page.description);
  html = setMeta(html, 'name', 'twitter:title', fullTitle);
  html = setMeta(html, 'name', 'twitter:description', page.description);

  const extra =
    `    <link rel="canonical" href="${url}" />\n` +
    `    <meta property="og:url" content="${url}" />\n`;
  return html.replace('  </head>', `${extra}  </head>`);
};

const run = () => {
  const template = fs.readFileSync(path.join(buildDir, 'index.html'), 'utf8');
  for (const page of PAGES) {
    const file = path.join(buildDir, `${page.path.slice(1)}.html`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, renderPage(template, page));
  }
  console.log(`prerender-meta: wrote ${PAGES.length} pages`);
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run();
}
