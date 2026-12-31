// Older suites that are not part of the unit or integration configs.
module.exports = {
  ...require('./jest.esm'),
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.js'],
  testPathIgnorePatterns: [
    '/node_modules/',
    '/__tests__/integration/',
    '\\.unit\\.test\\.js$',
    '/__tests__/admin\\w*Route\\w*\\.test\\.js$',
    '/__tests__/consultingWorkflow\\.test\\.js$'
  ],
  setupFilesAfterEnv: ['<rootDir>/__tests__/setup.js'],
  testTimeout: 30000,
  forceExit: true
};
