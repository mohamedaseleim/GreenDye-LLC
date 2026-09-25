const {
  INTERACTIVE_LANGUAGES,
  INTERACTIVE_PAGE_LIMITS
} = require('../models/InteractivePage');

const TOP_LEVEL_FIELDS = Object.freeze([
  'slug',
  'title',
  'description',
  'html',
  'css',
  'javascript',
  'status',
  'isActive',
  'showInHeader',
  'showInFooter',
  'menuOrder',
  'runtime'
]);

const CREATE_FIELDS = Object.freeze([
  'slug',
  'title',
  'description',
  'html',
  'css',
  'javascript',
  'isActive',
  'showInHeader',
  'showInFooter',
  'menuOrder',
  'runtime'
]);

const UPDATE_FIELDS = Object.freeze([
  'slug',
  'title',
  'description',
  'html',
  'css',
  'javascript',
  'isActive',
  'showInHeader',
  'showInFooter',
  'menuOrder',
  'runtime'
]);

const RUNTIME_FIELDS = Object.freeze([
  'allowScripts',
  'allowForms',
  'allowDownloads'
]);

const PROTECTED_FIELDS = Object.freeze([
  '_id',
  '__v',
  'author',
  'lastEditedBy',
  'publishedAt',
  'version',
  'createdAt',
  'updatedAt',
  'allowSameOrigin'
]);

const DANGEROUS_KEYS = Object.freeze([
  '__proto__',
  'prototype',
  'constructor'
]);

const LOCALIZED_LIMITS = Object.freeze({
  title: 180,
  description: 500,
  html: INTERACTIVE_PAGE_LIMITS.html,
  css: INTERACTIVE_PAGE_LIMITS.css,
  javascript:
    INTERACTIVE_PAGE_LIMITS.javascript
});

const SLUG_PATTERN =
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const createPayloadError = (
  message,
  statusCode = 400,
  details = undefined
) => {
  const error = new Error(message);

  error.statusCode = statusCode;

  if (details !== undefined) {
    error.details = details;
  }

  return error;
};

const isPlainObject = (value) => {
  if (
    value === null
    || typeof value !== 'object'
    || Array.isArray(value)
  ) {
    return false;
  }

  const prototype =
    Object.getPrototypeOf(value);

  return (
    prototype === Object.prototype
    || prototype === null
  );
};

const assertNoDangerousKeys = (
  value,
  path = 'payload'
) => {
  if (Array.isArray(value)) {
    value.forEach(
      (item, index) =>
        assertNoDangerousKeys(
          item,
          `${path}[${index}]`
        )
    );

    return;
  }

  if (!isPlainObject(value)) {
    return;
  }

  for (
    const key of Object.keys(value)
  ) {
    if (
      DANGEROUS_KEYS.includes(key)
      || key.startsWith('$')
      || key.includes('.')
    ) {
      throw createPayloadError(
        `Unsafe field name at ${path}.${key}`
      );
    }

    assertNoDangerousKeys(
      value[key],
      `${path}.${key}`
    );
  }
};

const assertAllowedKeys = (
  value,
  allowedKeys,
  path
) => {
  if (!isPlainObject(value)) {
    throw createPayloadError(
      `${path} must be an object`
    );
  }

  const unknownKeys =
    Object.keys(value).filter(
      key => !allowedKeys.includes(key)
    );

  if (unknownKeys.length > 0) {
    throw createPayloadError(
      `Unsupported fields in ${path}: `
      + unknownKeys.join(', ')
    );
  }
};

const normalizeString = (
  value,
  path,
  maximumBytes,
  {
    trim = false
  } = {}
) => {
  if (
    value === undefined
    || value === null
  ) {
    return '';
  }

  if (typeof value !== 'string') {
    throw createPayloadError(
      `${path} must be a string`
    );
  }

  const normalized =
    trim
      ? value.trim()
      : value;

  const bytes =
    Buffer.byteLength(
      normalized,
      'utf8'
    );

  if (bytes > maximumBytes) {
    throw createPayloadError(
      `${path} exceeds ${maximumBytes} UTF-8 bytes`,
      413,
      {
        path,
        maximumBytes,
        actualBytes: bytes
      }
    );
  }

  return normalized;
};

const normalizeLocalizedField = (
  value,
  fieldName,
  {
    preserveMissing = false
  } = {}
) => {
  if (
    value === undefined
    || value === null
  ) {
    return undefined;
  }

  assertAllowedKeys(
    value,
    INTERACTIVE_LANGUAGES,
    fieldName
  );

  const maximumBytes =
    LOCALIZED_LIMITS[fieldName];

  const normalized = {};

  for (
    const language
    of INTERACTIVE_LANGUAGES
  ) {
    if (
      preserveMissing
      && value[language] === undefined
    ) {
      continue;
    }

    normalized[language] =
      normalizeString(
        value[language],
        `${fieldName}.${language}`,
        maximumBytes,
        {
          trim:
            fieldName === 'title'
            || fieldName === 'description'
        }
      );
  }

  return normalized;
};

const normalizeSlug = (value) => {
  const slug =
    normalizeString(
      value,
      'slug',
      120,
      {
        trim: true
      }
    ).toLowerCase();

  if (!slug) {
    throw createPayloadError(
      'slug is required'
    );
  }

  if (
    slug.length < 2
    || !SLUG_PATTERN.test(slug)
  ) {
    throw createPayloadError(
      'slug must use lowercase letters, '
      + 'numbers, and single hyphens'
    );
  }

  return slug;
};

const normalizeBoolean = (
  value,
  path
) => {
  if (typeof value !== 'boolean') {
    throw createPayloadError(
      `${path} must be a boolean`
    );
  }

  return value;
};

