import { api } from './api';
import { deviceService } from './device.service';

/** A disk or folder shared by one of the user's computers. */
export interface Storage {
  id: string | null; // null until registered, renamed or protected
  deviceId: string;
  deviceName: string;
  deviceOnline: boolean;
  deviceLocked: boolean;
  rootId: string;
  name: string;
  kind: 'volume' | 'folder';
  source: 'ui' | 'env';
  removable: boolean;
  status: 'available' | 'detached' | 'missing' | 'offline';
  isPasswordProtected: boolean;
  path?: string;
  totalBytes?: number;
  freeBytes?: number;
  usedBytes?: number; // folders: what the folder holds (totalBytes/freeBytes are its disk's)
  usedComplete?: boolean;
  sizePending?: boolean;
}

/** A disk attached to one of the user's computers, not registered yet. */
export interface AvailableVolume {
  deviceId: string;
  deviceName: string;
  key: string;
  name: string;
  path?: string;
  totalBytes: number;
  freeBytes: number;
  removable: boolean;
  isSystem: boolean;
  registrable: boolean;
  reason?: string;
}

export interface StorageOverview {
  storages: Storage[];
  available: AvailableVolume[];
  outdatedDevices: { id: string; name: string }[];
  host?: { deviceId: string; name: string; online: boolean } | null; // the server's own computer (no setup needed)
  hostRemoved?: { name: string } | null; // removed by its owner: can be added back
}

export interface AffectedShare {
  id: string;
  title: string;
  access: string;
}

export interface RegisterOptions {
  name?: string;
  password?: string;
  confirmSystem?: boolean;
}

class StorageService {
  async overview(): Promise<StorageOverview> {
    const response = await api.get<StorageOverview>('/v1/storage', { headers: deviceService.allDeviceUnlockHeaders() });
    return response.data;
  }

  /** Register an attached disk so it can be reached from anywhere. */
  async register(volume: AvailableVolume, options: RegisterOptions = {}): Promise<Storage> {
    const response = await api.post<Storage>(
      '/v1/storage',
      {
        deviceId: volume.deviceId,
        volumeKey: volume.key,
        name: options.name?.trim() || undefined,
        password: options.password || undefined,
        confirmSystem: options.confirmSystem || undefined,
      },
      { headers: deviceService.unlockHeaders(volume.deviceId) }
    );
    return response.data;
  }

  /** The storage's id, creating its record first for SHARE_PATHS folders and the like. */
  async ensureId(storage: Storage): Promise<string> {
    if (storage.id) return storage.id;
    const response = await api.post<Storage>(
      '/v1/storage',
      { deviceId: storage.deviceId, rootId: storage.rootId },
      { headers: deviceService.unlockHeaders(storage.deviceId) }
    );
    return response.data.id!;
  }

  async rename(storage: Storage, name: string): Promise<void> {
    const id = await this.ensureId(storage);
    await api.patch(`/v1/storage/${id}`, { name }, { headers: deviceService.unlockHeaders(storage.deviceId) });
  }

  /** Set, change (needs the current one) or remove ('') the storage password. */
  async setPassword(storage: Storage, password: string, currentPassword?: string): Promise<AffectedShare[]> {
    const id = await this.ensureId(storage);
    const response = await api.patch<{ affectedShares: AffectedShare[] }>(
      `/v1/storage/${id}`,
      { password, currentPassword: currentPassword || undefined },
      { headers: deviceService.unlockHeaders(storage.deviceId) }
    );
    deviceService.forgetStorageUnlock(id); // the old unlock no longer works
    return response.data.affectedShares || [];
  }

  async remove(storage: Storage): Promise<void> {
    if (!storage.id) throw new Error('This storage is not registered');
    await api.delete(`/v1/storage/${storage.id}`, { headers: deviceService.unlockHeaders(storage.deviceId) });
    deviceService.forgetStorageUnlock(storage.id);
  }

  /** Adds this server's computer back after it was removed. */
  async addServerComputer(): Promise<{ deviceId: string; name: string }> {
    const response = await api.post<{ deviceId: string; name: string }>('/v1/storage/server', {});
    return response.data;
  }

  async unlock(storageId: string, deviceId: string, password: string): Promise<void> {
    const response = await api.post<{ unlockToken: string }>(`/v1/storage/${storageId}/unlock`, { password });
    deviceService.rememberStorageUnlock(storageId, deviceId, response.data.unlockToken);
  }
}

export const storageService = new StorageService();
