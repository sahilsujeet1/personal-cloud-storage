/**
 * RelayGateway
 * Accepts outbound WebSocket connections from PC agents on RELAY_PATH,
 * sharing the HTTP server/port with the REST API.
 *
 * Auth: `Authorization: Bearer <device token>` on the upgrade request.
 * The device must still exist (deleting a device revokes its agent).
 * Liveness: ping every 30s; agents that miss a pong are terminated.
 */

import { IncomingMessage, Server } from 'http';
import { Duplex } from 'stream';
import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import WebSocket, { WebSocketServer } from 'ws';
import { DatabaseService } from '../../database/database.service';
import { verifyToken } from '../auth/tokens';
import { AgentConnection } from './agent-connection';
import { RelayRegistry } from './relay.registry';
import { CAPABILITIES_HEADER, LEGACY_OPERATIONS, RELAY_PATH } from './relay.protocol';

const PING_INTERVAL_MS = 30_000;
const MAX_FRAME_BYTES = 8 * 1024 * 1024;

@Injectable()
export class RelayGateway implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(RelayGateway.name);
  private wss = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES });
  private alive = new WeakMap<WebSocket, boolean>();
  private pingTimer?: NodeJS.Timeout;
  private httpServer?: Server;
  private readonly upgradeListener = (req: IncomingMessage, socket: Duplex, head: Buffer) =>
    this.handleUpgrade(req, socket, head);

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    private readonly registry: RelayRegistry,
    private readonly db: DatabaseService
  ) {}

  onApplicationBootstrap(): void {
    this.httpServer = this.adapterHost.httpAdapter.getHttpServer();
    this.httpServer!.on('upgrade', this.upgradeListener);

    this.pingTimer = setInterval(() => this.pingAll(), PING_INTERVAL_MS);
    this.pingTimer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.pingTimer);
    this.httpServer?.off('upgrade', this.upgradeListener);
    for (const client of this.wss.clients) client.terminate();
    this.wss.close();
  }

  private async handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.pathname !== RELAY_PATH) {
      return; // not ours; leave it for other upgrade handlers
    }

    const deviceId = await this.authenticate(req);
    if (!deviceId) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const announced = req.headers[CAPABILITIES_HEADER];
    const capabilities = new Set(
      typeof announced === 'string' && announced ? announced.split(',').map((op) => op.trim()) : LEGACY_OPERATIONS
    );
    this.wss.handleUpgrade(req, socket, head, (ws) => this.onConnection(ws, deviceId, capabilities));
  }

  private async authenticate(req: IncomingMessage): Promise<string | null> {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) return null;

    try {
      const deviceId = verifyToken(header.substring('Bearer '.length), 'device').sub;
      const device = await this.db.queryOne(
        'SELECT id FROM devices WHERE id = $1 AND deleted_at IS NULL',
        [deviceId]
      );
      return device ? deviceId : null;
    } catch {
      return null;
    }
  }

  private onConnection(ws: WebSocket, deviceId: string, capabilities: Set<string>): void {
    const connection = new AgentConnection(deviceId, ws, undefined, capabilities);
    this.registry.register(connection);
    this.alive.set(ws, true);
    ws.on('pong', () => this.alive.set(ws, true));
    void this.markSeen(deviceId, true);
    this.logger.log(`Agent connected: device ${deviceId} (${capabilities.size} operations)`);
    if (!capabilities.has('mkdir')) {
      this.logger.warn(`Agent for device ${deviceId} is out of date: restart it to enable newer features`);
    }

    ws.on('close', () => {
      this.registry.unregister(connection);
      if (!this.registry.isOnline(deviceId)) {
        void this.markSeen(deviceId, false);
      }
      this.logger.log(`Agent disconnected: device ${deviceId}`);
    });
  }

  private pingAll(): void {
    for (const ws of this.wss.clients) {
      if (!this.alive.get(ws)) {
        ws.terminate();
        continue;
      }
      this.alive.set(ws, false);
      ws.ping();
    }
  }

  private async markSeen(deviceId: string, isActive: boolean): Promise<void> {
    try {
      await this.db.query(
        'UPDATE devices SET is_active = $1, last_seen_at = NOW(), updated_at = NOW() WHERE id = $2',
        [isActive, deviceId]
      );
    } catch (error) {
      this.logger.warn(`Could not update device ${deviceId} status: ${(error as Error).message}`);
    }
  }
}
