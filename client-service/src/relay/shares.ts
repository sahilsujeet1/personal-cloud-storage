/**
 * Shares — which folders/drives this agent exposes.
 *
 * - SHARE_PATHS (comma separated) → exactly those folders
 * - otherwise auto-detected attached drives:
 *     Windows: D:\ … Z:\        macOS: /Volumes/*        Linux: /media, /mnt, /run/media
 *   The system drive (C:\ or /) is excluded unless INCLUDE_SYSTEM_DRIVE=true,
 *   because it holds credentials, SSH keys, browser profiles, etc.
 *
 * Resolved on every request so newly attached drives show up immediately.
 */

import { promises as fsp } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DriveInfo } from './relay.protocol';

export interface Share {
  id: string; // opaque, stable across restarts
  name: string;
  path: string;
}

export interface ShareOptions {
  sharePaths?: string[];
  includeSystemDrive?: boolean;
  platform?: NodeJS.Platform;
}

export function shareId(absolutePath: string): string {
  return Buffer.from(path.resolve(absolutePath), 'utf8').toString('base64url');
}

async function isDirectory(p: string): Promise<boolean> {
  try {
    return (await fsp.stat(p)).isDirectory();
  } catch {
    return false;
  }
}

async function childDirectories(parent: string): Promise<string[]> {
  try {
    const entries = await fsp.readdir(parent, { withFileTypes: true });
    return entries
      .filter((e) => e.isDirectory() || e.isSymbolicLink())
      .map((e) => path.join(parent, e.name));
  } catch {
    return [];
  }
}

async function detectDrives(platform: NodeJS.Platform, includeSystem: boolean): Promise<Share[]> {
  const candidates: { path: string; name: string }[] = [];

  if (platform === 'win32') {
    const systemLetter = (process.env.SystemDrive || 'C:').charAt(0).toUpperCase();
    for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      if (letter === systemLetter && !includeSystem) continue;
      candidates.push({ path: `${letter}:\\`, name: `${letter}:` });
    }
  } else if (platform === 'darwin') {
    for (const volume of await childDirectories('/Volumes')) {
      const real = await fsp.realpath(volume).catch(() => volume);
      if (real === '/' && !includeSystem) continue; // "Macintosh HD" links to /
      candidates.push({ path: volume, name: path.basename(volume) });
    }
    if (includeSystem) candidates.push({ path: '/', name: 'System' });
  } else {
    const user = os.userInfo().username;
    const parents = [`/media/${user}`, `/run/media/${user}`, '/media', '/mnt'];
    const seen = new Set<string>();
    for (const parent of parents) {
      for (const dir of await childDirectories(parent)) {
        if (dir === `/media/${user}` || seen.has(dir)) continue;
        seen.add(dir);
        candidates.push({ path: dir, name: path.basename(dir) });
      }
    }
    if (includeSystem) candidates.push({ path: '/', name: 'System' });
  }

  const shares: Share[] = [];
  for (const candidate of candidates) {
    if (await isDirectory(candidate.path)) {
      shares.push({ id: shareId(candidate.path), ...candidate });
    }
  }
  return shares;
}

export class ShareResolver {
  constructor(private readonly options: ShareOptions = {}) {}

  async list(): Promise<Share[]> {
    const configured = (this.options.sharePaths || []).map((p) => p.trim()).filter(Boolean);
    if (configured.length > 0) {
      const shares: Share[] = [];
      for (const p of configured) {
        const absolute = path.resolve(p);
        if (await isDirectory(absolute)) {
          shares.push({ id: shareId(absolute), name: path.basename(absolute) || absolute, path: absolute });
        }
      }
      return shares;
    }
    return detectDrives(this.options.platform || process.platform, !!this.options.includeSystemDrive);
  }

  async find(id: string): Promise<Share | undefined> {
    return (await this.list()).find((share) => share.id === id);
  }

  async describe(): Promise<DriveInfo[]> {
    const shares = await this.list();
    return Promise.all(
      shares.map(async (share) => {
        try {
          const stats = await fsp.statfs(share.path);
          return {
            id: share.id,
            name: share.name,
            totalBytes: stats.blocks * stats.bsize,
            freeBytes: stats.bavail * stats.bsize,
          };
        } catch {
          return { id: share.id, name: share.name, totalBytes: 0, freeBytes: 0 };
        }
      })
    );
  }
}
