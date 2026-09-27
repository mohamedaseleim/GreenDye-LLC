const mongoose = require('mongoose');

const INTERACTIVE_LANGUAGES = Object.freeze([
  'en',
  'ar',
  'fr'
]);

const INTERACTIVE_PAGE_STATUS = Object.freeze([
  'draft',
  'published',
  'archived'
]);

const MAX_HTML_LENGTH = 300000;
const MAX_CSS_LENGTH = 200000;
const MAX_JAVASCRIPT_LENGTH = 200000;

const localizedStringSchema = (
  maxLength,
  fieldName
) => ({
  en: {
    type: String,
    default: '',
    maxlength: [
      maxLength,
      `${fieldName}.en exceeds the allowed limit`
    ]
  },
  ar: {
    type: String,
    default: '',
    maxlength: [
      maxLength,
      `${fieldName}.ar exceeds the allowed limit`
    ]
  },
  fr: {
    type: String,
    default: '',
    maxlength: [
      maxLength,
      `${fieldName}.fr exceeds the allowed limit`
    ]
  }
});

const InteractivePageSchema =
  new mongoose.Schema(
    {
      slug: {
        type: String,
        required: true,
        unique: true,
        index: true,
        trim: true,
        lowercase: true,
        minlength: 2,
        maxlength: 120,
        match: [
          /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
          'Slug must use lowercase letters, numbers, and hyphens'
        ]
      },

      title: localizedStringSchema(
        180,
        'title'
      ),

      description: localizedStringSchema(
        500,
        'description'
      ),

      html: localizedStringSchema(
        MAX_HTML_LENGTH,
        'html'
      ),

      css: localizedStringSchema(
        MAX_CSS_LENGTH,
        'css'
      ),

      javascript: localizedStringSchema(
        MAX_JAVASCRIPT_LENGTH,
        'javascript'
      ),

      status: {
        type: String,
        enum: INTERACTIVE_PAGE_STATUS,
        default: 'draft',
        index: true
      },

      isActive: {
        type: Boolean,
        default: true,
        index: true
      },

      showInHeader: {
        type: Boolean,
        default: false,
        index: true
      },

      showInFooter: {
        type: Boolean,
        default: false,
        index: true
      },

      menuOrder: {
        type: Number,
        default: 0,
        min: 0,
        max: 10000
      },

      version: {
        type: Number,
        min: 1,
        default: 1
      },

      runtime: {
        allowScripts: {
          type: Boolean,
          default: true
        },

        allowForms: {
          type: Boolean,
          default: false
        },

        allowDownloads: {
          type: Boolean,
          default: false
        }
      },

      publishedAt: {
        type: Date,
        default: null
      },

      author: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
      },

      lastEditedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
      }
    },
    {
      timestamps: true,
      minimize: false
    }
  );

InteractivePageSchema.index({
  status: 1,
  isActive: 1,
  updatedAt: -1
});

InteractivePageSchema.index({
  publishedAt: -1
});

InteractivePageSchema.pre(
  'validate',
  function validateLocalizedContent(next) {
    const page = this;

    const hasTitle =
      INTERACTIVE_LANGUAGES.some(
        language =>
          typeof page.title?.[language] === 'string'
          && page.title[language].trim()
      );

    if (!hasTitle) {
      return next(
        new Error(
          'At least one localized title is required'
        )
      );
    }

    const hasHtml =
      INTERACTIVE_LANGUAGES.some(
        language =>
          typeof page.html?.[language] === 'string'
          && page.html[language].trim()
      );

    if (!hasHtml) {
      return next(
        new Error(
          'At least one localized HTML document is required'
        )
      );
    }

    next();
  }
);

InteractivePageSchema.pre(
  'save',
  function maintainPublishedState(next) {
    if (
      this.isModified('status')
      && this.status === 'published'
      && !this.publishedAt
    ) {
      this.publishedAt = new Date();
    }

    if (
      this.isModified('status')
      && this.status !== 'published'
    ) {
      this.publishedAt = null;
    }

    next();
  }
);

module.exports = mongoose.model(
  'InteractivePage',
  InteractivePageSchema
);

module.exports.INTERACTIVE_LANGUAGES =
  INTERACTIVE_LANGUAGES;

module.exports.INTERACTIVE_PAGE_STATUS =
  INTERACTIVE_PAGE_STATUS;

module.exports.INTERACTIVE_PAGE_LIMITS =
  Object.freeze({
    html: MAX_HTML_LENGTH,
    css: MAX_CSS_LENGTH,
    javascript: MAX_JAVASCRIPT_LENGTH
  });
