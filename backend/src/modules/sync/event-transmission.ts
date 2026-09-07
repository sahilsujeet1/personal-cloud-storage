/**
 * EventTransmissionService - Spec 7.2: Event Transmission to Backend
 *
 * Transmits detected file changes to the backend API with offline queueing,
 * automatic retry, and deduplication.
 */

import { EventEmitter } from 'events';
import { SyncEvent } from './file-system-monitor';
import { EventQueueDB, QueuedEvent } from './event-queue';
import * as crypto from 'crypto';

export interface TransmissionAPI {
  post(url: string, data: any): Promise<any>;
  isOnline(): boolean;
}

export interface EventTransmissionOptions {
  api: TransmissionAPI;
  deviceId: string;
  userId: string;
  queueDb?: string;
  batchMs?: number;
  maxRetries?: number;
  retryBackoffMs?: number;
  maxQueueSize?: number;
  ttlMs?: number;
}

export class EventTransmissionService extends EventEmitter {
  private api: TransmissionAPI;
  private deviceId: string;
  private userId: string;
  private queue: EventQueueDB;
  private batchMs: number;
  private maxRetries: number;
  private retryBackoffMs: number;
  private maxQueueSize: number;
  private ttlMs: number;

  private pendingBatch: SyncEvent[] = [];
  private batchTimer: NodeJS.Timeout | null = null;
  private isRunning = false;
  private lastTransmissionAt: number | null = null;

  constructor(options: EventTransmissionOptions) {
    super();
    this.api = options.api;
    this.deviceId = options.deviceId;
    this.userId = options.userId;
    this.queue = new EventQueueDB(options.queueDb);
    this.batchMs = options.batchMs ?? 100;
    this.maxRetries = options.maxRetries ?? 3;
    this.retryBackoffMs = options.retryBackoffMs ?? 1000;
    this.maxQueueSize = options.maxQueueSize ?? 1000;
    this.ttlMs = options.ttlMs ?? 86400000; // 24 hours

    this.isRunning = true;
  }

  /**
   * Generate unique event ID for deduplication
   */
  private generateEventId(event: SyncEvent): string {
    const hash = crypto
      .createHash('sha256')
      .update(`${event.type}:${event.path}:${event.timestamp}`)
      .digest('hex');
    return hash.substring(0, 16);
  }

  /**
   * Queue a file event for transmission
   */
  public async transmit(event: SyncEvent): Promise<void> {
    if (!this.isRunning) {
      throw new Error('Service is not running');
    }

    const eventId = this.generateEventId(event);

    // Check if recently transmitted (deduplication)
    const isRecent = await this.queue.isRecentlyTransmitted(eventId);
    if (isRecent) {
      this.emit('duplicate', { eventId, event });
      return;
    }

    // Add to pending batch
    this.pendingBatch.push(event);
    this.scheduleBatchEmit();

    // Also queue for persistence if offline
    if (!this.api.isOnline()) {
      const queuedEvent: QueuedEvent = {
        eventId,
        type: event.type,
        path: event.path,
        size: event.size,
        timestamp: event.timestamp,
        isDirectory: event.isDirectory,
        transmitted: false,
        deviceId: this.deviceId,
        userId: this.userId,
      };
      await this.queue.queueEvent(queuedEvent);

      // Enforce queue size limit
      if (this.maxQueueSize > 0) {
        await this.queue.enforceMaxSize(this.maxQueueSize);
      }

      this.emit('queued', { eventId, event });
    } else {
      // Try to send immediately if online
      await this.trySendBatch();
    }
  }

  /**
   * Schedule batch emit with debounce
   */
  private scheduleBatchEmit(): void {
    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
    }

    this.batchTimer = setTimeout(async () => {
      await this.trySendBatch();
      this.batchTimer = null;
    }, this.batchMs);
  }

  /**
   * Try to send pending batch
   */
  private async trySendBatch(): Promise<void> {
    if (this.pendingBatch.length === 0) {
      return;
    }

    const batch = [...this.pendingBatch];
    this.pendingBatch = [];

    if (!this.api.isOnline()) {
      // Keep in pending if offline
      this.pendingBatch = batch;
      return;
    }

    try {
      await this.sendBatch(batch);
    } catch (error) {
      // Re-queue on error
      this.pendingBatch = [...batch, ...this.pendingBatch];
      this.emit('error', { error, batch });
    }
  }

  /**
   * Send batch of events to backend API
   */
  private async sendBatch(batch: SyncEvent[]): Promise<void> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      try {
        const payload = {
          deviceId: this.deviceId,
          userId: this.userId,
          events: batch,
          timestamp: Date.now(),
        };

        await this.api.post('/api/v1/sync/events', payload);

        // Mark as transmitted
        const eventIds = batch.map(e => this.generateEventId(e));
        for (const eventId of eventIds) {
          await this.queue.logTransmitted(eventId, this.ttlMs);
        }

        this.lastTransmissionAt = Date.now();
        this.emit('transmitted', { count: batch.length });
        return;
      } catch (error) {
        lastError = error as Error;

        if (attempt < this.maxRetries - 1) {
          const backoff = this.retryBackoffMs * Math.pow(2, attempt);
          await new Promise(resolve => setTimeout(resolve, backoff));
        }
      }
    }

    throw lastError || new Error('Failed to transmit events');
  }

  /**
   * Replay queued events when reconnected
   */
  public async replay(): Promise<void> {
    if (!this.api.isOnline()) {
      return;
    }

    const pendingEvents = await this.queue.getPendingEvents();
    if (pendingEvents.length === 0) {
      return;
    }

    // Convert queued events back to SyncEvents
    const syncEvents: SyncEvent[] = pendingEvents.map(e => ({
      type: e.type,
      path: e.path,
      size: e.size,
      timestamp: e.timestamp,
      isDirectory: e.isDirectory,
    }));

    try {
      await this.sendBatch(syncEvents);

      // Mark as transmitted in queue
      const eventIds = pendingEvents.map(e => e.eventId);
      await this.queue.markTransmitted(eventIds);

      this.emit('replayed', { count: syncEvents.length });
    } catch (error) {
      this.emit('replay-error', { error });
    }
  }

  /**
   * Get service status
   */
  public async getStatus(): Promise<{
    isOnline: boolean;
    queuedCount: number;
    lastTransmissionAt: number | null;
    isRunning: boolean;
  }> {
    const stats = await this.queue.getStats();

    return {
      isOnline: this.api.isOnline(),
      queuedCount: stats.pendingCount,
      lastTransmissionAt: this.lastTransmissionAt,
      isRunning: this.isRunning,
    };
  }

  /**
   * Stop the service and cleanup
   */
  public async stop(): Promise<void> {
    this.isRunning = false;

    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
      this.batchTimer = null;
    }

    // Flush pending batch to queue if offline
    if (this.pendingBatch.length > 0 && !this.api.isOnline()) {
      for (const event of this.pendingBatch) {
        const eventId = this.generateEventId(event);
        const queuedEvent: QueuedEvent = {
          eventId,
          type: event.type,
          path: event.path,
          size: event.size,
          timestamp: event.timestamp,
          isDirectory: event.isDirectory,
          transmitted: false,
          deviceId: this.deviceId,
          userId: this.userId,
        };
        await this.queue.queueEvent(queuedEvent);
      }
    }

    // Clean up expired events
    await this.queue.cleanupExpiredEvents();

    // Close database
    await this.queue.close();

    this.emit('stopped');
  }
}
