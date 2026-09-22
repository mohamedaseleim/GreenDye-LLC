const assert = require('assert');

const {
  buildContentSecurityPolicy,
  buildInteractiveDocument,
  buildSandboxPermissions,
  normalizeLanguage,
  protectScriptClosingTag,
  protectStyleClosingTag
} = require('../utils/buildInteractiveDocument');

const documentHtml =
  buildInteractiveDocument({
    title: {
      en: 'Interactive Test',
      ar: 'اختبار تفاعلي'
    },

    html: {
      en: '<main><h1>Safe runtime</h1></main>',
      ar: '<main><h1>تشغيل آمن</h1></main>'
    },

    css: {
      en: 'body { color: green; } </style><script>bad()</script>'
    },

    javascript: {
      en: [
        'document.body.dataset.ready = "yes";',
        '</script><script>window.breakout = true;</script>'
      ].join('\n')
    },

    runtime: {
      allowScripts: true,
      allowForms: false,
      allowDownloads: false
    },

    language: 'en'
  });

assert.ok(
  documentHtml.includes(
    'document.body.dataset.ready'
  ),
  'JavaScript source should be included'
);

assert.ok(
  documentHtml.includes(
    '<\\/script>'
  ),
  'Closing script tags must be protected'
);

assert.ok(
  documentHtml.includes(
    '<\\/style>'
  ),
  'Closing style tags must be protected'
);

assert.ok(
  documentHtml.includes(
    "connect-src 'none'"
  ),
  'Network connections must be blocked'
);

assert.ok(
  documentHtml.includes(
    "script-src-attr 'none'"
  ),
  'Inline HTML event attributes must be blocked'
);

assert.ok(
  documentHtml.includes(
    "img-src data: blob:"
  ),
  'Images must be limited to data and blob URLs'
);

assert.ok(
  documentHtml.includes(
    "font-src data:"
  ),
  'Fonts must be limited to data URLs'
);

assert.ok(
  documentHtml.includes(
    "media-src data: blob:"
  ),
  'Media must be limited to data and blob URLs'
);

assert.ok(
  !documentHtml.includes(
    "img-src data: blob: https:"
  ),
  'External HTTPS images must not be allowed'
);

assert.ok(
  !documentHtml.includes(
    "font-src data: https:"
  ),
  'External HTTPS fonts must not be allowed'
);

assert.ok(
  !documentHtml.includes(
    "media-src data: blob: https:"
  ),
  'External HTTPS media must not be allowed'
);

assert.ok(
  documentHtml.includes(
    "navigate-to 'none'"
  ),
  'Top-level navigation must be blocked'
);

assert.ok(
  documentHtml.includes(
    "form-action 'none'"
  ),
  'Forms must be blocked by default'
);

assert.strictEqual(
  buildSandboxPermissions({
    allowScripts: true,
    allowForms: false,
    allowDownloads: false
  }),
  'allow-scripts'
);

assert.strictEqual(
  buildSandboxPermissions({
    allowScripts: true,
    allowForms: true,
    allowDownloads: true
  }),
  'allow-scripts allow-forms allow-downloads'
);

assert.ok(
  !buildSandboxPermissions({
    allowScripts: true
  }).includes('allow-same-origin'),
  'allow-same-origin must never be enabled'
);

assert.strictEqual(
  normalizeLanguage('unknown'),
  'en'
);

assert.strictEqual(
  protectScriptClosingTag(
    '</script>'
  ),
  '<\\/script>'
);

assert.strictEqual(
  protectStyleClosingTag(
    '</style>'
  ),
  '<\\/style>'
);

const policy =
  buildContentSecurityPolicy({
    allowScripts: false,
    allowForms: false
  });

assert.ok(
  policy.includes(
    "script-src 'none'"
  )
);

assert.ok(
  policy.includes(
    "form-action 'none'"
  )
);

assert.ok(
  policy.includes(
    "script-src-attr 'none'"
  )
);

console.log(
  'SUCCESS: Interactive runtime smoke test passed.'
);

console.log(
  'Sandbox:',
  buildSandboxPermissions({
    allowScripts: true
  })
);

console.log(
  'Document bytes:',
  Buffer.byteLength(
    documentHtml,
    'utf8'
  )
);
