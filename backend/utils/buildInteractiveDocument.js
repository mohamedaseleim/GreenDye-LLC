const INTERACTIVE_LANGUAGES = Object.freeze([
  'en',
  'ar',
  'fr'
]);

const DEFAULT_LANGUAGE = 'en';

const escapeHtmlAttribute = (value) =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const protectStyleClosingTag = (value) =>
  String(value || '').replace(
    /<\/style/gi,
    '<\\/style'
  );

const protectScriptClosingTag = (value) =>
  String(value || '').replace(
    /<\/script/gi,
    '<\\/script'
  );

const normalizeLanguage = (language) =>
  INTERACTIVE_LANGUAGES.includes(language)
    ? language
    : DEFAULT_LANGUAGE;

const localizedValue = (
  localizedField,
  language
) => {
  if (
    !localizedField
    || typeof localizedField !== 'object'
  ) {
    return '';
  }

  const selected =
    localizedField[language];

  if (
    typeof selected === 'string'
    && selected.trim()
  ) {
    return selected;
  }

  const fallback =
    localizedField[DEFAULT_LANGUAGE];

  if (typeof fallback === 'string') {
    return fallback;
  }

  return '';
};

const buildSandboxPermissions = (
  runtime = {}
) => {
  const permissions = [];

  if (runtime.allowScripts !== false) {
    permissions.push('allow-scripts');
  }

  if (runtime.allowForms === true) {
    permissions.push('allow-forms');
  }

  if (runtime.allowDownloads === true) {
    permissions.push('allow-downloads');
  }

  return permissions.join(' ');
};

const buildContentSecurityPolicy = (
  runtime = {}
) => {
  const scriptPolicy =
    runtime.allowScripts === false
      ? "'none'"
      : "'unsafe-inline'";

  const formPolicy =
    runtime.allowForms === true
      ? "'self'"
      : "'none'";

  return [
    "default-src 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "child-src 'none'",
    "worker-src 'none'",
    "connect-src 'none'",
    "navigate-to 'none'",
    `form-action ${formPolicy}`,
    `script-src ${scriptPolicy}`,
    "script-src-attr 'none'",
    "style-src 'unsafe-inline'",
    "img-src data: blob:",
    "font-src data:",
    "media-src data: blob:"
  ].join('; ');
};

const buildInteractiveDocument = ({
  title = {},
  html = {},
  css = {},
  javascript = {},
  runtime = {},
  language = DEFAULT_LANGUAGE
} = {}) => {
  const safeLanguage =
    normalizeLanguage(language);

  const direction =
    safeLanguage === 'ar'
      ? 'rtl'
      : 'ltr';

  const localizedTitle =
    localizedValue(
      title,
      safeLanguage
    ) || 'Interactive Page';

  const localizedHtml =
    localizedValue(
      html,
      safeLanguage
    );

  const localizedCss =
    protectStyleClosingTag(
      localizedValue(
        css,
        safeLanguage
      )
    );

  const localizedJavascript =
    protectScriptClosingTag(
      localizedValue(
        javascript,
        safeLanguage
      )
    );

  const contentSecurityPolicy =
    buildContentSecurityPolicy(runtime);

  const bootstrapScript =
    runtime.allowScripts === false
      ? ''
      : `
<script>
'use strict';

try {
${localizedJavascript}
} catch (error) {
  const message = error instanceof Error
    ? error.message
    : String(error);

  window.parent.postMessage(
    {
      source: 'greendye-interactive-runtime',
      type: 'runtime-error',
      message: message.slice(0, 500)
    },
    '*'
  );
}
<\/script>`;

  return `<!doctype html>
<html
  lang="${escapeHtmlAttribute(safeLanguage)}"
  dir="${direction}"
>
<head>
  <meta charset="utf-8">
  <meta
    http-equiv="Content-Security-Policy"
    content="${escapeHtmlAttribute(
      contentSecurityPolicy
    )}"
  >
  <meta
    name="viewport"
    content="width=device-width, initial-scale=1"
  >
  <meta
    name="referrer"
    content="no-referrer"
  >
  <title>${escapeHtmlAttribute(localizedTitle)}</title>
  <style>
    :root {
      color-scheme: light;
      font-family:
        Arial,
        Tahoma,
        sans-serif;
    }

    * {
      box-sizing: border-box;
    }

    html,
    body {
      min-height: 100%;
      margin: 0;
    }

    body {
      padding: 16px;
      overflow-wrap: anywhere;
    }

${localizedCss}
  </style>
</head>
<body>
${localizedHtml}
${bootstrapScript}
</body>
</html>`;
};

module.exports = {
  INTERACTIVE_LANGUAGES,
  buildContentSecurityPolicy,
  buildInteractiveDocument,
  buildSandboxPermissions,
  localizedValue,
  normalizeLanguage,
  protectScriptClosingTag,
  protectStyleClosingTag
};
