/**
 * FileSystemMonitorService - Spec 7.1: File System Monitoring
 *
 * Monitors local file system for changes (create, modify, delete) using chokidar.
 * Debounces rapid events and filters out temporary files.
 */

import { EventEmitter } from 'events';
import * as chokidar from 'chokidar';
import * as fs from 'fs';

export interface SyncEvent {
  type: 'CREATED' | 'MODIFIED' | 'DELETED';
  path: string;
  size?: number;
  timestamp: number;
  isDirectory?: boolean;
}

export interface FileSystemMonitorOptions {
  debounceMs?: number;
  ignorePatterns?: string[];
  persistent?: boolean;
}

export class FileSystemMonitorService extends EventEmitter {
  private watcher: chokidar.FSWatcher | null = null;
  private watchPath: string | null = null;
  private isWatching = false;
  private debounceMs: number;
  private ignorePatterns: RegExp[];
  private pendingEvents: SyncEvent[] = [];
  private debounceTimer: NodeJS.Timeout | null = null;

  constructor(options: FileSystemMonitorOptions = {}) {
    super();
    this.debounceMs = options.debounceMs ?? 500;
    this.ignorePatterns = this.buildIgnorePatterns(options.ignorePatterns);
  }

  /**
   * Build regex patterns for files to ignore
   */
  private buildIgnorePatterns(patterns?: string[]): RegExp[] {
    const defaultPatterns = [
      /\.tmp$/, // .tmp files
      /\.swp$/, // .swp files (vim)
      /\.swo$/, // .swo files (vim)
      /~$/, // Backup files
      /\$RECYCLE\.BIN/, // Windows recycle bin
      /\.DS_Store/, // macOS metadata
      /Thumbs\.db/, // Windows thumbnails
    ];

    if (!patterns) {
      return defaultPatterns;
    }

    const customPatterns = patterns.map(p => new RegExp(p));
    return [...defaultPatterns, ...customPatterns];
  }

  /**
   * Check if file should be ignored
   */
  private shouldIgnore(filePath: string): boolean {
    return this.ignorePatterns.some(pattern => pattern.test(filePath));
  }

  /**
   * Get file size, return undefined for directories
   */
  private getFileSize(filePath: string): number | undefined {
    try {
      if (fs.existsSync(filePath)) {
        const stats = fs.statSync(filePath);
        return stats.isDirectory() ? undefined : stats.size;
      }
    } catch {
      // File may have been deleted
    }
    return undefined;
  }


  /**
   * Emit a single event or queue for batching
   */
  private emitEvent(event: SyncEvent): void {
    this.pendingEvents.push(event);
    this.scheduleEmit();
  }

  /**
   * Schedule batch emit with debounce
   */
  private scheduleEmit(): void {
    // Clear existing timer
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }

    // Set new timer
    this.debounceTimer = setTimeout(() => {
      if (this.pendingEvents.length > 0) {
        // Emit batch event
        this.emit('batch', [...this.pendingEvents]);

        // Clear pending events
        this.pendingEvents = [];
      }
      this.debounceTimer = null;
    }, this.debounceMs);
  }

  /**
   * Start watching a directory
   */
  public watch(directoryPath: string): void {
    if (this.isWatching) {
      throw new Error('Already watching a directory. Call stop() first.');
    }

    this.watchPath = directoryPath;

    // Initialize watcher
    this.watcher = chokidar.watch(directoryPath, {
      persistent: true,
      ignoreInitial: true,
      ignored: (filePath: string) => this.shouldIgnore(filePath),
    });

    // Handle file addition
    this.watcher.on('add', (filePath: string) => {
      const size = this.getFileSize(filePath);
      this.emitEvent({
        type: 'CREATED',
        path: filePath,
        size,
        timestamp: Date.now(),
        isDirectory: false,
      });
    });

    // Handle file modification
    this.watcher.on('change', (filePath: string) => {
      const size = this.getFileSize(filePath);
      this.emitEvent({
        type: 'MODIFIED',
        path: filePath,
        size,
        timestamp: Date.now(),
        isDirectory: false,
      });
    });

    // Handle file deletion
    this.watcher.on('unlink', (filePath: string) => {
      this.emitEvent({
        type: 'DELETED',
        path: filePath,
        timestamp: Date.now(),
        isDirectory: false,
      });
    });

    // Handle directory addition
    this.watcher.on('addDir', (dirPath: string) => {
      this.emitEvent({
        type: 'CREATED',
        path: dirPath,
        timestamp: Date.now(),
        isDirectory: true,
      });
    });

    // Handle directory deletion
    this.watcher.on('unlinkDir', (dirPath: string) => {
      this.emitEvent({
        type: 'DELETED',
        path: dirPath,
        timestamp: Date.now(),
        isDirectory: true,
      });
    });

    // Handle ready event
    this.watcher.on('ready', () => {
      this.isWatching = true;
      this.emit('ready');
    });

    // Handle errors
    this.watcher.on('error', (error: Error) => {
      this.emit('error', error);
    });
  }

  /**
   * Stop watching
   */
  public async stop(): Promise<void> {
    if (!this.watcher) {
      return;
    }

    // Clear pending events timer
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    // Emit any pending events before closing
    if (this.pendingEvents.length > 0) {
      this.emit('batch', [...this.pendingEvents]);
      this.pendingEvents = [];
    }

    await this.watcher.close();
    this.watcher = null;
    this.watchPath = null;
    this.isWatching = false;
    this.emit('stopped');
  }

  /**
   * Check if currently watching
   */
  public getIsWatching(): boolean {
    return this.isWatching;
  }

  /**
   * Get current watch path
   */
  public getWatchPath(): string | null {
    return this.watchPath;
  }

  /**
   * Get number of pending events
   */
  public getPendingEventCount(): number {
    return this.pendingEvents.length;
  }
}
