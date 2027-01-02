// The emails the site sends, with their default texts in English, Arabic and
// French. An administrator can replace the subject, the body and the button
// label of each one, per language (Settings > Email templates); what is left
// empty keeps the default below.
//
// Texts are plain text. {{name}}-style placeholders are filled in when the
// email is sent; a blank line starts a new paragraph, and a paragraph that is
// only {{button}} places the email's button there (otherwise it comes last).
// Everything is escaped, so neither a template nor a value can add markup.

const { escapeHtml } = require('./html');

const LANGUAGES = ['en', 'ar', 'fr'];
const LIMITS = { subject: 200, body: 5000, button: 60 };

const TEMPLATES = {
  emailVerification: {
    group: 'account',
    security: true,
    placeholders: ['name', 'siteName'],
    button: true,
    en: {
      subject: 'Verify your {{siteName}} account',
      body: 'Hello {{name}},\n\nPlease verify your email address to activate the features of your account. The link is valid for 24 hours.\n\n{{button}}\n\nIf you did not create this account, you can ignore this email.',
      button: 'Verify email'
    },
    ar: {
      subject: 'تأكيد حسابك في {{siteName}}',
      body: 'مرحبًا {{name}}،\n\nيُرجى تأكيد بريدك الإلكتروني لتفعيل مزايا حسابك. الرابط صالح لمدة 24 ساعة.\n\n{{button}}\n\nإذا لم تُنشئ هذا الحساب، فيمكنك تجاهل هذه الرسالة.',
      button: 'تأكيد البريد الإلكتروني'
    },
    fr: {
      subject: 'Confirmez votre compte {{siteName}}',
      body: 'Bonjour {{name}},\n\nVeuillez confirmer votre adresse e-mail pour activer les fonctionnalités de votre compte. Le lien est valable 24 heures.\n\n{{button}}\n\nSi vous n’avez pas créé ce compte, vous pouvez ignorer cet e-mail.',
      button: 'Confirmer l’adresse e-mail'
    }
  },
  passwordReset: {
    group: 'account',
    security: true,
    placeholders: ['name', 'siteName', 'minutes'],
    button: true,
    en: {
      subject: 'Reset your {{siteName}} password',
      body: 'Hello {{name}},\n\nA password reset was requested for your account. This link expires in {{minutes}} minutes.\n\n{{button}}\n\nIf you did not request it, ignore this email: your password stays the same.',
      button: 'Reset password'
    },
    ar: {
      subject: 'إعادة تعيين كلمة المرور في {{siteName}}',
      body: 'مرحبًا {{name}}،\n\nطُلبت إعادة تعيين كلمة المرور لحسابك. ينتهي هذا الرابط خلال {{minutes}} دقائق.\n\n{{button}}\n\nإذا لم تطلب ذلك فتجاهل هذه الرسالة، وستبقى كلمة مرورك كما هي.',
      button: 'إعادة تعيين كلمة المرور'
    },
    fr: {
      subject: 'Réinitialisez votre mot de passe {{siteName}}',
      body: 'Bonjour {{name}},\n\nUne réinitialisation du mot de passe de votre compte a été demandée. Ce lien expire dans {{minutes}} minutes.\n\n{{button}}\n\nSi vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail : votre mot de passe reste inchangé.',
      button: 'Réinitialiser le mot de passe'
    }
  },
  networkApplicationReceived: {
    group: 'network',
    placeholders: ['name', 'siteName', 'applicationNumber'],
    button: false,
    en: {
      subject: 'We received your application {{applicationNumber}}',
      body: 'Hello {{name}},\n\nThank you for applying to join the {{siteName}} network of trainers and experts.\n\nYour application number is {{applicationNumber}}. Please keep it for any follow-up.\n\nWe review every application in several stages: document and reference checks, a technical interview, then a pilot assignment. We will contact you by email at each stage.\n\nIf you did not submit this application, please reply to this email.'
    },
    ar: {
      subject: 'استلمنا طلبك رقم {{applicationNumber}}',
      body: 'مرحبًا {{name}}،\n\nشكرًا لتقديمك طلب الانضمام إلى شبكة المدربين والخبراء في {{siteName}}.\n\nرقم طلبك هو {{applicationNumber}}. يُرجى الاحتفاظ به للمتابعة.\n\nنراجع كل طلب على مراحل: التحقق من الوثائق والمراجع، ثم مقابلة فنية، ثم مهمة تجريبية. وسنتواصل معك بالبريد الإلكتروني في كل مرحلة.\n\nإذا لم تقدم هذا الطلب، فيُرجى الرد على هذه الرسالة.'
    },
    fr: {
      subject: 'Nous avons reçu votre candidature {{applicationNumber}}',
      body: 'Bonjour {{name}},\n\nMerci pour votre candidature au réseau de formateurs et d’experts de {{siteName}}.\n\nVotre numéro de candidature est {{applicationNumber}}. Conservez-le pour tout suivi.\n\nChaque candidature est examinée en plusieurs étapes : vérification des documents et des références, entretien technique, puis mission pilote. Nous vous contacterons par e-mail à chaque étape.\n\nSi vous n’êtes pas à l’origine de cette candidature, répondez à cet e-mail.'
    }
  },
  networkProfileNewAccount: {
    group: 'network',
    placeholders: ['name', 'siteName'],
    button: true,
    en: {
      subject: 'Your {{siteName}} network profile is ready',
      body: 'Hello {{name}},\n\nYour application has been accepted, and we have created your profile in our network.\n\nUse the button below to set the password for your account. The link is valid for 72 hours. If it expires, use "Forgot password" on the sign-in page.\n\n{{button}}\n\nYour accreditation and public verification page are issued after the pilot assignment.',
      button: 'Set your password'
    },
    ar: {
      subject: 'ملفك في شبكة {{siteName}} جاهز',
      body: 'مرحبًا {{name}}،\n\nتم قبول طلبك، وأنشأنا ملفك في شبكتنا.\n\nاستخدم الزر أدناه لتعيين كلمة المرور لحسابك. الرابط صالح لمدة 72 ساعة، وإذا انتهت صلاحيته فاستخدم "نسيت كلمة المرور" في صفحة تسجيل الدخول.\n\n{{button}}\n\nيصدر اعتمادك وصفحة التحقق العامة بعد المهمة التجريبية.',
      button: 'تعيين كلمة المرور'
    },
    fr: {
      subject: 'Votre profil dans le réseau {{siteName}} est prêt',
      body: 'Bonjour {{name}},\n\nVotre candidature a été acceptée et nous avons créé votre profil dans notre réseau.\n\nUtilisez le bouton ci-dessous pour définir le mot de passe de votre compte. Le lien est valable 72 heures ; s’il expire, utilisez « Mot de passe oublié » sur la page de connexion.\n\n{{button}}\n\nVotre accréditation et votre page de vérification publique sont délivrées après la mission pilote.',
      button: 'Définir votre mot de passe'
    }
  },
  networkProfileExistingAccount: {
    group: 'network',
    placeholders: ['name', 'siteName'],
    button: true,
    en: {
      subject: 'Your {{siteName}} network profile is ready',
      body: 'Hello {{name}},\n\nYour application has been accepted, and we have created your profile in our network.\n\nSign in to the website with this email address to see your profile.\n\n{{button}}\n\nYour accreditation and public verification page are issued after the pilot assignment.',
      button: 'Sign in'
    },
    ar: {
      subject: 'ملفك في شبكة {{siteName}} جاهز',
      body: 'مرحبًا {{name}}،\n\nتم قبول طلبك، وأنشأنا ملفك في شبكتنا.\n\nسجّل الدخول إلى الموقع بهذا البريد الإلكتروني لترى ملفك.\n\n{{button}}\n\nيصدر اعتمادك وصفحة التحقق العامة بعد المهمة التجريبية.',
      button: 'تسجيل الدخول'
    },
    fr: {
      subject: 'Votre profil dans le réseau {{siteName}} est prêt',
      body: 'Bonjour {{name}},\n\nVotre candidature a été acceptée et nous avons créé votre profil dans notre réseau.\n\nConnectez-vous au site avec cette adresse e-mail pour voir votre profil.\n\n{{button}}\n\nVotre accréditation et votre page de vérification publique sont délivrées après la mission pilote.',
      button: 'Se connecter'
    }
  },
  notification: {
    group: 'account',
    placeholders: ['title', 'message', 'siteName'],
    button: true,
    en: {
      subject: '{{title}}',
      body: '{{message}}\n\n{{button}}\n\nThis is an automated message from {{siteName}}. Please do not reply.',
      button: 'View details'
    },
    ar: {
      subject: '{{title}}',
      body: '{{message}}\n\n{{button}}\n\nهذه رسالة تلقائية من {{siteName}}، يُرجى عدم الرد عليها.',
      button: 'عرض التفاصيل'
    },
    fr: {
      subject: '{{title}}',
      body: '{{message}}\n\n{{button}}\n\nCeci est un message automatique de {{siteName}}. Merci de ne pas y répondre.',
      button: 'Voir les détails'
    }
  },
  adminConsultationRequest: {
    group: 'admin',
    placeholders: ['name', 'email', 'title', 'reference', 'siteName'],
    button: true,
    en: {
      subject: 'New consultation request {{reference}}',
      body: 'A new consultation request was submitted on {{siteName}}.\n\nClient: {{name}} ({{email}})\nRequest: {{title}}\nReference: {{reference}}\n\n{{button}}',
      button: 'Open in the dashboard'
    },
    ar: {
      subject: 'طلب استشارة جديد {{reference}}',
      body: 'وصل طلب استشارة جديد على {{siteName}}.\n\nالعميل: {{name}} ({{email}})\nالطلب: {{title}}\nالرقم المرجعي: {{reference}}\n\n{{button}}',
      button: 'فتح في لوحة التحكم'
    },
    fr: {
      subject: 'Nouvelle demande de conseil {{reference}}',
      body: 'Une nouvelle demande de conseil a été envoyée sur {{siteName}}.\n\nClient : {{name}} ({{email}})\nDemande : {{title}}\nRéférence : {{reference}}\n\n{{button}}',
      button: 'Ouvrir dans le tableau de bord'
    }
  },
  adminContactMessage: {
    group: 'admin',
    placeholders: ['name', 'email', 'subject', 'siteName'],
    button: true,
    en: {
      subject: 'New contact message: {{subject}}',
      body: 'A new message was sent from the contact page of {{siteName}}.\n\nFrom: {{name}} ({{email}})\nSubject: {{subject}}\n\n{{button}}',
      button: 'Open in the dashboard'
    },
    ar: {
      subject: 'رسالة تواصل جديدة: {{subject}}',
      body: 'وصلت رسالة جديدة من صفحة التواصل في {{siteName}}.\n\nمن: {{name}} ({{email}})\nالموضوع: {{subject}}\n\n{{button}}',
      button: 'فتح في لوحة التحكم'
    },
    fr: {
      subject: 'Nouveau message de contact : {{subject}}',
      body: 'Un nouveau message a été envoyé depuis la page de contact de {{siteName}}.\n\nDe : {{name}} ({{email}})\nObjet : {{subject}}\n\n{{button}}',
      button: 'Ouvrir dans le tableau de bord'
    }
  },
  adminPublicInquiry: {
    group: 'admin',
    placeholders: ['name', 'phone', 'siteName'],
    button: true,
    en: {
      subject: 'New service inquiry from {{name}}',
      body: 'A new inquiry was submitted from the inquiry page of {{siteName}}.\n\nName: {{name}}\nPhone: {{phone}}\n\n{{button}}',
      button: 'Open in the dashboard'
    },
    ar: {
      subject: 'استفسار جديد من {{name}}',
      body: 'وصل استفسار جديد من صفحة الاستفسار في {{siteName}}.\n\nالاسم: {{name}}\nالهاتف: {{phone}}\n\n{{button}}',
      button: 'فتح في لوحة التحكم'
    },
    fr: {
      subject: 'Nouvelle demande de {{name}}',
      body: 'Une nouvelle demande a été envoyée depuis la page de demande de {{siteName}}.\n\nNom : {{name}}\nTéléphone : {{phone}}\n\n{{button}}',
      button: 'Ouvrir dans le tableau de bord'
    }
  },
  adminNetworkApplication: {
    group: 'admin',
    placeholders: ['name', 'email', 'applicationNumber', 'siteName'],
    button: true,
    en: {
      subject: 'New network application {{applicationNumber}}',
      body: 'A new application to join the network of {{siteName}} was submitted.\n\nApplicant: {{name}} ({{email}})\nApplication number: {{applicationNumber}}\n\n{{button}}',
      button: 'Open in the dashboard'
    },
    ar: {
      subject: 'طلب انضمام جديد {{applicationNumber}}',
      body: 'وصل طلب جديد للانضمام إلى شبكة {{siteName}}.\n\nمقدم الطلب: {{name}} ({{email}})\nرقم الطلب: {{applicationNumber}}\n\n{{button}}',
      button: 'فتح في لوحة التحكم'
    },
    fr: {
      subject: 'Nouvelle candidature au réseau {{applicationNumber}}',
      body: 'Une nouvelle candidature au réseau de {{siteName}} a été envoyée.\n\nCandidat : {{name}} ({{email}})\nNuméro de candidature : {{applicationNumber}}\n\n{{button}}',
      button: 'Ouvrir dans le tableau de bord'
    }
  }
};

