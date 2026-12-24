/**
 * FsHandler — read-only file operations the relay can ask the agent to do.
 * Every path goes through resolveInsideRoot; errors carry relay error codes
 * and never include absolute local paths.
 */

import * as fs from 'fs';
import { promises as fsp } from 'fs';
import * as path from 'path';
import { Readable } from 'stream';
import {
  ByteRange,
  DetectedLocation,
  DirectoryEntry,
  DriveInfo,
  ListResult,
  LocalFolderListing,
  ReadMeta,
  StorageEvent,
} from './relay.protocol';
import { PathError } from './safe-path';
import { AddShareOptions, ShareResolver } from './shares';
import { UPLOAD_PREFIX } from './uploads';

const MAX_ENTRIES = 5000;
const READ_CHUNK_BYTES = 256 * 1024;

export class FsHandler {
  constructor(private readonly shares: ShareResolver) {}

  drives(): Promise<DriveInfo[]> {
    return this.shares.describe();
  }

  // Shared-folder management (requests come only from the device owner)

  detect(): Promise<DetectedLocation[]> {
    return this.shares.detect();
  }

  localList(path: string): Promise<LocalFolderListing> {
    return this.shares.listLocalFolders(path);
  }

  async addShare(path: string, name?: string, options: AddShareOptions = {}): Promise<DriveInfo[]> {
    await this.shares.add(path, name, options);
    return this.shares.describe();
  }

  async removeShare(id: string): Promise<DriveInfo[]> {
    await this.shares.remove(id);
    return this.shares.describe();
  }

  /** Disks attached right now and every share, pushed to the backend as an event. */
  async storageSnapshot(): Promise<Omit<StorageEvent, 't' | 'event'>> {
    const [volumes, shares] = await Promise.all([this.shares.volumes(), this.shares.describe()]);
    return { volumes, shares };
  }

  async list(root: string, remotePath: string): Promise<ListResult> {
    const dir = await this.resolve(root, remotePath);
    const stats = await fsp.stat(dir);
    if (!stats.isDirectory()) {
      throw new PathError('NOT_A_DIRECTORY', 'Not a folder');
    }

    const dirents = await fsp.readdir(dir, { withFileTypes: true });
    const truncated = dirents.length > MAX_ENTRIES;

    const entries: DirectoryEntry[] = [];
    for (const dirent of dirents.slice(0, MAX_ENTRIES)) {
      if (dirent.name.startsWith(UPLOAD_PREFIX)) continue; // uploads in progress
      try {
        const entryStats = await fsp.stat(path.join(dir, dirent.name));
        if (!entryStats.isDirectory() && !entryStats.isFile()) continue; // sockets, devices…
        entries.push({
          name: dirent.name,
          type: entryStats.isDirectory() ? 'dir' : 'file',
          size: entryStats.isFile() ? entryStats.size : 0,
          modifiedAt: entryStats.mtime.toISOString(),
        });
      } catch {
        // broken link or no permission — skip
      }
    }

    entries.sort((a, b) =>
      a.type !== b.type ? (a.type === 'dir' ? -1 : 1) : a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    );

    return { path: remotePath, entries, truncated };
  }

  async read(
    root: string,
    remotePath: string,
    range?: ByteRange
  ): Promise<{ meta: ReadMeta; stream: Readable }> {
    const file = await this.resolve(root, remotePath);
    const stats = await fsp.stat(file);
    if (!stats.isFile()) {
      throw new PathError('NOT_A_FILE', 'Not a file');
    }

    const total = stats.size;
    let start = 0;
    let end = total - 1;

    if (range) {
      if (range.suffix !== undefined) {
        start = Math.max(0, total - range.suffix);
      } else if (range.start !== undefined) {
        start = range.start;
        if (range.end !== undefined) end = Math.min(range.end, total - 1);
      }
      if (start >= total || start > end) {
        throw new PathError('RANGE_NOT_SATISFIABLE', 'Requested range is not satisfiable');
      }
    }

    const meta: ReadMeta = {
      name: path.basename(file),
      totalSize: total,
      start,
      end,
      modifiedAt: stats.mtime.toISOString(),
    };

    const stream =
      total === 0
        ? Readable.from([])
        : fs.createReadStream(file, { start, end, highWaterMark: READ_CHUNK_BYTES });

    return { meta, stream };
  }

  private async resolve(root: string, remotePath: string): Promise<string> {
    return (await this.shares.resolve(root, remotePath)).target;
  }
}
