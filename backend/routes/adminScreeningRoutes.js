const express = require('express');
const { protect, authorize } = require('../middleware/auth');
const {
  listScreenings,
  receiveEvidence,
  createScreening,
  downloadEvidence,
  listRuns,
  startRun,
  pendingReview
} = require('../controllers/adminScreeningController');

const router = express.Router();

router.use(protect);
router.use(authorize('admin', 'super_admin'));

router.get('/', listScreenings);
router.post('/', receiveEvidence, createScreening);
router.get('/runs', listRuns);
router.post('/runs', startRun);
router.get('/pending-review', pendingReview);
router.get('/:id/evidence', downloadEvidence);

module.exports = router;
