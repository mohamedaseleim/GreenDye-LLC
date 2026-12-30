// Jest setup that replaces the one built into react-scripts (Create React
// App). It keeps the same behaviour the tests were written against: jsdom,
// mocks reset before every test, and stylesheets ignored.
module.exports = {
  testEnvironment: 'jsdom',
  roots: ['<rootDir>/src'],
  testMatch: [
    '<rootDir>/src/**/__tests__/**/*.{js,jsx}',
    '<rootDir>/src/**/*.{spec,test}.{js,jsx}',
  ],
  setupFilesAfterEnv: ['<rootDir>/src/setupTests.js'],
  transform: {
    '^.+\\.(js|jsx|mjs)$': 'babel-jest',
  },
  moduleNameMapper: {
    '\\.(css|less|scss|sass)$': 'identity-obj-proxy',
    '\\.(png|jpe?g|gif|svg|webp|ico)$': '<rootDir>/src/__mocks__/fileMock.js',
    '^react-router/dom$':
      '<rootDir>/node_modules/react-router/dist/development/dom-export.js',
  },
  resetMocks: true,
  collectCoverageFrom: ['src/**/*.{js,jsx}', '!src/**/__tests__/**', '!src/index.js'],
};
