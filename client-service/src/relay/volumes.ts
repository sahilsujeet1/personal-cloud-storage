/**
 * Volumes — disks (internal, external, USB) attached to this computer, with an
 * identity that survives a change of drive letter or mount point, so a disk
 * registered in the app is found again when it is re-attached.
 *
 * Identity per OS (no admin rights needed):
 * - Windows: volume serial number (`fs.stat().dev` is the serial; PowerShell adds label and type)
 * - macOS:   VolumeUUID (`diskutil info -plist`)
 * - Linux:   filesystem UUID (/dev/disk/by-uuid)
 *
 * Volumes without a stable identity (no serial/UUID) are listed but not
 * registrable — tying a registration to a drive letter would expose whatever
 * disk gets that letter next. Network and disc drives are not offered.
 *
 * VolumeMonitor polls a cheap signature (mount points + device ids) every few
 * seconds and re-reads the details only when it changes, emitting 'change'.
 */

import { execFile } from 'child_process';
import { EventEmitter } from 'events';
import { promises as fsp } from 'fs';
import * as path from 'path';

export type VolumeState = 'ok' | 'no-identity' | 'ambiguous';

export interface Volume {
  key: string; // "win:1C2CDF47", "uuid:…"; "dev:/dev/sdb1" / "path:/Volumes/X" when there is no stable identity
  mountPath: string;
  label: string;
  totalBytes: number;
  freeBytes: number;
  removable: boolean;
  isSystem: boolean;
  dev: number; // fs.stat(mountPath).dev when listed — detects a different disk at the same place
  registrable: boolean;
  state: VolumeState;
}

/** Runs a program (never through a shell) and returns stdout. Rejects on non-zero exit. */
export type CommandRunner = (file: string, args: string[], timeoutMs: number) => Promise<string>;

export interface VolumeSourceOptions {
  platform?: NodeJS.Platform;
  run?: CommandRunner;
  /** JSON file of extra volumes [{key, mountPath, label?, removable?}] — tests only (NODE_ENV=test) */
  extraVolumesFile?: string;
  systemDrive?: string; // Windows, e.g. "C:"
}

const COMMAND_TIMEOUT_MS = 10_000;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export const defaultRunner: CommandRunner = (file, args, timeoutMs) =>
  new Promise((resolve, reject) => {
    execFile(file, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (error, stdout) =>
      error ? reject(error) : resolve(String(stdout))
    );
  });

async function statDev(p: string): Promise<number | null> {
  try {
    const stats = await fsp.stat(p);
    return stats.isDirectory() ? stats.dev : null;
  } catch {
    return null;
  }
}

async function capacity(p: string): Promise<{ totalBytes: number; freeBytes: number } | null> {
  try {
    const stats = await fsp.statfs(p);
    return { totalBytes: stats.blocks * stats.bsize, freeBytes: stats.bavail * stats.bsize };
  } catch {
    return null;
  }
}

type RawVolume = Omit<Volume, 'registrable' | 'state'> & { stable: boolean };

/** Marks volumes registrable; two attached volumes with the same identity are ambiguous. */
function finalize(raw: RawVolume[]): Volume[] {
  const counts = new Map<string, number>();
  for (const v of raw) counts.set(v.key, (counts.get(v.key) || 0) + 1);
  return raw.map(({ stable, ...v }) => {
    const state: VolumeState = !stable ? 'no-identity' : (counts.get(v.key) || 0) > 1 ? 'ambiguous' : 'ok';
    return { ...v, state, registrable: state === 'ok' };
  });
}

// ---- Windows ------------------------------------------------------------------

const WINDOWS_QUERY =
  '@(Get-CimInstance Win32_LogicalDisk | Select-Object DeviceID,VolumeName,VolumeSerialNumber,DriveType,Size,FreeSpace) | ConvertTo-Json -Compress -Depth 2';

export interface WindowsDiskInfo {
  letter: string;
  name: string;
  driveType: number; // 2 removable, 3 fixed, 4 network, 5 disc, 6 RAM disk
  size: number;
  free: number;
}

/** Parses the PowerShell output (an object instead of an array when there is one disk). */
export function parseWindowsLogicalDisks(json: string): Map<string, WindowsDiskInfo> {
  const trimmed = json.trim();
  if (!trimmed) throw new Error('No output from PowerShell');
  const parsed = JSON.parse(trimmed);
  const disks: any[] = Array.isArray(parsed) ? parsed : [parsed];
  const result = new Map<string, WindowsDiskInfo>();
  for (const disk of disks) {
    const letter = String(disk?.DeviceID || '').charAt(0).toUpperCase();
    if (!letter || !LETTERS.includes(letter)) continue;
    result.set(letter, {
      letter,
      name: typeof disk.VolumeName === 'string' ? disk.VolumeName.trim() : '',
      driveType: Number(disk.DriveType) || 0,
      size: Number(disk.Size) || 0,
      free: Number(disk.FreeSpace) || 0,
    });
  }
  return result;
}

