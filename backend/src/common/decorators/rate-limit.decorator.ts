/**
 * Rate Limiting Decorator
 * Prevents brute force attacks on auth endpoints
 * Usage: @RateLimit() on controller methods
 */

import { SetMetadata } from '@nestjs/common';

export const RATE_LIMIT_KEY = 'rateLimit';

export interface RateLimitOptions {
  limit: number; // max requests
  windowMs: number; // time window in milliseconds
  message?: string; // custom error message
}

/**
 * Decorator to enable rate limiting on controller methods
 * @param limit Maximum requests allowed
 * @param windowMs Time window in milliseconds
 *
 * Example:
 * @Post('login')
 * @RateLimit(5, 60000) // 5 requests per minute
 * async login() { }
 */
export const RateLimit = (limit: number, windowMs: number) =>
  SetMetadata(RATE_LIMIT_KEY, { limit, windowMs } as RateLimitOptions);

/**
 * Default rate limits for common endpoints
 */
export const RATE_LIMITS = {
  // Authentication endpoints: 5 attempts per minute
  AUTH_LOGIN: { limit: 5, windowMs: 60000 },
  AUTH_REGISTER: { limit: 3, windowMs: 60000 },
  AUTH_REFRESH: { limit: 10, windowMs: 60000 },

  // API endpoints: 100 requests per minute
  API_DEFAULT: { limit: 100, windowMs: 60000 },

  // File operations: 50 requests per minute
  FILE_OPERATIONS: { limit: 50, windowMs: 60000 },
};
