/**
 * Shares — which folders/drives this agent exposes.
 *
 * Two sources:
 * - 'env': SHARE_PATHS (comma separated) from the agent's settings; fixed, not
 *   removable from the app
 * - 'ui':  folders the owner registered from the app; persisted in the agent's
 *   config file (see agent-config.ts)
 *
 * Nothing is shared automatically. detect() offers the drives and common folders
 * on this PC so the owner can choose what to share.
 */

import { promises as fsp } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DetectedLocation, DriveInfo, LocalFolderListing } from './relay.protocol';
import { PathError } from './safe-path';

export interface Share {
  id: string; // opaque, stable across restarts
  name: string;
  path: string;
  source: 'env' | 'ui';
}

export interface StoredShare {
  path: string;
  name: string;
}

/** Persistence for app-registered shares (the agent config file in production). */
export interface ShareStore {
  load(): StoredShare[];
  save(shares: StoredShare[]): void;
}

export interface ShareOptions {
  sharePaths?: string[];
  store?: ShareStore;
  platform?: NodeJS.Platform;
  homeDir?: string;
}

const COMMON_FOLDERS = ['Desktop', 'Documents', 'Downloads', 'Music', 'Pictures', 'Videos', 'Movies'];
const MAX_NAME_LENGTH = 100;
const MAX_PICKER_ENTRIES = 2000;

const caseInsensitive = (platform: NodeJS.Platform) => platform === 'win32' || platform === 'darwin';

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

function driveLabel(p: string): string {
  return /^[A-Za-z]:\\?$/.test(p) ? `${p.charAt(0).toUpperCase()}:` : path.basename(p) || p;
}

export class ShareResolver {
  private readonly platform: NodeJS.Platform;
  private readonly homeDir: string;
  private readonly store: ShareStore;

  constructor(private readonly options: ShareOptions = {}) {
    this.platform = options.platform || process.platform;
    this.homeDir = options.homeDir || os.homedir();
    let memory: StoredShare[] = [];
    this.store = options.store || { load: () => memory, save: (s) => (memory = s) };
  }

  // ---- shares ---------------------------------------------------------------

  async list(): Promise<Share[]> {
    const shares: Share[] = [];
    const seen = new Set<string>();
    const add = async (target: string, name: string | undefined, source: Share['source']) => {
      const absolute = path.resolve(target);
      const key = this.normalize(absolute);
      if (seen.has(key) || !(await isDirectory(absolute))) return;
      seen.add(key);
      shares.push({ id: shareId(absolute), name: name || driveLabel(absolute), path: absolute, source });
    };

    for (const p of (this.options.sharePaths || []).map((s) => s.trim()).filter(Boolean)) {
      await add(p, undefined, 'env');
    }
    for (const stored of this.store.load()) {
      await add(stored.path, stored.name, 'ui');
    }
    return shares;
  }

  async find(id: string): Promise<Share | undefined> {
    return (await this.list()).find((share) => share.id === id);
  }

  /** Shares with capacity information, as shown in the app. */
  async describe(): Promise<DriveInfo[]> {
    const shares = await this.list();
    return Promise.all(
      shares.map(async (share) => {
        const base = { id: share.id, name: share.name, path: share.path, source: share.source };
        try {
          const stats = await fsp.statfs(share.path);
          return { ...base, totalBytes: stats.blocks * stats.bsize, freeBytes: stats.bavail * stats.bsize };
        } catch {
          return { ...base, totalBytes: 0, freeBytes: 0 };
        }
      })
    );
  }

  /**
   * Register a folder from the app.
   * @throws PathError BAD_REQUEST | NOT_FOUND | NOT_A_DIRECTORY
   */
  async add(target: string, name?: string): Promise<Share> {
    if (typeof target !== 'string' || !path.isAbsolute(target) || target.includes('\0')) {
      throw new PathError('BAD_REQUEST', 'Choose a folder on this computer');
    }
    let real: string;
    try {
      real = await fsp.realpath(target);
    } catch {
      throw new PathError('NOT_FOUND', 'That folder no longer exists');
    }
    if (!(await isDirectory(real))) {
      throw new PathError('NOT_A_DIRECTORY', 'Only folders and drives can be shared');
    }

    const existing = await this.list();
    if (existing.some((s) => this.normalize(s.path) === this.normalize(real))) {
      throw new PathError('BAD_REQUEST', 'This folder is already shared');
    }

    const cleanName = (name || '').trim().slice(0, MAX_NAME_LENGTH) || driveLabel(real);
    this.store.save([...this.store.load(), { path: real, name: cleanName }]);
    return { id: shareId(real), name: cleanName, path: real, source: 'ui' };
  }

