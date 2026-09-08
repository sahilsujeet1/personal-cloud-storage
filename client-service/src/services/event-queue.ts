import { EventEmitter } from 'events';
import sqlite3 from 'sqlite3';
import { FileChangeEvent } from '../models/file-change-event';
import { v4 as uuid } from 'uuid';
import fs from 'fs';
import path from 'path';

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
  private db: sqlite3.Database | null = null;
  private dbPath: string;
  private batchSize: number;
  private ttlMs: number;
  private isRunning: boolean = false;
  private cleanupInterval: NodeJS.Timeout | null = null;
  private readonly MAX_RETRIES = 3;
  private readonly RETRY_BACKOFF_MS = 5000;

  // In-memory stats cache for fast access
  private statsCache: QueueStats = {
    total: 0,
    pending: 0,
    sent: 0,
    failed: 0,
    size: 0,
    oldest: 0,
    newest: 0,
  };

  constructor(dbPath: string, batchSize: number = 50, ttlMs: number = 86400000) {
    super();
    this.dbPath = dbPath;
    this.batchSize = batchSize;
    this.ttlMs = ttlMs;
  }

  /**
   * Initialize database and start background tasks.
   */
  async start(): Promise<void> {
    if (this.isRunning) return;

    return new Promise((resolve, reject) => {
      try {
        // Create directory if needed
        const dir = path.dirname(this.dbPath);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }

        // Open database
        this.db = new sqlite3.Database(this.dbPath, (err) => {
          if (err) {
            reject(err);
            return;
          }

          this.createTables()
            .then(() => this.loadExistingEvents())
            .then(() => {
              this.isRunning = true;

              // Start cleanup interval (every hour)
              this.cleanupInterval = setInterval(() => {
                this.cleanup().catch((err) => this.emit('error', err));
              }, 3600000);

              this.emit('started');
              resolve();
            })
            .catch(reject);
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  /**
   * Gracefully shutdown queue.
   */
  async stop(): Promise<void> {
    this.isRunning = false;

    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }

    // Reset cache
    this.statsCache = {
      total: 0,
      pending: 0,
      sent: 0,
      failed: 0,
      size: 0,
      oldest: 0,
      newest: 0,
    };

    if (this.db) {
      return new Promise((resolve) => {
        this.db?.close((err) => {
          if (err) {
            this.emit('error', err);
          }
          this.db = null;
          this.emit('stopped');
          resolve();
        });
      });
    }

    this.emit('stopped');
  }

  /**
   * Add a file change event to the queue.
   */
  async enqueue(event: FileChangeEvent): Promise<void> {
    if (!this.isRunning || !this.db) {
      throw new Error('EventQueue is not running');
    }

    return new Promise((resolve, reject) => {
      const queueId = uuid();
      const now = Date.now();
      const self = this;

      // Check deduplication (same path + type within 1 second)
      this.db!.get(
        `SELECT id FROM events
         WHERE path = ? AND type = ?
         AND timestamp > ?
         AND status = 'pending'
         LIMIT 1`,
        [event.path, event.type, event.timestamp - 1000],
        (err, row: any) => {
          if (err) {
            self.emit('error', err);
            reject(err);
            return;
          }

          if (row) {
            resolve(); // Deduplicated
            return;
          }

          // Insert event
          self.db!.run(
            `INSERT INTO events
            (id, type, path, size, hash, timestamp, attempts, status, created_at, last_attempt_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [queueId, event.type, event.path, event.size || 0, event.hash || '', event.timestamp, 0, 'pending', now, null],
            (insertErr) => {
              if (insertErr) {
                self.emit('error', insertErr);
                reject(insertErr);
              } else {
                // Update stats cache
                self.statsCache.total++;
                self.statsCache.pending++;
                self.statsCache.size += event.size || 0;
                if (!self.statsCache.oldest || event.timestamp < self.statsCache.oldest) {
                  self.statsCache.oldest = event.timestamp;
                }
                if (!self.statsCache.newest || event.timestamp > self.statsCache.newest) {
                  self.statsCache.newest = event.timestamp;
                }

                self.emit('enqueued', { queueId, ...event });
                resolve();
              }
            }
          );
        }
      );
    });
  }

  /**
   * Get pending events (doesn't remove them).
   */
  async dequeue(count: number = this.batchSize): Promise<DequeuedEvent[]> {
    if (!this.isRunning || !this.db) {
      throw new Error('EventQueue is not running');
    }

    return new Promise((resolve, reject) => {
      this.db!.all(
        `SELECT id as queueId, type, path, size, hash, timestamp, attempts, status, last_attempt_at as lastAttemptAt
         FROM events
         WHERE status = 'pending'
         ORDER BY timestamp ASC
         LIMIT ?`,
        [count],
        (err, rows: any[]) => {
          if (err) {
            this.emit('error', err);
            reject(err);
            return;
          }

          const result: DequeuedEvent[] = (rows || []).map((row) => ({
            id: '', // Original event ID not stored, use queueId
            deviceId: '', // Not stored in queue
            isDirectory: false,
            ...row,
          }));

          resolve(result);
        }
      );
    });
  }

  /**
   * Mark events as sent/remove from queue.
   */
  async remove(eventIds: string[]): Promise<void> {
    if (!this.isRunning || !this.db) {
      throw new Error('EventQueue is not running');
    }

    return new Promise((resolve, reject) => {
      if (eventIds.length === 0) {
        resolve();
        return;
      }

      const placeholders = eventIds.map(() => '?').join(',');
      const self = this;

      this.db!.run(
        `UPDATE events SET status = 'sent' WHERE id IN (${placeholders})`,
        eventIds,
        (err) => {
          if (err) {
            self.emit('error', err);
            reject(err);
          } else {
            // Update stats cache (total only counts pending events)
            self.statsCache.total = Math.max(0, self.statsCache.total - eventIds.length);
            self.statsCache.pending = Math.max(0, self.statsCache.pending - eventIds.length);
            self.statsCache.sent += eventIds.length;

            self.emit('processed', eventIds);
            resolve();
          }
        }
      );
    });
  }

  /**
   * Mark event as failed and schedule retry.
   */
  async failed(eventId: string, _error?: Error): Promise<void> {
    if (!this.isRunning || !this.db) {
      throw new Error('EventQueue is not running');
    }

    return new Promise((resolve, reject) => {
      const self = this;

      this.db!.get('SELECT attempts FROM events WHERE id = ? LIMIT 1', [eventId], (err, row: any) => {
        if (err) {
          self.emit('error', err);
          reject(err);
          return;
        }

        if (!row) {
          resolve();
          return;
        }

        const attempts = row.attempts + 1;
        const now = Date.now();

        if (attempts >= self.MAX_RETRIES) {
          self.db!.run(
            `UPDATE events SET status = 'failed', attempts = ? WHERE id = ?`,
            [attempts, eventId],
            (updateErr) => {
              if (updateErr) {
                self.emit('error', updateErr);
                reject(updateErr);
              } else {
                const retryDelay = self.RETRY_BACKOFF_MS * Math.pow(2, attempts - 1);
                self.emit('retry', {
                  eventId,
                  attempt: attempts,
                  nextRetryIn: retryDelay,
                });
                resolve();
              }
            }
          );
        } else {
          self.db!.run(
            `UPDATE events SET attempts = ?, last_attempt_at = ? WHERE id = ?`,
            [attempts, now, eventId],
            (updateErr) => {
              if (updateErr) {
                self.emit('error', updateErr);
                reject(updateErr);
              } else {
                const retryDelay = self.RETRY_BACKOFF_MS * Math.pow(2, attempts - 1);
                self.emit('retry', {
                  eventId,
                  attempt: attempts,
                  nextRetryIn: retryDelay,
                });
                resolve();
              }
            }
          );
        }
      });
    });
  }

  /**
   * Remove expired events from queue.
   */
  async cleanup(): Promise<number> {
    if (!this.isRunning || !this.db) {
      throw new Error('EventQueue is not running');
    }

    return new Promise((resolve) => {
      const now = Date.now();
      const ttlMs = this.ttlMs;
      const self = this;

      this.db!.run(`DELETE FROM events WHERE created_at < ?`, [now - ttlMs], function (err) {
        if (err) {
          self.emit('error', err);
          resolve(0);
        } else {
          const changes = this.changes || 0;
          if (changes > 0) {
            // Update stats cache
            self.statsCache.total = Math.max(0, self.statsCache.total - changes);
            self.emit('cleanup', changes);
          }
          resolve(changes);
        }
      });
    });
  }

  /**
   * Get queue statistics (from in-memory cache).
   */
  getStats(): QueueStats {
    if (!this.isRunning) {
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

    return { ...this.statsCache };
  }

  /**
   * Load existing events from database and populate stats cache.
   */
  private loadExistingEvents(): Promise<void> {
    if (!this.db) {
      return Promise.reject(new Error('Database not initialized'));
    }

    return new Promise((resolve, reject) => {
      this.db!.get(
        `SELECT SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending,
                SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) as sent,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
                SUM(COALESCE(size, 0)) as size,
                MIN(timestamp) as oldest,
                MAX(timestamp) as newest
         FROM events
         WHERE status = 'pending'`,
        (err, row: any) => {
          if (err) {
            reject(err);
            return;
          }

          // Load pending count from DB, then query for sent/failed separately
          const pendingCount = row?.pending || 0;
          const oldest = row?.oldest || 0;
          const newest = row?.newest || 0;

          // Query for sent and failed events
          this.db!.get(
            `SELECT SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) as sent,
                    SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed
             FROM events
             WHERE status IN ('sent', 'failed')`,
            (err2, row2: any) => {
              if (err2) {
                reject(err2);
                return;
              }

              const sentCount = row2?.sent || 0;
              const failedCount = row2?.failed || 0;

              // Initialize cache: total = only pending events in queue
              this.statsCache = {
                total: pendingCount,
                pending: pendingCount,
                sent: sentCount,
                failed: failedCount,
                size: row?.size || 0,
                oldest,
                newest,
              };

              resolve();
            }
          );
        }
      );
    });
  }

  /**
   * Create database tables.
   */
  private createTables(): Promise<void> {
    if (!this.db) {
      return Promise.reject(new Error('Database not initialized'));
    }

    return new Promise((resolve, reject) => {
      this.db!.exec(
        `
        CREATE TABLE IF NOT EXISTS events (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          path TEXT NOT NULL,
          size INTEGER DEFAULT 0,
          hash TEXT DEFAULT '',
          timestamp INTEGER NOT NULL,
          attempts INTEGER DEFAULT 0,
          status TEXT DEFAULT 'pending',
          created_at INTEGER NOT NULL,
          last_attempt_at INTEGER,
          UNIQUE(path, timestamp, type)
        );

        CREATE INDEX IF NOT EXISTS idx_status ON events(status);
        CREATE INDEX IF NOT EXISTS idx_timestamp ON events(timestamp);
        CREATE INDEX IF NOT EXISTS idx_created_at ON events(created_at);
      `,
        (err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        }
      );
    });
  }
}
