const express = require('express');

const router = express.Router();

const {
  protect,
  authorize
} = require('../middleware/auth');

const {
  getAllInteractivePages,
  getInteractivePage,
  previewInteractivePage,
  createInteractivePage,
  updateInteractivePage,
  deleteInteractivePage,
  publishInteractivePage,
  unpublishInteractivePage
} = require(
  '../controllers/interactivePageController'
);

router.use(protect);

router.use(
  authorize(
    'admin',
    'super_admin'
  )
);

router.post(
  '/preview',
  previewInteractivePage
);

router.route('/')
  .get(getAllInteractivePages)
  .post(createInteractivePage);

router.put(
  '/:id/publish',
  publishInteractivePage
);

router.put(
  '/:id/unpublish',
  unpublishInteractivePage
);

router.route('/:id')
  .get(getInteractivePage)
  .put(updateInteractivePage)
  .delete(deleteInteractivePage);

module.exports = router;
