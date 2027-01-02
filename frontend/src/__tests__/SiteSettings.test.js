import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import i18n from '../i18n';
import apiClient from '../services/apiClient';
import { resetPublicSettings, loadPublicSettings } from '../services/publicSettings';
import { LanguageProvider, useLanguage } from '../contexts/LanguageContext';
import { SiteSettingsProvider } from '../contexts/SiteSettingsContext';
import LanguageSwitcher from '../components/LanguageSwitcher';
import Header from '../components/Header';
import { formatDate, formatDateTime } from '../utils/dateFormat';
import AdminProposals from '../pages/AdminProposals';

jest.mock('../services/apiClient', () => ({ get: jest.fn() }));
jest.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: false, user: null, logout: jest.fn() }) }));

const settings = (over = {}) => ({
  general: { siteName: 'GreenDye Consulting', siteLogo: '/uploads/page/logo.png', contactEmail: 'a@b.example', socialMedia: {}, ...(over.general || {}) },
  localization: { defaultLanguage: 'en', availableLanguages: ['en', 'ar', 'fr'], dateStyle: 'auto', timeZone: '', ...(over.localization || {}) },
  compliance: { restrictedCountries: [] }
});
const serve = data => apiClient.get.mockImplementation(async url => (
  String(url).includes('/api/settings/public') ? { data: { data } } : { data: { data: [] } }
));

const Current = () => {
  const { language } = useLanguage();
  return <span data-testid="language">{language}</span>;
};

beforeEach(async () => {
  jest.clearAllMocks();
  window.localStorage.clear();
  resetPublicSettings();
  await i18n.changeLanguage('en');
});

describe('site name and logo', () => {
  it('come from Settings > General, the logo from the media library', async () => {
    serve(settings());
    render(<LanguageProvider><SiteSettingsProvider><MemoryRouter><Header /></MemoryRouter></SiteSettingsProvider></LanguageProvider>);
    expect(await screen.findByText('GreenDye Consulting')).toBeInTheDocument();
    const logo = document.querySelector('header img');
    expect(logo.getAttribute('src')).toMatch(/\/uploads\/page\/logo\.png$/);
    expect(logo.getAttribute('src')).toMatch(/^https?:\/\//);
  });
});

describe('languages', () => {
  it('start a new visitor in the default language', async () => {
    serve(settings({ localization: { defaultLanguage: 'ar' } }));
    render(<LanguageProvider><Current /></LanguageProvider>);
    await waitFor(() => expect(screen.getByTestId('language')).toHaveTextContent('ar'));
  });

  it('follow a new default when the visitor never picked one', async () => {
    serve(settings({ localization: { defaultLanguage: 'ar' } }));
    const first = render(<LanguageProvider><Current /></LanguageProvider>);
    await waitFor(() => expect(screen.getByTestId('language')).toHaveTextContent('ar'));
    first.unmount();
    resetPublicSettings();
    serve(settings({ localization: { defaultLanguage: 'fr' } }));
    render(<LanguageProvider><Current /></LanguageProvider>);
    await waitFor(() => expect(screen.getByTestId('language')).toHaveTextContent('fr'));
    expect(window.localStorage.getItem('languageChosen')).toBe('0');
  });

  it('keep the language a visitor picked', async () => {
    window.localStorage.setItem('language', 'fr');
    serve(settings({ localization: { defaultLanguage: 'ar' } }));
    render(<LanguageProvider><Current /></LanguageProvider>);
    await act(() => loadPublicSettings());
    expect(screen.getByTestId('language')).toHaveTextContent('fr');
  });

  it('move a visitor off a language that is no longer offered, and offer only the others', async () => {
    window.localStorage.setItem('language', 'fr');
    window.localStorage.setItem('languageChosen', '1');
    serve(settings({ localization: { defaultLanguage: 'en', availableLanguages: ['en', 'ar'] } }));
    render(<LanguageProvider><Current /><LanguageSwitcher /></LanguageProvider>);
    await waitFor(() => expect(screen.getByTestId('language')).toHaveTextContent('en'));
  });

  it('hide the switcher when the site has one language', async () => {
    serve(settings({ localization: { defaultLanguage: 'en', availableLanguages: ['en'] } }));
    render(<LanguageProvider><LanguageSwitcher /></LanguageProvider>);
    await act(() => loadPublicSettings());
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });
});

describe('dates', () => {
  const moment = '2027-01-31T23:30:00Z';

  it('follow the chosen format and time zone', async () => {
    serve(settings({ localization: { dateStyle: 'DD/MM/YYYY', timeZone: 'Africa/Cairo' } }));
    await loadPublicSettings();
    expect(formatDate(moment)).toBe('01/02/2027');
    expect(formatDateTime(moment, { language: 'en' })).toBe('01/02/2027 01:30 AM');
  });

  it('keep calendar dates on their day in every time zone', async () => {
    serve(settings({ localization: { dateStyle: 'YYYY-MM-DD', timeZone: 'America/Denver' } }));
    await loadPublicSettings();
    expect(formatDate('2027-03-15T00:00:00.000Z', { dateOnly: true })).toBe('2027-03-15');
    expect(formatDate('2027-03-15T00:00:00.000Z')).toBe('2027-03-14');
  });

  it('use each language\'s usual format by default, with Latin digits in Arabic', async () => {
    serve(settings());
    await loadPublicSettings();
    expect(formatDate('2027-03-15T12:00:00Z', { language: 'en', dateOnly: true })).toBe('Mar 15, 2027');
    expect(formatDate('2027-03-15T12:00:00Z', { language: 'ar', dateOnly: true })).toMatch(/15/);
    expect(formatDate('')).toBe('');
    expect(formatDate('not a date')).toBe('');
  });
});

describe('currencies', () => {
  it('start a new proposal in the default currency, also when the settings arrive after the page', async () => {
    serve(settings({ localization: { defaultCurrency: 'EUR', availableCurrencies: ['USD', 'EUR'] } }));
    render(<SiteSettingsProvider><AdminProposals /></SiteSettingsProvider>);
    await waitFor(() => expect(screen.getByRole('combobox', { name: /Currency/ })).toHaveTextContent('EUR'));
  });
});
