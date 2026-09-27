const assert = require('assert');
const Page = require('../models/Page');
const InteractivePage = require('../models/InteractivePage');

const chain = data => ({
  select() { return this; },
  sort() { return this; },
  async lean() { return data; }
});

const calls = { standard: [], interactive: [] };
const standardData = [
  { _id: 's2', slug: 'about', title: { en: 'About' }, menuOrder: 20 },
  { _id: 's1', slug: 'alpha', title: { en: 'Alpha' }, menuOrder: 10 }
];
const interactiveData = [
  { _id: 'i2', slug: 'zeta', title: { en: 'Zeta' }, menuOrder: 20 },
  { _id: 'i1', slug: 'demo', title: { en: 'Demo' }, menuOrder: 5 }
];

Page.find = query => {
  calls.standard.push({ ...query });
  return chain(standardData);
};
InteractivePage.find = query => {
  calls.interactive.push({ ...query });
  return chain(interactiveData);
};

const controller = require('../controllers/pageController');

const invoke = query => new Promise((resolve, reject) => {
  const response = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; resolve(this); return this; }
  };
  controller.getPublishedPages(
    { query },
    response,
    reject
  );
});

(async () => {
  let response = await invoke({ location: 'header' });
  assert.strictEqual(response.statusCode, 200);
  assert.deepStrictEqual(calls.standard[0], {
    status: 'published', isActive: true, showInHeader: true
  });
  assert.deepStrictEqual(calls.interactive[0], {
    status: 'published', isActive: true, showInHeader: true
  });
  assert.deepStrictEqual(
    response.body.data.map(item => item.slug),
    ['demo', 'alpha', 'about', 'zeta']
  );
  assert.strictEqual(response.body.data[0].pageType, 'interactive');
  assert.strictEqual(response.body.data[0].path, '/interactive/demo');
  assert.strictEqual(response.body.data[1].pageType, 'standard');
  assert.strictEqual(response.body.data[1].path, '/alpha');
  assert.ok(response.body.data.every(item => !('runtime' in item)));

  response = await invoke({ location: 'footer' });
  assert.strictEqual(response.statusCode, 200);
  assert.strictEqual(calls.standard[1].showInFooter, true);
  assert.strictEqual(calls.interactive[1].showInFooter, true);

  const interactiveCallsBefore = calls.interactive.length;
  response = await invoke({});
  assert.strictEqual(response.statusCode, 200);
  assert.strictEqual(calls.interactive.length, interactiveCallsBefore);
  assert.strictEqual(response.body.data, standardData);

  response = await invoke({ location: 'admin' });
  assert.strictEqual(response.statusCode, 400);
  assert.strictEqual(response.body.message, 'Invalid navigation location');

  console.log('SUCCESS: Unified navigation functional test passed.');
  console.log('Header order:', ['demo', 'alpha', 'about', 'zeta'].join(', '));
})();
