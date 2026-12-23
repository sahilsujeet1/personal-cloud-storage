/**
 * PCS Backend Application Entry Point
 * Starts NestJS application on port 3001
 * Security: CORS, helmet, validation, rate limiting
 */

import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { assertJwtSecretConfigured } from './modules/auth/tokens';

async function bootstrap() {
  assertJwtSecretConfigured(); // fail fast instead of signing with a default secret

  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  // Enable validation on all routes
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Strip unknown properties
      forbidNonWhitelisted: true, // Reject unknown properties
      transform: true, // Auto-transform payload to class instances
    })
  );

  // Configure CORS with specific origins
  const corsOrigin = (process.env.CORS_ORIGIN || process.env.FRONTEND_URL || 'http://localhost:19006')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({
    origin: corsOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Range', 'X-Device-Unlock'],
    exposedHeaders: ['Content-Length', 'Content-Range', 'Content-Disposition', 'Accept-Ranges'],
    maxAge: 3600, // 1 hour pre-flight cache
  });

  // Global prefix for all routes
  app.setGlobalPrefix('api');

  // Environment
  const nodeEnv = process.env.NODE_ENV || 'development';
  const port = process.env.PORT || 3001;

  await app.listen(port);
  console.log(`🚀 Backend API running on http://localhost:${port} (${nodeEnv})`);
  console.log(`📍 CORS Origin: ${corsOrigin.join(', ')}`);
  console.log(`🔌 Agent relay: ws://localhost:${port}/api/v1/relay`);
}

bootstrap().catch((error) => {
  console.error('Failed to start application:', error);
  process.exit(1);
});
