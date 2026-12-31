const express = require('express');
const { protect, authorize } = require('../middleware/auth');
const {
  listConsultants,
  getConsultant,
  approveConsultant,
  rejectConsultant,
  suspendConsultant
} = require('../controllers/adminConsultantController');

const router = express.Router();

router.use(protect);
router.use(authorize('admin', 'super_admin'));

router.get('/', listConsultants);
router.get('/:id', getConsultant);
router.put('/:id/approve', approveConsultant);
router.put('/:id/reject', rejectConsultant);
router.put('/:id/suspend', suspendConsultant);

module.exports = router;
