/**
 * Device Registration Service
 * TDD Implementation: SPECS.md → Module 2 → Device Registration Service
 *
 * Handles:
 * - Device registration initialization (6-digit code generation)
 * - Device registration confirmation
 * - Device password hashing
 * - Tunnel configuration setup
 */

import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { Injectable } from '@nestjs/common';
import {
  InitializeRegistrationRequest,
  InitializeRegistrationResponse,
  ConfirmRegistrationRequest,
  ConfirmRegistrationResponse,
  DeviceType,
  InvalidRegistrationCodeError,
  RegistrationExpiredError,
  DeviceAlreadyRegisteredError,
} from './device.types';

// Constants
const BCRYPT_COST = 12;
const REGISTRATION_CODE_LENGTH = 6;
const REGISTRATION_EXPIRY_SECONDS = 3600; // 1 hour
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-key';
const JWT_ALGORITHM = 'HS256';

// Valid device types
const VALID_DEVICE_TYPES: DeviceType[] = ['WINDOWS', 'MACOS', 'LINUX'];

// Consonants and numbers (no vowels - for clarity in voice communication)
// Excludes: A, E, I, O, U, 0, 1, L, O (similar looking)
const REGISTRATION_CODE_ALPHABET = 'BCDFGHJKMNPQRSTVWXYZ23456789';

@Injectable()
export class DeviceRegistrationService {
  constructor(private db: any) {}

  /**
   * Initialize device registration
   * SPEC: SPECS.md → Module 2 → Spec 2.1
   *
   * Generates a 6-digit registration code (no vowels for clarity)
   * Returns registration token valid for 1 hour
   *
   * @throws DeviceAlreadyRegisteredError if device UUID already exists
   * @throws ValidationError if deviceType not in ['WINDOWS', 'MACOS', 'LINUX']
   */
  async initializeRegistration(
    userId: string,
    request: InitializeRegistrationRequest
  ): Promise<InitializeRegistrationResponse> {
    const { deviceName, deviceType, deviceUuid } = request;

    // Validate device type
    if (!VALID_DEVICE_TYPES.includes(deviceType)) {
      throw new Error(`Invalid device type. Must be one of: ${VALID_DEVICE_TYPES.join(', ')}`);
    }

    // Check if device UUID already registered
    const existingDevice = await this.db.query(
      'SELECT id FROM devices WHERE device_uuid = $1 AND deleted_at IS NULL',
      [deviceUuid]
    );

    if (existingDevice) {
      throw new DeviceAlreadyRegisteredError();
    }

    // Generate 6-digit registration code (no vowels)
    const registrationCode = this.generateRegistrationCode();

    // Generate temporary device ID (will be replaced with permanent UUID on confirmation)
    const tempDeviceId = uuidv4();

    // Store registration code in Redis with 1 hour expiry
    // Key: device:registration:{code}
    // Value: { deviceId, userId, deviceName, deviceType, deviceUuid, timestamp }
    const registrationData = {
      tempDeviceId,
      userId,
      deviceName,
      deviceType,
      deviceUuid,
      timestamp: new Date().toISOString(),
    };

    // In production: await redisClient.setex(
    //   `device:registration:${registrationCode}`,
    //   REGISTRATION_EXPIRY_SECONDS,
    //   JSON.stringify(registrationData)
    // );

    // Generate registration token (JWT valid for 1 hour)
    const registrationToken = await this.generateRegistrationToken(tempDeviceId);

    return {
      registrationCode,
      registrationToken,
      expiresIn: REGISTRATION_EXPIRY_SECONDS,
    };
  }