// Sample values for the test email and the preview in the dashboard.
const SAMPLE_VALUES = {
  name: 'Sample Name',
  email: 'client@example.com',
  phone: '+15055550100',
  title: 'Sample title',
  message: 'Sample message text.',
  subject: 'Sample subject',
  reference: 'CR-2027-SAMPLE01',
  applicationNumber: 'NA-2027-SAMPLE01',
  minutes: '10'
};

const FOOTER = {
  en: siteName => `This email was sent by ${siteName}.`,
  ar: siteName => `أُرسلت هذه الرسالة من ${siteName}.`,
  fr: siteName => `Cet e-mail a été envoyé par ${siteName}.`
};

const normalizeLanguage = value => (LANGUAGES.includes(value) ? value : 'en');

// The administrator's text for one part, or the default.
const textFor = (key, language, part, overrides) => {
  const custom = overrides?.[key]?.[language]?.[part];
  if (typeof custom === 'string' && custom.trim()) return custom;
  return TEMPLATES[key][language]?.[part] ?? TEMPLATES[key].en[part] ?? '';
};

const fill = (text, values) => String(text).replace(/\{\{(\w+)\}\}/g, (match, name) => (
  name === 'button' ? match : Object.prototype.hasOwnProperty.call(values, name) ? String(values[name] ?? '') : ''
));

