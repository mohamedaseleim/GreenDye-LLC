const assert = require('assert');

const {
  buildInteractivePagePayload,
  buildInteractivePreviewPayload,
  normalizeSlug
} = require('../utils/interactivePagePayload');

const validCreate =
  buildInteractivePagePayload({
    slug: 'interactive-example',

    title: {
      en: 'Interactive example',
      ar: 'مثال تفاعلي'
    },

    description: {
      en: 'Example'
    },

    html: {
      en: '<main>Example</main>',
      ar: '<main>مثال</main>'
    },

    css: {
      en: 'main { color: green; }'
    },

    javascript: {
      en: 'document.body.dataset.ready = "yes";'
    },

    runtime: {
      allowScripts: true,
      allowForms: false,
      allowDownloads: false
    },

    isActive: true,
    showInHeader: true,
    showInFooter: false,
    menuOrder: 25
  });

assert.strictEqual(
  validCreate.slug,
  'interactive-example'
);

assert.strictEqual(
  validCreate.title.fr,
  ''
);

assert.strictEqual(
  validCreate.runtime.allowScripts,
  true
);

assert.strictEqual(
  validCreate.showInHeader,
  true
);

assert.strictEqual(
  validCreate.showInFooter,
  false
);

assert.strictEqual(
  validCreate.menuOrder,
  25
);

assert.strictEqual(
  normalizeSlug(
    '  Example-Slug  '
  ),
  'example-slug'
);

assert.throws(
  () =>
    buildInteractivePagePayload({
      slug: 'invalid slug',
      title: {
        en: 'Invalid'
      },
      html: {
        en: '<main>Invalid</main>'
      }
    }),
  /slug must use lowercase/
);

assert.throws(
  () =>
    buildInteractivePagePayload({
      slug: 'invalid-field',
      title: {
        en: 'Invalid'
      },
      html: {
        en: '<main>Invalid</main>'
      },
      author: '000000000000000000000001'
    }),
  /Protected fields cannot be supplied/
);

assert.throws(
  () =>
    buildInteractivePagePayload({
      slug: 'same-origin-attempt',
      title: {
        en: 'Invalid'
      },
      html: {
        en: '<main>Invalid</main>'
      },
      runtime: {
        allowScripts: true,
        allowSameOrigin: true
      }
    }),
  /Unsupported fields in runtime/
);

assert.throws(
  () =>
    buildInteractivePagePayload({
      slug: 'unknown-top-level',
      title: {
        en: 'Invalid'
      },
      html: {
        en: '<main>Invalid</main>'
      },
      unexpected: true
    }),
  /Unsupported fields in payload/
);

assert.throws(
  () =>
    buildInteractivePagePayload({
      slug: 'missing-content',
      title: {
        en: 'Missing HTML'
      },
      html: {
        en: ''
      }
    }),
  /localized HTML document is required/
);

const oversizedArabic =
  'أ'.repeat(100001);

assert.ok(
  Buffer.byteLength(
    oversizedArabic,
    'utf8'
  ) > 200000
);

assert.throws(
  () =>
    buildInteractivePagePayload({
      slug: 'oversized-javascript',
      title: {
        en: 'Oversized'
      },
      html: {
        en: '<main>Oversized</main>'
      },
      javascript: {
        ar: oversizedArabic
      }
    }),
  error =>
    error.statusCode === 413
    && /UTF-8 bytes/.test(
      error.message
    )
);

const invalidMenuOrders = [
  '25',
  -1,
  1.5,
  10001,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  null,
  {},
  []
];

for (
  const invalidMenuOrder
  of invalidMenuOrders
) {
  assert.throws(
    () =>
      buildInteractivePagePayload({
        slug: 'invalid-menu-order',
        title: {
          en: 'Invalid menu order'
        },
        html: {
          en: '<main>Invalid</main>'
        },
        menuOrder: invalidMenuOrder
      }),
    /menuOrder must be an integer/
  );
}

assert.throws(
  () =>
    buildInteractivePagePayload({
      slug: 'invalid-header-option',
      title: {
        en: 'Invalid header option'
      },
      html: {
        en: '<main>Invalid</main>'
      },
      showInHeader: 'true'
    }),
  /showInHeader must be a boolean/
);

assert.throws(
  () =>
    buildInteractivePagePayload({
      slug: 'invalid-footer-option',
      title: {
        en: 'Invalid footer option'
      },
      html: {
        en: '<main>Invalid</main>'
      },
      showInFooter: 1
    }),
  /showInFooter must be a boolean/
);

const preview =
  buildInteractivePreviewPayload({
    title: {
      en: 'Preview'
    },

    html: {
      en: '<main>Preview</main>'
    },

    css: {
      en: ''
    },

    javascript: {
      en: ''
    },

    language: 'en'
  });

assert.strictEqual(
  preview.language,
  'en'
);

assert.deepStrictEqual(
  preview.runtime,
  {
    allowScripts: true,
    allowForms: false,
    allowDownloads: false
  }
);

assert.throws(
  () =>
    buildInteractivePreviewPayload({
      title: {
        en: 'Preview'
      },
      html: {
        en: '<main>Preview</main>'
      },
      language: 'de'
    }),
  /language must be en, ar, or fr/
);

const update =
  buildInteractivePagePayload(
    {
      title: {
        fr: 'Mise à jour'
      },

      runtime: {
        allowForms: true
      },

      showInHeader: false,
      showInFooter: true,
      menuOrder: 75
    },
    {
      mode: 'update',
      requireContent: false
    }
  );

assert.strictEqual(
  update.title.fr,
  'Mise à jour'
);

assert.strictEqual(
  update.title.en,
  undefined
);

assert.strictEqual(
  update.title.ar,
  undefined
);

assert.deepStrictEqual(
  Object.keys(update.title),
  ['fr']
);

assert.strictEqual(
  update.runtime.allowForms,
  true
);

assert.strictEqual(
  update.slug,
  undefined
);

assert.strictEqual(
  update.showInHeader,
  false
);

assert.strictEqual(
  update.showInFooter,
  true
);

assert.strictEqual(
  update.menuOrder,
  75
);

console.log(
  'SUCCESS: Interactive payload security '
  + 'smoke test passed.'
);

console.log(
  'Validated fields:',
  Object.keys(validCreate).join(', ')
);
