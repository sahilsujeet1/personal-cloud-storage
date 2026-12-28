import { api } from './api';

export interface Device {
  id: string;
  name: string;
  type: 'WINDOWS' | 'MACOS' | 'LINUX';
  status: 'online' | 'offline';
  isPasswordProtected: boolean;
  isHost?: boolean; // the computer running the PCS server (its disks need no agent setup)
  lastSeenAt?: string; // ISO-8601 timestamp
}

interface DeviceResponse {
  id: string;
  name: string;
  type: Device['type'];
  isActive: boolean;
  isPasswordProtected: boolean;
  isHost?: boolean;
  lastSeenAt?: string;
}

export interface PairingResult {
  deviceId: string;
  deviceName: string;
}

function toDevice(device: DeviceResponse): Device {
  return {
    id: device.id,
    name: device.name,
    type: device.type,
    status: device.isActive ? 'online' : 'offline',
    isPasswordProtected: device.isPasswordProtected,
    isHost: !!device.isHost,
    lastSeenAt: device.lastSeenAt,
  };
}

export class DeviceService {
  // Unlock tokens for password-protected devices and storages, kept in memory only
  private unlockTokens = new Map<string, string>();
  private storageTokens = new Map<string, { deviceId: string; token: string }>();

  async getDevices(): Promise<Device[]> {
    const response = await api.get<DeviceResponse[]>('/v1/devices');
    return response.data.map(toDevice);
  }

  async getDevice(id: string): Promise<Device> {
    const response = await api.get<DeviceResponse>(`/v1/devices/${id}`);
    return toDevice(response.data);
  }

  /** Claim a PC using the pairing code shown by its agent. */
  async confirmPairing(code: string, deviceName?: string, devicePassword?: string): Promise<PairingResult> {
    const response = await api.post<PairingResult>('/v1/devices/register-confirm', {
      registrationCode: code.trim().toUpperCase(),
      deviceName: deviceName?.trim() || undefined,
      devicePassword: devicePassword || undefined,
    });
    return response.data;
  }

  async renameDevice(id: string, name: string): Promise<void> {
    await api.put(`/v1/devices/${id}`, { name });
  }

  async deleteDevice(id: string): Promise<void> {
    await api.delete(`/v1/devices/${id}`);
    this.unlockTokens.delete(id);
  }

  async unlock(id: string, password: string): Promise<void> {
    const response = await api.post<{ unlockToken: string }>(`/v1/devices/${id}/unlock`, { password });
    this.unlockTokens.set(id, response.data.unlockToken);
  }

  /** Was this computer's password entered in this session? */
  isUnlocked(id: string): boolean {
    return this.unlockTokens.has(id);
  }

  /** Headers for requests to one computer: its unlock token and those of its unlocked storages. */
  unlockHeaders(id: string): Record<string, string> {
    const headers: Record<string, string> = {};
    const token = this.unlockTokens.get(id);
    if (token) headers['X-Device-Unlock'] = token;
    const storage = [...this.storageTokens.values()].filter((t) => t.deviceId === id).map((t) => t.token);
    if (storage.length) headers['X-Storage-Unlock'] = storage.join(',');
    return headers;
  }

  /** Every computer unlock token (the storage overview hides details of locked computers). */
  allDeviceUnlockHeaders(): Record<string, string> {
    const tokens = [...this.unlockTokens.values()];
    return tokens.length ? { 'X-Device-Unlock': tokens.join(',') } : {};
  }

  forgetUnlock(id: string): void {
    this.unlockTokens.delete(id);
  }

  rememberStorageUnlock(storageId: string, deviceId: string, token: string): void {
    this.storageTokens.set(storageId, { deviceId, token });
  }

  isStorageUnlocked(storageId: string): boolean {
    return this.storageTokens.has(storageId);
  }

  forgetStorageUnlock(storageId: string): void {
    this.storageTokens.delete(storageId);
  }
}

export const deviceService = new DeviceService();
