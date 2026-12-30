import { DEFAULT_DESCRIPTION, PAGES, pageTitle, SITE_NAME } from '../seo/pages.mjs';

describe('public page titles', () => {
  it('gives every page in the sitemap a title and description', () => {
    const fs = require('fs');
    const path = require('path');
    const sitemap = fs.readFileSync(
      path.join(__dirname, '../../public/sitemap.xml'),
      'utf8'
    );
    const paths = [...sitemap.matchAll(/<loc>https:\/\/consulting\.greendye\.org([^<]*)<\/loc>/g)]
      .map((match) => match[1] || '/')
      .filter((item) => item !== '/');

    for (const item of paths) {
      const page = PAGES.find((entry) => entry.path === item);
      expect(page).toBeDefined();
      expect(page.title.length).toBeGreaterThan(3);
      expect(page.description.length).toBeGreaterThan(50);
      expect(page.description.length).toBeLessThanOrEqual(200);
    }
  });

  it('builds tab titles from the path', () => {
    expect(pageTitle('/')).toBe(SITE_NAME);
    expect(pageTitle('/services')).toBe(`Consulting services | ${SITE_NAME}`);
    expect(pageTitle('/services/')).toBe(`Consulting services | ${SITE_NAME}`);
    expect(pageTitle('/admin/pages')).toBeNull();
  });

  it('uses the same default description as index.html', () => {
    const fs = require('fs');
    const path = require('path');
    const html = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
    expect(html).toContain(`<meta name="description" content="${DEFAULT_DESCRIPTION}" />`);
  });
});
