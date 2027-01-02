// Emails sent to applicants of the "Join our network" form, in the
// language they used on the form. Their texts are the templates
// networkApplicationReceived, networkProfileNewAccount and
// networkProfileExistingAccount (Settings > Email templates).

const { buildTemplateEmail } = require('../services/templateEmail');

const DEFAULT_SITE = { siteName: 'GreenDye for Training and Consultancy', defaultLanguage: 'en', emails: {} };

// site: the result of loadSiteSettings() (services/siteSettings.js).
const applicationReceivedEmail = (application, site = DEFAULT_SITE) => buildTemplateEmail('networkApplicationReceived', {
  to: application.email,
  language: application.preferredLanguage,
  values: { name: application.fullName, applicationNumber: application.applicationNumber }
}, site);

// link: the password set-up link for a new account, or null when the
// applicant already had an account.
const profileCreatedEmail = (application, link, signInUrl, site = DEFAULT_SITE) => buildTemplateEmail(
  link ? 'networkProfileNewAccount' : 'networkProfileExistingAccount',
  {
    to: application.email,
    language: application.preferredLanguage,
    values: { name: application.fullName },
    link: link || signInUrl
  },
  site
);

module.exports = { applicationReceivedEmail, profileCreatedEmail };