// key: a template name; values: the placeholders; link: the button's
// address (the button is left out without one). Returns { subject, html,
// text, language } ready for sendEmail (html is the content only; the
// caller wraps it in the site's layout).
const renderEmail = (key, language, values = {}, { overrides, link } = {}) => {
  if (!TEMPLATES[key]) throw new Error(`Unknown email template: ${key}`);
  const lang = normalizeLanguage(language);
  const template = TEMPLATES[key];
  const subject = fill(textFor(key, lang, 'subject', overrides), values).replace(/\s+/g, ' ').trim();
  const buttonLabel = template.button ? fill(textFor(key, lang, 'button', overrides), values).trim() : '';
  const paragraphs = String(textFor(key, lang, 'body', overrides)).replace(/\r\n/g, '\n').split(/\n\s*\n/).map(item => item.trim()).filter(Boolean);
  const hasButton = Boolean(template.button && link && buttonLabel);
  const buttonHtml = hasButton
    ? `<p><a class="button" href="${escapeHtml(link)}">${escapeHtml(buttonLabel)}</a></p>`
    : '';
  let placed = false;
  const htmlParts = [];
  const textParts = [];
  for (const paragraph of paragraphs) {
    if (paragraph === '{{button}}') {
      placed = true;
      if (hasButton) {
        htmlParts.push(buttonHtml);
        textParts.push(`${buttonLabel}: ${link}`);
      }
      continue;
    }
    const filled = fill(paragraph, values).replace(/\{\{button\}\}/g, '').trim();
    if (!filled) continue;
    htmlParts.push(`<p>${escapeHtml(filled).replace(/\n/g, '<br>')}</p>`);
    textParts.push(filled);
  }
  if (hasButton && !placed) {
    htmlParts.push(buttonHtml);
    textParts.push(`${buttonLabel}: ${link}`);
  }
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  return {
    language: lang,
    subject,
    html: `<div dir="${dir}" style="text-align:${dir === 'rtl' ? 'right' : 'left'}"><h2 style="color:#2e7d32;font-size:20px;margin-top:0">${escapeHtml(subject)}</h2>${htmlParts.join('')}</div>`,
    text: textParts.join('\n\n')
  };
};

