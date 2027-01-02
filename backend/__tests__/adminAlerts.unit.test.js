jest.mock('../services/siteSettings', () => ({ loadSiteSettings: jest.fn() }));
jest.mock('../services/emailService', () => ({
  sendEmail: jest.fn(async () => ({ success: true })),
  createEmailTemplate: (content, options) => `<html lang="${options.language}"><title>${options.title}</title>${content}</html>`
}));
jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const { loadSiteSettings } = require('../services/siteSettings');
const { sendEmail } = require('../services/emailService');
const { sendAdminAlert } = require('../services/adminAlerts');
const { buildTemplateEmail } = require('../services/templateEmail');

const site = (alerts = {}, extra = {}) => ({
  connected: true,
  siteName: 'GreenDye',
  contactEmail: 'contact@greendye.example',
  defaultLanguage: 'en',
  emails: {},
  alerts: { adminEmail: '', language: '', userNotificationEmails: true, events: { consultationRequest: true, contactMessage: true, publicInquiry: true, networkApplication: true }, ...alerts },
  ...extra
});

beforeEach(() => {
  process.env.FRONTEND_URL = 'https://consulting.example';
});

describe('admin alerts', () => {
  it('emails the alerts address, with a link to the right dashboard page', async () => {
    loadSiteSettings.mockResolvedValue(site({ adminEmail: 'alerts@greendye.example' }));
    await expect(sendAdminAlert('contactMessage', { name: 'Amina', email: 'a@x.example', subject: 'Prices' })).resolves.toEqual({ sent: true });
    const mail = sendEmail.mock.calls[0][0];
    expect(mail.to).toBe('alerts@greendye.example');
    expect(mail.subject).toBe('New contact message: Prices');
    expect(mail.html).toContain('href="https://consulting.example/admin/contact-messages"');
  });

  it('falls back to the contact email and the default language', async () => {
    loadSiteSettings.mockResolvedValue(site({}, { defaultLanguage: 'ar' }));
    await sendAdminAlert('publicInquiry', { name: 'Omar', phone: '+201000000000' });
    const mail = sendEmail.mock.calls[0][0];
    expect(mail.to).toBe('contact@greendye.example');
    expect(mail.subject).toBe('استفسار جديد من Omar');
    expect(mail.html).toContain('lang="ar"');
  });

  it('uses the language chosen for the alerts', async () => {
    loadSiteSettings.mockResolvedValue(site({ language: 'fr' }, { defaultLanguage: 'ar' }));
    await sendAdminAlert('networkApplication', { name: 'Lina', email: 'l@x.example', applicationNumber: 'NA-2027-1' });
    expect(sendEmail.mock.calls[0][0].subject).toBe('Nouvelle candidature au réseau NA-2027-1');
  });

  it('sends nothing for an alert that is off, without a recipient, or without the database', async () => {
    loadSiteSettings.mockResolvedValue(site({ events: { consultationRequest: false } }));
    await expect(sendAdminAlert('consultationRequest', {})).resolves.toEqual({ sent: false, reason: 'off' });
    loadSiteSettings.mockResolvedValue(site({}, { contactEmail: '' }));
    await expect(sendAdminAlert('contactMessage', {})).resolves.toEqual({ sent: false, reason: 'no_recipient' });
    loadSiteSettings.mockResolvedValue({ connected: false });
    await expect(sendAdminAlert('contactMessage', {})).resolves.toEqual({ sent: false, reason: 'no_settings' });
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

describe('template emails', () => {
  it('escape a subject in the HTML title and keep it plain in the Subject', () => {
    const overrides = { adminContactMessage: { en: { subject: '</title><p>x</p> {{subject}}' } } };
    const email = buildTemplateEmail('adminContactMessage', { to: 'a@x.example', language: 'en', values: { subject: 'Hi' }, overrides }, site());
    expect(email.subject).toBe('</title><p>x</p> Hi');
    expect(email.html).not.toContain('<p>x</p>');
  });
});