export const windowsSerial = (dev: number) => (dev >>> 0).toString(16).toUpperCase().padStart(8, '0');

async function windowsVolumes(run: CommandRunner, systemDrive: string): Promise<RawVolume[]> {
  let details: Map<string, WindowsDiskInfo> | null = null;
  try {
    details = parseWindowsLogicalDisks(
      await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_QUERY], COMMAND_TIMEOUT_MS)
    );
  } catch {
    // PowerShell unavailable or blocked: the serial from fs.stat still identifies each disk
  }

  const system = systemDrive.charAt(0).toUpperCase();
  const volumes: RawVolume[] = [];
  for (const letter of LETTERS) {
    const mountPath = `${letter}:\\`;
    const info = details?.get(letter);
    if (details && !info) continue;
    if (info && info.driveType !== 2 && info.driveType !== 3) continue; // network, disc, RAM disk
    const dev = await statDev(mountPath);
    if (dev === null) continue; // no disk in the drive
    const cap = (await capacity(mountPath)) || { totalBytes: info?.size || 0, freeBytes: info?.free || 0 };
    const isSystem = letter === system;
    const name = info?.name || (info?.driveType === 2 ? 'USB drive' : isSystem ? 'Local disk' : 'Disk');
    volumes.push({
      key: dev ? `win:${windowsSerial(dev)}` : `path:${letter}:`,
      mountPath,
      label: `${name} (${letter}:)`,
      ...cap,
      removable: info?.driveType === 2,
      isSystem,
      dev,
      stable: dev !== 0,
    });
  }
  return volumes;
}

// ---- macOS --------------------------------------------------------------------

