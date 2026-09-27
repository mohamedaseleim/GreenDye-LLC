const express = require('express');

const router = express.Router();

const {
  getPublishedInteractivePage
} = require(
  '../controllers/interactivePageController'
);

router.get(
  '/:slug',
  getPublishedInteractivePage
);

module.exports = router;
