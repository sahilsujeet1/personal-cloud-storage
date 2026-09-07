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

export class FileSystemMonitor extends EventEmitter {
  private watcher: chokidar.FSWatcher | null = null;
  private deviceId: string;
  private watching = false;
  private debounceTimers = new Map<string, NodeJS.Timeout>();

  constructor(deviceId: string) {
    super();
    this.deviceId = deviceId;
  }

  async start(paths: string[]): Promise<void> {
    // Validate paths exist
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

  async stop(): Promise<void> {
    if (this.watcher) {
      await this.watcher.close();
      this.watcher = null;
      this.watching = false;
      this.debounceTimers.clear();
    }
  }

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

    // Extract metadata for existing files
    if (fs.existsSync(filePath)) {
      try {
        const stats = fs.statSync(filePath);
        if (!isDirectory) {
          event.size = stats.size;
          event.modifiedAt = stats.mtime.toISOString();
          const hash = crypto.createHash('sha256');
          const fileContent = fs.readFileSync(filePath);
          hash.update(fileContent);
          event.hash = hash.digest('hex');
        }
      } catch (err) {
        // File may have been deleted or become inaccessible
      }
    }

    this.emit('change', event);
  }
}
