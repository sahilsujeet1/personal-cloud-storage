import { api } from './api';

export interface Device {
  id: string;
  name: string;
  type: 'WINDOWS' | 'MACOS' | 'LINUX';
  status: 'online' | 'offline';
  isPasswordProtected: boolean;
  lastSeenAt?: string; // ISO-8601 timestamp
}

interface DeviceResponse {
  id: string;
  name: string;
  type: Device['type'];
  isActive: boolean;
  isPasswordProtected: boolean;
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
    lastSeenAt: device.lastSeenAt,
  };
}

export class DeviceService {
  // Unlock tokens for password-protected devices, kept in memory only
  private unlockTokens = new Map<string, string>();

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

  unlockHeaders(id: string): Record<string, string> {
    const token = this.unlockTokens.get(id);
    return token ? { 'X-Device-Unlock': token } : {};
  }

  forgetUnlock(id: string): void {
    this.unlockTokens.delete(id);
  }
}

export const deviceService = new DeviceService();
