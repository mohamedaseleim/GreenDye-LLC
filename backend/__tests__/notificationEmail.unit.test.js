jest.mock('nodemailer', () => ({ createTransport: () => ({ sendMail: jest.fn() }) }));
jest.mock('firebase-admin/app', () => ({ getApps: () => [], initializeApp: jest.fn(() => ({ name: 'app' })), cert: jest.fn() }));
const mockSendEach = jest.fn();
jest.mock('firebase-admin/messaging', () => ({ getMessaging: () => ({ sendEachForMulticast: mockSendEach }) }));

const { notificationEmailHtml, buildNotificationEmail } = require('../controllers/notificationController');

describe('notification email', () => {
  const base = { buttonText: 'View Details', language: 'en' };

  it('shows the title and message as text, not markup', () => {
    const html = notificationEmailHtml({
      ...base,
      title: '<script>alert(1)</script>',
      message: 'Hello <mj-include path="/etc/passwd" />'
    });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<mj-include');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('Hello &lt;mj-include');
  });

  it('turns a site path into a full link', () => {
    process.env.FRONTEND_URL = 'https://consulting.greendye.org';
    const html = notificationEmailHtml({ ...base, title: 't', message: 'm', link: '/projects/1' });
    expect(html).toContain('href="https://consulting.greendye.org/projects/1"');
  });

  it('keeps https links and drops other kinds', () => {
    expect(notificationEmailHtml({ ...base, title: 't', message: 'm', link: 'https://example.org/a?b=1&c=2' }))
      .toContain('href="https://example.org/a?b=1&amp;c=2"');
    const unsafe = notificationEmailHtml({ ...base, title: 't', message: 'm', link: 'javascript:alert(1)' });
    expect(unsafe).not.toContain('href=');
    expect(unsafe).not.toContain('View Details');
  });

  it('uses the administrator template for the subject, the HTML and the plain text alike', () => {
    const overrides = { notification: { en: { subject: 'Update: {{title}}', body: '{{message}}\n\nThanks, {{siteName}}', button: 'Open' } } };
    const email = buildNotificationEmail({ title: 'Milestone', message: 'Report ready', link: '/projects/1', language: 'en', overrides, siteName: 'GreenDye' });
    expect(email.subject).toBe('Update: Milestone');
    expect(email.html).toContain('Thanks, GreenDye');
    expect(email.text).toContain('Thanks, GreenDye');
    expect(email.text).toContain('Open: https://consulting.greendye.org/projects/1');
  });

  it('writes Arabic right to left', () => {
    const html = notificationEmailHtml({ title: 'عنوان', message: 'نص', buttonText: 'عرض التفاصيل', language: 'ar' });
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('عنوان');
  });
});

describe('push notifications', () => {
  const load = serviceAccount => {
    let mod;
    jest.isolateModules(() => {
      if (serviceAccount) process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify(serviceAccount);
      else delete process.env.FIREBASE_SERVICE_ACCOUNT;
      mod = require('../controllers/notificationController');
    });
    return mod;
  };
  const prefs = () => ({ pushEnabled: true, fcmTokens: ['good', 'gone', 'busy'], save: jest.fn() });
  const notification = () => ({
    _id: 'n1', user: 'u1', type: 'info',
    title: new Map([['en', 'Hello']]), message: new Map([['en', 'Body']]),
    save: jest.fn()
  });
  const mockModels = preferences => {
    jest.doMock('../models/User', () => ({ findById: jest.fn().mockResolvedValue({ _id: 'u1' }) }));
    jest.doMock('../models/NotificationPreferences', () => ({ findOne: jest.fn().mockResolvedValue(preferences) }));
  };

  afterEach(() => {
    jest.dontMock('../models/User');
    jest.dontMock('../models/NotificationPreferences');
    delete process.env.FIREBASE_SERVICE_ACCOUNT;
    mockSendEach.mockReset();
  });

  it('sends with sendEachForMulticast and drops only invalid tokens', async () => {
    const preferences = prefs();
    mockModels(preferences);
    mockSendEach.mockResolvedValue({
      successCount: 1,
      responses: [
        { success: true },
        { success: false, error: { code: 'messaging/registration-token-not-registered' } },
        { success: false, error: { code: 'messaging/internal-error' } }
      ]
    });
    const { sendPushNotification } = load({ project_id: 'p' });
    const n = notification();
    await sendPushNotification(n);
    expect(mockSendEach).toHaveBeenCalledWith(expect.objectContaining({ tokens: ['good', 'gone', 'busy'] }));
    expect(preferences.fcmTokens).toEqual(['good', 'busy']);
    expect(n.pushSent).toBe(true);
  });

  it('does nothing when Firebase is not configured', async () => {
    mockModels(prefs());
    const { sendPushNotification } = load(null);
    const n = notification();
    await sendPushNotification(n);
    expect(mockSendEach).not.toHaveBeenCalled();
    expect(n.pushSent).toBeUndefined();
  });
});
