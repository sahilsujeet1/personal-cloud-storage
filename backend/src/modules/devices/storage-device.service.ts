/**
 * Storage Device Service
 *
 * Disks and folders shared by the user's computers, linked to the account:
 * - keeps the latest disks/shares snapshot each agent pushes (relay 'storage' events)
 * - lists storages and newly attached disks that can be registered
 * - registers a disk (the agent shares it by its identity), renames, protects
 *   with a password, removes
 * - enforces storage passwords on every path into a protected storage
 *
 * The agent decides what is shared; a row exists only after an explicit
 * action (register, rename, password). Snapshots only refresh a row's last
 * location and size — they never create, delete or unprotect rows.
 *
 * Protection is by physical location: a request is checked against the
 * storage it targets, the registered disk it lives on, registered disks
 * inside it, and protected storages whose folder overlaps it.
 */

import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import * as path from 'path';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { signToken, verifyToken } from '../auth/tokens';
import { AgentConnection, RelayRequestError } from '../relay/agent-connection';
import { RelayRegistry } from '../relay/relay.registry';
import { DriveInfo, StorageEvent, VOLUMES_CAPABILITY, VolumeInfo } from '../relay/relay.protocol';
import { DeviceService } from './device.service';
import { HostAgentService } from './host-agent.service';
import {
  AffectedShare,
  AvailableVolume,
  RegisterStorageInput,
  StorageConflictError,
  StorageItem,
  StorageLockedError,
  StorageNotFoundError,
  StorageOverview,
  StoragePasswordError,
  StorageSyncingError,
  StorageThrottledError,
  StorageValidationError,
  UpdateStorageInput,
} from './storage.types';
import { ForbiddenError } from './device.types';

const UNLOCK_EXPIRY_SECONDS = 60 * 60;
const BCRYPT_COST = 10;
const MIN_PASSWORD_LENGTH = 4;
const MAX_PASSWORD_LENGTH = 128;
const MAX_NAME_LENGTH = 100;
const MAX_ITEMS = 64;
const MAX_UNLOCK_HEADER = 8192;
const MAX_UNLOCK_TOKENS = 20;
const FREE_ATTEMPTS = 5; // then 1, 2, 4… minutes lockout (max 60)
const SHARE_OPERATION_TIMEOUT_MS = 30_000;

/** (storage id, password version) a stream link was issued for. */
export type StorageGrant = [string, number];

export interface StorageHeaders {
  device?: string; // X-Device-Unlock
  storage?: string; // X-Storage-Unlock (comma separated)
}

/** A share as reported by the agent, enriched for the app. */
export interface DriveView extends DriveInfo {
  storageId?: string;
  isPasswordProtected?: boolean;
  locked?: boolean;
  lockedBy?: { id: string; name: string }; // storage whose password opens this drive
}

interface Snapshot {
  connection: AgentConnection;
  volumes: VolumeInfo[];
  shares: DriveInfo[];
  json: string;
}

interface DeviceRow {
  id: string;
  device_name: string;
  device_type: 'WINDOWS' | 'MACOS' | 'LINUX';
  is_password_protected: boolean;
}

interface StorageRow {
  id: string;
  device_id: string;
  root_id: string;
  volume_key: string | null;
  kind: 'volume' | 'folder';
  source: 'ui' | 'env';
  name: string | null;
  last_path: string | null;
  total_bytes: string | number | null;
  is_password_protected: boolean;
  password_hash: string | null;
  password_version: number;
  failed_attempts: number;
  locked_until: Date | null;
  device_type?: DeviceRow['device_type'];
  user_id?: string;
}

const newRootId = () => `r_${randomBytes(18).toString('base64url')}`;

// ---- snapshot validation (agent input is untrusted) ---------------------------------

const str = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.length > 0 && value.length <= max ? value : undefined;
const bytes = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0);

