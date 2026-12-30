const express = require('express');
const rateLimit = require('express-rate-limit');

const {
  addApplicationNote,
  convertApplication,
  deleteApplication,
  downloadApplicationFile,
  getApplication,
  listApplications,
  receiveUpload,
  submitApplication,
  updateApplicationStatus
} = require('../controllers/networkApplicationController');

const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

// Checked before the files are read, so blocked requests cost nothing.
const applicationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please try again later.' }
});

router.post('/', applicationLimiter, receiveUpload, submitApplication);

router.use('/admin', protect, authorize('admin', 'super_admin'));
router.get('/admin', listApplications);
router.get('/admin/:id', getApplication);
router.put('/admin/:id/status', updateApplicationStatus);
router.post('/admin/:id/notes', addApplicationNote);
router.get('/admin/:id/files/:fileId', downloadApplicationFile);
router.post('/admin/:id/convert', convertApplication);
router.delete('/admin/:id', deleteApplication);

module.exports = router;
