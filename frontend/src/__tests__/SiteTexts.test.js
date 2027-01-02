import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import i18n from '../i18n';
import adminService from '../services/adminService';
import AdminSiteTexts, { TEXT_INDEX } from '../pages/AdminSiteTexts';
import { applyTextOverrides } from '../services/textOverrides';
import { PAGES } from '../seo/pages.mjs';
import en from '../locales/en/translation.json';
import ar from '../locales/ar/translation.json';
import fr from '../locales/fr/translation.json';

jest.mock('../services/adminService', () => ({ getSiteTexts: jest.fn(), updateSiteText: jest.fn() }));
jest.mock('react-toastify', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

beforeEach(async () => {
  jest.clearAllMocks();
  window.localStorage.clear();
  await i18n.changeLanguage('en');
});

describe('texts of the site', () => {
  it('have the page titles of the link previews as their English defaults', () => {
    for (const page of PAGES) {
      expect(en[`seo_${page.key}_title`]).toBe(page.title);
      expect(en[`seo_${page.key}_description`]).toBe(page.description);
      expect(ar[`seo_${page.key}_title`]).toBeTruthy();
      expect(fr[`seo_${page.key}_description`]).toBeTruthy();
    }
  });

  it('are indexed by page, and the index is up to date', () => {
    const { execFileSync } = require('child_process');
    const path = require('path');
    // Throws (with the script's message) when the index is out of date.
    execFileSync(process.execPath, [path.join(__dirname, '../../scripts/build-text-index.mjs'), '--check'], { stdio: 'pipe' });
    expect(TEXT_INDEX.vc_grade).toBe('verifyCertificate');
    expect(TEXT_INDEX.heroTitle).toBe('home');
    expect(TEXT_INDEX.seo_contact_title).toBe('titles');
  });

  it('take the administrator\'s replacement, and the original back when it is removed', () => {
    applyTextOverrides('en', { nf_title: 'Nothing here' });
    expect(i18n.t('nf_title')).toBe('Nothing here');
    applyTextOverrides('en', {});
    expect(i18n.t('nf_title')).toBe('Page not found');
  });
});

describe('site texts editor', () => {
  const overrides = { heroTitle: { ar: 'عنوان جديد' } };

  beforeEach(() => {
    adminService.getSiteTexts.mockResolvedValue({ data: overrides, locked: ['inq_smsLegend'] });
  });

  it('finds a text by what it says in any language, and shows the replacement', async () => {
    render(<AdminSiteTexts />);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Search' }), { target: { value: 'عنوان جديد' } });
    const row = (await screen.findByText('heroTitle')).closest('tr');
    expect(within(row).getByText('عنوان جديد')).toBeInTheDocument();
    expect(within(row).getByText('Edited')).toBeInTheDocument();
  });

  it('saves the three languages of a text and applies the current one at once', async () => {
    adminService.updateSiteText.mockResolvedValue({ data: { en: 'Verify a credential' } });
    render(<AdminSiteTexts />);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Search' }), { target: { value: 'vc_title' } });
    const row = (await screen.findByText('vc_title')).closest('tr');
    fireEvent.click(within(row).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'English' }), { target: { value: 'Verify a credential' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(adminService.updateSiteText).toHaveBeenCalledWith('vc_title', { en: 'Verify a credential', ar: '', fr: '' }));
    await waitFor(() => expect(i18n.t('vc_title')).toBe('Verify a credential'));
    applyTextOverrides('en', {});
  });

  it('does not offer to edit a locked consent text', async () => {
    render(<AdminSiteTexts />);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Search' }), { target: { value: 'inq_smsLegend' } });
    const row = (await screen.findByText('inq_smsLegend')).closest('tr');
    expect(within(row).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(within(row).getByLabelText('Locked')).toBeInTheDocument();
  });

  it('does not list texts the site does not use', async () => {
    expect(TEXT_INDEX.analytics).toBe('unused');
    render(<AdminSiteTexts />);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Search' }), { target: { value: 'analytics' } });
    expect(await screen.findByText('No text matches.')).toBeInTheDocument();
  });
});
