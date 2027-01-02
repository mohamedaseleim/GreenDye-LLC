const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const compliance = require('../controllers/complianceController');
const {
  getSettings,
  updateGeneralSettings,
  updateEmailTemplates,
  updateAlertSettings,
  updateLocalizationSettings,
  updateComplianceSettings,
  getApiKeys,
  createApiKey,
  updateApiKey,
  deleteApiKey,
  regenerateApiKey,
  getApiKeyUsage,
  testEmailTemplate,
  getPublicSettings,
  getPublicTexts,
  getTexts,
  updateText
} = require('../controllers/systemSettingsController');

// Public route
router.get('/public', getPublicSettings);
router.get('/texts/public', getPublicTexts);

// Admin-only routes
router.use(protect);
router.use(authorize('admin', 'super_admin'));

// Main settings route
router.get('/', getSettings);

// General settings
router.put('/general', updateGeneralSettings);

// Email templates
router.put('/email-templates', updateEmailTemplates);
router.post('/email-templates/test', testEmailTemplate);

// Notification settings
router.put('/alerts', updateAlertSettings);
router.get('/texts', getTexts);
router.put('/texts/:key', updateText);

// Localization settings
router.put('/localization', updateLocalizationSettings);

// Compliance settings (countries the company does not serve)
router.put('/compliance', updateComplianceSettings);
router.get('/compliance/status', compliance.getComplianceStatus);
router.post('/compliance/review', compliance.recordComplianceReview);
router.get('/compliance/reviews', compliance.listComplianceReviews);
router.get('/compliance/refusals', compliance.getRefusalSummary);
router.get('/compliance/refusals.csv', compliance.downloadRefusalsCsv);

// API key management
router.route('/api-keys')
  .get(getApiKeys)
  .post(createApiKey);

router.route('/api-keys/:keyId')
  .put(updateApiKey)
  .delete(deleteApiKey);

router.post('/api-keys/:keyId/regenerate', regenerateApiKey);
router.get('/api-keys/:keyId/usage', getApiKeyUsage);

module.exports = router;
