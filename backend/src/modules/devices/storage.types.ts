/**
 * Storage devices: disks and folders a computer shares, as shown in the app,
 * plus their errors. See StorageDeviceService.
 */

export type StorageStatus = 'available' | 'detached' | 'missing' | 'offline';

/** One storage on one of the user's computers. */
export interface StorageItem {
  id: string | null; // null until the owner registers/renames/protects it (no row yet)
  deviceId: string;
  deviceName: string;
  deviceOnline: boolean;
  deviceLocked: boolean; // computer password not entered: details hidden
  rootId: string;
  name: string;
  kind: 'volume' | 'folder';
  source: 'ui' | 'env';
  removable: boolean;
  status: StorageStatus;
  isPasswordProtected: boolean;
  path?: string;
  totalBytes?: number;
  freeBytes?: number;
  usedBytes?: number; // folders: what the folder holds (totalBytes/freeBytes are its disk's)
  usedComplete?: boolean;
  sizePending?: boolean;
}

/** A disk attached to one of the user's computers that is not registered yet. */
export interface AvailableVolume {
  deviceId: string;
  deviceName: string;
  key: string;
  name: string; // suggested name
  path?: string;
  totalBytes: number;
  freeBytes: number;
  removable: boolean;
  isSystem: boolean;
  registrable: boolean;
  reason?: string; // why it can't be registered
}

export interface StorageOverview {
  storages: StorageItem[];
  available: AvailableVolume[];
  outdatedDevices: { id: string; name: string }[]; // agents too old to detect disks
  host: { deviceId: string; name: string; online: boolean } | null; // this server's computer, for its owner
  hostRemoved: { name: string } | null; // the owner removed it: Add device offers it again
}

export interface RegisterStorageInput {
  deviceId?: string;
  volumeKey?: string; // register an attached disk…
  rootId?: string; // …or claim something already shared (SHARE_PATHS, folder) to rename/protect it
  name?: string;
  password?: string;
  confirmSystem?: boolean;
}

export interface UpdateStorageInput {
  name?: string | null;
  password?: string | null; // '' or null removes the password
  currentPassword?: string;
}

export interface AffectedShare {
  id: string;
  title: string;
  access: string;
}

export class StorageError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'StorageError';
  }
}

export class StorageNotFoundError extends StorageError {
  constructor(message = 'Storage not found') {
    super('STORAGE_NOT_FOUND', message);
  }
}

export class StorageValidationError extends StorageError {
  constructor(message: string, code = 'BAD_REQUEST') {
    super(code, message);
  }
}

export class StorageConflictError extends StorageError {
  constructor(message: string, code = 'ALREADY_REGISTERED') {
    super(code, message);
  }
}

/** The storage (or one it contains / lives on) has a password that wasn't entered. */
export class StorageLockedError extends StorageError {
  constructor(public readonly storageId: string, public readonly storageName: string) {
    super('STORAGE_LOCKED', `${storageName} is locked. Enter its password to open it.`);
  }
}

export class StoragePasswordError extends StorageError {
  constructor(message = 'Incorrect storage password') {
    super('STORAGE_PASSWORD_INVALID', message);
  }
}

export class StorageThrottledError extends StorageError {
  constructor(public readonly retryAfter: number) {
    super('STORAGE_UNLOCK_THROTTLED', `Too many wrong passwords. Try again in ${Math.ceil(retryAfter / 60)} min.`);
  }
}

/** The computer hasn't reported its storage yet (just connected or old agent). */
export class StorageSyncingError extends StorageError {
  constructor() {
    super('STORAGE_SYNCING', 'Waiting for the computer to report its storage. Try again in a moment.');
  }
}
