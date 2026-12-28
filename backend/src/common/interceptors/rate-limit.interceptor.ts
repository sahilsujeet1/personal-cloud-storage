/**
 * Rate Limiting Interceptor
 * Implements request rate limiting for protected endpoints
 * Uses in-memory storage for simplicity (upgrade to Redis in production)
 */

import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { Reflector } from '@nestjs/core';
import { RATE_LIMIT_KEY, RateLimitOptions } from '../decorators/rate-limit.decorator';

interface RateLimitEntry {
  count: number;
  resetTime: number;
}

@Injectable()
export class RateLimitInterceptor implements NestInterceptor {
  // In-memory store for rate limits (IP -> { count, resetTime })
  private readonly requestCounts = new Map<string, RateLimitEntry>();

  constructor(private reflector: Reflector) {
    // Cleanup expired entries every minute
    setInterval(() => {
      const now = Date.now();
      for (const [key, entry] of this.requestCounts.entries()) {
        if (entry.resetTime < now) {
          this.requestCounts.delete(key);
        }
      }
    }, 60000).unref();
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();

    // Get rate limit config from decorator
    const rateLimitConfig = this.reflector.get<RateLimitOptions>(
      RATE_LIMIT_KEY,
      context.getHandler()
    );

    // If no rate limit configured, proceed
    if (!rateLimitConfig) {
      return next.handle();
    }

    // Get client IP address
    const clientIp =
      request.ip ||
      request.connection?.remoteAddress ||
      request.socket?.remoteAddress ||
      'unknown';

    // Get or create rate limit entry for this client
    const now = Date.now();
    // Each endpoint has its own budget per client
    const key = `${context.getClass().name}.${context.getHandler().name}:${clientIp}`;
    let entry = this.requestCounts.get(key);

    // Reset if window has expired
    if (!entry || entry.resetTime < now) {
      entry = {
        count: 0,
        resetTime: now + rateLimitConfig.windowMs,
      };
      this.requestCounts.set(key, entry);
    }

    // Check if limit exceeded
    if (entry.count >= rateLimitConfig.limit) {
      const resetIn = Math.ceil((entry.resetTime - now) / 1000);
      throw new HttpException(
        `Too many requests. Please try again in ${resetIn} seconds.`,
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    // Increment counter
    entry.count++;

    // Add rate limit headers
    const response = context.switchToHttp().getResponse();
    response.setHeader('X-RateLimit-Limit', rateLimitConfig.limit);
    response.setHeader('X-RateLimit-Remaining', rateLimitConfig.limit - entry.count);
    response.setHeader('X-RateLimit-Reset', Math.ceil(entry.resetTime / 1000));

    return next.handle();
  }
}
