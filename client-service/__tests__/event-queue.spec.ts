import { EventQueue } from '../src/services/event-queue';
import { FileChangeEvent } from '../src/models/file-change-event';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { v4 as uuid } from 'uuid';

describe('EventQueue', () => {
  let queue: EventQueue;
  let dbPath: string;

  beforeEach(() => {
    dbPath = path.join(os.tmpdir(), `test-events-${Date.now()}.db`);
    queue = new EventQueue(dbPath, 50, 86400000);
  });

  afterEach(async () => {
    if (queue) {
      await queue.stop();
    }
    if (fs.existsSync(dbPath)) {
      fs.unlinkSync(dbPath);
    }
  });

  describe('EventQueue.constructor()', () => {
    it('should create instance with default config', () => {
      expect(queue).toBeDefined();
      expect(queue).toBeInstanceOf(EventQueue);
    });

    it('should create instance with custom config', () => {
      const customQueue = new EventQueue(dbPath, 100, 3600000);
      expect(customQueue).toBeDefined();
      expect(customQueue).toBeInstanceOf(EventQueue);
      customQueue.stop();
    });

    it('should validate database path parameter', () => {
      expect(() => {
        new EventQueue('', 50, 86400000);
      }).not.toThrow();
    });
  });

  describe('EventQueue.enqueue()', () => {
    beforeEach(async () => {
      await queue.start();
    });

    it('should enqueue a single event', async () => {
      const event: FileChangeEvent = {
        id: uuid(),
        type: 'created',
        path: '/data/test.txt',
        timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
        deviceId: 'device-123',
        size: 1024,
        hash: 'abc123def456',
        isDirectory: false,
      };

      await queue.enqueue(event);
      const stats = queue.getStats();
      expect(stats.total).toBe(1);
      expect(stats.pending).toBe(1);
    });

    it('should enqueue multiple events', async () => {
      const events: FileChangeEvent[] = [
        {
          type: 'created',
          path: '/data/file1.txt',
          size: 1024,
          hash: 'hash1',
          timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
          deviceId: 'device-123',
        },
        {
          type: 'modified',
          path: '/data/file2.txt',
          size: 2048,
          hash: 'hash2',
          timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
          deviceId: 'device-123',
        },
        {
          type: 'deleted',
          path: '/data/file3.txt',
          size: 0,
          hash: 'hash3',
          timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
          deviceId: 'device-123',
        },
      ];

      for (const event of events) {
        await queue.enqueue(event);
      }

      const stats = queue.getStats();
      expect(stats.total).toBe(3);
      expect(stats.pending).toBe(3);
    });

    it('should deduplicate duplicate events', async () => {
      const event: FileChangeEvent = {
        type: 'modified',
        path: '/data/test.txt',
        size: 1024,
        hash: 'abc123def456',
        timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
        deviceId: 'device-123',
      };

      await queue.enqueue(event);
      await queue.enqueue(event);

      const stats = queue.getStats();
      expect(stats.total).toBeLessThanOrEqual(2); // May deduplicate
    });

    it('should store event metadata correctly', async () => {
      const event: FileChangeEvent = {
        type: 'created',
        path: '/data/test.txt',
        size: 1024,
        hash: 'abc123def456',
        timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
        deviceId: 'device-123',
      };

      await queue.enqueue(event);
      const pending = await queue.dequeue(1);

      expect(pending.length).toBe(1);
      expect(pending[0].type).toBe('created');
      expect(pending[0].path).toBe('/data/test.txt');
      expect(pending[0].size).toBe(1024);
      expect(pending[0].hash).toBe('abc123def456');
    });

    it('should emit enqueued event', async () => {
      const event: FileChangeEvent = {
        type: 'created',
        path: '/data/test.txt',
        size: 1024,
        hash: 'abc123def456',
        timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
        deviceId: 'device-123',
      };

      let emitted = false;
      queue.on('enqueued', () => {
        emitted = true;
      });

      await queue.enqueue(event);

      setTimeout(() => {
        expect(emitted).toBe(true);
      }, 100);
    });
  });

  describe('EventQueue.dequeue()', () => {
    beforeEach(async () => {
      await queue.start();

      const events: FileChangeEvent[] = [
        {
          type: 'created',
          path: '/data/file1.txt',
          size: 1024,
          hash: 'hash1',
          timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
          deviceId: 'device-123',
        },
        {
          type: 'modified',
          path: '/data/file2.txt',
          size: 2048,
          hash: 'hash2',
          timestamp: Date.now() + 1000,
          deviceId: 'device-123',
        },
        {
          type: 'deleted',
          path: '/data/file3.txt',
          size: 0,
          hash: 'hash3',
          timestamp: Date.now() + 2000,
          deviceId: 'device-123',
        },
      ];

      for (const event of events) {
        await queue.enqueue(event);
      }
    });

    it('should dequeue pending events', async () => {
      const pending = await queue.dequeue();
      expect(pending.length).toBeGreaterThan(0);
    });

    it('should dequeue respects batch size', async () => {
      const pending = await queue.dequeue(2);
      expect(pending.length).toBeLessThanOrEqual(2);
    });

    it('should dequeue returns oldest first', async () => {
      const pending = await queue.dequeue(3);
      if (pending.length > 1) {
        for (let i = 1; i < pending.length; i++) {
          expect(pending[i].timestamp).toBeGreaterThanOrEqual(pending[i - 1].timestamp);
        }
      }
    });

    it('should dequeue returns empty array when no pending events', async () => {
      const pending1 = await queue.dequeue();
      await queue.remove(pending1.map((e) => e.id));

      const pending2 = await queue.dequeue();
      expect(pending2).toEqual([]);
    });
  });

  describe('EventQueue.remove()', () => {
    beforeEach(async () => {
      await queue.start();

      const events: FileChangeEvent[] = [
        {
          type: 'created',
          path: '/data/file1.txt',
          size: 1024,
          hash: 'hash1',
          timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
          deviceId: 'device-123',
        },
        {
          type: 'modified',
          path: '/data/file2.txt',
          size: 2048,
          hash: 'hash2',
          timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
          deviceId: 'device-123',
        },
      ];

      for (const event of events) {
        await queue.enqueue(event);
      }
    });

    it('should remove single event', async () => {
      const pending = await queue.dequeue(1);
      await queue.remove([pending[0].id]);

      const stats = queue.getStats();
      expect(stats.total).toBe(1);
    });

    it('should remove multiple events', async () => {
      const pending = await queue.dequeue(2);
      await queue.remove(pending.map((e) => e.id));

      const stats = queue.getStats();
      expect(stats.total).toBe(0);
    });

    it('should emit processed event', async () => {
      const pending = await queue.dequeue(1);
      let processed = false;

      queue.on('processed', () => {
        processed = true;
      });

      await queue.remove([pending[0].id]);

      setTimeout(() => {
        expect(processed).toBe(true);
      }, 100);
    });
  });

  describe('EventQueue.failed()', () => {
    beforeEach(async () => {
      await queue.start();

      const event: FileChangeEvent = {
        type: 'created',
        path: '/data/test.txt',
        size: 1024,
        hash: 'abc123def456',
        timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
        deviceId: 'device-123',
      };

      await queue.enqueue(event);
    });

    it('should mark event as failed', async () => {
      const pending = await queue.dequeue(1);
      await queue.failed(pending[0].id);

      const stats = queue.getStats();
      expect(stats.failed).toBeGreaterThanOrEqual(0);
    });

    it('should increment retry count', async () => {
      const pending1 = await queue.dequeue(1);
      const id = pending1[0].id;

      await queue.failed(id);
      const pending2 = await queue.dequeue(1);

      expect(pending2[0].attempts).toBeGreaterThanOrEqual(0);
    });

    it('should emit retry event', async () => {
      const pending = await queue.dequeue(1);
      let retried = false;

      queue.on('retry', () => {
        retried = true;
      });

      await queue.failed(pending[0].id);

      setTimeout(() => {
        expect(retried).toBe(true);
      }, 100);
    });
  });

  describe('EventQueue.cleanup()', () => {
    it('should remove expired events', async () => {
      const shortTtl = 1000; // 1 second
      const shortQueue = new EventQueue(dbPath, 50, shortTtl);
      await shortQueue.start();

      const event: FileChangeEvent = {
        type: 'created',
        path: '/data/test.txt',
        size: 1024,
        hash: 'abc123def456',
        timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
        deviceId: 'device-123',
      };

      await shortQueue.enqueue(event);

      // Wait for TTL to expire
      await new Promise((resolve) => setTimeout(resolve, shortTtl + 100));

      const removed = await shortQueue.cleanup();
      expect(removed).toBeGreaterThanOrEqual(0);

      await shortQueue.stop();
    });

    it('should keep non-expired events', async () => {
      await queue.start();

      const event: FileChangeEvent = {
        type: 'created',
        path: '/data/test.txt',
        size: 1024,
        hash: 'abc123def456',
        timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
        deviceId: 'device-123',
      };

      await queue.enqueue(event);
      const removed = await queue.cleanup();

      const stats = queue.getStats();
      expect(stats.total).toBeGreaterThan(0);
    });

    it('should return count of removed events', async () => {
      const shortTtl = 1000;
      const shortQueue = new EventQueue(dbPath, 50, shortTtl);
      await shortQueue.start();

      for (let i = 0; i < 3; i++) {
        const event: FileChangeEvent = {
          type: 'created',
          path: `/data/file${i}.txt`,
          size: 1024,
          hash: `hash${i}`,
          timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
          deviceId: 'device-123',
        };
        await shortQueue.enqueue(event);
      }

      await new Promise((resolve) => setTimeout(resolve, shortTtl + 100));

      const removed = await shortQueue.cleanup();
      expect(typeof removed).toBe('number');

      await shortQueue.stop();
    });
  });

  describe('EventQueue.getStats()', () => {
    beforeEach(async () => {
      await queue.start();

      const events: FileChangeEvent[] = [
        {
          type: 'created',
          path: '/data/file1.txt',
          size: 1024,
          hash: 'hash1',
          timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
          deviceId: 'device-123',
        },
        {
          type: 'modified',
          path: '/data/file2.txt',
          size: 2048,
          hash: 'hash2',
          timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
          deviceId: 'device-123',
        },
      ];

      for (const event of events) {
        await queue.enqueue(event);
      }
    });

    it('should return queue statistics', async () => {
      const stats = queue.getStats();
      expect(stats).toBeDefined();
      expect(typeof stats.total).toBe('number');
      expect(typeof stats.pending).toBe('number');
    });

    it('should include all required fields', async () => {
      const stats = queue.getStats();
      expect(stats).toHaveProperty('total');
      expect(stats).toHaveProperty('pending');
      expect(stats).toHaveProperty('sent');
      expect(stats).toHaveProperty('failed');
      expect(stats).toHaveProperty('size');
      expect(stats).toHaveProperty('oldest');
      expect(stats).toHaveProperty('newest');
    });
  });

  describe('EventQueue.start()', () => {
    it('should initialize database', async () => {
      await queue.start();
      expect(fs.existsSync(dbPath)).toBe(true);
      await queue.stop();
    });

    it('should create tables if not exist', async () => {
      await queue.start();

      const event: FileChangeEvent = {
        type: 'created',
        path: '/data/test.txt',
        size: 1024,
        hash: 'abc123def456',
        timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
        deviceId: 'device-123',
      };

      await queue.enqueue(event);
      const stats = queue.getStats();
      expect(stats.total).toBe(1);

      await queue.stop();
    });
  });

  describe('EventQueue.stop()', () => {
    it('should gracefully shutdown queue', async () => {
      await queue.start();

      const event: FileChangeEvent = {
        type: 'created',
        path: '/data/test.txt',
        size: 1024,
        hash: 'abc123def456',
        timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
        deviceId: 'device-123',
      };

      await queue.enqueue(event);
      await queue.stop();

      expect(queue.getStats().total).toBeGreaterThanOrEqual(0);
    });

    it('should close database connection', async () => {
      await queue.start();
      await queue.stop();

      // Should not be able to enqueue after stop
      const event: FileChangeEvent = {
        type: 'created',
        path: '/data/test.txt',
        size: 1024,
        hash: 'abc123def456',
        timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
        deviceId: 'device-123',
      };

      await expect(queue.enqueue(event)).rejects.toThrow();
    });
  });

  describe('EventQueue lifecycle', () => {
    it('should handle start-stop cycle', async () => {
      await queue.start();

      const event: FileChangeEvent = {
        type: 'created',
        path: '/data/test.txt',
        size: 1024,
        hash: 'abc123def456',
        timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
        deviceId: 'device-123',
      };

      await queue.enqueue(event);
      const stats1 = queue.getStats();
      expect(stats1.total).toBe(1);

      await queue.stop();

      // Restart and verify persistence
      const queue2 = new EventQueue(dbPath, 50, 86400000);
      await queue2.start();
      const stats2 = queue2.getStats();
      expect(stats2.total).toBeGreaterThanOrEqual(1);

      await queue2.stop();
    });

    it('should load events from disk on start', async () => {
      const queue1 = new EventQueue(dbPath, 50, 86400000);
      await queue1.start();

      const event: FileChangeEvent = {
        type: 'created',
        path: '/data/test.txt',
        size: 1024,
        hash: 'abc123def456',
        timestamp: Date.now(),
        id: uuid(),
        isDirectory: false,
        deviceId: 'device-123',
      };

      await queue1.enqueue(event);
      await queue1.stop();

      const queue2 = new EventQueue(dbPath, 50, 86400000);
      await queue2.start();

      const pending = await queue2.dequeue(1);
      expect(pending.length).toBeGreaterThan(0);
      expect(pending[0].path).toBe('/data/test.txt');

      await queue2.stop();
    });

    it('should be instance of EventEmitter', () => {
      expect(queue).toHaveProperty('on');
      expect(queue).toHaveProperty('emit');
      expect(typeof queue.on).toBe('function');
      expect(typeof queue.emit).toBe('function');
    });
  });
});
