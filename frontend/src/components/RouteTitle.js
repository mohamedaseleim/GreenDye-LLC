import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { DEFAULT_DESCRIPTION, SITE_NAME, SITE_URL, pageMeta } from '../seo/pages.mjs';
import { useSiteSettings } from '../contexts/SiteSettingsContext';

const setMeta = (attr, key, value) => {
  const element = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (element) element.setAttribute('content', value);
};

const setHeadLink = (selector, create, value) => {
  let element = document.head.querySelector(selector);
  if (value == null) {
    if (element) element.remove();
    return;
  }
  if (!element) {
    element = create();
    document.head.appendChild(element);
  }
  element.setAttribute(element.tagName === 'LINK' ? 'href' : 'content', value);
};

// Keeps the tab title, description, canonical link and link-preview tags in
// step with the page while moving around the site, so they match what the
// per-page HTML files give on a direct visit. CMS and interactive pages then
// set their own, localized title.
export default function RouteTitle() {
  const { pathname } = useLocation();
  const { general } = useSiteSettings();
  // The name and description of Settings > General replace the built-in
  // ones in the tab title and the default description.
  const siteName = general.siteName || SITE_NAME;
  const siteDescription = general.siteDescription || DEFAULT_DESCRIPTION;

  useEffect(() => {
    const meta = pageMeta(pathname);
    const title = meta
      ? (meta.fullTitle === SITE_NAME ? siteName : meta.fullTitle.replace(` | ${SITE_NAME}`, ` | ${siteName}`))
      : siteName;
    const description = meta && meta.path !== '/' ? meta.description : siteDescription;
    const url = meta ? `${SITE_URL}${meta.path === '/' ? '/' : meta.path}` : null;

    document.title = title;
    setMeta('name', 'description', description);
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', description);
    setMeta('name', 'twitter:title', title);
    setMeta('name', 'twitter:description', description);
    setHeadLink('link[rel="canonical"]', () => {
      const link = document.createElement('link');
      link.setAttribute('rel', 'canonical');
      return link;
    }, url);
    setHeadLink('meta[property="og:url"]', () => {
      const tag = document.createElement('meta');
      tag.setAttribute('property', 'og:url');
      return tag;
    }, url);
  }, [pathname, siteName, siteDescription]);

  return null;
}
