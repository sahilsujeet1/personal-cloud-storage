import { EventEmitter } from 'events';
import { FileChangeEvent } from '../models/file-change-event';

interface QueueStats {
  total: number;
  pending: number;
  sent: number;
  failed: number;
  size: number;
  oldest: number;
  newest: number;
}

interface DequeuedEvent extends FileChangeEvent {
  queueId: string;
  attempts: number;
  lastAttemptAt?: number;
  status: 'pending' | 'sent' | 'failed';
}

/**
 * EventQueue manages offline event buffering and retry logic.
 * Stores file change events to SQLite when tunnel is unavailable,
 * retries when connectivity restored.
 */
export class EventQueue extends EventEmitter {
  // TODO: private _dbPath: string;
  // TODO: private _batchSize: number;
  // TODO: private _ttlMs: number;
  private isRunning: boolean = false;

  constructor(_dbPath: string, _batchSize: number = 50, _ttlMs: number = 86400000) {
    super();
    // TODO: Store config for implementation
  }

  async start(): Promise<void> {
    this.isRunning = true;
    // TODO: Initialize SQLite database
  }

  async stop(): Promise<void> {
    this.isRunning = false;
    // TODO: Close database connection
  }

  async enqueue(_event: FileChangeEvent): Promise<void> {
    if (!this.isRunning) {
      throw new Error('EventQueue is not running');
    }
    // TODO: Store event in SQLite and emit 'enqueued'
  }

  async dequeue(_count?: number): Promise<DequeuedEvent[]> {
    if (!this.isRunning) {
      throw new Error('EventQueue is not running');
    }
    // TODO: Return pending events from SQLite
    return [];
  }

  async remove(_eventIds: string[]): Promise<void> {
    if (!this.isRunning) {
      throw new Error('EventQueue is not running');
    }
    // TODO: Mark events as sent and emit 'processed'
  }

  async failed(_eventId: string, _error?: Error): Promise<void> {
    if (!this.isRunning) {
      throw new Error('EventQueue is not running');
    }
    // TODO: Increment retry count and emit 'retry'
  }

  async cleanup(): Promise<number> {
    if (!this.isRunning) {
      throw new Error('EventQueue is not running');
    }
    // TODO: Remove expired events and return count
    return 0;
  }

  getStats(): QueueStats {
    return {
      total: 0,
      pending: 0,
      sent: 0,
      failed: 0,
      size: 0,
      oldest: 0,
      newest: 0,
    };
  }
}