export function sanitizeShares(value: unknown): DriveInfo[] {
  if (!Array.isArray(value)) return [];
  const shares: DriveInfo[] = [];
  for (const s of value.slice(0, MAX_ITEMS)) {
    const id = str(s?.id, 1024);
    if (!id) continue;
    shares.push({
      id,
      name: str(s.name, MAX_NAME_LENGTH) || 'Shared folder',
      path: str(s.path, 4096),
      source: s.source === 'env' ? 'env' : 'ui',
      kind: s.kind === 'volume' ? 'volume' : 'folder',
      status: s.status === 'detached' ? 'detached' : 'available',
      removable: s.removable === true,
      volumeKey: str(s.volumeKey, 256),
      containingVolumeKey: str(s.containingVolumeKey, 256),
      nestedVolumeKeys: Array.isArray(s.nestedVolumeKeys)
        ? s.nestedVolumeKeys.slice(0, MAX_ITEMS).map((k: unknown) => str(k, 256)).filter(Boolean)
        : undefined,
      totalBytes: bytes(s.totalBytes),
      freeBytes: bytes(s.freeBytes),
      ...(typeof s.usedBytes === 'number' ? { usedBytes: bytes(s.usedBytes), usedComplete: s.usedComplete !== false } : {}),
      ...(s.sizePending === true ? { sizePending: true } : {}),
    });
  }
  return shares;
}

export function sanitizeVolumes(value: unknown): VolumeInfo[] {
  if (!Array.isArray(value)) return [];
  const volumes: VolumeInfo[] = [];
  for (const v of value.slice(0, MAX_ITEMS)) {
    const key = str(v?.key, 256);
    const location = str(v?.path, 4096);
    if (!key || !location) continue;
    const state = v.state === 'ok' || v.state === 'ambiguous' ? v.state : 'no-identity';
    volumes.push({
      key,
      name: str(v.name, MAX_NAME_LENGTH) || location,
      path: location,
      totalBytes: bytes(v.totalBytes),
      freeBytes: bytes(v.freeBytes),
      removable: v.removable === true,
      isSystem: v.isSystem === true,
      registrable: v.registrable === true && state === 'ok',
      state,
      shareId: str(v.shareId, 1024),
    });
  }
  return volumes;
}

/** Whether candidate is root or inside it, with the path rules of the computer's OS. */
export function insidePath(root: string, candidate: string, deviceType: DeviceRow['device_type'] | undefined): boolean {
  const lib = deviceType === 'WINDOWS' ? path.win32 : path.posix;
  const fold = (p: string) => {
    const normalized = lib.normalize(p);
    return deviceType === 'LINUX' ? normalized : normalized.toLowerCase();
  };
  const relative = lib.relative(fold(root), fold(candidate));
  return relative === '' || (!relative.startsWith('..') && !lib.isAbsolute(relative));
}

function formatSize(n: number): string {
  if (n >= 1e12) return `${(n / 1e12).toFixed(1).replace(/\.0$/, '')} TB`;
  if (n >= 1e9) return `${Math.round(n / 1e9)} GB`;
  return `${Math.round(n / 1e6)} MB`;
}

function cleanName(name: unknown): string | null {
  if (name === null || name === undefined) return null;
  if (typeof name !== 'string') throw new StorageValidationError('Invalid name');
  return name.trim().slice(0, MAX_NAME_LENGTH) || null;
}

function validatePassword(password: unknown): string {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new StorageValidationError(`Use a password of at least ${MIN_PASSWORD_LENGTH} characters`, 'WEAK_PASSWORD');
  }
  return password;
}

const displayName = (row: StorageRow) => row.name || (row.last_path ? path.basename(row.last_path) || row.last_path : 'Storage');

