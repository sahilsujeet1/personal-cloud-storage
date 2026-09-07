import axios, { AxiosInstance } from 'axios';

export interface Drive {
  id: string;
  name: string;
  size: number;
  freeSpace: number;
}

export interface Device {
  id: string;
  name: string;
  status: 'online' | 'offline';
  lastSeenAt: string; // ISO-8601 timestamp
  drives: Drive[];
  userId: string;
}

export interface DeviceRegistrationResponse {
  id: string;
  registrationCode: string;
  expiresAt: string;
}

export class DeviceService {
  private api: AxiosInstance;
  private baseURL = process.env.REACT_APP_API_URL || 'http://localhost:3000';

  constructor() {
    this.api = axios.create({
      baseURL: this.baseURL,
      timeout: 10000,
    });
  }

  /**
   * Determine if device is online based on lastSeenAt timestamp
   * Online if last seen within 5 minutes (300 seconds)
   */
  private isOnline(lastSeenAt: string): boolean {
    const lastSeen = new Date(lastSeenAt).getTime();
    const now = Date.now();
    const fiveMinutesAgo = 5 * 60 * 1000;
    return now - lastSeen < fiveMinutesAgo;
  }

  async getDevices(): Promise<Device[]> {
    try {
      const response = await this.api.get<Device[]>('/api/v1/devices');
      return response.data.map(device => ({
        ...device,
        status: this.isOnline(device.lastSeenAt) ? 'online' : 'offline',
      }));
    } catch (error) {
      console.error('Failed to fetch devices:', error);
      throw error;
    }
  }

  async getDevice(id: string): Promise<Device> {
    try {
      const response = await this.api.get<Device>(`/api/v1/devices/${id}`);
      const device = response.data;
      return {
        ...device,
        status: this.isOnline(device.lastSeenAt) ? 'online' : 'offline',
      };
    } catch (error) {
      console.error(`Failed to fetch device ${id}:`, error);
      throw error;
    }
  }

  async registerDevice(name: string): Promise<DeviceRegistrationResponse> {
    try {
      const response = await this.api.post<DeviceRegistrationResponse>(
        '/api/v1/devices',
        { name }
      );
      return response.data;
    } catch (error) {
      console.error('Failed to register device:', error);
      throw error;
    }
  }

  async deleteDevice(id: string): Promise<void> {
    try {
      await this.api.delete(`/api/v1/devices/${id}`);
    } catch (error) {
      console.error(`Failed to delete device ${id}:`, error);
      throw error;
    }
  }
}

export const deviceService = new DeviceService();
