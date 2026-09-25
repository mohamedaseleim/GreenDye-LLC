const mongoose = require('mongoose');

const InteractivePage = require(
  '../models/InteractivePage'
);

const AuditTrail = require(
  '../models/AuditTrail'
);

const {
  buildInteractivePagePayload,
  buildInteractivePreviewPayload
} = require(
  '../utils/interactivePagePayload'
);

const {
  buildContentSecurityPolicy,
  buildInteractiveDocument,
  buildSandboxPermissions
} = require(
  '../utils/buildInteractiveDocument'
);

const PUBLIC_FIELDS = [
  'slug',
  'title',
  'description',
  'html',
  'css',
  'javascript',
  'runtime',
  'version',
  'publishedAt',
  'updatedAt'
].join(' ');

const createHttpError = (
  message,
  statusCode
) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const assertValidObjectId = (id) => {
  if (!mongoose.isValidObjectId(id)) {
    throw createHttpError(
      'Invalid interactive page identifier',
      400
    );
  }
};

const getUserId = (req) =>
  req.user?.id || req.user?._id;

const audit = async (
  req,
  action,
  page,
  metadata = {}
) => {
  const userId = getUserId(req);

  if (!userId) {
    throw createHttpError(
      'Authenticated user is missing',
      401
    );
  }

  await AuditTrail.create({
    user: userId,
    action,
    resourceType: 'InteractivePage',
    resourceId: page?._id,
    details: page?.slug
      ? `${action}: ${page.slug}`
      : action,
    metadata,
    ipAddress: req.ip
  });
};

const mergeLocalizedFields = (
  page,
  payload
) => {
  for (
    const field of [
      'title',
      'description',
      'html',
      'css',
      'javascript'
    ]
  ) {
    if (payload[field] === undefined) {
      continue;
    }

    page.set(
      field,
      {
        ...(page[field]?.toObject?.()
          || page[field]
          || {}),
        ...payload[field]
      }
    );
  }
};

const setScalarFields = (
  page,
  payload
) => {
  for (
    const field of [
      'slug',
      'isActive',
      'showInHeader',
      'showInFooter',
      'menuOrder'
    ]
  ) {
    if (payload[field] !== undefined) {
      page.set(field, payload[field]);
    }
  }

  if (payload.runtime !== undefined) {
    page.set(
      'runtime',
      {
        ...(page.runtime?.toObject?.()
          || page.runtime
          || {}),
        ...payload.runtime
      }
    );
  }
};

exports.getAllInteractivePages =
  async (req, res, next) => {
    try {
      const pageNumber = Math.max(
        Number.parseInt(req.query.page, 10) || 1,
        1
      );

      const pageSize = Math.min(
        Math.max(
          Number.parseInt(
            req.query.limit,
            10
          ) || 20,
          1
        ),
        100
      );

      const query = {};

      if (
        ['draft', 'published', 'archived']
          .includes(req.query.status)
      ) {
        query.status = req.query.status;
      }

      if (
        req.query.isActive === 'true'
        || req.query.isActive === 'false'
      ) {
        query.isActive =
          req.query.isActive === 'true';
      }

      const skip =
        (pageNumber - 1) * pageSize;

      const [pages, total] =
        await Promise.all([
          InteractivePage.find(query)
            .sort({ updatedAt: -1 })
            .skip(skip)
            .limit(pageSize),
          InteractivePage.countDocuments(query)
        ]);

      res.status(200).json({
        success: true,
        count: pages.length,
        total,
        page: pageNumber,
        pages: Math.ceil(total / pageSize),
        data: pages
      });
    } catch (error) {
      next(error);
    }
  };

exports.getInteractivePage =
  async (req, res, next) => {
    try {
      assertValidObjectId(req.params.id);

      const page =
        await InteractivePage.findById(
          req.params.id
        );

      if (!page) {
        return res.status(404).json({
          success: false,
          message: 'Interactive page not found'
        });
      }

      res.status(200).json({
        success: true,
        data: page
      });
    } catch (error) {
      next(error);
    }
  };

exports.previewInteractivePage =
  async (req, res, next) => {
    try {
      const payload =
        buildInteractivePreviewPayload(
          req.body
        );

      const document =
        buildInteractiveDocument(payload);

      const sandbox =
        buildSandboxPermissions(
          payload.runtime
        );

      const contentSecurityPolicy =
        buildContentSecurityPolicy(
          payload.runtime
        );

      await AuditTrail.create({
        user: getUserId(req),
        action: 'interactive_page.previewed',
        resourceType: 'InteractivePage',
        details:
          'Previewed an interactive page draft',
        metadata: {
          language: payload.language,
          sandbox,
          documentBytes:
            Buffer.byteLength(
              document,
              'utf8'
            )
        },
        ipAddress: req.ip
      });

      res.status(200).json({
        success: true,
        data: {
          document,
          sandbox,
          language: payload.language,
          contentSecurityPolicy,
          policy: {
            network: false,
            sameOrigin: false,
            scripts:
              payload.runtime.allowScripts
              !== false,
            forms:
              payload.runtime.allowForms
              === true,
            downloads:
              payload.runtime.allowDownloads
              === true
          }
        }
      });
    } catch (error) {
      next(error);
    }
  };

exports.createInteractivePage =
  async (req, res, next) => {
    try {
      const userId = getUserId(req);

      if (!userId) {
        throw createHttpError(
          'Authenticated user is missing',
          401
        );
      }

      const payload =
        buildInteractivePagePayload(
          req.body,
          {
            mode: 'create',
            requireContent: true
          }
        );

      const page =
        await InteractivePage.create({
          ...payload,
          status: 'draft',
          author: userId,
          lastEditedBy: userId
        });

      await audit(
        req,
        'interactive_page.created',
        page,
        {
          version: page.version
        }
      );

      res.status(201).json({
        success: true,
        message:
          'Interactive page created successfully',
        data: page
      });
    } catch (error) {
      next(error);
    }
  };