@Injectable()
export class StorageDeviceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StorageDeviceService.name);
  private snapshots = new Map<string, Snapshot>();

  private readonly onStorage = (deviceId: string, connection: AgentConnection, event: StorageEvent) =>
    void this.onSnapshot(deviceId, connection, event);
  private readonly onGone = (deviceId: string, connection: AgentConnection) => {
    if (this.snapshots.get(deviceId)?.connection === connection) this.snapshots.delete(deviceId);
  };

  constructor(
    private readonly db: DatabaseService,
    private readonly relay: RelayRegistry,
    private readonly devices: DeviceService,
    private readonly hostAgent: HostAgentService
  ) {}

  onModuleInit(): void {
    this.relay.on('storage', this.onStorage);
    this.relay.on('gone', this.onGone);
  }

  onModuleDestroy(): void {
    this.relay.off('storage', this.onStorage);
    this.relay.off('gone', this.onGone);
  }

  // ---- snapshots ---------------------------------------------------------------------

  async onSnapshot(deviceId: string, connection: AgentConnection, event: StorageEvent): Promise<void> {
    if (!this.relay.isCurrent(connection)) return;
    const volumes = sanitizeVolumes(event?.volumes);
    const shares = sanitizeShares(event?.shares);
    const json = JSON.stringify({ volumes, shares });
    const previous = this.snapshots.get(deviceId);
    if (previous?.connection === connection && previous.json === json) return;
    this.snapshots.set(deviceId, { connection, volumes, shares, json });
    await this.recordLocations(deviceId, shares);
  }

  /** Refreshes where registered storages are now (never creates, deletes or unprotects rows). */
  private async recordLocations(deviceId: string, shares: DriveInfo[]): Promise<void> {
    try {
      for (const share of shares) {
        if (share.status !== 'available' || !share.path) continue;
        await this.db.query(
          `UPDATE storage_devices SET last_path = $3, total_bytes = $4, last_attached_at = NOW(), updated_at = NOW()
           WHERE device_id = $1 AND root_id = $2 AND deleted_at IS NULL`,
          [deviceId, share.id, share.path, share.totalBytes || null]
        );
      }
    } catch (error) {
      this.logger.warn(`Could not record storage locations for ${deviceId}: ${(error as Error).message}`);
    }
  }

  private snapshot(deviceId: string): Snapshot | undefined {
    const snap = this.snapshots.get(deviceId);
    return snap && this.relay.isCurrent(snap.connection) && snap.connection.isOpen ? snap : undefined;
  }

  /** Shares reported by the agent; asks the agent when refresh is set or nothing is cached. */
  private async shares(deviceId: string, refresh = false): Promise<DriveInfo[] | undefined> {
    const cached = this.snapshot(deviceId);
    if (cached && !refresh) return cached.shares;
    const connection = this.relay.find(deviceId);
    if (!connection || !connection.capabilities.has(VOLUMES_CAPABILITY)) return cached?.shares;
    try {
      const shares = sanitizeShares(await connection.request<DriveInfo[]>({ op: 'drives' }));
      this.updateShares(deviceId, connection, shares);
      return shares;
    } catch {
      return cached?.shares;
    }
  }

  private updateShares(deviceId: string, connection: AgentConnection, shares: DriveInfo[]): void {
    const current = this.snapshots.get(deviceId);
    const volumes = current?.connection === connection ? current.volumes : [];
    const byKey = new Map(shares.filter((s) => s.volumeKey && s.status === 'available').map((s) => [s.volumeKey!, s.id]));
    const updated = volumes.map((v) => ({ ...v, shareId: byKey.get(v.key) ?? (v.shareId && shares.some((s) => s.id === v.shareId) ? v.shareId : undefined) }));
    this.snapshots.set(deviceId, { connection, volumes: updated, shares, json: JSON.stringify({ volumes: updated, shares }) });
  }

  // ---- overview ----------------------------------------------------------------------

  async overview(userId: string, deviceUnlockHeader?: string): Promise<StorageOverview> {
    const host = await this.hostAgent.ensureForUser(userId);
    const devices = await this.db.query<DeviceRow>(
      `SELECT id, device_name, device_type, is_password_protected FROM devices
       WHERE user_id = $1 AND deleted_at IS NULL ORDER BY created_at`,
      [userId]
    );
    const result: StorageOverview = {
      storages: [],
      available: [],
      outdatedDevices: [],
      host: host ? { deviceId: host.id, name: host.name, online: this.relay.isOnline(host.id) } : null,
      hostRemoved: host ? null : await this.hostAgent.removedFor(userId),
    };
    if (devices.length === 0) return result;

    const rows = await this.db.query<StorageRow>(
      `SELECT s.* FROM storage_devices s JOIN devices d ON d.id = s.device_id
       WHERE d.user_id = $1 AND d.deleted_at IS NULL AND s.deleted_at IS NULL ORDER BY s.created_at`,
      [userId]
    );
    const unlocked = this.unlockedDevices(userId, deviceUnlockHeader);

    for (const device of devices) {
      const connection = this.relay.find(device.id);
      const online = !!connection;
      if (connection && !connection.capabilities.has(VOLUMES_CAPABILITY)) {
        result.outdatedDevices.push({ id: device.id, name: device.device_name });
      }
      const locked = device.is_password_protected && !unlocked.has(device.id);
      const snap = connection ? this.snapshot(device.id) : undefined;
      const deviceRows = rows.filter((r) => r.device_id === device.id);
      const matched = new Set<string>();

      for (const share of snap?.shares || []) {
        const row = deviceRows.find((r) => r.root_id === share.id);
        if (row) matched.add(row.id);
        result.storages.push(this.toItem(device, online, locked, share, row));
      }
      for (const row of deviceRows) {
        if (!matched.has(row.id)) result.storages.push(this.rowItem(device, online, locked, row, snap ? 'missing' : 'offline'));
      }
      if (snap) result.available.push(...this.availableVolumes(device, locked, snap.volumes));
    }
    return result;
  }

  private toItem(device: DeviceRow, online: boolean, locked: boolean, share: DriveInfo, row?: StorageRow): StorageItem {
    return {
      id: row?.id ?? null,
      deviceId: device.id,
      deviceName: device.device_name,
      deviceOnline: online,
      deviceLocked: locked,
      rootId: share.id,
      name: row?.name || share.name,
      kind: share.kind || 'folder',
      source: share.source || 'ui',
      removable: !!share.removable,
      status: share.status || 'available',
      isPasswordProtected: !!row?.is_password_protected,
      ...(locked
        ? {}
        : {
            path: share.path,
            totalBytes: share.totalBytes,
            freeBytes: share.freeBytes,
            usedBytes: share.usedBytes,
            usedComplete: share.usedComplete,
            sizePending: share.sizePending,
          }),
    };
  }

  private rowItem(device: DeviceRow, online: boolean, locked: boolean, row: StorageRow, status: StorageItem['status']): StorageItem {
    return {
      id: row.id,
      deviceId: device.id,
      deviceName: device.device_name,
      deviceOnline: online,
      deviceLocked: locked,
      rootId: row.root_id,
      name: displayName(row),
      kind: row.kind,
      source: row.source,
      removable: false,
      status,
      isPasswordProtected: row.is_password_protected,
      ...(locked ? {} : { path: row.last_path ?? undefined, totalBytes: Number(row.total_bytes) || 0 }),
    };
  }

  private availableVolumes(device: DeviceRow, locked: boolean, volumes: VolumeInfo[]): AvailableVolume[] {
    const unshared = volumes.filter((v) => !v.shareId);
    const labelCounts = new Map<string, number>();
    for (const v of unshared) labelCounts.set(v.name, (labelCounts.get(v.name) || 0) + 1);
    return unshared.map((v) => ({
      deviceId: device.id,
      deviceName: device.device_name,
      key: v.key,
      name: (labelCounts.get(v.name) || 0) > 1 ? `${v.name} (${formatSize(v.totalBytes)})` : v.name,
      ...(locked ? {} : { path: v.path }),
      totalBytes: v.totalBytes,
      freeBytes: v.freeBytes,
      removable: v.removable,
      isSystem: v.isSystem,
      registrable: v.registrable,
      reason:
        v.state === 'ambiguous'
          ? 'Two connected disks report the same identity (cloned disks). Disconnect one to register the other.'
          : v.state === 'no-identity'
            ? 'This disk has no serial number or UUID (unformatted, locked or a network drive), so it can’t be recognised again.'
            : undefined,
    }));
  }

  private unlockedDevices(userId: string, header?: string): Set<string> {
    const ids = new Set<string>();
    for (const token of (header || '').split(',').map((t) => t.trim()).filter(Boolean).slice(0, MAX_UNLOCK_TOKENS)) {
      try {
        const claims = verifyToken(token, 'device-unlock');
        if (claims.sub === userId && typeof claims.deviceId === 'string') ids.add(claims.deviceId);
      } catch {
        // ignore
      }
    }
    return ids;
  }

  // ---- register / claim -------------------------------------------------------------

  /** Adds this server's computer back after its owner removed it. */
  async restoreHost(userId: string): Promise<{ deviceId: string; name: string }> {
    const host = await this.hostAgent.restore(userId);
    return { deviceId: host.id, name: host.name };
  }

  async register(userId: string, input: RegisterStorageInput, headers: StorageHeaders): Promise<StorageItem> {
    const deviceId = typeof input?.deviceId === 'string' ? input.deviceId : '';
    if (!deviceId) throw new StorageValidationError('deviceId is required');
    if (!input.volumeKey && input.rootId) return this.claim(userId, deviceId, input.rootId, headers);
    if (typeof input.volumeKey !== 'string' || !input.volumeKey) throw new StorageValidationError('Choose a disk to register');

    await this.devices.assertCanAccess(userId, deviceId, headers.device);
    const device = await this.device(userId, deviceId);
    const connection = this.connection(deviceId);
    const snap = this.snapshot(deviceId);
    if (!snap) throw new StorageSyncingError();

    const volume = snap.volumes.find((v) => v.key === input.volumeKey);
    if (!volume) throw new StorageNotFoundError('That disk is no longer connected to the computer');
    if (!volume.registrable) throw new StorageValidationError(this.availableVolumes(device, false, [volume])[0].reason || 'This disk can’t be registered');
    if (volume.isSystem && !input.confirmSystem) {
      throw new StorageValidationError('This is the computer’s system drive. Confirm to make all of it reachable online.', 'CONFIRM_SYSTEM_DRIVE');
    }

    const existing = await this.db.queryOne<StorageRow>(
      `SELECT * FROM storage_devices WHERE device_id = $1 AND deleted_at IS NULL AND (volume_key = $2 OR root_id = $3)`,
      [deviceId, volume.key, volume.shareId ?? '']
    );
    if (existing) throw new StorageConflictError('This disk is already registered');

    // A disk containing (or inside) a protected storage needs that storage's password
    await this.assertPathAccess(userId, deviceId, volume.path, headers.storage, 'overlap');

    const name = cleanName(input.name);
    const password = input.password ? validatePassword(input.password) : null;
    const hash = password ? await bcrypt.hash(password, BCRYPT_COST) : null;
    const freshId = volume.shareId ? undefined : newRootId();

    let row: StorageRow | null;
    try {
      row = await this.db.queryOne<StorageRow>(
        `INSERT INTO storage_devices (device_id, root_id, volume_key, kind, source, name, last_path, total_bytes,
           last_attached_at, is_password_protected, password_hash)
         VALUES ($1, $2, $3, 'volume', 'ui', $4, $5, $6, NOW(), $7, $8) RETURNING *`,
        [deviceId, volume.shareId ?? freshId, volume.key, name, volume.path, volume.totalBytes || null, !!hash, hash]
      );
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw new StorageConflictError('This disk is already registered');
      throw error;
    }

    try {
      const shares = sanitizeShares(
        await connection.request<DriveInfo[]>(
          { op: 'addShare', path: '', name: name ?? volume.name, volumeKey: volume.key, rootId: freshId },
          SHARE_OPERATION_TIMEOUT_MS
        )
      );
      const share = shares.find((s) => s.volumeKey === volume.key);
      if (!share) throw new RelayRequestError('INTERNAL', 'The computer did not register the disk');
      if (share.id !== row!.root_id) {
        await this.db.query('UPDATE storage_devices SET root_id = $2 WHERE id = $1', [row!.id, share.id]);
        row!.root_id = share.id;
      }
      this.updateShares(deviceId, connection, shares);
      return this.toItem(device, true, false, share, row!);
    } catch (error) {
      await this.db.query('DELETE FROM storage_devices WHERE id = $1', [row!.id]);
      throw error;
    }
  }

  /** Creates the row for something already shared (SHARE_PATHS, a folder) so it can be renamed or protected. */
  private async claim(userId: string, deviceId: string, rootId: string, headers: StorageHeaders): Promise<StorageItem> {
    await this.devices.assertCanAccess(userId, deviceId, headers.device);
    const device = await this.device(userId, deviceId);
    this.connection(deviceId);
    let share = (await this.shares(deviceId))?.find((s) => s.id === rootId);
    if (!share) share = (await this.shares(deviceId, true))?.find((s) => s.id === rootId);
    if (!share) throw new StorageNotFoundError('This storage is not shared by the computer');

    const existing = await this.db.queryOne<StorageRow>(
      'SELECT * FROM storage_devices WHERE device_id = $1 AND root_id = $2 AND deleted_at IS NULL',
      [deviceId, rootId]
    );
    if (existing) return this.toItem(device, true, false, share, existing);

    try {
      const row = await this.db.queryOne<StorageRow>(
        `INSERT INTO storage_devices (device_id, root_id, volume_key, kind, source, last_path, total_bytes, last_attached_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW()) RETURNING *`,
        [deviceId, rootId, share.volumeKey ?? null, share.kind || 'folder', share.source || 'ui', share.path ?? null, share.totalBytes || null]
      );
      return this.toItem(device, true, false, share, row!);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw new StorageConflictError('This storage is already registered');
      throw error;
    }
  }

  // ---- update / unregister / unlock -------------------------------------------------

  async update(
    userId: string,
    storageId: string,
    input: UpdateStorageInput,
    headers: StorageHeaders
  ): Promise<{ storage: StorageItem | null; affectedShares: AffectedShare[] }> {
    const row = await this.ownedRow(userId, storageId);
    await this.devices.assertCanAccess(userId, row.device_id, headers.device);

    if (input && 'name' in input && input.name !== undefined) {
      await this.db.query('UPDATE storage_devices SET name = $2, updated_at = NOW() WHERE id = $1', [row.id, cleanName(input.name)]);
    }

    let affectedShares: AffectedShare[] = [];
    if (input && 'password' in input && input.password !== undefined) {
      if (row.is_password_protected) await this.checkPassword(row, input.currentPassword);
      const remove = input.password === null || input.password === '';
      const hash = remove ? null : await bcrypt.hash(validatePassword(input.password), BCRYPT_COST);
      await this.db.query(
        `UPDATE storage_devices SET is_password_protected = $2, password_hash = $3, password_version = password_version + 1,
           failed_attempts = 0, locked_until = NULL, updated_at = NOW()
         WHERE id = $1`,
        [row.id, !remove, hash]
      );
      if (!remove) affectedShares = await this.activeSharesOn(row);
    }

    const overview = await this.overview(userId, headers.device);
    return { storage: overview.storages.find((s) => s.id === row.id) ?? null, affectedShares };
  }

  async unregister(userId: string, storageId: string, headers: StorageHeaders): Promise<void> {
    const row = await this.ownedRow(userId, storageId);
    await this.devices.assertCanAccess(userId, row.device_id, headers.device);
    if (row.is_password_protected) this.assertTokens([row], userId, row.device_id, headers.storage);

    const share = (await this.shares(row.device_id))?.find((s) => s.id === row.root_id);
    if (row.source === 'env' || share?.source === 'env') {
      throw new StorageValidationError(
        "This storage is set in the agent's settings (SHARE_PATHS). Remove it there, or remove its password here.",
        'FIXED_SHARE'
      );
    }

    const connection = this.connection(row.device_id);
    try {
      const shares = sanitizeShares(await connection.request<DriveInfo[]>({ op: 'removeShare', shareId: row.root_id }, SHARE_OPERATION_TIMEOUT_MS));
      this.updateShares(row.device_id, connection, shares);
    } catch (error) {
      if (!(error instanceof RelayRequestError && error.code === 'UNKNOWN_ROOT')) throw error;
    }
    await this.db.query('UPDATE storage_devices SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1', [row.id]);
  }

  /** The computer stopped sharing a root (Manage shared folders): its row goes too. */
  async forgetRoot(deviceId: string, rootId: string): Promise<void> {
    await this.db.query(
      'UPDATE storage_devices SET deleted_at = NOW(), updated_at = NOW() WHERE device_id = $1 AND root_id = $2 AND deleted_at IS NULL',
      [deviceId, rootId]
    );
  }

  async unlock(userId: string, storageId: string, password: string): Promise<{ unlockToken: string; expiresIn: number; storageId: string }> {
    const row = await this.ownedRow(userId, storageId);
    if (row.is_password_protected) await this.checkPassword(row, password);
    return {
      storageId: row.id,
      unlockToken: signToken(
        { sub: userId, type: 'storage-unlock', storageId: row.id, deviceId: row.device_id, pwv: row.password_version },
        UNLOCK_EXPIRY_SECONDS
      ),
      expiresIn: UNLOCK_EXPIRY_SECONDS,
    };
  }

  /** Verifies a storage password with a per-storage lockout after repeated failures. */
  private async checkPassword(row: StorageRow, password: unknown): Promise<void> {
    if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
      throw new StorageThrottledError(Math.ceil((new Date(row.locked_until).getTime() - Date.now()) / 1000));
    }
    const valid =
      typeof password === 'string' && !!password && !!row.password_hash && (await bcrypt.compare(password, row.password_hash));
    if (!valid) {
      const attempts = row.failed_attempts + 1;
      const lockMinutes = attempts >= FREE_ATTEMPTS ? Math.min(2 ** (attempts - FREE_ATTEMPTS), 60) : 0;
      await this.db.query(
        `UPDATE storage_devices SET failed_attempts = $2,
           locked_until = CASE WHEN $3::int > 0 THEN NOW() + make_interval(mins => $3::int) ELSE NULL END
         WHERE id = $1`,
        [row.id, attempts, lockMinutes]
      );
      throw new StoragePasswordError();
    }
    if (row.failed_attempts > 0) {
      await this.db.query('UPDATE storage_devices SET failed_attempts = 0, locked_until = NULL WHERE id = $1', [row.id]);
    }
  }

  private async activeSharesOn(row: StorageRow): Promise<AffectedShare[]> {
    return this.db.query<AffectedShare>(
      `SELECT DISTINCT fs.id, fs.title, fs.access FROM file_shares fs
       JOIN file_share_items i ON i.share_id = fs.id
       WHERE fs.device_id = $1 AND i.root = $2 AND fs.revoked_at IS NULL AND (fs.expires_at IS NULL OR fs.expires_at > NOW())`,
      [row.device_id, row.root_id]
    );
  }

  // ---- access control ----------------------------------------------------------------

  /**
   * Every protected storage covering these roots needs a valid unlock token.
   * Returns the grants to embed in stream links.
   * @throws StorageLockedError | StorageSyncingError
   */
  async assertRootAccess(userId: string, deviceId: string, roots: string[], storageHeader?: string): Promise<StorageGrant[]> {
    const rows = await this.protectedRows(deviceId);
    if (rows.length === 0) return [];
    const protecting = await this.protectingRows(deviceId, rows, roots, true);
    this.assertTokens(protecting, userId, deviceId, storageHeader);
    return protecting.map((r) => [r.id, r.password_version]);
  }

  /**
   * Re-checks a stream link: every protected storage covering its root must be
   * in the link's grants with the current password version.
   */
  async assertLinkAccess(deviceId: string, root: string, grants: unknown): Promise<void> {
    const rows = await this.protectedRows(deviceId);
    if (rows.length === 0) return;
    const granted = new Map<string, number>(
      Array.isArray(grants) ? grants.filter((g) => Array.isArray(g) && typeof g[0] === 'string' && typeof g[1] === 'number') : []
    );
    for (const row of await this.protectingRows(deviceId, rows, [root], false)) {
      if (granted.get(row.id) !== row.password_version) throw new StorageLockedError(row.id, displayName(row));
    }
  }

  /**
   * A folder on the computer (folder picker, sharing a new folder, registering a disk)
   * that is inside — or, for 'overlap', contains — a protected storage needs its password.
   */
  async assertPathAccess(userId: string, deviceId: string, target: string, storageHeader: string | undefined, mode: 'inside' | 'overlap'): Promise<void> {
    if (!target) return;
    const rows = await this.protectedRows(deviceId);
    if (rows.length === 0) return;
    const shares = (await this.shares(deviceId)) ?? (await this.shares(deviceId, true));
    if (!shares) throw new StorageSyncingError();
    const covering = rows.filter((row) => {
      const located = shares.find((s) => s.id === row.root_id && s.status === 'available')?.path;
      if (!located) return false;
      return insidePath(located, target, row.device_type) || (mode === 'overlap' && insidePath(target, located, row.device_type));
    });
    this.assertTokens(covering, userId, deviceId, storageHeader);
  }

  /** Adds lock state, storage ids and names to the agent's drive list (and caches it). */
  async describeDrives(userId: string, deviceId: string, drives: DriveInfo[], storageHeader?: string): Promise<DriveView[]> {
    const shares = sanitizeShares(drives);
    const connection = this.relay.find(deviceId);
    if (connection?.capabilities.has(VOLUMES_CAPABILITY)) this.updateShares(deviceId, connection, shares);

    const rows = await this.db.query<StorageRow>(
      `SELECT s.*, d.device_type FROM storage_devices s JOIN devices d ON d.id = s.device_id
       WHERE s.device_id = $1 AND s.deleted_at IS NULL`,
      [deviceId]
    );
    const protectedRows = rows.filter((r) => r.is_password_protected);
    const tokens = this.parseTokens(userId, deviceId, storageHeader);
    return shares.map((share) => {
      const row = rows.find((r) => r.root_id === share.id);
      const needs = this.coveringRows(protectedRows, share, shares).find((r) => tokens.get(r.id) !== r.password_version);
      return {
        ...share,
        name: row?.name || share.name,
        storageId: row?.id,
        isPasswordProtected: !!row?.is_password_protected,
        locked: !!needs,
        lockedBy: needs ? { id: needs.id, name: displayName(needs) } : undefined,
      };
    });
  }

  private async protectedRows(deviceId: string): Promise<StorageRow[]> {
    return this.db.query<StorageRow>(
      `SELECT s.*, d.device_type FROM storage_devices s JOIN devices d ON d.id = s.device_id
       WHERE s.device_id = $1 AND s.deleted_at IS NULL AND s.is_password_protected`,
      [deviceId]
    );
  }

  private async protectingRows(deviceId: string, rows: StorageRow[], roots: string[], allowRefresh: boolean): Promise<StorageRow[]> {
    let shares = await this.shares(deviceId);
    const found = new Map<string, StorageRow>();
    for (const root of new Set(roots)) {
      let share = shares?.find((s) => s.id === root);
      if (!share && allowRefresh) {
        shares = await this.shares(deviceId, true);
        share = shares?.find((s) => s.id === root);
      }
      if (!shares) throw new StorageSyncingError();
      if (!share) continue; // unknown to the agent: it refuses the request itself
      for (const row of this.coveringRows(rows, share, shares)) found.set(row.id, row);
    }
    return [...found.values()];
  }

  /** Protected storages that cover a share: itself, the disk it is on, disks inside it, overlapping folders. */
  private coveringRows(rows: StorageRow[], share: DriveInfo, shares: DriveInfo[]): StorageRow[] {
    return rows.filter((row) => {
      if (row.root_id === share.id) return true;
      if (row.volume_key && (row.volume_key === share.volumeKey || row.volume_key === share.containingVolumeKey || share.nestedVolumeKeys?.includes(row.volume_key))) {
        return true;
      }
      const located = shares.find((s) => s.id === row.root_id && s.status === 'available')?.path;
      return (
        !!located && !!share.path && share.status === 'available' &&
        (insidePath(located, share.path, row.device_type) || insidePath(share.path, located, row.device_type))
      );
    });
  }

  private assertTokens(rows: StorageRow[], userId: string, deviceId: string, header?: string): void {
    if (rows.length === 0) return;
    const tokens = this.parseTokens(userId, deviceId, header);
    for (const row of rows) {
      if (tokens.get(row.id) !== row.password_version) throw new StorageLockedError(row.id, displayName(row));
    }
  }

  /** storage id → password version of each valid X-Storage-Unlock token for this user and computer. */
  private parseTokens(userId: string, deviceId: string, header?: string): Map<string, number> {
    const tokens = new Map<string, number>();
    if (!header) return tokens;
    if (header.length > MAX_UNLOCK_HEADER) throw new StorageValidationError('Too many storage unlock tokens');
    const parts = header.split(',').map((t) => t.trim()).filter(Boolean);
    if (parts.length > MAX_UNLOCK_TOKENS) throw new StorageValidationError('Too many storage unlock tokens');
    for (const token of parts) {
      try {
        const claims = verifyToken(token, 'storage-unlock');
        if (claims.sub === userId && claims.deviceId === deviceId && typeof claims.storageId === 'string' && typeof claims.pwv === 'number') {
          tokens.set(claims.storageId, claims.pwv);
        }
      } catch {
        // expired or forged: ignored (the storage stays locked)
      }
    }
    return tokens;
  }

  // ---- helpers -----------------------------------------------------------------------

  private connection(deviceId: string): AgentConnection {
    const connection = this.relay.get(deviceId);
    if (!connection.capabilities.has(VOLUMES_CAPABILITY)) {
      throw new RelayRequestError(
        'AGENT_OUTDATED',
        'The PCS agent on this computer is out of date. Restart it (npm run agent) to use this feature.'
      );
    }
    return connection;
  }

  private async device(userId: string, deviceId: string): Promise<DeviceRow> {
    const device = await this.db.queryOne<DeviceRow & { user_id: string }>(
      'SELECT id, user_id, device_name, device_type, is_password_protected FROM devices WHERE id = $1 AND deleted_at IS NULL',
      [deviceId]
    );
    if (!device || device.user_id !== userId) throw new ForbiddenError('Not authorized to access this device');
    return device;
  }

  private async ownedRow(userId: string, storageId: string): Promise<StorageRow> {
    if (typeof storageId !== 'string' || !/^[0-9a-f-]{36}$/i.test(storageId)) throw new StorageNotFoundError();
    const row = await this.db.queryOne<StorageRow>(
      `SELECT s.*, d.user_id, d.device_type FROM storage_devices s JOIN devices d ON d.id = s.device_id
       WHERE s.id = $1 AND s.deleted_at IS NULL AND d.deleted_at IS NULL`,
      [storageId]
    );
    if (!row) throw new StorageNotFoundError();
    if (row.user_id !== userId) throw new ForbiddenError('Not authorized to access this storage');
    return row;
  }
}
