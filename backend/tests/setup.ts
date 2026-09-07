/**
 * Jest Setup File
 * Runs before all tests to set up the test environment
 */

import 'reflect-metadata';

// Set test environment variables
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-testing-only';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/pcs_test';

// Global test timeout (30 seconds)
jest.setTimeout(30000);

// Suppress console logs during tests (unless explicitly needed)
global.console = {
  ...console,
  log: jest.fn(),
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
};
