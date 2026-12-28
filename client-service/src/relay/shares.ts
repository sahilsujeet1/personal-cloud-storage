/**
 * Shares — which disks and folders this agent exposes.
 *
 * Sources:
 * - 'env': SHARE_PATHS (comma separated) from the agent's settings; fixed, not
 *   removable from the app
 * - 'ui':  disks and folders the owner registered from the app; persisted in the
 *   agent's config file (see agent-config.ts)
 *
 * A registered disk ("volume share") is stored by its volume identity, so it is
 * found again after it is re-attached at another drive letter or mount point,
 * and keeps the same id. While it is not attached it is listed as 'detached'.
 * A registered disk is reachable only through its own share: another share
 * that contains its mount point (C:\ with a mounted folder, "/" on Linux/macOS)
 * can't be used to walk into it.
 *
 * Nothing is shared automatically. detect() offers the disks and common folders
 * on this PC so the owner can choose what to share.
 */

import { randomBytes } from 'crypto';
import { promises as fsp } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DetectedLocation, DriveInfo, LocalFolderListing, VolumeInfo } from './relay.protocol';
import { PathError, resolveInsideRoot } from './safe-path';
import { Volume } from './volumes';

export interface Share {
  id: string; // opaque, stable across restarts (and, for disks, across letter changes)
  name: string;
  path: string; // where it is now (last known location when detached)
  source: 'env' | 'ui';
  kind: 'volume' | 'folder';
  volumeKey?: string; // set for registered disks
  status: 'available' | 'detached';
  containingVolumeKey?: string; // registered disk this share lives on
  nestedVolumeKeys: string[]; // registered disks mounted inside this share
}

export interface StoredShare {
  path: string;
  name: string;
  rootId?: string; // opaque id; legacy shares use shareId(path)
  volumeKey?: string; // registered disk
}

/** Persistence for app-registered shares (the agent config file in production). */
export interface ShareStore {
  load(): StoredShare[];
  save(shares: StoredShare[]): void;
}

/** The current disks (VolumeMonitor in production). */
export interface VolumeSource {
  current(): Volume[];
  find(key: string): Volume | undefined;
}

export interface ShareOptions {
  sharePaths?: string[];
  store?: ShareStore;
  volumes?: VolumeSource;
  platform?: NodeJS.Platform;
  homeDir?: string;
  /** Measures shared folders (their disk's capacity is not their size). */
  folderSizes?: { get(folder: string): { bytes: number; complete: boolean } | undefined };
}

export interface AddShareOptions {
  volumeKey?: string; // register this disk (path is ignored)
  rootId?: string; // id chosen by the backend for a new disk
}

const COMMON_FOLDERS = ['Desktop', 'Documents', 'Downloads', 'Music', 'Pictures', 'Videos', 'Movies'];
const MAX_NAME_LENGTH = 100;
const MAX_PICKER_ENTRIES = 2000;
const CAPACITY_TIMEOUT_MS = 2_000;
const ROOT_ID_PATTERN = /^r_[A-Za-z0-9_-]{16,64}$/;

const caseInsensitive = (platform: NodeJS.Platform) => platform === 'win32' || platform === 'darwin';

/** Legacy, path-derived share id (still used for folders). */
export function shareId(absolutePath: string): string {
  return Buffer.from(path.resolve(absolutePath), 'utf8').toString('base64url');
}

export const newRootId = (): string => `r_${randomBytes(18).toString('base64url')}`;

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

/** Capacity, or zeros if unavailable or slow (a hanging network path must not block the list). */
async function capacity(p: string): Promise<{ totalBytes: number; freeBytes: number }> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), CAPACITY_TIMEOUT_MS);
  });
  try {
    const stats = await Promise.race([fsp.statfs(p).catch(() => null), timeout]);
    return stats ? { totalBytes: stats.blocks * stats.bsize, freeBytes: stats.bavail * stats.bsize } : { totalBytes: 0, freeBytes: 0 };
  } finally {
    clearTimeout(timer);
  }
}

