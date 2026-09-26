const Page = require('../models/Page');
const InteractivePage = require(
  '../models/InteractivePage'
);
const mongoSanitize = require('mongo-sanitize');

const normalizeMenuOrder = value =>
  Number.isFinite(value)
    ? value
    : 0;

const navigationItem = (
  page,
  pageType
) => ({
  _id: page._id,
  slug: page.slug,
  title: page.title || {},
  menuOrder:
    normalizeMenuOrder(
      page.menuOrder
    ),
  pageType,
  path:
    pageType === 'interactive'
      ? `/interactive/${page.slug}`
      : `/${page.slug}`
});

const compareNavigationItems = (
  left,
  right
) => {
  const orderDifference =
    left.menuOrder - right.menuOrder;

  if (orderDifference !== 0) {
    return orderDifference;
  }

  const slugDifference =
    String(left.slug || '')
      .localeCompare(
        String(right.slug || '')
      );

  if (slugDifference !== 0) {
    return slugDifference;
  }

  return String(left.pageType)
    .localeCompare(
      String(right.pageType)
    );
};

// @desc    Get all published pages for navigation
// @route   GET /api/pages
// @access  Public
exports.getPublishedPages = async (
  req,
  res,
  next
) => {
  try {
    const {
      location
    } = mongoSanitize(
      req.query || {}
    );

    if (
      location !== undefined
      && ![
        'header',
        'footer'
      ].includes(location)
    ) {
      return res.status(400).json({
        success: false,
        message:
          'Invalid navigation location'
      });
    }

    const query = {
      status: 'published',
      isActive: true
    };

    if (location === 'header') {
      query.showInHeader = true;
    }

    if (location === 'footer') {
      query.showInFooter = true;
    }

    const standardPages =
      await Page.find(query)
        .select(
          'slug title menuOrder '
          + 'showInHeader showInFooter'
        )
        .sort({
          menuOrder: 1,
          createdAt: -1
        })
        .lean();

    if (!location) {
      return res.status(200).json({
        success: true,
        count: standardPages.length,
        data: standardPages
      });
    }

    const interactivePages =
      await InteractivePage.find(query)
        .select(
          'slug title menuOrder '
          + 'showInHeader showInFooter'
        )
        .sort({
          menuOrder: 1,
          createdAt: -1
        })
        .lean();

    const pages = [
      ...standardPages.map(
        page =>
          navigationItem(
            page,
            'standard'
          )
      ),
      ...interactivePages.map(
        page =>
          navigationItem(
            page,
            'interactive'
          )
      )
    ].sort(
      compareNavigationItems
    );

    return res.status(200).json({
      success: true,
      count: pages.length,
      data: pages
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get public page by slug
// @route   GET /api/pages/:slug
// @access  Public
exports.getPublicPage = async (req, res, next) => {
  try {
    const slug = mongoSanitize(req.params.slug);
    
    const page = await Page.findOne({ 
      slug: slug, 
      status: 'published',
      isActive: true
    }).select('-__v -author -lastEditedBy -version -createdAt -updatedAt');

    if (!page) {
      return res.status(404).json({
        success: false,
        message: 'Page not found'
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
