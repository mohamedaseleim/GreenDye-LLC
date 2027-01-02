import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import i18n from '../i18n';
import adminService from '../services/adminService';
import AdminSettings, { TABS } from '../pages/AdminSettings';
import { previewEmail } from '../components/settings/EmailTemplatesTab';

jest.mock('../services/adminService', () => ({
  getSettings: jest.fn(),
  updateGeneralSettings: jest.fn(),
  updateEmailTemplates: jest.fn(),
  testEmailTemplate: jest.fn(),
  updateAlertSettings: jest.fn(),
  updateLocalizationSettings: jest.fn(),
  getApiKeys: jest.fn(),
  createApiKey: jest.fn(),
  updateApiKey: jest.fn(),
  deleteApiKey: jest.fn(),
  regenerateApiKey: jest.fn(),
  getApiKeyUsage: jest.fn()
}));
jest.mock('../services/publicSettings', () => ({
  loadPublicSettings: jest.fn(),
  resetPublicSettings: jest.fn(),
  getPublicSettings: () => null,
  subscribePublicSettings: () => () => {}
}));
jest.mock('../components/ComplianceReviewBanner', () => () => null);
jest.mock('../components/ComplianceRecords', () => () => null);
jest.mock('../components/ScreeningRuns', () => () => null);
jest.mock('react-toastify', () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));

const CATALOG = [
  {
    key: 'passwordReset', group: 'account', security: true, button: true, placeholders: ['name', 'siteName', 'minutes'],
    defaults: {
      en: { subject: 'Reset your {{siteName}} password', body: 'Hello {{name}},\n\n{{button}}\n\nExpires in {{minutes}} minutes.', button: 'Reset password' },
      ar: { subject: 'إعادة تعيين كلمة المرور في {{siteName}}', body: 'مرحبًا {{name}}،', button: 'إعادة تعيين' },
      fr: { subject: 'Réinitialisez votre mot de passe {{siteName}}', body: 'Bonjour {{name}},', button: 'Réinitialiser' }
    }
  },
  {
    key: 'adminContactMessage', group: 'admin', security: false, button: true, placeholders: ['name', 'email', 'subject', 'siteName'],
    defaults: {
      en: { subject: 'New contact message: {{subject}}', body: 'From {{name}}', button: 'Open' },
      ar: { subject: 'رسالة جديدة: {{subject}}', body: 'من {{name}}', button: 'فتح' },
      fr: { subject: 'Nouveau message : {{subject}}', body: 'De {{name}}', button: 'Ouvrir' }
    }
  }
];

const SETTINGS = {
  general: { siteName: 'GreenDye', siteDescription: '', siteLogo: '', favicon: '', contactEmail: 'admin@greendye.org', contactPhone: '+15059908818', contactAddress: 'Albuquerque', socialMedia: { linkedin: '' } },
  emails: {},
  emailCatalog: CATALOG,
  alerts: { adminEmail: '', language: '', userNotificationEmails: true, events: { consultationRequest: true, contactMessage: true, publicInquiry: true, networkApplication: true } },
  localization: { defaultLanguage: 'en', availableLanguages: ['en', 'ar', 'fr'], defaultCurrency: 'USD', availableCurrencies: ['USD', 'EUR'], dateStyle: 'auto', timeZone: '' },
  currencies: ['USD', 'EUR', 'EGP', 'SAR', 'AED', 'GBP'],
  compliance: { restrictedCountries: ['IR'] }
};

const openTab = async name => {
  render(<AdminSettings />);
  fireEvent.click(await screen.findByRole('tab', { name }));
};

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage('en');
  adminService.getSettings.mockResolvedValue({ data: JSON.parse(JSON.stringify(SETTINGS)) });
  adminService.getApiKeys.mockResolvedValue({ data: [] });
});

describe('settings page', () => {
  it('has all six tabs, each with its own name for a link', async () => {
    render(<AdminSettings />);
    const tabs = (await screen.findAllByRole('tab')).map(tab => tab.textContent);
    expect(tabs).toEqual(['General', 'Email templates', 'Notifications', 'Language and region', 'Partner API', 'Compliance']);
    expect(TABS).toEqual(['general', 'emails', 'notifications', 'localization', 'partner-api', 'compliance']);
  });

  it('is in Arabic for an Arabic administrator', async () => {
    await i18n.changeLanguage('ar');
    render(<AdminSettings />);
    expect(await screen.findByRole('tab', { name: 'قوالب البريد' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'إعدادات النظام' })).toBeInTheDocument();
  });
});

