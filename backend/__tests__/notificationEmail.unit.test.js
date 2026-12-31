jest.mock('nodemailer', () => ({ createTransport: () => ({ sendMail: jest.fn() }) }));
jest.mock('firebase-admin', () => ({ apps: [], initializeApp: jest.fn(), credential: { cert: jest.fn() } }));

const { notificationEmailHtml } = require('../controllers/notificationController');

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

  it('writes Arabic right to left', () => {
    const html = notificationEmailHtml({ title: 'عنوان', message: 'نص', buttonText: 'عرض التفاصيل', language: 'ar' });
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('عنوان');
  });
});
