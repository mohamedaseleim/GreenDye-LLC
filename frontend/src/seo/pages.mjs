// Titles and descriptions of the public pages. Used by
// scripts/prerender-meta.mjs (per-page HTML files for link previews) and by
// the app (tab title on navigation), so both stay the same.
//
// These are the English defaults of the site texts seo_<key>_title and
// seo_<key>_description (Site texts in the dashboard, in three languages);
// a test keeps the English translation file equal to them.
export const SITE_URL = 'https://consulting.greendye.org';
export const SITE_NAME = 'GreenDye for Training and Consultancy';
export const DEFAULT_DESCRIPTION =
  'GreenDye for Training and Consultancy provides consultancy, professional accreditation, project delivery, and training through an independent Moodle platform.';

export const PAGES = [
  {
    path: '/services',
    key: 'services',
    title: 'Consulting services',
    description:
      'Consulting services from GreenDye for Training and Consultancy: quality and ISO, digital transformation, accreditation, environmental, industrial, business development and project management.',
  },
  {
    path: '/about',
    key: 'about',
    title: 'About us',
    description:
      'About GreenDye for Training and Consultancy, a consulting and professional training company based in Albuquerque, New Mexico, serving clients in Africa, the Middle East and the Gulf.',
  },
  {
    path: '/contact',
    key: 'contact',
    title: 'Contact us',
    description:
      'Contact GreenDye for Training and Consultancy by email, phone or WhatsApp, or send a message online. Office hours are Monday to Friday, Mountain Time.',
  },
  {
    path: '/request-consultation',
    key: 'requestConsultation',
    title: 'Request a consultation',
    description:
      'Request a consultation from GreenDye for Training and Consultancy: choose a service, describe what you need and receive a proposal.',
  },
  {
    path: '/alerts',
    key: 'alerts',
    title: 'Service request',
    description:
      'Send a service request to GreenDye for Training and Consultancy without creating an account, with optional SMS updates.',
  },
  {
    path: '/verify/certificate',
    key: 'verifyCertificate',
    title: 'Verify a certificate',
    description:
      'Check that a certificate was issued by GreenDye for Training and Consultancy using its certificate ID.',
  },
  {
    path: '/verify/trainer',
    key: 'verifyConsultant',
    title: 'Verify a consultant',
    description:
      'Check that a consultant or trainer is accredited by GreenDye for Training and Consultancy using their ID.',
  },
  {
    path: '/join',
    key: 'join',
    title: 'Join our network',
    description:
      'Apply to join the GreenDye for Training and Consultancy network of vetted trainers and consultants serving the United States, the Gulf, the Middle East, Africa and Asia.',
  },
  {
    path: '/where-we-work',
    key: 'whereWeWork',
    title: 'Where we work and our compliance policy',
    description:
      'Regions served by GreenDye for Training and Consultancy, and the countries excluded under its U.S. sanctions and anti-corruption compliance policy.',
  },
  {
    path: '/how-we-select-experts',
    key: 'howWeSelect',
    title: 'How we select our experts',
    description:
      'The eight stages every GreenDye trainer and expert passes: screening, document checks, technical interview, references, pilot assignment, accreditation and ongoing review.',
  },
  {
    path: '/privacy',
    key: 'privacy',
    title: 'Privacy Policy',
    description:
      'How GreenDye for Training and Consultancy collects, uses and protects personal data, including SMS messaging consent.',
  },
  {
    path: '/terms',
    key: 'terms',
    title: 'Terms and Conditions',
    description:
      'Terms and conditions for using the GreenDye for Training and Consultancy website and services, including the SMS messaging program.',
  },
];

const cleanPath = (pathname) =>
  pathname && pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname || '/';

// Metadata for a path: a listed page, the home page, or null for any other
// route (CMS pages, account and admin areas).
export const pageMeta = (pathname) => {
  const clean = cleanPath(pathname);
  if (clean === '/') {
    return { path: '/', title: SITE_NAME, fullTitle: SITE_NAME, description: DEFAULT_DESCRIPTION };
  }
  const page = PAGES.find((item) => item.path === clean);
  return page ? { ...page, fullTitle: `${page.title} | ${SITE_NAME}` } : null;
};

export const pageTitle = (pathname) => {
  if (pathname === '/' || pathname === '') return SITE_NAME;
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const page = PAGES.find((item) => item.path === clean);
  return page ? `${page.title} | ${SITE_NAME}` : null;
};