// Checks and cleans what the dashboard sends: only known templates,
// languages and parts, plain strings within their limits, and only the
// template's placeholders. Empty texts are dropped (the default applies).
// Returns { value } or { error }.
const validateOverrides = input => {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return { error: 'Email templates must be an object' };
  const value = {};
  for (const [key, languages] of Object.entries(input)) {
    const template = TEMPLATES[key];
    if (!template) return { error: `Unknown email template: ${key}` };
    if (languages === null || typeof languages !== 'object' || Array.isArray(languages)) return { error: `Email template ${key} must be an object` };
    for (const [language, parts] of Object.entries(languages)) {
      if (!LANGUAGES.includes(language)) return { error: `Unknown language ${language} in email template ${key}` };
      if (parts === null || typeof parts !== 'object' || Array.isArray(parts)) return { error: `Email template ${key} (${language}) must be an object` };
      for (const [part, text] of Object.entries(parts)) {
        if (!LIMITS[part] || (part === 'button' && !template.button)) return { error: `Unknown part ${part} in email template ${key}` };
        if (typeof text !== 'string') return { error: `The ${part} of email template ${key} (${language}) must be text` };
        const trimmed = text.trim();
        if (!trimmed) continue;
        if (trimmed.length > LIMITS[part]) return { error: `The ${part} of email template ${key} (${language}) is longer than ${LIMITS[part]} characters` };
        const allowed = [...template.placeholders, ...(part === 'body' && template.button ? ['button'] : [])];
        const unknown = [...trimmed.matchAll(/\{\{(\w+)\}\}/g)].map(match => match[1]).filter(name => !allowed.includes(name));
        if (unknown.length) return { error: `Email template ${key} (${language}) uses unknown placeholders: ${[...new Set(unknown)].map(name => `{{${name}}}`).join(', ')}. Allowed: ${allowed.map(name => `{{${name}}}`).join(', ')}` };
        value[key] = value[key] || {};
        value[key][language] = value[key][language] || {};
        value[key][language][part] = part === 'body' ? text.replace(/\r\n/g, '\n').trim() : trimmed;
      }
    }
  }
  return { value };
};

// What the dashboard shows: each template with its defaults and rules.
const catalog = () => Object.entries(TEMPLATES).map(([key, template]) => ({
  key,
  group: template.group,
  security: Boolean(template.security),
  button: Boolean(template.button),
  placeholders: template.placeholders,
  defaults: Object.fromEntries(LANGUAGES.map(language => [language, {
    subject: template[language].subject,
    body: template[language].body,
    ...(template.button ? { button: template[language].button } : {})
  }]))
}));

module.exports = { TEMPLATES, LANGUAGES, LIMITS, SAMPLE_VALUES, FOOTER, normalizeLanguage, renderEmail, validateOverrides, catalog };
