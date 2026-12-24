/**
 * EventQueueDB - SQLite-based persistent event queue
 * Stores file change events when offline and replays on reconnect
 */

import * as sqlite3 from 'sqlite3';

export interface QueuedEvent {
  id?: number;
  eventId: string; // Unique event identifier for deduplication
  type: 'CREATED' | 'MODIFIED' | 'DELETED';
  path: string;
  size?: number;
  timestamp: number;
  isDirectory?: boolean;
  transmitted: boolean;
  transmittedAt?: number;
  deviceId: string;
  userId: string;
}

export class EventQueueDB {
  private db: sqlite3.Database;

  constructor(dbPath: string = ':memory:') {
    this.db = new sqlite3.Database(dbPath);
    this.initializeSchema();
  }

  private initializeSchema(): void {
    this.db.serialize(() => {
      // Events queue table
      this.db.run(`
        CREATE TABLE IF NOT EXISTS event_queue (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          event_id TEXT UNIQUE NOT NULL,
          type TEXT NOT NULL,
          path TEXT NOT NULL,
          size INTEGER,
          timestamp INTEGER NOT NULL,
          is_directory BOOLEAN DEFAULT 0,
          transmitted BOOLEAN DEFAULT 0,
          transmitted_at INTEGER,
          device_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          created_at INTEGER DEFAULT (strftime('%s000', 'now')),
          INDEX idx_timestamp (timestamp),
          INDEX idx_transmitted (transmitted),
          INDEX idx_device_user (device_id, user_id)
        )
      `);

      // Transmitted events log (for deduplication)
      this.db.run(`
        CREATE TABLE IF NOT EXISTS transmitted_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          event_id TEXT UNIQUE NOT NULL,
          transmitted_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL,
          INDEX idx_expires (expires_at)
        )
      `);
    });
  }

  /**
   * Queue an event for transmission
   */
  public async queueEvent(event: QueuedEvent): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.run(
        `INSERT OR IGNORE INTO event_queue
         (event_id, type, path, size, timestamp, is_directory, device_id, user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          event.eventId,
          event.type,
          event.path,
          event.size,
          event.timestamp,
          event.isDirectory ? 1 : 0,
          event.deviceId,
          event.userId,
        ],
        (err) => {
          if (err) reject(err);
          else resolve();
        }
      );
    });
  }

  /**
   * Get all pending (non-transmitted) events in FIFO order
   */
  public async getPendingEvents(): Promise<QueuedEvent[]> {
    return new Promise((resolve, reject) => {
      this.db.all(
        `SELECT id, event_id as eventId, type, path, size, timestamp,
                is_directory as isDirectory, device_id as deviceId, user_id as userId
         FROM event_queue
         WHERE transmitted = 0
         ORDER BY timestamp ASC, id ASC`,
        (err, rows: any[]) => {
          if (err) reject(err);
          else resolve(rows || []);
        }
      );
    });
  }

  /**
   * Mark events as transmitted
   */
  public async markTransmitted(eventIds: string[]): Promise<void> {
    if (eventIds.length === 0) return;

    return new Promise((resolve, reject) => {
      const placeholders = eventIds.map(() => '?').join(',');
      const sql = `UPDATE event_queue SET transmitted = 1, transmitted_at = strftime('%s000', 'now')
                   WHERE event_id IN (${placeholders})`;

      this.db.run(sql, eventIds, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  /**
   * Log transmitted event for deduplication (24 hour TTL)
   */
  public async logTransmitted(eventId: string, ttlMs: number = 86400000): Promise<void> {
    const now = Date.now();
    const expiresAt = now + ttlMs;

    return new Promise((resolve, reject) => {
      this.db.run(
        `INSERT OR REPLACE INTO transmitted_events (event_id, transmitted_at, expires_at)
         VALUES (?, ?, ?)`,
        [eventId, now, expiresAt],
        (err) => {
          if (err) reject(err);
          else resolve();
        }
      );
    });
  }

  /**
   * Check if event was recently transmitted
   */
  public async isRecentlyTransmitted(eventId: string): Promise<boolean> {
    return new Promise((resolve, reject) => {
      this.db.get(
        `SELECT 1 FROM transmitted_events
         WHERE event_id = ? AND expires_at > strftime('%s000', 'now')`,
        [eventId],
        (err, row) => {
          if (err) reject(err);
          else resolve(!!row);
        }
      );
    });
  }

  /**
   * Get queue statistics
   */
  public async getStats(): Promise<{
    pendingCount: number;
    transmittedCount: number;
    totalCount: number;
  }> {
    return new Promise((resolve, reject) => {
      this.db.get(
        `SELECT
           SUM(CASE WHEN transmitted = 0 THEN 1 ELSE 0 END) as pending,
           SUM(CASE WHEN transmitted = 1 THEN 1 ELSE 0 END) as transmitted,
           COUNT(*) as total
         FROM event_queue`,
        (err, row: any) => {
          if (err) reject(err);
          else {
            resolve({
              pendingCount: row?.pending || 0,
              transmittedCount: row?.transmitted || 0,
              totalCount: row?.total || 0,
            });
          }
        }
      );
    });
  }

  /**
   * Clear old transmitted events (expired TTL)
   */
  public async cleanupExpiredEvents(): Promise<number> {
    return new Promise((resolve, reject) => {
      this.db.run(
        `DELETE FROM transmitted_events WHERE expires_at <= strftime('%s000', 'now')`,
        function (err) {
          if (err) reject(err);
          else resolve(this.changes);
        }
      );
    });
  }

  /**
   * Enforce maximum queue size - keep newest events, discard oldest
   */
  public async enforceMaxSize(maxSize: number): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.run(
        `DELETE FROM event_queue WHERE id NOT IN (
           SELECT id FROM event_queue ORDER BY timestamp DESC, id DESC LIMIT ?
         )`,
        [maxSize],
        (err) => {
          if (err) reject(err);
          else resolve();
        }
      );
    });
  }

  /**
   * Clear all events
   */
  public async clear(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.serialize(() => {
        this.db.run('DELETE FROM event_queue', (err) => {
          if (err) reject(err);
          else resolve();
        });
      });
    });
  }

  /**
   * Close database connection
   */
  public async close(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }
}
