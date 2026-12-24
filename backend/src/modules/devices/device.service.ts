/**
 * Device Service
 * TDD Implementation: SPECS.md → Module 2 → Device Management
 *
 * Handles:
 * - List / get / rename / delete (soft) the user's devices
 * - Online status (agent connected to the relay)
 * - Device password unlock and access checks for remote file access
 */

import * as bcrypt from 'bcrypt';
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { signToken, verifyToken } from '../auth/tokens';
import { RelayRegistry } from '../relay/relay.registry';
import { HostAgentService } from './host-agent.service';
import {
  GetDeviceResponse,
  UpdateDeviceRequest,
  UpdateDeviceResponse,
  DeleteDeviceResponse,
  UnlockDeviceResponse,
  DeviceNotFoundError,
  DevicePasswordError,
  ForbiddenError,
} from './device.types';

const UNLOCK_EXPIRY_SECONDS = 60 * 60; // 1 hour
const MAX_NAME_LENGTH = 255;

const DEVICE_COLUMNS = `id, user_id, device_name, device_type, is_password_protected,
  device_password_hash, last_seen_at, created_at, is_host`;

interface DeviceRow {
  id: string;
  user_id: string;
  device_name: string;
  device_type: GetDeviceResponse['type'];
  is_password_protected: boolean;
  device_password_hash: string | null;
  last_seen_at: Date | null;
  created_at: Date;
  is_host?: boolean;
}

@Injectable()
export class DeviceService {
  constructor(
    private db: DatabaseService,
    private relay: RelayRegistry,
    private hostAgent: HostAgentService
  ) {}

  /**
   * List all devices for authenticated user
   * SPEC: SPECS.md → Module 2 → Spec 2.3
   *
   * Online devices first, then by lastSeenAt (newest first)
   */
  async getDevices(userId: string): Promise<GetDeviceResponse[]> {
    await this.hostAgent.ensureForUser(userId); // the server's own computer, for its owner
    const devices = await this.db.query<DeviceRow>(
      `SELECT ${DEVICE_COLUMNS}
       FROM devices
       WHERE user_id = $1 AND deleted_at IS NULL
       ORDER BY last_seen_at DESC NULLS LAST`,
      [userId]
    );

    return devices
      .map((device) => this.toResponse(device))
      .sort((a, b) => Number(b.isActive) - Number(a.isActive));
  }

  /**
   * Get single device details
   *
   * @throws DeviceNotFoundError if device doesn't exist
   * @throws ForbiddenError if device not owned by user
   */
  async getDevice(userId: string, deviceId: string): Promise<GetDeviceResponse> {
    return this.toResponse(await this.findOwned(userId, deviceId));
  }

  /**
   * Rename device
   * @throws DeviceNotFoundError | ForbiddenError
   */
  async updateDevice(
    userId: string,
    deviceId: string,
    request: UpdateDeviceRequest
  ): Promise<UpdateDeviceResponse> {
    const device = await this.findOwned(userId, deviceId);
    const name = (request.name || '').trim().slice(0, MAX_NAME_LENGTH) || device.device_name;

    const updated = await this.db.queryOne(
      `UPDATE devices SET device_name = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING id, device_name, device_type, updated_at`,
      [name, deviceId]
    );

    return {
      id: updated.id,
      name: updated.device_name,
      type: updated.device_type,
      isActive: this.relay.isOnline(deviceId),
      updatedAt: updated.updated_at,
    };
  }

  /**
   * Soft-delete device and disconnect its agent.
   * The agent's device token stops working because the relay checks deleted_at.
   *
   * @throws DeviceNotFoundError | ForbiddenError
   */
  async deleteDevice(userId: string, deviceId: string): Promise<DeleteDeviceResponse> {
    await this.findOwned(userId, deviceId);

    await this.db.query(
      'UPDATE devices SET deleted_at = NOW(), updated_at = NOW(), is_active = FALSE WHERE id = $1',
      [deviceId]
    );
    await this.db.query(
      'UPDATE storage_devices SET deleted_at = NOW(), updated_at = NOW() WHERE device_id = $1 AND deleted_at IS NULL',
      [deviceId]
    );
    this.relay.disconnect(deviceId);

    return { success: true, message: 'Device deleted successfully' };
  }

  /**
   * Exchange the device password for a short-lived unlock token.
   *
   * @throws DevicePasswordError if the password is wrong
   * @throws DeviceNotFoundError | ForbiddenError
   */
  async unlock(userId: string, deviceId: string, password: string): Promise<UnlockDeviceResponse> {
    const device = await this.findOwned(userId, deviceId);

    if (device.is_password_protected) {
      const valid =
        !!password &&
        !!device.device_password_hash &&
        (await bcrypt.compare(password, device.device_password_hash));
      if (!valid) {
        throw new DevicePasswordError();
      }
    }

    return {
      unlockToken: signToken(
        { sub: userId, type: 'device-unlock', deviceId },
        UNLOCK_EXPIRY_SECONDS
      ),
      expiresIn: UNLOCK_EXPIRY_SECONDS,
    };
  }

  /**
   * Gate for remote file access: owner only, plus a valid unlock token when
   * the device is password protected.
   *
   * @throws DeviceNotFoundError | ForbiddenError | DevicePasswordError
   */
  async assertCanAccess(userId: string, deviceId: string, unlockToken?: string): Promise<void> {
    const device = await this.findOwned(userId, deviceId);
    if (!device.is_password_protected) return;

    try {
      const claims = verifyToken(unlockToken || '', 'device-unlock');
      if (claims.sub === userId && claims.deviceId === deviceId) return;
    } catch {
      // fall through
    }
    throw new DevicePasswordError('Device is locked. Unlock it with the device password.');
  }

  /**
   * Ownership check only (no unlock). Used when serving signed file links,
   * whose creation already required access.
   *
   * @throws DeviceNotFoundError | ForbiddenError
   */
  async assertOwnsDevice(userId: string, deviceId: string): Promise<void> {
    await this.findOwned(userId, deviceId);
  }

  private async findOwned(userId: string, deviceId: string): Promise<DeviceRow> {
    const device = await this.db.queryOne<DeviceRow>(
      `SELECT ${DEVICE_COLUMNS} FROM devices WHERE id = $1 AND deleted_at IS NULL`,
      [deviceId]
    );

    if (!device) {
      throw new DeviceNotFoundError();
    }
    if (device.user_id !== userId) {
      throw new ForbiddenError('Not authorized to access this device');
    }
    return device;
  }

  private toResponse(device: DeviceRow): GetDeviceResponse {
    return {
      id: device.id,
      name: device.device_name,
      type: device.device_type,
      isActive: this.relay.isOnline(device.id),
      isPasswordProtected: device.is_password_protected,
      isHost: !!device.is_host,
      lastSeenAt: device.last_seen_at ?? undefined,
      createdAt: device.created_at,
    };
  }
}