function driveLabel(p: string): string {
  return /^[A-Za-z]:\\?$/.test(p) ? `${p.charAt(0).toUpperCase()}:` : path.basename(p) || p;
}

const cleanName = (name: string | undefined) => (name || '').trim().slice(0, MAX_NAME_LENGTH);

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

  /** Every configured share, including disks that are not attached right now. */
  async list(): Promise<Share[]> {
    const shares: Share[] = [];
    const seen = new Set<string>();
    const stored = this.store.load();

    // Registered disks first: a SHARE_PATHS entry or folder at the same place is the same share
    for (const entry of stored) {
      if (!entry.volumeKey) continue;
      const volume = await this.attachedVolume(entry.volumeKey);
      if (volume) seen.add(this.normalize(volume.mountPath));
      shares.push({
        id: this.storedId(entry),
        name: entry.name,
        path: volume ? volume.mountPath : entry.path,
        source: 'ui',
        kind: 'volume',
        volumeKey: entry.volumeKey,
        status: volume ? 'available' : 'detached',
        nestedVolumeKeys: [],
      });
    }

    const addFolder = async (target: string, name: string | undefined, source: Share['source'], rootId?: string) => {
      const absolute = path.resolve(target);
      const key = this.normalize(absolute);
      if (seen.has(key)) return;
      seen.add(key);
      shares.push({
        id: rootId || shareId(absolute),
        name: name || driveLabel(absolute),
        path: absolute,
        source,
        kind: this.isMountPath(absolute) ? 'volume' : 'folder',
        status: (await isDirectory(absolute)) ? 'available' : 'detached',
        nestedVolumeKeys: [],
      });
    };
    for (const p of (this.options.sharePaths || []).map((s) => s.trim()).filter(Boolean)) {
      await addFolder(p, undefined, 'env');
    }
    for (const entry of stored) {
      if (!entry.volumeKey) await addFolder(entry.path, entry.name, 'ui', entry.rootId);
    }

    // Which registered disks each share lives on or contains (the backend protects them together)
    const disks = shares.filter((s) => s.volumeKey && s.status === 'available');
    for (const share of shares) {
      if (share.status !== 'available') continue;
      for (const disk of disks) {
        if (disk === share) continue;
        if (this.inside(disk.path, share.path)) share.containingVolumeKey = disk.volumeKey;
        else if (this.inside(share.path, disk.path)) share.nestedVolumeKeys.push(disk.volumeKey!);
      }
    }
    return shares;
  }

  /** A share that can be used right now. */
  async find(id: string): Promise<Share | undefined> {
    return (await this.list()).find((share) => share.id === id && share.status === 'available');
  }

  /**
   * Resolves a path inside a share, refusing to walk into another registered disk.
   * @throws PathError UNKNOWN_ROOT | FORBIDDEN_PATH | NOT_FOUND | BAD_REQUEST
   */
  async resolve(id: string, remotePath: string): Promise<{ share: Share; target: string }> {
    const shares = await this.list();
    const share = shares.find((s) => s.id === id);
    if (!share) throw new PathError('UNKNOWN_ROOT', 'Drive is not shared');
    if (share.status !== 'available') throw new PathError('UNKNOWN_ROOT', 'This disk is not connected to the computer');

    const target = await resolveInsideRoot(share.path, remotePath);
    for (const disk of shares) {
      if (disk === share || !disk.volumeKey || disk.status !== 'available') continue;
      if (this.inside(disk.path, target) && !this.inside(disk.path, share.path)) {
        throw new PathError('FORBIDDEN_PATH', 'This folder is on a disk registered separately. Open that disk instead.');
      }
    }
    return { share, target };
  }

  /** Mount points of registered disks a search from this share must not walk into. */
  async foreignDiskMounts(share: Share): Promise<string[]> {
    return (await this.list())
      .filter((s) => s !== share && s.volumeKey && s.status === 'available' && !this.inside(s.path, share.path))
      .map((s) => this.normalize(s.path));
  }

  /** Whether a folder is where another disk is mounted (folder sizes don't count other disks). */
  isMountPoint(p: string): boolean {
    return this.isMountPath(p);
  }

  /** Same comparison key the resolver uses for paths. */
  pathKey(p: string): string {
    return this.normalize(p);
  }

  /** Shares with capacity information, as shown in the app. */
  async describe(): Promise<DriveInfo[]> {
    const shares = await this.list();
    return Promise.all(
      shares.map(async (share) => {
        const volume = share.volumeKey ? this.options.volumes?.find(share.volumeKey) : undefined;
        const info: DriveInfo = {
          id: share.id,
          name: share.name,
          path: share.path,
          source: share.source,
          kind: share.kind,
          status: share.status,
          removable: volume?.removable,
          volumeKey: share.volumeKey,
          containingVolumeKey: share.containingVolumeKey,
          nestedVolumeKeys: share.nestedVolumeKeys.length ? share.nestedVolumeKeys : undefined,
          totalBytes: 0,
          freeBytes: 0,
        };
        if (share.status !== 'available') return info;
        const withCapacity = { ...info, ...(await capacity(share.path)) };
        if (share.kind !== 'folder' || !this.options.folderSizes) return withCapacity;
        const size = this.options.folderSizes.get(share.path);
        return size
          ? { ...withCapacity, usedBytes: size.bytes, usedComplete: size.complete }
          : { ...withCapacity, sizePending: true };
      })
    );
  }

  /**
   * Register a folder, or a disk by its identity (options.volumeKey). Already
   * shared → returns the existing share.
   * @throws PathError BAD_REQUEST | NOT_FOUND | NOT_A_DIRECTORY
   */
  async add(target: string, name?: string, options: AddShareOptions = {}): Promise<Share> {
    if (options.rootId !== undefined && !ROOT_ID_PATTERN.test(options.rootId)) {
      throw new PathError('BAD_REQUEST', 'Invalid share id');
    }
    if (options.volumeKey) return this.addVolume(options.volumeKey, name, options.rootId);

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

    const same = (await this.list()).find((s) => s.status === 'available' && this.normalize(s.path) === this.normalize(real));
    if (same) return same;

    // Sharing a disk's top folder registers the disk itself (found again after a letter change)
    const volume = this.options.volumes?.current().find((v) => v.registrable && this.normalize(v.mountPath) === this.normalize(real));
    if (volume) return this.addVolume(volume.key, name, options.rootId);

    this.store.save([...this.store.load(), { path: real, name: cleanName(name) || driveLabel(real) }]);
    return (await this.list()).find((s) => s.id === shareId(real))!;
  }

  private async addVolume(key: string, name: string | undefined, rootId?: string): Promise<Share> {
    const volume = this.options.volumes?.find(key);
    if (!volume) throw new PathError('NOT_FOUND', 'That disk is no longer connected to the computer');
    if (!volume.registrable) {
      throw new PathError('BAD_REQUEST', 'This disk can’t be registered: it has no stable identity (unformatted, locked, or a duplicate)');
    }

    const stored = this.store.load();
    if (!stored.some((s) => s.volumeKey === key)) {
      const sameRoot = stored.find((s) => !s.volumeKey && this.normalize(path.resolve(s.path)) === this.normalize(volume.mountPath));
      if (sameRoot) {
        // Upgrade in place, keeping the id existing links use
        this.store.save(
          stored.map((s) =>
            s === sameRoot
              ? { ...s, rootId: this.storedId(s), volumeKey: key, path: volume.mountPath, name: cleanName(name) || s.name }
              : s
          )
        );
      } else {
        this.store.save([
          ...stored,
          { path: volume.mountPath, name: cleanName(name) || volume.label, rootId: rootId || newRootId(), volumeKey: key },
        ]);
      }
    }
    return (await this.list()).find((s) => s.volumeKey === key)!;
  }

  /**
   * Stop sharing a disk or folder registered from the app.
   * @throws PathError UNKNOWN_ROOT | BAD_REQUEST (fixed share)
   */
  async remove(id: string): Promise<void> {
    const share = (await this.list()).find((s) => s.id === id);
    if (!share) throw new PathError('UNKNOWN_ROOT', 'This folder is not shared');
    if (share.source === 'env') {
      throw new PathError('BAD_REQUEST', "This folder is set in the agent's settings (SHARE_PATHS) and can't be removed here");
    }
    this.store.save(this.store.load().filter((s) => this.storedId(s) !== id));
  }

  // ---- discovery ------------------------------------------------------------

  /** Disks attached right now, with the share registered for each (for the app). */
  async volumes(): Promise<VolumeInfo[]> {
    const shares = await this.list();
    return (this.options.volumes?.current() || []).map((v) => {
      const share = shares.find(
        (s) => s.status === 'available' && (s.volumeKey === v.key || this.normalize(s.path) === this.normalize(v.mountPath))
      );
      return {
        key: v.key,
        name: v.label,
        path: v.mountPath,
        totalBytes: v.totalBytes,
        freeBytes: v.freeBytes,
        removable: v.removable,
        isSystem: v.isSystem,
        registrable: v.registrable,
        state: v.state,
        shareId: share?.id,
      };
    });
  }

  /** Drives and common folders on this PC, offered for sharing. */
  async detect(): Promise<DetectedLocation[]> {
    const sharedKeys = new Set((await this.list()).filter((s) => s.status === 'available').map((s) => this.normalize(s.path)));
    const result: DetectedLocation[] = [];
    const push = async (p: string, name: string, kind: DetectedLocation['kind'], isSystem: boolean, extra: Partial<DetectedLocation> = {}) => {
      if (!(await isDirectory(p))) return;
      const cap = kind === 'drive' ? await capacity(p) : { totalBytes: 0, freeBytes: 0 };
      result.push({ path: p, name, kind, isSystem, shared: sharedKeys.has(this.normalize(p)), ...cap, ...extra });
    };

    for (const drive of await this.drives()) {
      await push(drive.path, drive.name, 'drive', drive.isSystem, drive.extra);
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

  private storedId(entry: StoredShare): string {
    return entry.rootId || shareId(entry.path);
  }

  /** The attached disk with this identity, if the disk at its mount point is still that disk. */
  private async attachedVolume(key: string): Promise<Volume | undefined> {
    const volume = this.options.volumes?.find(key);
    if (!volume) return undefined;
    try {
      return (await fsp.stat(volume.mountPath)).dev === volume.dev ? volume : undefined;
    } catch {
      return undefined;
    }
  }

  private isMountPath(p: string): boolean {
    return !!this.options.volumes?.current().some((v) => this.normalize(v.mountPath) === this.normalize(p));
  }

  private async drives(): Promise<{ path: string; name: string; isSystem: boolean; extra?: Partial<DetectedLocation> }[]> {
    if (this.options.volumes) {
      return this.options.volumes.current().map((v) => ({
        path: v.mountPath,
        name: v.label,
        isSystem: v.isSystem,
        extra: { volumeKey: v.key, removable: v.removable, registrable: v.registrable },
      }));
    }

    // No volume monitor (tests): look for drives directly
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

  /** Whether candidate is root or inside it. */
  private inside(root: string, candidate: string): boolean {
    // Not normalize(): "C:" without its slash means "current folder on C:" to path.relative
    const fold = (p: string) => (caseInsensitive(this.platform) ? path.resolve(p).toLowerCase() : path.resolve(p));
    const relative = path.relative(fold(root), fold(candidate));
    return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
  }

  private normalize(p: string): string {
    const resolved = path.resolve(p).replace(/[\\/]+$/, '') || path.resolve(p);
    return caseInsensitive(this.platform) ? resolved.toLowerCase() : resolved;
  }
}
