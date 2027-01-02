import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
// Changes when texts are added (a language that arrives, or the
// administrator's replacements), so the title is written again.
const useTextsVersion = i18n => {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion(value => value + 1);
    i18n.store?.on?.('added', bump);
    return () => i18n.store?.off?.('added', bump);
  }, [i18n]);
  return version;
};

export default function RouteTitle() {
  const { pathname } = useLocation();
  const { t, i18n } = useTranslation();
  const textsVersion = useTextsVersion(i18n);
  const { general } = useSiteSettings();
  // The name and description of Settings > General replace the built-in
  // ones in the tab title and the default description.
  const siteName = general.siteName || SITE_NAME;
  const siteDescription = general.siteDescription || DEFAULT_DESCRIPTION;

  useEffect(() => {
    const meta = pageMeta(pathname);
    // Page titles and descriptions are site texts (seo_<key>_title and
    // _description) in the visitor's language; the home page uses the name
    // and description of Settings > General.
    const pageTitle = meta?.key ? t(`seo_${meta.key}_title`, { defaultValue: meta.title }) : null;
    const title = pageTitle ? `${pageTitle} | ${siteName}` : siteName;
    const description = meta?.key ? t(`seo_${meta.key}_description`, { defaultValue: meta.description }) : siteDescription;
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
  }, [pathname, siteName, siteDescription, t, i18n.language, textsVersion]);

  return null;
}