  /**
   * Stop sharing a folder registered from the app.
   * @throws PathError UNKNOWN_ROOT | BAD_REQUEST (fixed share)
   */
  async remove(id: string): Promise<void> {
    const share = await this.find(id);
    if (!share) throw new PathError('UNKNOWN_ROOT', 'This folder is not shared');
    if (share.source === 'env') {
      throw new PathError('BAD_REQUEST', "This folder is set in the agent's settings (SHARE_PATHS) and can't be removed here");
    }
    const key = this.normalize(share.path);
    this.store.save(this.store.load().filter((s) => this.normalize(path.resolve(s.path)) !== key));
  }

  // ---- discovery ------------------------------------------------------------

  /** Drives and common folders on this PC, offered for sharing. */
  async detect(): Promise<DetectedLocation[]> {
    const sharedKeys = new Set((await this.list()).map((s) => this.normalize(s.path)));
    const result: DetectedLocation[] = [];
    const push = async (p: string, name: string, kind: DetectedLocation['kind'], isSystem: boolean) => {
      if (!(await isDirectory(p))) return;
      let totalBytes = 0;
      let freeBytes = 0;
      if (kind === 'drive') {
        try {
          const stats = await fsp.statfs(p);
          totalBytes = stats.blocks * stats.bsize;
          freeBytes = stats.bavail * stats.bsize;
        } catch {
          // capacity unavailable
        }
      }
      result.push({ path: p, name, kind, isSystem, shared: sharedKeys.has(this.normalize(p)), totalBytes, freeBytes });
    };

    for (const drive of await this.drives()) {
      await push(drive.path, drive.name, 'drive', drive.isSystem);
    }
    for (const folder of COMMON_FOLDERS) {
      await push(path.join(this.homeDir, folder), folder, 'folder', false);
    }
    return result;
  }

  /**
   * Sub-folders of a folder on this PC, for the app's folder picker.
   * '' lists the starting points (drives and the home folder). Names only, no files.
   */
  async listLocalFolders(target: string): Promise<LocalFolderListing> {
    if (!target) {
      const roots = (await this.drives()).map((d) => ({ name: d.name, path: d.path }));
      if (await isDirectory(this.homeDir)) roots.push({ name: 'Home', path: this.homeDir });
      return { path: '', parent: null, folders: roots, truncated: false };
    }
    if (!path.isAbsolute(target) || target.includes('\0')) {
      throw new PathError('BAD_REQUEST', 'Invalid folder');
    }

    let real: string;
    try {
      real = await fsp.realpath(target);
    } catch {
      throw new PathError('NOT_FOUND', 'Folder not found');
    }

    let dirents;
    try {
      dirents = await fsp.readdir(real, { withFileTypes: true });
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOTDIR') throw new PathError('NOT_A_DIRECTORY', 'Not a folder');
      throw new PathError('FORBIDDEN_PATH', 'This folder cannot be opened');
    }

    const folders = dirents
      .filter((d) => d.isDirectory() && !d.name.startsWith('$') && d.name !== 'System Volume Information')
      .map((d) => ({ name: d.name, path: path.join(real, d.name) }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

    const parentDir = path.dirname(real);
    return {
      path: real,
      parent: parentDir === real ? '' : parentDir,
      folders: folders.slice(0, MAX_PICKER_ENTRIES),
      truncated: folders.length > MAX_PICKER_ENTRIES,
    };
  }

  // ---- helpers --------------------------------------------------------------

  private async drives(): Promise<{ path: string; name: string; isSystem: boolean }[]> {
    const drives: { path: string; name: string; isSystem: boolean }[] = [];
    if (this.platform === 'win32') {
      const systemLetter = (process.env.SystemDrive || 'C:').charAt(0).toUpperCase();
      for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
        const p = `${letter}:\\`;
        if (await isDirectory(p)) drives.push({ path: p, name: `${letter}:`, isSystem: letter === systemLetter });
      }
    } else if (this.platform === 'darwin') {
      drives.push({ path: '/', name: 'Macintosh HD', isSystem: true });
      for (const volume of await childDirectories('/Volumes')) {
        const real = await fsp.realpath(volume).catch(() => volume);
        if (real !== '/') drives.push({ path: volume, name: path.basename(volume), isSystem: false });
      }
    } else {
      drives.push({ path: '/', name: 'System', isSystem: true });
      const user = os.userInfo().username;
      const seen = new Set<string>();
      for (const parent of [`/media/${user}`, `/run/media/${user}`, '/media', '/mnt']) {
        for (const dir of await childDirectories(parent)) {
          if (dir === `/media/${user}` || seen.has(dir)) continue;
          seen.add(dir);
          drives.push({ path: dir, name: path.basename(dir), isSystem: false });
        }
      }
    }
    return drives;
  }

  private normalize(p: string): string {
    const resolved = path.resolve(p).replace(/[\\/]+$/, '') || path.resolve(p);
    return caseInsensitive(this.platform) ? resolved.toLowerCase() : resolved;
  }
}
