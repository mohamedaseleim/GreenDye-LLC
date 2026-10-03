const router = require('express').Router();
const {
  protect,
  authorize,
  requireVerifiedEmail
} = require('../middleware/auth');
const controller = require('../controllers/consultationController');

const adminOnly = [
  protect,
  authorize('admin', 'super_admin')
];

const requestManagers = [
  protect,
  authorize('admin', 'super_admin', 'project_manager')
];

router.get('/services', controller.listServices);
router.get('/services/:slug', controller.getService);

router.post(
  '/requests',
  protect,
  requireVerifiedEmail,
  controller.submitRequest
);
router.get('/requests/mine', protect, controller.myRequests);

router.get(
  '/admin/services',
  ...adminOnly,
  controller.listAdminServices
);
router.get(
  '/admin/services/:id',
  ...adminOnly,
  controller.getAdminService
);
router.post(
  '/admin/services',
  ...adminOnly,
  controller.createService
);
router.put(
  '/admin/services/:id',
  ...adminOnly,
  controller.updateService
);
router.delete(
  '/admin/services/:id',
  ...adminOnly,
  controller.deleteService
);

router.get(
  '/admin/requests',
  ...requestManagers,
  controller.listRequests
);
router.put(
  '/admin/requests/:id/status',
  ...requestManagers,
  controller.updateRequestStatus
);

module.exports = router;
