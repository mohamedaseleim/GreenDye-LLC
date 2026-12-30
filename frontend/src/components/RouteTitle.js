import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { pageTitle, SITE_NAME } from '../seo/pages.mjs';

// Keeps the browser tab title in step with the page while moving around
// the site. CMS and interactive pages then set their own, localized title.
export default function RouteTitle() {
  const { pathname } = useLocation();

  useEffect(() => {
    document.title = pageTitle(pathname) || SITE_NAME;
  }, [pathname]);

  return null;
}
