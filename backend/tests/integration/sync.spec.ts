/**
 * Real-time Sync Service Integration Tests
 * TDD: SPECS.md → Phase 3 → Module 7 → Sync Service
 *
 * Tests for:
 * - FileSystemMonitorService - Spec 7.1: File System Monitoring
 * - FileMonitorService - Spec 7.2: Event Transmission to Backend
 * - SyncService - Spec 7.3: WebSocket Broadcasting
 */

import { FileSystemMonitorService, SyncEvent } from '../../src/modules/sync/file-system-monitor';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

// ================================================================================
// SPEC 7.1: File System Monitoring (Client)
// ================================================================================

describe('FileSystemMonitorService - Spec 7.1: File System Monitoring', () => {
  let service: FileSystemMonitorService;
  let tempDir: string;

  beforeAll(() => {
    // Create temporary directory for testing
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-test-'));
  });

  afterAll(() => {
    // Clean up temp directory
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true });
    }
  });

  beforeEach(() => {
    service = new FileSystemMonitorService();
  });

  afterEach(async () => {
    if (service.getIsWatching()) {
      await service.stop();
    }
  });

  // Spec 7.1 Test 1: File creation detection
  it('should detect file creation events', async () => {
    // GIVEN: chokidar watching directory
    // WHEN: new file created
    // THEN: emit { type: 'CREATED', path, size, timestamp }

    return new Promise<void>((resolve) => {
      const events: SyncEvent[] = [];

      service.on('batch', (batch: SyncEvent[]) => {
        events.push(...batch);
      });

      service.on('ready', () => {
        // Create a file
        const filePath = path.join(tempDir, 'test-file.txt');
        fs.writeFileSync(filePath, 'test content');
      });

      service.watch(tempDir);

      // Wait for event and verify
      setTimeout(() => {
        expect(events.length).toBeGreaterThan(0);
        const createdEvent = events.find(e => e.type === 'CREATED');
        expect(createdEvent).toBeDefined();
        expect(createdEvent?.path).toContain('test-file.txt');
        expect(createdEvent?.type).toBe('CREATED');
        expect(createdEvent).toHaveProperty('timestamp');
        resolve();
      }, 1000);
    });
  });

  // Spec 7.1 Test 2: Initialize and watch directory
  it('should start watching directory on watch() call', async () => {
    // GIVEN: FileSystemMonitorService created
    // WHEN: watch() called with valid directory
    // THEN: isWatching should return true

    return new Promise<void>((resolve) => {
      expect(service.getIsWatching()).toBe(false);

      service.on('ready', async () => {
        expect(service.getIsWatching()).toBe(true);
        await service.stop();
        resolve();
      });

      service.watch(tempDir);
    });
  });

  // Spec 7.1 Test 3: Emit batch events with debounce
  it('should batch file events within debounce period', async () => {
    // GIVEN: FileSystemMonitorService with 100ms debounce
    // WHEN: multiple files created rapidly
    // THEN: emit one batch with all events

    return new Promise<void>((resolve) => {
      const batchCalls: SyncEvent[][] = [];
      const testService = new FileSystemMonitorService({ debounceMs: 100 });

      testService.on('batch', (batch: SyncEvent[]) => {
        batchCalls.push(batch);
      });

      testService.on('ready', () => {
        // Create 3 files rapidly
        fs.writeFileSync(path.join(tempDir, 'batch-file1.txt'), 'content');
        fs.writeFileSync(path.join(tempDir, 'batch-file2.txt'), 'content');
        fs.writeFileSync(path.join(tempDir, 'batch-file3.txt'), 'content');
      });

      testService.watch(tempDir);

      // Verify batching
      setTimeout(() => {
        expect(batchCalls.length).toBeGreaterThan(0);
        const totalEvents = batchCalls.reduce((sum, batch) => sum + batch.length, 0);
        expect(totalEvents).toBeGreaterThanOrEqual(3);
        testService.stop().then(() => resolve());
      }, 500);
    });
  });

  // Spec 7.1 Test 4: Ignore temporary files (.tmp, .swp)
  it('should ignore temporary files (.tmp, .swp)', async () => {
    // GIVEN: FileSystemMonitorService watching directory
    // WHEN: temporary files created
    // THEN: not included in batches

    return new Promise<void>((resolve) => {
      const batches: SyncEvent[][] = [];

      service.on('batch', (batch: SyncEvent[]) => {
        batches.push(batch);
      });

      service.on('ready', () => {
        // Create normal and temporary files
        fs.writeFileSync(path.join(tempDir, 'normal.txt'), 'content');
        fs.writeFileSync(path.join(tempDir, 'file.tmp'), 'temp');
        fs.writeFileSync(path.join(tempDir, '.file.txt.swp'), 'swap');
      });

      service.watch(tempDir);

      setTimeout(() => {
        const allEvents = batches.flat();
        // Should only include normal.txt, not .tmp or .swp
        const tmpFiles = allEvents.filter(e => e.path.includes('.tmp') || e.path.includes('.swp'));
        expect(tmpFiles.length).toBe(0);
        resolve();
      }, 500);
    });
  });

  // Spec 7.1 Test 5: Stop watching
  it('should stop watching directory and clean up', async () => {
    // GIVEN: currently watching
    // WHEN: stop() called
    // THEN: isWatching returns false

    service.on('ready', async () => {
      expect(service.getIsWatching()).toBe(true);
      await service.stop();
      expect(service.getIsWatching()).toBe(false);
    });

    service.watch(tempDir);

    return new Promise<void>((resolve) => {
      setTimeout(() => {
        resolve();
      }, 200);
    });
  });

  // Spec 7.1 Test 6: File size in events
  it('should include file size in CREATED and MODIFIED events', async () => {
    // GIVEN: monitoring directory
    // WHEN: file created or modified
    // THEN: event includes size property

    return new Promise<void>((resolve) => {
      const events: SyncEvent[] = [];

      service.on('batch', (batch: SyncEvent[]) => {
        events.push(...batch);
      });

      service.on('ready', () => {
        const filePath = path.join(tempDir, 'sized-file.txt');
        fs.writeFileSync(filePath, 'test content with size');
      });

      service.watch(tempDir);

      setTimeout(() => {
        const createdEvent = events.find(e => e.type === 'CREATED' && e.path.includes('sized-file'));
        expect(createdEvent).toBeDefined();
        expect(createdEvent?.size).toBeGreaterThan(0);
        expect(typeof createdEvent?.timestamp).toBe('number');
        resolve();
      }, 1000);
    });
  });

  // Spec 7.1 Test 7: Directory creation detection
  it('should detect directory creation events', async () => {
    // GIVEN: monitoring parent directory
    // WHEN: subdirectory created
    // THEN: emit CREATED event with isDirectory=true

    return new Promise<void>((resolve) => {
      const events: SyncEvent[] = [];

      service.on('batch', (batch: SyncEvent[]) => {
        events.push(...batch);
      });

      service.on('ready', () => {
        const subDir = path.join(tempDir, 'subdir');
        fs.mkdirSync(subDir);
      });

      service.watch(tempDir);

      setTimeout(() => {
        const dirEvent = events.find(e => e.type === 'CREATED' && e.isDirectory);
        expect(dirEvent).toBeDefined();
        expect(dirEvent?.isDirectory).toBe(true);
        resolve();
      }, 1000);
    });
  });

  // Spec 7.1 Test 8: File modification tracking
  it('should detect file modification events', async () => {
    // GIVEN: file existing in watched directory
    // WHEN: file content modified
    // THEN: emit MODIFIED event

    return new Promise<void>((resolve) => {
      const events: SyncEvent[] = [];
      const testFile = path.join(tempDir, 'modify-test.txt');

      // Create file first
      fs.writeFileSync(testFile, 'initial content');

      service.on('batch', (batch: SyncEvent[]) => {
        events.push(...batch);
      });

      service.on('ready', () => {
        // Modify file after watcher is ready
        setTimeout(() => {
          fs.writeFileSync(testFile, 'modified content that is longer');
        }, 100);
      });

      service.watch(tempDir);

      setTimeout(() => {
        const modifiedEvent = events.find(e => e.type === 'MODIFIED' && e.path.includes('modify-test'));
        expect(modifiedEvent).toBeDefined();
        expect(modifiedEvent?.type).toBe('MODIFIED');
        resolve();
      }, 1000);
    });
  });

  // Spec 7.1 Test 9: File deletion tracking
  it('should detect file deletion events', async () => {
    // GIVEN: file existing in watched directory
    // WHEN: file deleted
    // THEN: emit DELETED event

    return new Promise<void>((resolve) => {
      const events: SyncEvent[] = [];
      const testFile = path.join(tempDir, 'delete-test.txt');

      fs.writeFileSync(testFile, 'to be deleted');

      service.on('batch', (batch: SyncEvent[]) => {
        events.push(...batch);
      });

      service.on('ready', () => {
        setTimeout(() => {
          fs.unlinkSync(testFile);
        }, 100);
      });

      service.watch(tempDir);

      setTimeout(() => {
        const deletedEvent = events.find(e => e.type === 'DELETED' && e.path.includes('delete-test'));
        expect(deletedEvent).toBeDefined();
        expect(deletedEvent?.type).toBe('DELETED');
        resolve();
      }, 1000);
    });
  });

  // Spec 7.1 Test 10: Get watch path
  it('should track and return current watch path', async () => {
    // GIVEN: FileSystemMonitorService created
    // WHEN: watch() called
    // THEN: getWatchPath() returns the watched directory

    expect(service.getWatchPath()).toBeNull();

    service.on('ready', () => {
      expect(service.getWatchPath()).toBe(tempDir);
    });

    service.watch(tempDir);
  });
});

// ================================================================================
// SPEC 7.2: Event Transmission to Backend (Pending)
// ================================================================================

describe('FileMonitorService - Spec 7.2: Event Transmission', () => {
  // Tests for:
  // - Send events to backend within 2 seconds
  // - Queue events if offline
  // - Replay queued events on reconnect
  // - Prevent duplicate transmission
  // (To be implemented next)
});

// ================================================================================
// SPEC 7.3: WebSocket Broadcasting (Pending)
// ================================================================================

describe('SyncService - Spec 7.3: WebSocket Broadcasting', () => {
  // Tests for:
  // - Push changes to subscribed clients
  // - Permission-based filtering
  // - Handle 1000+ concurrent subscribers
  // - Clean up subscriptions on disconnect
  // (To be implemented after 7.2)
});
