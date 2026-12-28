/**
 * PCS Backend Application Entry Point
 * Starts NestJS application on port 3001
 * Security: CORS, helmet, validation, rate limiting
 */

import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import * as https from 'https';
import * as os from 'os';
import * as path from 'path';
import { raw } from 'express';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { assertJwtSecretConfigured } from './modules/auth/tokens';
import { lanAddresses, setLanHttpsPort } from './modules/server/lan-addresses';
import { lanCertificate } from './modules/server/lan-certificate';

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
  // Chunks up to 16 MiB; older apps send them as base64 text (21.4 MB)
  app.use(['/api/v1/uploads/:id/chunks', '/api/v1/uploads/:id/chunks/:index'], raw({ type: () => true, limit: '24mb' }));

  // Enable validation on all routes
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Strip unknown properties
      forbidNonWhitelisted: true, // Reject unknown properties
      transform: true, // Auto-transform payload to class instances
    })
  );

  // A web app on a public https address (e.g. Cloudflare) calling this server's local
  // address: Chrome asks first (Private Network Access / Local Network Access)
  app.use((req: any, res: any, next: () => void) => {
    if (req.headers['access-control-request-private-network'] === 'true') res.setHeader('Access-Control-Allow-Private-Network', 'true');
    if (req.headers['access-control-request-local-network'] === 'true') res.setHeader('Access-Control-Allow-Local-Network', 'true');
    next();
  });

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

  // The same API over https on the local network: a web app opened over https may only
  // call https addresses. Self-signed certificate for this computer's addresses (each
  // browser accepts it once). LAN_HTTPS=off turns it off.
  if (process.env.LAN_HTTPS !== 'off') {
    const httpsPort = Number(process.env.LAN_HTTPS_PORT) || 3443;
    try {
      const dir = process.env.LAN_CERT_DIR || path.join(os.homedir(), '.pcs-server', 'lan-https');
      const { key, cert } = await lanCertificate(dir, lanAddresses(os.networkInterfaces()));
      const server = https.createServer({ key, cert }, app.getHttpAdapter().getInstance());
      // Agents keep their relay connection (WebSocket) over this address too
      server.on('upgrade', (req, socket, head) => app.getHttpServer().emit('upgrade', req, socket, head));
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(httpsPort, () => resolve());
      });
      setLanHttpsPort(httpsPort, cert);
      console.log(`🔒 Local network over https: port ${httpsPort} (${lanAddresses(os.networkInterfaces()).map((a) => `https://${a}:${httpsPort}`).join(', ') || 'no LAN address'})`);
    } catch (error) {
      console.warn(`Local https not available: ${(error as Error).message}`);
    }
  }
  console.log(`📍 CORS Origin: ${corsOrigin.join(', ')}`);
  console.log(`🔌 Agent relay: ws://localhost:${port}/api/v1/relay`);
}

bootstrap().catch((error) => {
  console.error('Failed to start application:', error);
  process.exit(1);
});
