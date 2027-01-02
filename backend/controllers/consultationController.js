const ConsultationService = require('../models/ConsultationService');
const { alertAdmins } = require('../services/adminAlerts');
const ConsultationRequest = require('../models/ConsultationRequest');
const pick = require('../utils/pick');
const { isCountryCode, normalizeCountryCode } = require('../utils/countries');
const { isRestrictedCountry, refuseRestrictedCountry } = require('../utils/compliance');

const serviceFields = [
  'name',
  'slug',
  'summary',
  'description',
  'industries',
  'clientTypes',
  'deliveryModes',
  'estimatedDuration',
  'pricingModel',
  'startingPrice',
  'currency',
  'isPublished'
];

const requestFields = [
  'service',
  'clientType',
  'organizationName',
  'title',
  'challenge',
  'objectives',
  'country',
  'deliveryMode',
  'preferredLanguage',
  'timezone',
  'budget',
  'targetDate',
  'confidentiality'
];

const requestStatuses = [
  'submitted',
  'under_review',
  'more_information_required',
  'assigned',
  'proposal_sent',
  'awaiting_client',
  'contracting',
  'active',
  'final_review',
  'completed',
  'rejected',
  'cancelled',
  'on_hold',
  'disputed'
];

const normalizeSlug = value =>
  typeof value === 'string'
    ? value
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
    : value;

const prepareServicePayload = body => {
  const payload = pick(body, serviceFields);

  if (Object.prototype.hasOwnProperty.call(payload, 'slug')) {
    payload.slug = normalizeSlug(payload.slug);
  }

  if (Object.prototype.hasOwnProperty.call(payload, 'currency')) {
    payload.currency = String(payload.currency || 'USD').trim().toUpperCase();
  }

  return payload;
};

exports.listServices = async (req, res, next) => {
  try {
    const data = await ConsultationService.find({ isPublished: true })
      .sort({ createdAt: -1 });

    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

exports.getService = async (req, res, next) => {
  try {
    const data = await ConsultationService.findOne({
      slug: req.params.slug,
      isPublished: true
    });

    if (!data) {
      return res.status(404).json({
        success: false,
        message: 'Service not found'
      });
    }

    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

exports.listAdminServices = async (req, res, next) => {
  try {
    const query = {};

    if (req.query.published === 'true') query.isPublished = true;
    if (req.query.published === 'false') query.isPublished = false;

    const data = await ConsultationService.find(query)
      .populate('createdBy', 'name email')
      .sort({ createdAt: -1 });

    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

exports.getAdminService = async (req, res, next) => {
  try {
    const data = await ConsultationService.findById(req.params.id)
      .populate('createdBy', 'name email');

    if (!data) {
      return res.status(404).json({
        success: false,
        message: 'Service not found'
      });
    }

    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

exports.createService = async (req, res, next) => {
  try {
    const payload = prepareServicePayload(req.body);

    if (!payload.slug) {
      return res.status(400).json({
        success: false,
        message: 'A valid service slug is required'
      });
    }

    const data = await ConsultationService.create({
      ...payload,
      createdBy: req.user._id
    });

    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

exports.updateService = async (req, res, next) => {
  try {
    const payload = prepareServicePayload(req.body);

    if (
      Object.prototype.hasOwnProperty.call(payload, 'slug') &&
      !payload.slug
    ) {
      return res.status(400).json({
        success: false,
        message: 'A valid service slug is required'
      });
    }

    const data = await ConsultationService.findByIdAndUpdate(
      req.params.id,
      payload,
      {
        returnDocument: 'after',
        runValidators: true
      }
    );

    if (!data) {
      return res.status(404).json({
        success: false,
        message: 'Service not found'
      });
    }

    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

exports.deleteService = async (req, res, next) => {
  try {
    const existing = await ConsultationService.findById(req.params.id);

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: 'Service not found'
      });
    }

    const linkedRequests = await ConsultationRequest.countDocuments({
      service: existing._id
    });

    if (linkedRequests > 0) {
      return res.status(409).json({
        success: false,
        message:
          'This service is linked to consultation requests and cannot be deleted. Unpublish it instead.'
      });
    }

    await existing.deleteOne();

    res.json({
      success: true,
      message: 'Consultation service deleted'
    });
  } catch (error) {
    next(error);
  }
};

exports.submitRequest = async (req, res, next) => {
  try {
    const payload = pick(req.body, requestFields);

    payload.country = normalizeCountryCode(payload.country);
    if (!isCountryCode(payload.country)) {
      return res.status(400).json({
        success: false,
        message: 'country must be a valid country code'
      });
    }
    if (await isRestrictedCountry(payload.country)) {
      return refuseRestrictedCountry(res, { form: 'consultation_request', reason: 'country', country: payload.country });
    }

    if (payload.service) {
      const service = await ConsultationService.findOne({
        _id: payload.service,
        isPublished: true
      }).select('_id');

      if (!service) {
        return res.status(400).json({
          success: false,
          message: 'Selected consultation service is unavailable'
        });
      }
    }

    const data = await ConsultationRequest.create({
      ...payload,
      client: req.user._id,
      status: 'submitted'
    });
    alertAdmins('consultationRequest', {
      name: req.user.name,
      email: req.user.email,
      title: data.title,
      reference: data.requestNumber
    });

    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

exports.myRequests = async (req, res, next) => {
  try {
    const data = await ConsultationRequest.find({ client: req.user._id })
      .populate('service', 'name slug')
      .sort({ createdAt: -1 });

    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

exports.listRequests = async (req, res, next) => {
  try {
    const query = req.query.status ? { status: req.query.status } : {};

    const data = await ConsultationRequest.find(query)
      .populate('client', 'name email')
      .populate('service', 'name slug')
      .sort({ createdAt: -1 });

    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

exports.updateRequestStatus = async (req, res, next) => {
  try {
    if (!requestStatuses.includes(req.body.status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid consultation request status'
      });
    }

    const data = await ConsultationRequest.findByIdAndUpdate(
      req.params.id,
      { status: req.body.status },
      {
        returnDocument: 'after',
        runValidators: true
      }
    );

    if (!data) {
      return res.status(404).json({
        success: false,
        message: 'Consultation request not found'
      });
    }

    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};
