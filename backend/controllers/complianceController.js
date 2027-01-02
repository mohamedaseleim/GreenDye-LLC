// Records that show the compliance policy is applied: reviews of the list
// of excluded countries (the policy promises one at least every three
// months) and the count of requests refused because of their country.

const SystemSettings = require('../models/SystemSettings');
const ComplianceReview = require('../models/ComplianceReview');
const ComplianceRefusal = require('../models/ComplianceRefusal');
const { audit } = require('../utils/audit');
const { withTransaction } = require('../utils/transaction');
const { getRestrictedCountries } = require('../utils/compliance');

const REVIEW_EVERY_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
const NOTE_MAX = 1000;

const noteOf = body => (typeof body?.note === 'string' ? body.note.trim() : '');

// How long ago the list was last reviewed, and whether a review is due.
const reviewStatus = (reviewedAt, countryCount, now = new Date()) => {
  const days = reviewedAt ? Math.floor((now - new Date(reviewedAt)) / DAY_MS) : null;
  return {
    reviewedAt: reviewedAt || null,
    daysSinceReview: days,
    reviewEveryDays: REVIEW_EVERY_DAYS,
    stale: days === null || days > REVIEW_EVERY_DAYS,
    countryCount
  };
};

// @route GET /api/settings/compliance/status
exports.getComplianceStatus = async (req, res, next) => {
  try {
    const settings = await SystemSettings.getSettings();
    const countries = await getRestrictedCountries();
    return res.json({ success: true, data: reviewStatus(settings?.compliance?.reviewedAt, countries.length) });
  } catch (error) {
    return next(error);
  }
};

// @route POST /api/settings/compliance/review  { note? }
// A review that changed nothing: the list stays as it is, and the date and
// the note are kept.
exports.recordComplianceReview = async (req, res, next) => {
  try {
    const note = noteOf(req.body);
    if (note.length > NOTE_MAX) {
      return res.status(400).json({ success: false, message: `The note must be ${NOTE_MAX} characters or fewer` });
    }
    const now = new Date();
    // The review record and the review date are saved together, or not at all.
    const { review, countries } = await withTransaction(async session => {
      const settings = await SystemSettings.updateSettings({ compliance: { reviewedAt: now } }, req.user._id, { session });
      const list = [...(settings?.compliance?.restrictedCountries || [])];
      const [record] = await ComplianceReview.create([{
        reviewedAt: now,
        reviewedBy: req.user._id,
        countries: list,
        added: [],
        removed: [],
        ...(note ? { note } : {})
      }], session ? { session } : undefined);
      return { review: record, countries: list };
    });
    await audit(req, 'compliance.review', 'ComplianceReview', review._id, null, { countries: countries.length, note: note || undefined });
    return res.status(201).json({ success: true, data: review, status: reviewStatus(now, countries.length, now) });
  } catch (error) {
    return next(error);
  }
};

// @route GET /api/settings/compliance/reviews?page=1&limit=10
exports.listComplianceReviews = async (req, res, next) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
    const [data, total] = await Promise.all([
      ComplianceReview.find({})
        .sort({ reviewedAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('reviewedBy', 'name')
        .lean(),
      ComplianceReview.countDocuments({})
    ]);
    return res.json({ success: true, data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) {
    return next(error);
  }
};

const refusalCounts = match => ComplianceRefusal.aggregate([
  { $match: match },
  {
    $group: {
      _id: { month: { $dateToString: { format: '%Y-%m', date: '$at' } }, country: '$country', form: '$form' },
      count: { $sum: 1 }
    }
  },
  { $sort: { '_id.month': -1, count: -1, '_id.country': 1 } }
]).then(rows => rows.map(row => ({
  month: row._id.month,
  country: row._id.country || '',
  form: row._id.form,
  count: row.count
})));

// The first day (UTC) of the month that is months - 1 months before now.
const monthsBack = (months, now = new Date()) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));

// @route GET /api/settings/compliance/refusals?months=12
exports.getRefusalSummary = async (req, res, next) => {
  try {
    const months = Math.min(Math.max(parseInt(req.query.months, 10) || 12, 1), 120);
    const since = monthsBack(months);
    const rows = await refusalCounts({ at: { $gte: since } });
    const total = rows.reduce((sum, row) => sum + row.count, 0);
    return res.json({ success: true, data: rows, total, since, months });
  } catch (error) {
    return next(error);
  }
};

// @route GET /api/settings/compliance/refusals.csv
// Every month kept (up to ten years): month, country, form, count.
exports.downloadRefusalsCsv = async (req, res, next) => {
  try {
    const rows = await refusalCounts({});
    const lines = ['month,country,form,count', ...rows.map(row => [row.month, row.country, row.form, row.count].join(','))];
    const today = new Date().toISOString().slice(0, 10);
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="compliance-refusals-${today}.csv"`);
    return res.send(`${lines.join('\n')}\n`);
  } catch (error) {
    return next(error);
  }
};

exports.REVIEW_EVERY_DAYS = REVIEW_EVERY_DAYS;
exports.monthsBack = monthsBack;
exports.reviewStatus = reviewStatus;