exports.updateInteractivePage =
  async (req, res, next) => {
    try {
      assertValidObjectId(req.params.id);

      const page =
        await InteractivePage.findById(
          req.params.id
        );

      if (!page) {
        return res.status(404).json({
          success: false,
          message: 'Interactive page not found'
        });
      }

      const payload =
        buildInteractivePagePayload(
          req.body,
          {
            mode: 'update',
            requireContent: false
          }
        );

      mergeLocalizedFields(
        page,
        payload
      );

      setScalarFields(
        page,
        payload
      );

      page.lastEditedBy =
        getUserId(req);

      page.version += 1;

      await page.save();

      await audit(
        req,
        'interactive_page.updated',
        page,
        {
          version: page.version,
          fields: Object.keys(payload)
        }
      );

      res.status(200).json({
        success: true,
        message:
          'Interactive page updated successfully',
        data: page
      });
    } catch (error) {
      next(error);
    }
  };

exports.deleteInteractivePage =
  async (req, res, next) => {
    try {
      assertValidObjectId(req.params.id);

      const page =
        await InteractivePage.findById(
          req.params.id
        );

      if (!page) {
        return res.status(404).json({
          success: false,
          message: 'Interactive page not found'
        });
      }

      await audit(
        req,
        'interactive_page.deleted',
        page,
        {
          version: page.version
        }
      );

      await page.deleteOne();

      res.status(200).json({
        success: true,
        message:
          'Interactive page deleted successfully'
      });
    } catch (error) {
      next(error);
    }
  };

exports.publishInteractivePage =
  async (req, res, next) => {
    try {
      assertValidObjectId(req.params.id);

      const page =
        await InteractivePage.findById(
          req.params.id
        );

      if (!page) {
        return res.status(404).json({
          success: false,
          message: 'Interactive page not found'
        });
      }

      page.status = 'published';
      page.isActive = true;
      page.lastEditedBy = getUserId(req);
      page.version += 1;

      await page.save();

      await audit(
        req,
        'interactive_page.published',
        page,
        {
          version: page.version
        }
      );

      res.status(200).json({
        success: true,
        message:
          'Interactive page published successfully',
        data: page
      });
    } catch (error) {
      next(error);
    }
  };

exports.unpublishInteractivePage =
  async (req, res, next) => {
    try {
      assertValidObjectId(req.params.id);

      const page =
        await InteractivePage.findById(
          req.params.id
        );

      if (!page) {
        return res.status(404).json({
          success: false,
          message: 'Interactive page not found'
        });
      }

      page.status = 'draft';
      page.lastEditedBy = getUserId(req);
      page.version += 1;

      await page.save();

      await audit(
        req,
        'interactive_page.unpublished',
        page,
        {
          version: page.version
        }
      );

      res.status(200).json({
        success: true,
        message:
          'Interactive page unpublished successfully',
        data: page
      });
    } catch (error) {
      next(error);
    }
  };

exports.getPublishedInteractivePage =
  async (req, res, next) => {
    try {
      const slug =
        String(req.params.slug || '')
          .trim()
          .toLowerCase();

      if (
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/
          .test(slug)
      ) {
        return res.status(400).json({
          success: false,
          message: 'Invalid interactive page slug'
        });
      }

      const requestedLanguage =
        String(
          req.query.language || 'en'
        )
          .trim()
          .toLowerCase();

      if (
        ![
          'en',
          'ar',
          'fr'
        ].includes(requestedLanguage)
      ) {
        return res.status(400).json({
          success: false,
          message:
            'Invalid interactive page language'
        });
      }

      const page =
        await InteractivePage.findOne({
          slug,
          status: 'published',
          isActive: true
        }).select(PUBLIC_FIELDS);

      if (!page) {
        return res.status(404).json({
          success: false,
          message: 'Interactive page not found'
        });
      }

      const source =
        typeof page.toObject === 'function'
          ? page.toObject()
          : page;

      const localizedValue = field => {
        const values =
          source[field] || {};

        return (
          values[requestedLanguage]
          || values.en
          || values.ar
          || values.fr
          || ''
        );
      };

      const runtime = {
        allowScripts:
          source.runtime?.allowScripts
          !== false,

        allowForms:
          source.runtime?.allowForms
          === true,

        allowDownloads:
          source.runtime?.allowDownloads
          === true
      };

      const runtimePayload = {
        title: source.title || {},
        html: source.html || {},
        css: source.css || {},
        javascript:
          source.javascript || {},
        runtime,
        language: requestedLanguage
      };

      const document =
        buildInteractiveDocument(
          runtimePayload
        );

      const sandbox =
        buildSandboxPermissions(
          runtime
        );

      const contentSecurityPolicy =
        buildContentSecurityPolicy(
          runtime
        );

      if (
        sandbox
          .split(/\s+/)
          .includes('allow-same-origin')
      ) {
        throw createHttpError(
          'Unsafe sandbox configuration',
          500
        );
      }

      res.status(200).json({
        success: true,
        data: {
          slug: source.slug,
          title:
            localizedValue('title'),
          description:
            localizedValue(
              'description'
            ),
          language:
            requestedLanguage,
          document,
          sandbox,
          contentSecurityPolicy,
          policy: {
            network: false,
            sameOrigin: false,
            scripts:
              runtime.allowScripts,
            forms:
              runtime.allowForms,
            downloads:
              runtime.allowDownloads
          },
          version: source.version,
          publishedAt:
            source.publishedAt,
          updatedAt:
            source.updatedAt
        }
      });
    } catch (error) {
      next(error);
    }
  };
