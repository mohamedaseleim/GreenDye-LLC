const assert = require('assert');

const InteractivePage = require(
  '../models/InteractivePage'
);

const controller = require(
  '../controllers/interactivePageController'
);

const createResponse = () => ({
  statusCode: 200,
  body: undefined,

  status(code) {
    this.statusCode = code;
    return this;
  },

  json(value) {
    this.body = value;
    return this;
  }
});

const invoke = async ({
  slug = 'public-runtime-test',
  language = 'en'
} = {}) => {
  const req = {
    params: {
      slug
    },
    query: {
      language
    }
  };

  const res =
    createResponse();

  let forwardedError;

  await controller
    .getPublishedInteractivePage(
      req,
      res,
      error => {
        forwardedError = error;
      }
    );

  return {
    res,
    error: forwardedError
  };
};

(async () => {
  let databaseQuery;
  let selectedFields;

  const page = {
    _id:
      '000000000000000000000301',

    slug:
      'public-runtime-test',

    title: {
      en: 'English title',
      ar: 'العنوان العربي',
      fr: 'Titre français'
    },

    description: {
      en: 'English description',
      ar: 'الوصف العربي',
      fr: 'Description française'
    },

    html: {
      en:
        '<main><button id="run">'
        + 'Run</button></main>',

      ar:
        '<main>العربية</main>',

      fr:
        '<main>Français</main>'
    },

    css: {
      en:
        'main { color: green; }',
      ar: '',
      fr: ''
    },

    javascript: {
      en:
        'document.body.dataset.ready'
        + ' = "yes";',
      ar: '',
      fr: ''
    },

    runtime: {
      allowScripts: true,
      allowForms: false,
      allowDownloads: false
    },

    version: 7,

    publishedAt:
      new Date(
        '2026-09-24T20:00:00.000Z'
      ),

    updatedAt:
      new Date(
        '2026-09-24T20:01:00.000Z'
      )
  };

  InteractivePage.findOne =
    query => {
      databaseQuery = query;

      return {
        async select(fields) {
          selectedFields = fields;
          return page;
        }
      };
    };

  const englishResult =
    await invoke({
      language: 'en'
    });

  if (englishResult.error) {
    throw englishResult.error;
  }

  assert.strictEqual(
    englishResult.res.statusCode,
    200
  );

  assert.deepStrictEqual(
    databaseQuery,
    {
      slug: 'public-runtime-test',
      status: 'published',
      isActive: true
    }
  );

  assert.ok(
    selectedFields.includes('html')
  );

  assert.ok(
    selectedFields.includes(
      'javascript'
    )
  );

  assert.ok(
    !selectedFields.includes('author')
  );

  const english =
    englishResult.res.body.data;

  assert.strictEqual(
    english.slug,
    'public-runtime-test'
  );

  assert.strictEqual(
    english.language,
    'en'
  );

  assert.strictEqual(
    english.title,
    'English title'
  );

  assert.strictEqual(
    english.description,
    'English description'
  );

  assert.strictEqual(
    english.sandbox,
    'allow-scripts'
  );

  assert.strictEqual(
    english.policy.network,
    false
  );

  assert.strictEqual(
    english.policy.sameOrigin,
    false
  );

  assert.strictEqual(
    english.policy.scripts,
    true
  );

  assert.strictEqual(
    english.policy.forms,
    false
  );

  assert.strictEqual(
    english.policy.downloads,
    false
  );

  assert.ok(
    english.document.startsWith(
      '<!doctype html>'
    )
  );

  assert.ok(
    english.document.includes(
      "connect-src 'none'"
    )
  );

  assert.ok(
    english.document.includes(
      "script-src-attr 'none'"
    )
  );

  assert.ok(
    !english.sandbox.includes(
      'allow-same-origin'
    )
  );

  for (
    const protectedField
    of [
      'html',
      'css',
      'javascript',
      'runtime',
      'author',
      'lastEditedBy',
      'status',
      'isActive',
      '_id'
    ]
  ) {
    assert.strictEqual(
      Object.prototype.hasOwnProperty.call(
        english,
        protectedField
      ),
      false,
      `${protectedField} must not be public`
    );
  }

  const arabicResult =
    await invoke({
      language: 'ar'
    });

  if (arabicResult.error) {
    throw arabicResult.error;
  }

  assert.strictEqual(
    arabicResult.res.body.data.language,
    'ar'
  );

  assert.strictEqual(
    arabicResult.res.body.data.title,
    'العنوان العربي'
  );

  assert.ok(
    arabicResult.res.body.data.document
      .includes('العربية')
  );

  const invalidLanguage =
    await invoke({
      language: 'de'
    });

  assert.strictEqual(
    invalidLanguage.error,
    undefined
  );

  assert.strictEqual(
    invalidLanguage.res.statusCode,
    400
  );

  assert.strictEqual(
    invalidLanguage.res.body.message,
    'Invalid interactive page language'
  );

  const invalidSlug =
    await invoke({
      slug: 'INVALID SLUG',
      language: 'en'
    });

  assert.strictEqual(
    invalidSlug.error,
    undefined
  );

  assert.strictEqual(
    invalidSlug.res.statusCode,
    400
  );

  assert.strictEqual(
    invalidSlug.res.body.message,
    'Invalid interactive page slug'
  );

  console.log(
    'SUCCESS: Public Interactive Page '
    + 'runtime smoke test passed.'
  );

  console.log(
    'Sandbox:',
    english.sandbox
  );

  console.log(
    'Language:',
    english.language
  );

  console.log(
    'Document bytes:',
    Buffer.byteLength(
      english.document,
      'utf8'
    )
  );
})().catch(error => {
  console.error(
    'FAILED:',
    error.stack || error.message
  );

  process.exit(1);
});
