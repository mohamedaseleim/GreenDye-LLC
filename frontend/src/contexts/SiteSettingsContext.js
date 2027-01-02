import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { getPublicSettings, loadPublicSettings, subscribePublicSettings } from '../services/publicSettings';
import { BRAND_NAME } from '../config/brand';
import { API_URL } from '../config';

// Images of the media library are served by the API's address.
export const assetUrl = value => {
  const path = String(value || '').trim();
  if (!path) return '';
  return path.startsWith('/uploads/') ? `${API_URL}${path}` : path;
};

// The public settings for the components that show them: site name, logo,
// favicon, contact details and links (Settings > General) and currencies
// (Settings > Localization).
export const DEFAULT_SITE_SETTINGS = {
  general: {
    siteName: BRAND_NAME,
    siteDescription: '',
    siteLogo: '',
    favicon: '',
    contactEmail: '',
    contactPhone: '',
    contactAddress: '',
    socialMedia: {}
  },
  localization: {
    defaultLanguage: 'en',
    availableLanguages: ['en', 'ar', 'fr'],
    defaultCurrency: 'USD',
    availableCurrencies: ['USD', 'EUR', 'EGP', 'SAR', 'AED', 'GBP'],
    dateStyle: 'auto',
    timeZone: ''
  }
};

const merge = data => ({
  loaded: Boolean(data),
  general: { ...DEFAULT_SITE_SETTINGS.general, ...(data?.general || {}), siteName: data?.general?.siteName || BRAND_NAME },
  localization: { ...DEFAULT_SITE_SETTINGS.localization, ...(data?.localization || {}) }
});

const SiteSettingsContext = createContext(null);

// Outside the provider (tests of single components) the defaults are used.
export const useSiteSettings = () => useContext(SiteSettingsContext) || merge(getPublicSettings());

const setFavicon = href => {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector('link[rel="icon"][data-site-settings]');
  if (!href) {
    if (link) link.remove();
    return;
  }
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'icon');
    link.setAttribute('data-site-settings', '');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
};

export const SiteSettingsProvider = ({ children }) => {
  const [data, setData] = useState(getPublicSettings);

  useEffect(() => {
    const stop = subscribePublicSettings(setData);
    loadPublicSettings();
    return stop;
  }, []);

  const value = useMemo(() => merge(data), [data]);

  useEffect(() => {
    setFavicon(assetUrl(value.general.favicon));
  }, [value.general.favicon]);

  return <SiteSettingsContext.Provider value={value}>{children}</SiteSettingsContext.Provider>;
};
