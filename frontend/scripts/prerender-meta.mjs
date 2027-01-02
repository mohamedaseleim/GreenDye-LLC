// Writes one HTML file per public page (build/services.html,
// build/verify/certificate.html, ...) with that page's own <title>,
// description, canonical link and link-preview tags.
//
// Link-preview bots (WhatsApp, LinkedIn, Facebook, X) do not run
// JavaScript, so they only see what is in the HTML file. The page body is
// unchanged: the app still renders everything in the browser.
//
// Titles and descriptions are the site texts seo_<key>_title and
// seo_<key>_description: the English ones saved in Site texts are read from
// the API when it answers within a few seconds (SITE_TEXTS_URL, empty to
// skip), otherwise the defaults of src/seo/pages.mjs are used. A text
// changed in the dashboard reaches link previews at the next build.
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

export const withTexts = (page, texts = {}) => ({
  ...page,
  title: (page.key && texts[`seo_${page.key}_title`]) || page.title,
  description: (page.key && texts[`seo_${page.key}_description`]) || page.description,
});

const DEFAULT_TEXTS_URL = 'https://api-consulting.greendye.org/api/settings/texts/public?lang=en';

export const fetchTexts = async (url = process.env.SITE_TEXTS_URL ?? DEFAULT_TEXTS_URL, timeoutMs = 4000) => {
  if (!url || typeof fetch !== 'function') return {};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.json();
    return body?.data && typeof body.data === 'object' ? body.data : {};
  } catch (error) {
    console.log(`prerender-meta: built-in titles used (site texts not read: ${error.name === 'AbortError' ? 'timeout' : error.message})`);
    return {};
  } finally {
    clearTimeout(timer);
  }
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

const run = async () => {
  const template = fs.readFileSync(path.join(buildDir, 'index.html'), 'utf8');
  const texts = await fetchTexts();
  for (const page of PAGES) {
    const file = path.join(buildDir, `${page.path.slice(1)}.html`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, renderPage(template, withTexts(page, texts)));
  }
  console.log(`prerender-meta: wrote ${PAGES.length} pages`);
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run().catch((error) => {
    console.error(`prerender-meta: ${error.message}`);
    process.exit(1);
  });
}
