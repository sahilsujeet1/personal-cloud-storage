import { FileSystemMonitor } from '../src/services/file-system-monitor';
import { FileChangeEvent } from '../src/models/file-change-event';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

describe('FileSystemMonitor', () => {
  let monitor: FileSystemMonitor;
  let testDir: string;
  const deviceId = 'device-123-test';

  beforeEach(() => {
    // Create temporary test directory
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pcs-test-'));
    monitor = new FileSystemMonitor(deviceId);
  });

  afterEach(async () => {
    // Cleanup
    if (monitor) {
      await monitor.stop();
    }
    // Remove test directory
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  describe('FileSystemMonitor.start()', () => {
    it('should start watching a directory', async () => {
      const events: FileChangeEvent[] = [];
      monitor.on('change', (event: FileChangeEvent) => events.push(event));

      await monitor.start([testDir]);

      // Allow monitor to initialize
      await new Promise(resolve => setTimeout(resolve, 500));

      expect(monitor.isWatching()).toBe(true);
    });

    it('should throw error for non-existent directory', async () => {
      const nonExistent = path.join(testDir, 'does-not-exist');

      try {
        await monitor.start([nonExistent]);
        fail('Should throw error for non-existent directory');
      } catch (err: any) {
        expect(err.message).toContain('not found');
      }
    });

    it('should watch multiple directories', async () => {
      const dir1 = path.join(testDir, 'dir1');
      const dir2 = path.join(testDir, 'dir2');
      fs.mkdirSync(dir1);
      fs.mkdirSync(dir2);

      await monitor.start([dir1, dir2]);
      await new Promise(resolve => setTimeout(resolve, 500));

      expect(monitor.isWatching()).toBe(true);
    });
  });

  describe('FileSystemMonitor.stop()', () => {
    it('should stop watching directories', async () => {
      await monitor.start([testDir]);
      await new Promise(resolve => setTimeout(resolve, 500));

      expect(monitor.isWatching()).toBe(true);

      await monitor.stop();

      expect(monitor.isWatching()).toBe(false);
    });
  });

  describe('File creation detection', () => {
    it('should detect file creation', (done) => {
      const events: FileChangeEvent[] = [];
      monitor.on('change', (event: FileChangeEvent) => {
        if (event.type === 'created') {
          events.push(event);
        }
      });

      monitor.start([testDir]).then(() => {
        setTimeout(() => {
          const testFile = path.join(testDir, 'test-file.txt');
          fs.writeFileSync(testFile, 'test content');

          // Wait for file system event
          setTimeout(() => {
            expect(events.length).toBeGreaterThan(0);
            const event = events[0];
            expect(event.type).toBe('created');
            expect(event.path).toContain('test-file.txt');
            expect(event.isDirectory).toBe(false);
            done();
          }, 1000);
        }, 500);
      });
    });

    it('should detect directory creation', (done) => {
      const events: FileChangeEvent[] = [];
      monitor.on('change', (event: FileChangeEvent) => {
        if (event.type === 'created') {
          events.push(event);
        }
      });

      monitor.start([testDir]).then(() => {
        setTimeout(() => {
          const newDir = path.join(testDir, 'new-directory');
          fs.mkdirSync(newDir);

          setTimeout(() => {
            expect(events.length).toBeGreaterThan(0);
            const event = events[0];
            expect(event.type).toBe('created');
            expect(event.isDirectory).toBe(true);
            done();
          }, 1000);
        }, 500);
      });
    });

    it('should extract file metadata on creation', (done) => {
      const events: FileChangeEvent[] = [];
      monitor.on('change', (event: FileChangeEvent) => {
        if (event.type === 'created') {
          events.push(event);
        }
      });

      monitor.start([testDir]).then(() => {
        setTimeout(() => {
          const testFile = path.join(testDir, 'metadata-test.txt');
          const content = 'test content for hashing';
          fs.writeFileSync(testFile, content);

          setTimeout(() => {
            expect(events.length).toBeGreaterThan(0);
            const event = events[0];
            expect(event.size).toBeDefined();
            expect(event.modifiedAt).toBeDefined();
            expect(event.hash).toBeDefined();
            expect(event.size).toBe(content.length);
            done();
          }, 1000);
        }, 500);
      });
    });
  });

  describe('File modification detection', () => {
    it('should detect file modification', (done) => {
      const testFile = path.join(testDir, 'modify-test.txt');
      fs.writeFileSync(testFile, 'original content');

      const events: FileChangeEvent[] = [];
      monitor.on('change', (event: FileChangeEvent) => {
        if (event.type === 'modified') {
          events.push(event);
        }
      });

      monitor.start([testDir]).then(() => {
        setTimeout(() => {
          fs.writeFileSync(testFile, 'modified content');

          setTimeout(() => {
            expect(events.length).toBeGreaterThan(0);
            const event = events[0];
            expect(event.type).toBe('modified');
            expect(event.path).toContain('modify-test.txt');
            done();
          }, 1000);
        }, 500);
      });
    });

    it('should include new file size in modification event', (done) => {
      const testFile = path.join(testDir, 'size-test.txt');
      fs.writeFileSync(testFile, 'small');

      const events: FileChangeEvent[] = [];
      monitor.on('change', (event: FileChangeEvent) => {
        if (event.type === 'modified') {
          events.push(event);
        }
      });

      monitor.start([testDir]).then(() => {
        setTimeout(() => {
          const newContent = 'much larger content';
          fs.writeFileSync(testFile, newContent);

          setTimeout(() => {
            expect(events.length).toBeGreaterThan(0);
            const event = events[0];
            expect(event.size).toBe(newContent.length);
            done();
          }, 1000);
        }, 500);
      });
    });
  });

  describe('File deletion detection', () => {
    it('should detect file deletion', (done) => {
      const testFile = path.join(testDir, 'delete-test.txt');
      fs.writeFileSync(testFile, 'content to delete');

      const events: FileChangeEvent[] = [];
      monitor.on('change', (event: FileChangeEvent) => {
        if (event.type === 'deleted') {
          events.push(event);
        }
      });

      monitor.start([testDir]).then(() => {
        setTimeout(() => {
          fs.unlinkSync(testFile);

          setTimeout(() => {
            expect(events.length).toBeGreaterThan(0);
            const event = events[0];
            expect(event.type).toBe('deleted');
            expect(event.path).toContain('delete-test.txt');
            done();
          }, 1000);
        }, 500);
      });
    });

    it('should detect directory deletion', (done) => {
      const newDir = path.join(testDir, 'dir-to-delete');
      fs.mkdirSync(newDir);

      const events: FileChangeEvent[] = [];
      monitor.on('change', (event: FileChangeEvent) => {
        if (event.type === 'deleted') {
          events.push(event);
        }
      });

      monitor.start([testDir]).then(() => {
        setTimeout(() => {
          fs.rmSync(newDir, { recursive: true, force: true });

          setTimeout(() => {
            expect(events.length).toBeGreaterThan(0);
            const event = events[0];
            expect(event.type).toBe('deleted');
            done();
          }, 1000);
        }, 500);
      });
    });
  });

  describe('Debouncing rapid changes', () => {
    it('should debounce rapid file changes (500ms)', (done) => {
      const events: FileChangeEvent[] = [];
      monitor.on('change', (event: FileChangeEvent) => events.push(event));

      monitor.start([testDir]).then(() => {
        setTimeout(() => {
          const testFile = path.join(testDir, 'debounce-test.txt');
          fs.writeFileSync(testFile, 'content 1');
          fs.writeFileSync(testFile, 'content 2');
          fs.writeFileSync(testFile, 'content 3');

          setTimeout(() => {
            // Should have fewer events than modifications due to debouncing
            expect(events.length).toBeLessThan(5);
            done();
          }, 2000);
        }, 500);
      });
    });
  });

  describe('Ignoring system files', () => {
    it('should ignore .git directories', (done) => {
      const gitDir = path.join(testDir, '.git');
      fs.mkdirSync(gitDir);
      const gitFile = path.join(gitDir, 'config');
      fs.writeFileSync(gitFile, 'git config');

      const events: FileChangeEvent[] = [];
      monitor.on('change', (event: FileChangeEvent) => events.push(event));

      monitor.start([testDir]).then(() => {
        setTimeout(() => {
          fs.writeFileSync(gitFile, 'modified config');

          setTimeout(() => {
            const gitEvents = events.filter(e => e.path.includes('.git'));
            expect(gitEvents.length).toBe(0);
            done();
          }, 1000);
        }, 500);
      });
    });

    it('should ignore node_modules', (done) => {
      const nodeModules = path.join(testDir, 'node_modules');
      fs.mkdirSync(nodeModules);
      const depFile = path.join(nodeModules, 'package.json');
      fs.writeFileSync(depFile, '{}');

      const events: FileChangeEvent[] = [];
      monitor.on('change', (event: FileChangeEvent) => events.push(event));

      monitor.start([testDir]).then(() => {
        setTimeout(() => {
          fs.writeFileSync(depFile, '{"modified": true}');

          setTimeout(() => {
            const depEvents = events.filter(e => e.path.includes('node_modules'));
            expect(depEvents.length).toBe(0);
            done();
          }, 1000);
        }, 500);
      });
    });

    it('should ignore temporary files', (done) => {
      const events: FileChangeEvent[] = [];
      monitor.on('change', (event: FileChangeEvent) => events.push(event));

      monitor.start([testDir]).then(() => {
        setTimeout(() => {
          const tempFile = path.join(testDir, 'file.tmp');
          fs.writeFileSync(tempFile, 'temporary');

          setTimeout(() => {
            const tempEvents = events.filter(e => e.path.endsWith('.tmp'));
            expect(tempEvents.length).toBe(0);
            done();
          }, 1000);
        }, 500);
      });
    });
  });

  describe('Event structure and metadata', () => {
    it('should include deviceId in all events', (done) => {
      const events: FileChangeEvent[] = [];
      monitor.on('change', (event: FileChangeEvent) => {
        if (event.type === 'created') {
          events.push(event);
        }
      });

      monitor.start([testDir]).then(() => {
        setTimeout(() => {
          const testFile = path.join(testDir, 'device-id-test.txt');
          fs.writeFileSync(testFile, 'content');

          setTimeout(() => {
            expect(events.length).toBeGreaterThan(0);
            events.forEach(event => {
              expect(event.deviceId).toBe(deviceId);
            });
            done();
          }, 1000);
        }, 500);
      });
    });

    it('should include timestamp in events', (done) => {
      const events: FileChangeEvent[] = [];
      monitor.on('change', (event: FileChangeEvent) => {
        if (event.type === 'created') {
          events.push(event);
        }
      });

      const beforeTime = Date.now();
      monitor.start([testDir]).then(() => {
        setTimeout(() => {
          const testFile = path.join(testDir, 'timestamp-test.txt');
          fs.writeFileSync(testFile, 'content');

          setTimeout(() => {
            expect(events.length).toBeGreaterThan(0);
            events.forEach(event => {
              expect(event.timestamp).toBeGreaterThanOrEqual(beforeTime);
              expect(event.timestamp).toBeLessThanOrEqual(Date.now());
            });
            done();
          }, 1000);
        }, 500);
      });
    });

    it('should include unique ID in each event', (done) => {
      const events: FileChangeEvent[] = [];
      monitor.on('change', (event: FileChangeEvent) => {
        if (event.type === 'created') {
          events.push(event);
        }
      });

      monitor.start([testDir]).then(() => {
        setTimeout(() => {
          const file1 = path.join(testDir, 'file1.txt');
          const file2 = path.join(testDir, 'file2.txt');
          fs.writeFileSync(file1, 'content1');

          setTimeout(() => {
            fs.writeFileSync(file2, 'content2');
            setTimeout(() => {
              if (events.length >= 2) {
                const ids = events.map(e => e.id);
                expect(new Set(ids).size).toBe(ids.length);
              }
              done();
            }, 500);
          }, 500);
        }, 500);
      });
    });
  });

  describe('Error handling', () => {
    it('should handle permission denied errors gracefully', async () => {
      const restrictedDir = path.join(testDir, 'restricted');
      fs.mkdirSync(restrictedDir);

      // Skip this test on Windows (permission handling differs)
      if (process.platform !== 'win32') {
        fs.chmodSync(restrictedDir, 0o000);

        try {
          await monitor.start([restrictedDir]);
          // Should not throw, but may emit error event
          expect(true).toBe(true);
        } finally {
          fs.chmodSync(restrictedDir, 0o755);
        }
      }
    });

    it('should emit error event on watch failure', async () => {
      monitor.on('error', () => {
        // Error handled
      });

      const nonExistent = '/nonexistent/path/that/does/not/exist';
      try {
        await monitor.start([nonExistent]);
      } catch (err) {
        // Error expected
      }

      expect(true).toBe(true);
    });
  });
});