const normalizeMenuOrder = value => {
  if (
    typeof value !== 'number'
    || !Number.isInteger(value)
    || value < 0
    || value > 10000
  ) {
    throw createPayloadError(
      'menuOrder must be an integer '
      + 'between 0 and 10000'
    );
  }

  return value;
};

const normalizeRuntime = (value) => {
  if (
    value === undefined
    || value === null
  ) {
    return undefined;
  }

  assertAllowedKeys(
    value,
    RUNTIME_FIELDS,
    'runtime'
  );

  const runtime = {};

  for (
    const field of RUNTIME_FIELDS
  ) {
    if (value[field] !== undefined) {
      runtime[field] =
        normalizeBoolean(
          value[field],
          `runtime.${field}`
        );
    }
  }

  return runtime;
};

const assertRequiredLocalizedContent = (
  payload
) => {
  const hasTitle =
    INTERACTIVE_LANGUAGES.some(
      language =>
        typeof payload.title?.[language]
          === 'string'
        && payload.title[language].trim()
    );

  if (!hasTitle) {
    throw createPayloadError(
      'At least one localized title is required'
    );
  }

  const hasHtml =
    INTERACTIVE_LANGUAGES.some(
      language =>
        typeof payload.html?.[language]
          === 'string'
        && payload.html[language].trim()
    );

  if (!hasHtml) {
    throw createPayloadError(
      'At least one localized HTML document '
      + 'is required'
    );
  }
};

const rejectProtectedFields = (
  source
) => {
  const protectedFields =
    Object.keys(source).filter(
      key => PROTECTED_FIELDS.includes(key)
    );

  if (protectedFields.length > 0) {
    throw createPayloadError(
      'Protected fields cannot be supplied: '
      + protectedFields.join(', ')
    );
  }
};

const buildInteractivePagePayload = (
  body,
  {
    mode = 'create',
    requireContent = mode === 'create'
  } = {}
) => {
  if (!isPlainObject(body)) {
    throw createPayloadError(
      'Request body must be a plain object'
    );
  }

  assertNoDangerousKeys(body);
  rejectProtectedFields(body);

  const allowedFields =
    mode === 'update'
      ? UPDATE_FIELDS
      : CREATE_FIELDS;

  assertAllowedKeys(
    body,
    allowedFields,
    'payload'
  );

  const payload = {};

  if (
    mode === 'create'
    || body.slug !== undefined
  ) {
    payload.slug =
      normalizeSlug(body.slug);
  }

  for (
    const field of [
      'title',
      'description',
      'html',
      'css',
      'javascript'
    ]
  ) {
    const normalized =
      normalizeLocalizedField(
        body[field],
        field,
        {
          preserveMissing:
            mode === 'update'
        }
      );

    if (normalized !== undefined) {
      payload[field] = normalized;
    }
  }

  if (body.isActive !== undefined) {
    payload.isActive =
      normalizeBoolean(
        body.isActive,
        'isActive'
      );
  }

  for (
    const field
    of [
      'showInHeader',
      'showInFooter'
    ]
  ) {
    if (body[field] !== undefined) {
      payload[field] =
        normalizeBoolean(
          body[field],
          field
        );
    }
  }

  if (body.menuOrder !== undefined) {
    payload.menuOrder =
      normalizeMenuOrder(
        body.menuOrder
      );
  }

  const runtime =
    normalizeRuntime(body.runtime);

  if (runtime !== undefined) {
    payload.runtime = runtime;
  }

  if (requireContent) {
    assertRequiredLocalizedContent(
      payload
    );
  }

  return payload;
};

const buildInteractivePreviewPayload = (
  body
) => {
  if (!isPlainObject(body)) {
    throw createPayloadError(
      'Request body must be a plain object'
    );
  }

  assertNoDangerousKeys(body);

  const allowedFields = [
    'title',
    'html',
    'css',
    'javascript',
    'runtime',
    'language'
  ];

  assertAllowedKeys(
    body,
    allowedFields,
    'preview payload'
  );

  const payload = {};

  for (
    const field of [
      'title',
      'html',
      'css',
      'javascript'
    ]
  ) {
    const normalized =
      normalizeLocalizedField(
        body[field],
        field
      );

    if (normalized !== undefined) {
      payload[field] = normalized;
    }
  }

  const runtime =
    normalizeRuntime(body.runtime);

  payload.runtime =
    runtime || {
      allowScripts: true,
      allowForms: false,
      allowDownloads: false
    };

  const language =
    normalizeString(
      body.language || 'en',
      'language',
      8,
      {
        trim: true
      }
    ).toLowerCase();

  if (
    !INTERACTIVE_LANGUAGES.includes(
      language
    )
  ) {
    throw createPayloadError(
      'language must be en, ar, or fr'
    );
  }

  payload.language = language;

  assertRequiredLocalizedContent(
    payload
  );

  return payload;
};

module.exports = {
  CREATE_FIELDS,
  DANGEROUS_KEYS,
  LOCALIZED_LIMITS,
  PROTECTED_FIELDS,
  RUNTIME_FIELDS,
  TOP_LEVEL_FIELDS,
  UPDATE_FIELDS,
  assertAllowedKeys,
  assertNoDangerousKeys,
  assertRequiredLocalizedContent,
  buildInteractivePagePayload,
  buildInteractivePreviewPayload,
  createPayloadError,
  isPlainObject,
  normalizeBoolean,
  normalizeLocalizedField,
  normalizeMenuOrder,
  normalizeRuntime,
  normalizeSlug,
  normalizeString,
  rejectProtectedFields
};
