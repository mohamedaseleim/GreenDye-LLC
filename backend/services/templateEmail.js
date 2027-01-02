// Sends one of the site's emails (utils/emailTemplates.js) in the
// recipient's language, with the administrator's texts where set.
const { sendEmail, createEmailTemplate } = require('./emailService');
const { renderEmail, normalizeLanguage } = require('../utils/emailTemplates');
const { loadSiteSettings } = require('./siteSettings');
const { escapeHtml } = require('../utils/html');

// Builds the email without sending it (used by the test email as well).
const buildTemplateEmail = (key, { to, language, values = {}, link, overrides }, site) => {
  const lang = normalizeLanguage(language || site.defaultLanguage);
  const email = renderEmail(key, lang, { siteName: site.siteName, ...values }, { overrides: overrides || site.emails, link });
  return {
    to,
    subject: email.subject,
    // The subject is plain text: escaped for the HTML <title>.
    html: createEmailTemplate(email.html, { title: escapeHtml(email.subject), language: email.language, siteName: site.siteName }),
    text: email.text,
    fromName: site.siteName
  };
};

const sendTemplateEmail = async (key, options) => {
  const site = await loadSiteSettings();
  return sendEmail(buildTemplateEmail(key, options, site));
};

module.exports = { buildTemplateEmail, sendTemplateEmail };
