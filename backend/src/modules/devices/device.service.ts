/**
 * Device Service
 * TDD Implementation: SPECS.md → Module 2 → Device Management & Heartbeat
 *
 * Handles:
 * - List devices for user
 * - Get device details
 * - Update device
 * - Delete device (soft delete)
 * - Record heartbeat
 * - Track device online/offline status
 */

import { Injectable } from '@nestjs/common';
import {
  GetDeviceResponse,
  UpdateDeviceRequest,
  UpdateDeviceResponse,
  DeleteDeviceResponse,
  RecordHeartbeatRequest,
  RecordHeartbeatResponse,
  DeviceNotFoundError,
  ForbiddenError,
} from './device.types';

// Constants
const HEARTBEAT_TIMEOUT_MINUTES = 5; // Device considered offline after 5 minutes no heartbeat

@Injectable()
export class DeviceService {
  constructor(private db: any) {}

  /**
   * List all devices for authenticated user
   * SPEC: SPECS.md → Module 2 → Spec 2.3
   *
   * Returns devices sorted by lastSeenAt (newest first)
   * Includes online/offline status based on heartbeat
   * Only returns user's own devices (no cross-user access)
   */
  async getDevices(userId: string): Promise<GetDeviceResponse[]> {
    // Query devices for user, sorted by last_seen_at DESC
    const devices = await this.db.query(
      `SELECT
        id, device_name as name, device_type as type, last_seen_at, created_at
       FROM devices
       WHERE user_id = $1 AND deleted_at IS NULL
       ORDER BY last_seen_at DESC NULLS LAST`,
      [userId]
    );

    if (!devices || devices.length === 0) {
      return [];
    }

    // Map to response format and calculate isActive status
    return devices.map((device: any) => ({
      id: device.id,
      name: device.name,
      type: device.type,
      isActive: this.isDeviceActive(device.last_seen_at),
      lastSeenAt: device.last_seen_at,
      createdAt: device.created_at,
    }));
  }

  /**
   * Get single device details
   * SPEC: SPECS.md → Module 2 → Spec 5.2 (endpoint)
   *
   * @throws DeviceNotFoundError if device doesn't exist
   * @throws ForbiddenError if device not owned by user
   */
  async getDevice(userId: string, deviceId: string): Promise<GetDeviceResponse> {
    const device = await this.db.query(
      `SELECT id, device_name as name, device_type as type, last_seen_at, created_at, user_id
       FROM devices
       WHERE id = $1 AND deleted_at IS NULL`,
      [deviceId]
    );

    if (!device) {
      throw new DeviceNotFoundError();
    }

    // Verify ownership
    if (device.user_id !== userId) {
      throw new ForbiddenError('Not authorized to access this device');
    }

    return {
      id: device.id,
      name: device.name,
      type: device.type,
      isActive: this.isDeviceActive(device.last_seen_at),
      lastSeenAt: device.last_seen_at,
      createdAt: device.created_at,
    };
  }

  /**
   * Update device (rename)
   * SPEC: SPECS.md → Module 2 → Spec 2.3
   *
   * Allows user to rename their device
   * @throws DeviceNotFoundError if device doesn't exist
   * @throws ForbiddenError if not device owner
   */
  async updateDevice(
    userId: string,
    deviceId: string,
    request: UpdateDeviceRequest
  ): Promise<UpdateDeviceResponse> {
    // Verify device exists and user owns it
    const device = await this.db.query(
      `SELECT id, user_id, device_type as type FROM devices
       WHERE id = $1 AND deleted_at IS NULL`,
      [deviceId]
    );

    if (!device) {
      throw new DeviceNotFoundError();
    }

    if (device.user_id !== userId) {
      throw new ForbiddenError('Not authorized to update this device');
    }

    // Update device name
    const now = new Date();
    const updatedDevice = await this.db.query(
      `UPDATE devices
       SET device_name = $1, updated_at = $2
       WHERE id = $3
       RETURNING id, device_name as name, device_type as type, updated_at`,
      [request.name || device.name, now, deviceId]
    );

    return {
      id: updatedDevice.id,
      name: updatedDevice.name,
      type: updatedDevice.type,
      isActive: false, // isActive not included in update response per spec
      updatedAt: updatedDevice.updated_at,
    };
  }

