const assert = require('assert');

const controller = require(
  '../controllers/interactivePageController'
);

const adminRouter = require(
  '../routes/adminInteractivePageRoutes'
);

const publicRouter = require(
  '../routes/interactivePageRoutes'
);

const expectedFunctions = [
  'getAllInteractivePages',
  'getInteractivePage',
  'previewInteractivePage',
  'createInteractivePage',
  'updateInteractivePage',
  'deleteInteractivePage',
  'publishInteractivePage',
  'unpublishInteractivePage',
  'getPublishedInteractivePage'
];

for (
  const functionName
  of expectedFunctions
) {
  assert.strictEqual(
    typeof controller[functionName],
    'function',
    `${functionName} must be exported`
  );
}

assert.strictEqual(
  typeof adminRouter,
  'function'
);

assert.strictEqual(
  typeof publicRouter,
  'function'
);

const adminPaths =
  adminRouter.stack
    .filter(layer => layer.route)
    .map(layer => layer.route.path);

assert.strictEqual(
  adminPaths[0],
  '/preview',
  'Preview route must appear before /:id'
);

assert.ok(
  adminPaths.includes('/:id')
);

assert.ok(
  adminPaths.includes('/:id/publish')
);

assert.ok(
  adminPaths.includes('/:id/unpublish')
);

const publicPaths =
  publicRouter.stack
    .filter(layer => layer.route)
    .map(layer => layer.route.path);

assert.deepStrictEqual(
  publicPaths,
  ['/:slug']
);

console.log(
  'SUCCESS: Interactive page controller '
  + 'and routes loaded.'
);

console.log(
  'Admin paths:',
  adminPaths.join(', ')
);

console.log(
  'Public paths:',
  publicPaths.join(', ')
);
