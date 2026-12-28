/**
 * FolderSizes — how much a shared folder holds (the OS only reports the size of
 * the whole disk a folder is on).
 *
 * Measured in the background, one folder at a time, bounded by time and number
 * of entries (very large folders report "at least" this much). Symbolic links
 * and other disks mounted inside are not counted. Results are cached and
 * re-measured after a while; 'updated' is emitted when a size is ready.
 */

import { EventEmitter } from 'events';
import { promises as fsp } from 'fs';
import * as path from 'path';

export interface FolderSize {
  bytes: number;
  complete: boolean; // false: stopped at the time/entry limit (at least this much)
  measuredAt: number;
}

export interface FolderSizesOptions {
  ttlMs?: number; // re-measure after this long (default 15 min)
  maxMs?: number; // per folder (default 2 min)
  maxEntries?: number; // per folder (default 2 million)
  /** Folders not to enter (e.g. mount points of other disks). */
  isBoundary?: (dir: string) => boolean;
}

export class FolderSizes extends EventEmitter {
  private cache = new Map<string, FolderSize>();
  private queue: string[] = [];
  private running = false;

  constructor(private readonly options: FolderSizesOptions = {}) {
    super();
  }

  /** The last measured size (measuring it in the background if missing or old). */
  get(folder: string): FolderSize | undefined {
    const cached = this.cache.get(folder);
    if (!cached || Date.now() - cached.measuredAt > (this.options.ttlMs ?? 15 * 60_000)) this.schedule(folder);
    return cached;
  }

  private schedule(folder: string): void {
    if (this.queue.includes(folder)) return;
    this.queue.push(folder);
    void this.run();
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      while (this.queue.length) {
        const folder = this.queue.shift()!;
        try {
          this.cache.set(folder, await this.measure(folder));
          this.emit('updated', folder);
        } catch {
          // folder gone or unreadable: try again next time it is asked for
        }
      }
    } finally {
      this.running = false;
    }
  }

  /** Total size of the files below a folder (bounded). */
  async measure(folder: string): Promise<FolderSize> {
    const deadline = Date.now() + (this.options.maxMs ?? 120_000);
    const maxEntries = this.options.maxEntries ?? 2_000_000;
    let bytes = 0;
    let entries = 0;
    let complete = true;
    const stack = [folder];
    while (stack.length) {
      if (Date.now() > deadline || entries > maxEntries) {
        complete = false;
        break;
      }
      const dir = stack.pop()!;
      let dirents;
      try {
        dirents = await fsp.readdir(dir, { withFileTypes: true });
      } catch {
        continue; // no permission: not counted
      }
      for (const dirent of dirents) {
        entries++;
        if (dirent.isSymbolicLink()) continue;
        const full = path.join(dir, dirent.name);
        if (dirent.isDirectory()) {
          if (!this.options.isBoundary?.(full)) stack.push(full);
        } else if (dirent.isFile()) {
          try {
            bytes += (await fsp.stat(full)).size;
          } catch {
            // vanished or locked
          }
        }
      }
      // Let other work (file transfers) run between folders
      if (entries % 2000 < dirents.length) await new Promise((resolve) => setImmediate(resolve));
    }
    return { bytes, complete, measuredAt: Date.now() };
  }
}
