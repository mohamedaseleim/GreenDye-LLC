const { TEMPLATES, LANGUAGES, renderEmail, validateOverrides, catalog } = require('../utils/emailTemplates');

describe('email templates', () => {
  it('has every template in English, Arabic and French, using only its own placeholders', () => {
    for (const [key, template] of Object.entries(TEMPLATES)) {
      for (const language of LANGUAGES) {
        const texts = template[language];
        expect(texts.subject).toBeTruthy();
        expect(texts.body).toBeTruthy();
        if (template.button) expect(texts.button).toBeTruthy();
        const used = [...`${texts.subject} ${texts.body}`.matchAll(/\{\{(\w+)\}\}/g)].map(match => match[1]);
        const allowed = [...template.placeholders, 'button'];
        expect(used.filter(name => !allowed.includes(name))).toEqual([]);
        // The defaults pass the same check as the administrator's texts.
        expect(validateOverrides({ [key]: { [language]: texts } }).error).toBeUndefined();
      }
    }
  });

  it('fills the placeholders and escapes both the text and the values', () => {
    const email = renderEmail('passwordReset', 'en', { name: '<b>Amina</b>', minutes: 10, siteName: 'GreenDye' }, { link: 'https://site.example/reset/1?a=1&b=2' });
    expect(email.subject).toBe('Reset your GreenDye password');
    expect(email.html).toContain('Hello &lt;b&gt;Amina&lt;/b&gt;,');
    expect(email.html).not.toContain('<b>Amina');
    expect(email.html).toContain('expires in 10 minutes');
    expect(email.html).toContain('href="https://site.example/reset/1?a=1&amp;b=2"');
    expect(email.text).toContain('Reset password: https://site.example/reset/1?a=1&b=2');
  });

  it('places the button where {{button}} is, and drops it without a link', () => {
    const overrides = { emailVerification: { en: { body: 'First\n\n{{button}}\n\nLast', button: 'Go' } } };
    const email = renderEmail('emailVerification', 'en', { name: 'A', siteName: 'S' }, { overrides, link: 'https://x.example/v' });
    expect(email.html.indexOf('First')).toBeLessThan(email.html.indexOf('>Go<'));
    expect(email.html.indexOf('>Go<')).toBeLessThan(email.html.indexOf('Last'));
    const noLink = renderEmail('emailVerification', 'en', { name: 'A', siteName: 'S' }, { overrides });
    expect(noLink.html).not.toContain('href=');
    expect(noLink.html).not.toContain('{{button}}');
  });

  it('uses the administrator text for one language and keeps the default elsewhere', () => {
    const overrides = { networkApplicationReceived: { ar: { subject: 'وصل طلبك {{applicationNumber}}' } } };
    const values = { name: 'A', applicationNumber: 'NA-1', siteName: 'S' };
    expect(renderEmail('networkApplicationReceived', 'ar', values, { overrides }).subject).toBe('وصل طلبك NA-1');
    expect(renderEmail('networkApplicationReceived', 'fr', values, { overrides }).subject).toBe('Nous avons reçu votre candidature NA-1');
    // The Arabic body (not replaced) is still the default, right to left.
    expect(renderEmail('networkApplicationReceived', 'ar', values, { overrides }).html).toContain('dir="rtl"');
  });

  it('falls back to English for an unknown language and refuses an unknown template', () => {
    expect(renderEmail('passwordReset', 'de', { name: 'A', minutes: 10, siteName: 'S' }).language).toBe('en');
    expect(() => renderEmail('welcome', 'en')).toThrow('Unknown email template');
  });

  it('checks what the dashboard saves', () => {
    expect(validateOverrides({ welcome: {} }).error).toContain('Unknown email template');
    expect(validateOverrides({ passwordReset: { de: {} } }).error).toContain('Unknown language');
    expect(validateOverrides({ passwordReset: { en: { subject: 5 } } }).error).toContain('must be text');
    expect(validateOverrides({ passwordReset: { en: { subject: 'x'.repeat(201) } } }).error).toContain('longer than 200');
    expect(validateOverrides({ passwordReset: { en: { body: 'Hi {{userName}}' } } }).error).toContain('{{userName}}');
    expect(validateOverrides({ passwordReset: { en: { subject: 'Reset {{button}}' } } }).error).toContain('{{button}}');
    expect(validateOverrides({ networkApplicationReceived: { en: { button: 'Go' } } }).error).toContain('Unknown part');
    expect(validateOverrides({ passwordReset: { en: { subject: '  ', body: 'Hi {{name}}\r\n\r\n{{button}}' } } }).value)
      .toEqual({ passwordReset: { en: { body: 'Hi {{name}}\n\n{{button}}' } } });
  });

  it('lists every template for the dashboard, with the account emails marked', () => {
    const list = catalog();
    expect(list.map(item => item.key).sort()).toEqual(Object.keys(TEMPLATES).sort());
    expect(list.filter(item => item.security).map(item => item.key).sort()).toEqual(['emailVerification', 'passwordReset']);
    expect(list.find(item => item.key === 'notification').defaults.fr.button).toBe('Voir les détails');
  });
});