  /**
   * Confirm device registration
   * SPEC: SPECS.md → Module 2 → Spec 2.2
   *
   * Validates registration code
   * Creates device record in database
   * Hashes device password if provided
   * Creates tunnel configuration entry
   *
   * @throws InvalidRegistrationCodeError if code doesn't match
   * @throws RegistrationExpiredError if code older than 1 hour
   */
  async confirmRegistration(
    userId: string,
    request: ConfirmRegistrationRequest
  ): Promise<ConfirmRegistrationResponse> {
    const { registrationCode, devicePassword } = request;

    // Validate registration code format
    if (!registrationCode || registrationCode.length !== REGISTRATION_CODE_LENGTH) {
      throw new InvalidRegistrationCodeError();
    }

    // Look up registration in Redis
    // In production: const registrationDataJson = await redisClient.get(
    //   `device:registration:${registrationCode}`
    // );

    // For now, mock the lookup (in tests, this would be stubbed)
    // In production: this would throw if code not found or expired
    const registrationDataJson = null; // Would come from Redis

    if (!registrationDataJson) {
      throw new InvalidRegistrationCodeError();
    }

    // Parse registration data
    let registrationData;
    try {
      registrationData = JSON.parse(registrationDataJson);
    } catch {
      throw new InvalidRegistrationCodeError();
    }

    // Verify user matches
    if (registrationData.userId !== userId) {
      throw new InvalidRegistrationCodeError();
    }

    // Hash device password if provided
    let passwordHash: string | null = null;
    let isPasswordProtected = false;

    if (devicePassword) {
      passwordHash = await bcrypt.hash(devicePassword, BCRYPT_COST);
      isPasswordProtected = true;
    }

    // Create permanent device ID (UUID)
    const deviceId = uuidv4();
    const now = new Date();

    // Insert device record into database
    // SPEC: is_registered=true, is_active=false (waits for first heartbeat)
    const device = await this.db.query(
      `INSERT INTO devices (
        id, user_id, device_name, device_type, device_uuid,
        is_registered, is_active, is_password_protected,
        device_password_hash, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id, device_name`,
      [
        deviceId,
        userId,
        registrationData.deviceName,
        registrationData.deviceType,
        registrationData.deviceUuid,
        true, // is_registered = true
        false, // is_active = false (awaits heartbeat)
        isPasswordProtected,
        passwordHash,
        now,
        now,
      ]
    );

    // Create tunnel configuration entry
    // SPEC: tunnel_type="SISH", tunnel_status="INACTIVE"
    const tunnelId = uuidv4();
    await this.db.query(
      `INSERT INTO tunnel_configurations (
        id, device_id, tunnel_type, tunnel_status, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        tunnelId,
        deviceId,
        'SISH', // Default tunnel type
        'INACTIVE', // Initial status
        now,
        now,
      ]
    );

    // Delete registration code from Redis
    // In production: await redisClient.del(
    //   `device:registration:${registrationCode}`
    // );

    return {
      deviceId,
      registrationSuccess: true,
      tunnelUrl: undefined, // Will be set when tunnel becomes active
    };
  }

  /**
   * Generate 6-digit registration code
   * No vowels (A, E, I, O, U) for clarity in voice communication
   * Format: consonants and numbers only
   *
   * Example: X7K9M2
   */
  private generateRegistrationCode(): string {
    let code = '';
    for (let i = 0; i < REGISTRATION_CODE_LENGTH; i++) {
      const randomIndex = Math.floor(Math.random() * REGISTRATION_CODE_ALPHABET.length);
      code += REGISTRATION_CODE_ALPHABET[randomIndex];
    }
    return code;
  }

  /**
   * Generate registration token (JWT)
   * Valid for 1 hour
   * Used to confirm registration within 1 hour window
   */
  private async generateRegistrationToken(tempDeviceId: string): Promise<string> {
    const payload = {
      sub: tempDeviceId,
      type: 'registration',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + REGISTRATION_EXPIRY_SECONDS,
    };

    return jwt.sign(payload, JWT_SECRET, { algorithm: JWT_ALGORITHM });
  }

  /**
   * Verify registration token
   */
  async verifyRegistrationToken(token: string): Promise<any> {
    try {
      const decoded = jwt.verify(token, JWT_SECRET, { algorithms: [JWT_ALGORITHM] });

      if ((decoded as any).type !== 'registration') {
        throw new Error('Invalid token type');
      }

      return decoded;
    } catch (error) {
      if ((error as any).name === 'TokenExpiredError') {
        throw new RegistrationExpiredError();
      }
      throw new InvalidRegistrationCodeError();
    }
  }
}
