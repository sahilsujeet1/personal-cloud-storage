import { EventEmitter } from 'events';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import chokidar from 'chokidar';
import { FileChangeEvent } from '../models/file-change-event';

const SYSTEM_FOLDERS = ['.git', 'node_modules', '.tmp', '.DS_Store'];
const SYSTEM_EXTENSIONS = ['.tmp'];
const DEBOUNCE_DELAY = 500;
const HASH_ALGORITHM = 'sha256';

/**
 * FileSystemMonitor watches file system directories for changes and emits events
 * with complete metadata for each detected change.
 *
 * Emits 'change' events containing FileChangeEvent objects with:
 * - File/folder creation, modification, deletion detection
 * - File metadata: size, SHA256 hash, modified timestamp
 * - Automatic filtering of system files (.git, node_modules, etc.)
 * - Debounced events (500ms) to handle rapid consecutive changes
 *
 * @example
 * ```typescript
 * const monitor = new FileSystemMonitor('device-id-123');
 * monitor.on('change', (event: FileChangeEvent) => {
 *   console.log(`File ${event.type}: ${event.path} (${event.size} bytes)`);
 * });
 * await monitor.start(['/path/to/watch']);
 * ```
 */
export class FileSystemMonitor extends EventEmitter {
  private watcher: chokidar.FSWatcher | null = null;
  private deviceId: string;
  private watching = false;
  private debounceTimers = new Map<string, NodeJS.Timeout>();

  /**
   * Create a new FileSystemMonitor instance
   * @param deviceId - Unique identifier for this client/device
   */
  constructor(deviceId: string) {
    super();
    this.deviceId = deviceId;
  }

  /**
   * Start watching directories for file system changes
   * @param paths - Array of directory paths to watch
   * @throws {Error} If any path does not exist
   */
  async start(paths: string[]): Promise<void> {
    for (const dir of paths) {
      if (!fs.existsSync(dir)) {
        throw new Error(`Directory not found: ${dir}`);
      }
    }

    this.watcher = chokidar.watch(paths, {
      ignored: this.getIgnorePatterns(),
      persistent: true,
      ignoreInitial: true,
      awaitWriteFinish: {
        stabilityThreshold: 100,
        pollInterval: 100,
      },
    });

    this.watcher.on('add', (filePath) => this.handleFileChange('created', filePath));
    this.watcher.on('change', (filePath) => this.handleFileChange('modified', filePath));
    this.watcher.on('unlink', (filePath) => this.handleFileChange('deleted', filePath));
    this.watcher.on('addDir', (dirPath) => this.handleFileChange('created', dirPath, true));
    this.watcher.on('unlinkDir', (dirPath) => this.handleFileChange('deleted', dirPath, true));
    this.watcher.on('error', (err) => this.emit('error', err));

    this.watching = true;
  }

  /**
   * Stop watching directories and clean up resources
   */
  async stop(): Promise<void> {
    if (this.watcher) {
      await this.watcher.close();
      this.watcher = null;
      this.watching = false;
      this.debounceTimers.clear();
    }
  }

  /**
   * Check if currently watching directories
   * @returns true if watching, false otherwise
   */
  isWatching(): boolean {
    return this.watching;
  }

  private getIgnorePatterns(): (string | RegExp)[] {
    return [
      /[\\/]\./,
      '**/node_modules/**',
      '**/.git/**',
      '**/.tmp/**',
      '**/*.tmp',
      '**/.DS_Store',
    ];
  }

  private shouldIgnore(filePath: string): boolean {
    const baseName = path.basename(filePath);

    // Check system folders
    if (SYSTEM_FOLDERS.some(folder => filePath.includes(folder))) {
      return true;
    }

    // Check system extensions
    if (SYSTEM_EXTENSIONS.some(ext => baseName.endsWith(ext))) {
      return true;
    }

    // Check hidden files (starting with .)
    if (baseName.startsWith('.')) {
      return true;
    }

    return false;
  }

  private handleFileChange(type: 'created' | 'modified' | 'deleted', filePath: string, isDirectory = false): void {
    if (this.shouldIgnore(filePath)) {
      return;
    }

    // Debounce rapid changes
    const key = `${type}:${filePath}`;
    if (this.debounceTimers.has(key)) {
      clearTimeout(this.debounceTimers.get(key)!);
    }

    const timer = setTimeout(() => {
      this.debounceTimers.delete(key);
      this.emitChangeEvent(type, filePath, isDirectory);
    }, DEBOUNCE_DELAY);

    this.debounceTimers.set(key, timer);
  }

  private emitChangeEvent(type: 'created' | 'modified' | 'deleted', filePath: string, isDirectory: boolean): void {
    const event: FileChangeEvent = {
      id: uuidv4(),
      deviceId: this.deviceId,
      type,
      path: filePath,
      timestamp: Date.now(),
      isDirectory,
    };

    if (fs.existsSync(filePath)) {
      try {
        const stats = fs.statSync(filePath);
        if (!isDirectory) {
          event.size = stats.size;
          event.modifiedAt = stats.mtime.toISOString();
          event.hash = this.calculateFileHash(filePath);
        }
      } catch (err) {
        // File may have been deleted or become inaccessible
      }
    }

    this.emit('change', event);
  }

  private calculateFileHash(filePath: string): string {
    try {
      const hash = crypto.createHash(HASH_ALGORITHM);
      const fileContent = fs.readFileSync(filePath);
      hash.update(fileContent);
      return hash.digest('hex');
    } catch (err) {
      return '';
    }
  }
}
