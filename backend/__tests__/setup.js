// Test setup file
const mongoose = require('mongoose');

// Set test environment
process.env.NODE_ENV = 'test';

// Mock environment variables for testing
process.env.JWT_SECRET = 'test-jwt-secret-key-for-testing';
process.env.JWT_EXPIRE = '1h';
process.env.JWT_COOKIE_EXPIRE = process.env.JWT_COOKIE_EXPIRE || '30';
process.env.MONGODB_URI = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/greendye-test';
process.env.FRONTEND_URL = 'http://localhost:3000';
// server.js validates these at startup; tests only need placeholder values.
process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || 'http://localhost:5000';
process.env.SMTP_HOST = process.env.SMTP_HOST || 'localhost';
process.env.SMTP_PORT = process.env.SMTP_PORT || '1025';
process.env.SMTP_USER = process.env.SMTP_USER || 'test';
process.env.SMTP_PASSWORD = process.env.SMTP_PASSWORD || 'test';
process.env.FROM_EMAIL = process.env.FROM_EMAIL || 'noreply@example.test';

// Increase timeout for database operations
jest.setTimeout(30000);

// Setup before all tests
beforeAll(async () => {
  // Connect to test database if not already connected
  if (mongoose.connection.readyState === 0) {
    // MongoDB driver 7 loads the "os" module with a dynamic import(), which
    // Jest's sandbox refuses. The driver then sends an empty client document and
    // the server rejects the handshake, so tests pass the module directly.
    // The short timeout shows a real connection error before the hook times out.
    await mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 15000,
      runtimeAdapters: { os: require('os') }
    });
  }
}, 30000);

// Cleanup after each test
afterEach(async () => {
  // Clear all collections after each test
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
});

// Cleanup after all tests
afterAll(async () => {
  // Close database connection
  await mongoose.connection.close();
});
