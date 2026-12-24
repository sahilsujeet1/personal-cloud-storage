/**
 * PCS Backend Application Entry Point
 * Starts NestJS application on port 3001
 * Security: CORS, helmet, validation, rate limiting
 */

import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { raw } from 'express';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { assertJwtSecretConfigured } from './modules/auth/tokens';

// Plain JS migration runner shared with `npm run migrate` (backend/scripts/migrate.js)
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { migrate } = require('../scripts/migrate.js');

async function bootstrap() {
  assertJwtSecretConfigured(); // fail fast instead of signing with a default secret

  // Keep the database schema in step with this code (a database started before
  // new migrations existed would otherwise make new features fail)
  if (process.env.AUTO_MIGRATE !== 'false' && process.env.DATABASE_URL) {
    await migrate(process.env.DATABASE_URL);
  }

  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  // Upload chunks arrive as the raw request body (up to 4 MiB, or base64 text from phones).
  // /chunks with an X-Chunk-Index header keeps one URL per upload, so browsers send one CORS
  // preflight per upload instead of one per chunk; /chunks/:index still works.
  app.use(['/api/v1/uploads/:id/chunks', '/api/v1/uploads/:id/chunks/:index'], raw({ type: () => true, limit: '8mb' }));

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
    allowedHeaders: ['Content-Type', 'Authorization', 'Range', 'X-Device-Unlock', 'X-Storage-Unlock', 'X-Chunk-Encoding', 'X-Chunk-Index'],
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
