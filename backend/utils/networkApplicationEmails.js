// Emails sent to applicants of the "Join our network" form, in the
// language they used on the form.

const { createEmailTemplate } = require('../services/emailService');
const { escapeHtml } = require('./html');

const TEXTS = {
  en: {
    receivedSubject: application => `We received your application ${application.applicationNumber}`,
    receivedBody: application => [
      `Hello ${application.fullName},`,
      'Thank you for applying to join the GreenDye for Training & Consultancy network of trainers and experts.',
      `Your application number is ${application.applicationNumber}. Please keep it for any follow-up.`,
      'We review every application in several stages: document and reference checks, a technical interview, then a pilot assignment. We will contact you by email at each stage.',
      'If you did not submit this application, please reply to this email.'
    ],
    accountSubject: () => 'Your GreenDye network profile is ready',
    accountBody: (application, link) => [
      `Hello ${application.fullName},`,
      'Your application has been accepted, and we have created your profile in our network.',
      link
        ? 'Use the button below to set the password for your account. The link is valid for 72 hours. If it expires, use "Forgot password" on the sign-in page.'
        : 'Sign in to the website with this email address to see your profile.',
      'Your accreditation and public verification page are issued after the pilot assignment.'
    ],
    accountButton: 'Set your password',
    signIn: 'Sign in'
  },
  ar: {
    receivedSubject: application => `استلمنا طلبك رقم ${application.applicationNumber}`,
    receivedBody: application => [
      `مرحبًا ${application.fullName}،`,
      'شكرًا لتقديمك طلب الانضمام إلى شبكة المدربين والخبراء في شركة GreenDye للتدريب والاستشارات.',
      `رقم طلبك هو ${application.applicationNumber}. يُرجى الاحتفاظ به للمتابعة.`,
      'نراجع كل طلب على مراحل: التحقق من الوثائق والمراجع، ثم مقابلة فنية، ثم مهمة تجريبية. وسنتواصل معك بالبريد الإلكتروني في كل مرحلة.',
      'إذا لم تقدم هذا الطلب، فيُرجى الرد على هذه الرسالة.'
    ],
    accountSubject: () => 'ملفك في شبكة GreenDye جاهز',
    accountBody: (application, link) => [
      `مرحبًا ${application.fullName}،`,
      'تم قبول طلبك، وأنشأنا ملفك في شبكتنا.',
      link
        ? 'استخدم الزر أدناه لتعيين كلمة المرور لحسابك. الرابط صالح لمدة 72 ساعة، وإذا انتهت صلاحيته فاستخدم "نسيت كلمة المرور" في صفحة تسجيل الدخول.'
        : 'سجّل الدخول إلى الموقع بهذا البريد الإلكتروني لترى ملفك.',
      'يصدر اعتمادك وصفحة التحقق العامة بعد المهمة التجريبية.'
    ],
    accountButton: 'تعيين كلمة المرور',
    signIn: 'تسجيل الدخول'
  },
  fr: {
    receivedSubject: application => `Nous avons reçu votre candidature ${application.applicationNumber}`,
    receivedBody: application => [
      `Bonjour ${application.fullName},`,
      'Merci pour votre candidature au réseau de formateurs et d’experts de GreenDye for Training & Consultancy.',
      `Votre numéro de candidature est ${application.applicationNumber}. Conservez-le pour tout suivi.`,
      'Chaque candidature est examinée en plusieurs étapes : vérification des documents et des références, entretien technique, puis mission pilote. Nous vous contacterons par e-mail à chaque étape.',
      'Si vous n’êtes pas à l’origine de cette candidature, répondez à cet e-mail.'
    ],
    accountSubject: () => 'Votre profil dans le réseau GreenDye est prêt',
    accountBody: (application, link) => [
      `Bonjour ${application.fullName},`,
      'Votre candidature a été acceptée et nous avons créé votre profil dans notre réseau.',
      link
        ? 'Utilisez le bouton ci-dessous pour définir le mot de passe de votre compte. Le lien est valable 72 heures ; s’il expire, utilisez « Mot de passe oublié » sur la page de connexion.'
        : 'Connectez-vous au site avec cette adresse e-mail pour voir votre profil.',
      'Votre accréditation et votre page de vérification publique sont délivrées après la mission pilote.'
    ],
    accountButton: 'Définir votre mot de passe',
    signIn: 'Se connecter'
  }
};

const textsFor = language => TEXTS[language] || TEXTS.en;

const wrap = (language, paragraphs, button) => {
  const dir = language === 'ar' ? 'rtl' : 'ltr';
  const body = paragraphs.map(item => `<p>${escapeHtml(item)}</p>`).join('');
  const action = button
    ? `<p><a class="button" href="${escapeHtml(button.href)}">${escapeHtml(button.label)}</a></p>`
    : '';
  return `<div dir="${dir}" style="text-align:${dir === 'rtl' ? 'right' : 'left'}">${body}${action}</div>`;
};

const applicationReceivedEmail = application => {
  const texts = textsFor(application.preferredLanguage);
  const subject = texts.receivedSubject(application);
  const paragraphs = texts.receivedBody(application);
  return {
    to: application.email,
    subject,
    html: createEmailTemplate(wrap(application.preferredLanguage, paragraphs), { title: subject }),
    text: paragraphs.join('\n\n')
  };
};

// link: the password set-up link for a new account, or null when the
// applicant already had an account.
const profileCreatedEmail = (application, link, signInUrl) => {
  const texts = textsFor(application.preferredLanguage);
  const subject = texts.accountSubject(application);
  const paragraphs = texts.accountBody(application, link);
  const button = link
    ? { href: link, label: texts.accountButton }
    : { href: signInUrl, label: texts.signIn };
  return {
    to: application.email,
    subject,
    html: createEmailTemplate(wrap(application.preferredLanguage, paragraphs, button), { title: subject }),
    text: [...paragraphs, button.href].join('\n\n')
  };
};

module.exports = { applicationReceivedEmail, profileCreatedEmail };
