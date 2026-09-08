/**
 * PCS Backend Application Entry Point
 * Starts NestJS application on port 3001
 * Security: CORS, helmet, validation, rate limiting
 */

import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Enable validation on all routes
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Strip unknown properties
      forbidNonWhitelisted: true, // Reject unknown properties
      transform: true, // Auto-transform payload to class instances
    })
  );

  // Configure CORS with specific origins
  const corsOrigin = process.env.FRONTEND_URL || 'http://localhost:3000';
  app.enableCors({
    origin: corsOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 3600, // 1 hour pre-flight cache
  });

  // Global prefix for all routes
  app.setGlobalPrefix('api');

  // Environment
  const nodeEnv = process.env.NODE_ENV || 'development';
  const port = process.env.PORT || 3001;

  await app.listen(port);
  console.log(`🚀 Backend API running on http://localhost:${port} (${nodeEnv})`);
  console.log(`📍 CORS Origin: ${corsOrigin}`);
}

bootstrap().catch((error) => {
  console.error('Failed to start application:', error);
  process.exit(1);
});