  /**
   * Delete device (soft delete)
   * SPEC: SPECS.md → Module 2 → Spec 2.3
   *
   * Performs soft delete (keeps audit trail):
   * - UPDATE devices SET deleted_at = NOW()
   * - DELETE from tunnel_configurations
   * - DELETE device folders and files metadata
   *
   * @throws DeviceNotFoundError if device doesn't exist
   * @throws ForbiddenError if not device owner
   */
  async deleteDevice(userId: string, deviceId: string): Promise<DeleteDeviceResponse> {
    // Verify device exists and user owns it
    const device = await this.db.query(
      `SELECT id, user_id FROM devices WHERE id = $1 AND deleted_at IS NULL`,
      [deviceId]
    );

    if (!device) {
      throw new DeviceNotFoundError();
    }

    if (device.user_id !== userId) {
      throw new ForbiddenError('Not authorized to delete this device');
    }

    const now = new Date();

    // Soft delete device
    await this.db.query(
      `UPDATE devices SET deleted_at = $1, updated_at = $2 WHERE id = $3`,
      [now, now, deviceId]
    );

    // Delete tunnel configuration
    await this.db.query(
      `UPDATE tunnel_configurations SET deleted_at = $1, updated_at = $2 WHERE device_id = $3`,
      [now, now, deviceId]
    );

    // TODO: DELETE folders and files metadata for this device
    // await this.db.query(
    //   'DELETE FROM files WHERE drive_id IN (SELECT id FROM drives WHERE device_id = $1)',
    //   [deviceId]
    // );
    // await this.db.query(
    //   'DELETE FROM drives WHERE device_id = $1',
    //   [deviceId]
    // );

    return {
      success: true,
      message: 'Device deleted successfully',
    };
  }

  /**
   * Record device heartbeat
   * SPEC: SPECS.md → Module 2 → Spec 2.4
   *
   * Updates last_seen_at timestamp
   * Marks device ACTIVE if heartbeat recent (<5 minutes)
   *
   * @throws DeviceNotFoundError if device doesn't exist
   */
  async recordHeartbeat(
    deviceId: string,
    request: RecordHeartbeatRequest
  ): Promise<RecordHeartbeatResponse> {
    // Verify device exists
    const device = await this.db.query(
      `SELECT id, deleted_at FROM devices WHERE id = $1`,
      [deviceId]
    );

    if (!device || device.deleted_at) {
      throw new DeviceNotFoundError();
    }

    const now = new Date();
    const isActive = request.status === 'online';

    // Update last_seen_at and is_active
    const updated = await this.db.query(
      `UPDATE devices
       SET last_seen_at = $1, is_active = $2, updated_at = $3
       WHERE id = $4
       RETURNING last_seen_at`,
      [now, isActive, now, deviceId]
    );

    return {
      success: true,
      lastSeenAt: updated.last_seen_at,
    };
  }

  /**
   * Check if device is currently active
   * Device is ACTIVE if heartbeat received within 5 minutes
   * Device is INACTIVE if:
   * - No heartbeat yet (last_seen_at is null)
   * - Heartbeat older than 5 minutes
   *
   * @private
   */
  private isDeviceActive(lastSeenAt: Date | null): boolean {
    if (!lastSeenAt) {
      return false; // No heartbeat yet
    }

    const now = new Date();
    const timeDiffMs = now.getTime() - new Date(lastSeenAt).getTime();
    const timeDiffMinutes = timeDiffMs / (1000 * 60);

    return timeDiffMinutes < HEARTBEAT_TIMEOUT_MINUTES;
  }
}
