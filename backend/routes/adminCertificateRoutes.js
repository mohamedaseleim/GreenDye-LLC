const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const {
  validateCertificateIdentity
} = require(
  '../middleware/certificateIdentityValidation'
);
const {
  getAllCertificates,
  createCertificate,
  updateCertificate,
  regenerateCertificate,
  bulkUploadCertificates,
  revokeCertificate,
  restoreCertificate,
  archiveCertificate,
  unarchiveCertificate,
  getCertificateHistory,
  exportCertificates,
  deleteCertificate
} = require('../controllers/adminCertificateController');

// Protect all routes and authorize only admin
router.use(protect);
router.use(authorize('admin', 'super_admin'));

// Certificate management
router.route('/')
  .get(getAllCertificates)
  .post(
    validateCertificateIdentity,
    createCertificate
  );

router.post('/bulk', bulkUploadCertificates);
router.get('/export', exportCertificates);

router.route('/:id')
  .put(
    validateCertificateIdentity,
    updateCertificate
  )
  .delete(deleteCertificate);

router.post('/:id/regenerate', regenerateCertificate);
router.put('/:id/revoke', revokeCertificate);
router.put('/:id/restore', restoreCertificate);
router.put('/:id/archive', archiveCertificate);
router.put('/:id/unarchive', unarchiveCertificate);
router.get('/:id/history', getCertificateHistory);

module.exports = router;