describe('general', () => {
  it('saves the contact details that the site shows', async () => {
    adminService.updateGeneralSettings.mockResolvedValue({ data: { ...SETTINGS.general, contactPhone: '+15055550100' } });
    render(<AdminSettings />);
    const phone = await screen.findByRole('textbox', { name: 'Phone' });
    expect(phone).toHaveValue('+15059908818');
    fireEvent.change(phone, { target: { value: '+15055550100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(adminService.updateGeneralSettings).toHaveBeenCalledWith(expect.objectContaining({ contactPhone: '+15055550100', contactAddress: 'Albuquerque' })));
  });

  it('shows the reason when saving is refused', async () => {
    adminService.updateGeneralSettings.mockRejectedValue({ response: { data: { message: 'Invalid contact phone number' } } });
    render(<AdminSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Invalid contact phone number')).toBeInTheDocument();
  });
});

describe('email templates', () => {
  it('previews with sample values, the button where {{button}} is', () => {
    const { subject, text } = previewEmail(CATALOG[0].defaults.en, 'GreenDye');
    expect(subject).toBe('Reset your GreenDye password');
    expect(text).toBe('Hello Sample Name,\n\n[ Reset password ]\n\nExpires in 10 minutes.');
  });

  it('saves an edited subject for one language and sends a test of the draft', async () => {
    adminService.updateEmailTemplates.mockResolvedValue({ data: { passwordReset: { ar: { subject: 'كلمة المرور' } } } });
    adminService.testEmailTemplate.mockResolvedValue({ message: 'Test email sent to admin@greendye.org' });
    await openTab('Email templates');
    expect(screen.getByText(/always sent and cannot be turned off/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Arabic' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Subject' }), { target: { value: 'كلمة المرور' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send test email' }));
    await waitFor(() => expect(adminService.testEmailTemplate).toHaveBeenCalledWith({ template: 'passwordReset', language: 'ar', draft: { subject: 'كلمة المرور' } }));
    fireEvent.click(screen.getByRole('button', { name: 'Save all templates' }));
    await waitFor(() => expect(adminService.updateEmailTemplates).toHaveBeenCalledWith({ templates: { passwordReset: { ar: { subject: 'كلمة المرور' } } } }));
  });
});

describe('notifications', () => {
  it('saves the alerts address and turns one alert off; the screening alert stays on', async () => {
    adminService.updateAlertSettings.mockResolvedValue({ data: SETTINGS.alerts });
    await openTab('Notifications');
    fireEvent.change(screen.getByRole('textbox', { name: 'Alerts address' }), { target: { value: 'alerts@greendye.org' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'A new inquiry from the inquiry page' }));
    expect(screen.getByRole('checkbox', { name: /possible sanctions match/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(adminService.updateAlertSettings).toHaveBeenCalledWith(expect.objectContaining({
      adminEmail: 'alerts@greendye.org',
      events: { consultationRequest: true, contactMessage: true, publicInquiry: false, networkApplication: true }
    })));
  });
});

describe('language and region', () => {
  it('offers only the chosen currencies as the default, and saves', async () => {
    adminService.updateLocalizationSettings.mockResolvedValue({ data: { ...SETTINGS.localization, availableCurrencies: ['USD', 'EUR', 'EGP'] } });
    await openTab('Language and region');
    fireEvent.click(screen.getByRole('checkbox', { name: 'EGP' }));
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Default currency' }));
    const options = within(await screen.findByRole('listbox')).getAllByRole('option').map(option => option.textContent);
    expect(options).toEqual(['USD', 'EUR', 'EGP']);
    fireEvent.click(screen.getByRole('option', { name: 'EGP' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(adminService.updateLocalizationSettings).toHaveBeenCalledWith(expect.objectContaining({ defaultCurrency: 'EGP', availableCurrencies: ['USD', 'EUR', 'EGP'] })));
  });
});

describe('compliance', () => {
  it('keeps the saved list when the administrator comes back to the tab', async () => {
    adminService.updateComplianceSettings = jest.fn().mockResolvedValue({ data: { restrictedCountries: [], reviewedAt: '2027-01-02T10:00:00Z' } });
    await openTab('Compliance');
    expect(screen.getByText(/1 countries excluded/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save Compliance Settings' }));
    await waitFor(() => expect(adminService.updateComplianceSettings).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText(/0 countries excluded/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('tab', { name: 'General' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Compliance' }));
    expect(screen.getByText(/0 countries excluded/)).toBeInTheDocument();
  });
});

describe('partner API', () => {
  it('shows a new key once, with a copy button', async () => {
    adminService.createApiKey.mockResolvedValue({ data: { _id: 'k1', name: 'Ministry', key: 'gdk_secret_value_shown_once_1234567890abcdef', permissions: ['certificates:verify'] } });
    await openTab('Partner API');
    expect(await screen.findByText('No keys yet.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Create a key' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Name' }), { target: { value: 'Ministry' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create a key' }));
    await waitFor(() => expect(adminService.createApiKey).toHaveBeenCalledWith({ name: 'Ministry', description: '', permissions: ['certificates:verify'], expiresAt: null }));
    expect(await screen.findByDisplayValue('gdk_secret_value_shown_once_1234567890abcdef')).toBeInTheDocument();
    expect(screen.getByText(/only time the key is shown/)).toBeInTheDocument();
  });

  it('asks in the page (not a browser prompt) before deleting a key', async () => {
    adminService.getApiKeys.mockResolvedValue({ data: [{ _id: 'k1', name: 'Ministry', keyPrefix: 'gdk_abcdefgh', permissions: ['experts:verify'], isActive: true, useCount: 3 }] });
    adminService.deleteApiKey.mockResolvedValue({ success: true });
    await openTab('Partner API');
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Ministry stop working at once/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(adminService.deleteApiKey).toHaveBeenCalledWith('k1'));
  });
});