/** Reads the fields we need from `diskutil info -plist <mount>`. */
export function parseDiskutilInfo(plist: string): { uuid?: string; name?: string; removable: boolean } {
  const str = (key: string) => plist.match(new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`))?.[1];
  const bool = (key: string) => plist.match(new RegExp(`<key>${key}</key>\\s*<(true|false)\\s*/>`))?.[1];
  const internal = bool('Internal');
  const removable = bool('RemovableMedia') === 'true' || bool('Ejectable') === 'true' || internal === 'false';
  return { uuid: str('VolumeUUID') || undefined, name: str('VolumeName') || undefined, removable };
}

async function macVolumes(run: CommandRunner): Promise<RawVolume[]> {
  const mounts: string[] = ['/'];
  for (const entry of await fsp.readdir('/Volumes').catch(() => [] as string[])) {
    const p = path.join('/Volumes', entry);
    const real = await fsp.realpath(p).catch(() => p);
    if (real !== '/') mounts.push(p);
  }

  const volumes: RawVolume[] = [];
  for (const mountPath of mounts) {
    const dev = await statDev(mountPath);
    const cap = await capacity(mountPath);
    if (dev === null || !cap) continue;
    let info: ReturnType<typeof parseDiskutilInfo> = { removable: false };
    try {
      info = parseDiskutilInfo(await run('diskutil', ['info', '-plist', mountPath], COMMAND_TIMEOUT_MS));
    } catch {
      // network volume or diskutil unavailable: listed, not registrable
    }
    const isSystem = mountPath === '/';
    volumes.push({
      key: info.uuid ? `uuid:${info.uuid.toUpperCase()}` : `path:${mountPath}`,
      mountPath,
      label: info.name || (isSystem ? 'Macintosh HD' : path.basename(mountPath)),
      ...cap,
      removable: !isSystem && info.removable,
      isSystem,
      dev,
      stable: !!info.uuid,
    });
  }
  return volumes;
}

// ---- Linux --------------------------------------------------------------------

export interface MountEntry {
  source: string;
  mountPath: string;
  fsType: string;
}

const LINUX_SKIP_FS = new Set(['squashfs', 'tmpfs', 'devtmpfs', 'overlay', 'autofs']);
const LINUX_SKIP_PREFIXES = ['/boot', '/snap', '/var/snap', '/var/lib', '/proc', '/sys', '/dev', '/run'];
const LINUX_SYSTEM_MOUNTS = new Set(['/', '/home', '/var', '/usr', '/opt']);

const unescapeMount = (s: string) => s.replace(/\\([0-7]{3})/g, (_m, oct) => String.fromCharCode(parseInt(oct, 8)));

/**
 * Real disk mounts from /proc/self/mounts: block devices only (no network,
 * loop, snap, boot or pseudo filesystems); a partition mounted twice keeps its
 * shortest mount path (bind mounts, btrfs subvolumes).
 */
export function parseLinuxMounts(text: string): MountEntry[] {
  const bySource = new Map<string, MountEntry>();
  for (const line of text.split('\n')) {
    const [rawSource, rawMount, fsType] = line.trim().split(/\s+/);
    if (!rawSource || !rawMount || !fsType) continue;
    const source = unescapeMount(rawSource);
    const mountPath = unescapeMount(rawMount);
    if (!source.startsWith('/dev/') || source.startsWith('/dev/loop') || LINUX_SKIP_FS.has(fsType)) continue;
    const allowedRun = mountPath.startsWith('/run/media/');
    if (mountPath !== '/' && !allowedRun && LINUX_SKIP_PREFIXES.some((p) => mountPath === p || mountPath.startsWith(`${p}/`))) continue;
    const existing = bySource.get(source);
    if (!existing || mountPath.length < existing.mountPath.length) bySource.set(source, { source, mountPath, fsType });
  }
  return [...bySource.values()];
}

/** "/dev/sdb1" → "sdb", "/dev/nvme0n1p2" → "nvme0n1", "/dev/mmcblk0p1" → "mmcblk0". */
export function baseBlockDevice(devicePath: string): string {
  const name = path.basename(devicePath);
  const nvme = name.match(/^(nvme\d+n\d+|mmcblk\d+)(p\d+)?$/);
  if (nvme) return nvme[1];
  return name.replace(/\d+$/, '');
}

async function linkMap(dir: string): Promise<Map<string, string>> {
  const map = new Map<string, string>(); // real device path → link name
  for (const entry of await fsp.readdir(dir).catch(() => [] as string[])) {
    const real = await fsp.realpath(path.join(dir, entry)).catch(() => '');
    // udev escapes special characters in link names as \xNN
    if (real) map.set(real, entry.replace(/\\x([0-9a-f]{2})/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16))));
  }
  return map;
}

async function linuxVolumes(): Promise<RawVolume[]> {
  let text = '';
  try {
    text = await fsp.readFile('/proc/self/mounts', 'utf8');
  } catch {
    return [];
  }
  const [uuids, labels] = await Promise.all([linkMap('/dev/disk/by-uuid'), linkMap('/dev/disk/by-label')]);
  const volumes: RawVolume[] = [];
  for (const mount of parseLinuxMounts(text)) {
    const dev = await statDev(mount.mountPath);
    const cap = await capacity(mount.mountPath);
    if (dev === null || !cap) continue;
    const real = await fsp.realpath(mount.source).catch(() => mount.source);
    const uuid = uuids.get(real);
    let removable = mount.mountPath.startsWith('/media/') || mount.mountPath.startsWith('/run/media/');
    try {
      removable = removable || (await fsp.readFile(`/sys/block/${baseBlockDevice(real)}/removable`, 'utf8')).trim() === '1';
    } catch {
      // unknown
    }
    const isSystem = LINUX_SYSTEM_MOUNTS.has(mount.mountPath);
    volumes.push({
      key: uuid ? `uuid:${uuid.toUpperCase()}` : `dev:${mount.source}`,
      mountPath: mount.mountPath,
      label: labels.get(real) || (mount.mountPath === '/' ? 'System' : path.basename(mount.mountPath)),
      ...cap,
      removable: removable && !isSystem,
      isSystem,
      dev,
      stable: !!uuid,
    });
  }
  return volumes;
}

// ---- extra volumes (tests) --------------------------------------------------------

async function extraVolumes(file: string | undefined): Promise<RawVolume[]> {
  if (!file) return [];
  let entries: unknown;
  try {
    entries = JSON.parse(await fsp.readFile(file, 'utf8'));
  } catch {
    return [];
  }
  const volumes: RawVolume[] = [];
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (typeof entry?.key !== 'string' || typeof entry?.mountPath !== 'string') continue;
    const mountPath = await fsp.realpath(path.resolve(entry.mountPath)).catch(() => path.resolve(entry.mountPath));
    const dev = await statDev(mountPath);
    const cap = dev === null ? null : await capacity(mountPath);
    if (dev === null || !cap) continue;
    volumes.push({
      key: entry.key,
      mountPath,
      label: typeof entry.label === 'string' ? entry.label : path.basename(mountPath),
      ...cap,
      removable: entry.removable !== false,
      isSystem: false,
      dev,
      stable: true,
    });
  }
  return volumes;
}

/** Every volume attached to this computer right now. */
export async function listVolumes(options: VolumeSourceOptions = {}): Promise<Volume[]> {
  const platform = options.platform || process.platform;
  const run = options.run || defaultRunner;
  let raw: RawVolume[];
  if (platform === 'win32') raw = await windowsVolumes(run, options.systemDrive || process.env.SystemDrive || 'C:');
  else if (platform === 'darwin') raw = await macVolumes(run);
  else raw = await linuxVolumes();
  return finalize([...raw, ...(await extraVolumes(options.extraVolumesFile))]);
}

/** Cheap "did anything change?" fingerprint: mount points and their device ids. */
export async function volumeSignature(options: VolumeSourceOptions = {}): Promise<string> {
  const platform = options.platform || process.platform;
  const parts: string[] = [];
  const add = async (p: string) => {
    const dev = await statDev(p);
    if (dev !== null) parts.push(`${p}=${dev}`);
  };
  if (platform === 'win32') {
    for (const letter of LETTERS) await add(`${letter}:\\`);
  } else if (platform === 'darwin') {
    await add('/');
    for (const entry of await fsp.readdir('/Volumes').catch(() => [] as string[])) await add(path.join('/Volumes', entry));
  } else {
    parts.push(await fsp.readFile('/proc/self/mounts', 'utf8').catch(() => ''));
    parts.push((await fsp.readdir('/dev/disk/by-uuid').catch(() => [] as string[])).join(','));
  }
  if (options.extraVolumesFile) parts.push(await fsp.readFile(options.extraVolumesFile, 'utf8').catch(() => ''));
  return parts.join('|');
}

// ---- monitor --------------------------------------------------------------------

export interface VolumeMonitorOptions extends VolumeSourceOptions {
  pollMs?: number; // signature check interval (default 3 s)
  fullRefreshMs?: number; // re-read details even without a visible change (default 60 s)
  list?: (options: VolumeSourceOptions) => Promise<Volume[]>;
  signature?: (options: VolumeSourceOptions) => Promise<string>;
}

const sameVolumes = (a: Volume[], b: Volume[]) =>
  a.length === b.length &&
  a.every((v, i) => v.key === b[i].key && v.mountPath === b[i].mountPath && v.label === b[i].label && v.state === b[i].state);

/**
 * Keeps the current volume list and emits 'change' (Volume[]) when a disk is
 * attached, removed, or moves to another letter/mount point. A failed listing
 * keeps the last good list.
 */
export class VolumeMonitor extends EventEmitter {
  private volumes: Volume[] = [];
  private lastSignature = '';
  private lastFullRefresh = 0;
  private timer?: NodeJS.Timeout;
  private busy = false;
  private readonly list: (options: VolumeSourceOptions) => Promise<Volume[]>;
  private readonly signature: (options: VolumeSourceOptions) => Promise<string>;

  constructor(private readonly options: VolumeMonitorOptions = {}) {
    super();
    this.list = options.list || listVolumes;
    this.signature = options.signature || volumeSignature;
  }

  /** Reads the volumes once, then keeps watching. */
  async start(): Promise<void> {
    await this.check(true);
    this.timer = setInterval(() => void this.check(false), this.options.pollMs ?? 3_000);
    this.timer.unref?.();
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  current(): Volume[] {
    return this.volumes;
  }

  /** The attached volume with this identity (never an ambiguous one). */
  find(key: string): Volume | undefined {
    return this.volumes.find((v) => v.key === key && v.state !== 'ambiguous');
  }

  /** Checks for changes now (skipped while a check is running). */
  async check(force = false): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const signature = await this.signature(this.options).catch(() => '');
      const due = Date.now() - this.lastFullRefresh >= (this.options.fullRefreshMs ?? 60_000);
      if (!force && !due && signature === this.lastSignature) return;
      const next = (await this.list(this.options)).sort((a, b) => a.mountPath.localeCompare(b.mountPath));
      this.lastSignature = signature;
      this.lastFullRefresh = Date.now();
      if (!sameVolumes(this.volumes, next)) {
        this.volumes = next;
        this.emit('change', next);
      }
    } catch (error) {
      this.emit('error', error);
    } finally {
      this.busy = false;
    }
  }
}
