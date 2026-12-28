/**
 * Device Registration Service
 * TDD Implementation: SPECS.md → Module 2 → Device Registration Service
 *
 * Pairing flow (device-code style, works behind NAT):
 * 1. Agent (unauthenticated) calls initializeRegistration → shows code to user
 * 2. Owner (authenticated) calls confirmRegistration with the code
 * 3. Agent polls getRegistrationStatus with its registration token and
 *    receives a long-lived device token once, used to connect to the relay
 */

import * as bcrypt from 'bcrypt';
import { randomInt, randomUUID } from 'crypto';
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { signToken, verifyToken } from '../auth/tokens';
import { PairingStore } from './pairing.store';
import {
  InitializeRegistrationRequest,
  InitializeRegistrationResponse,
  ConfirmRegistrationRequest,
  ConfirmRegistrationResponse,
  RegistrationStatusResponse,
  DeviceType,
  InvalidRegistrationCodeError,
  RegistrationExpiredError,
  DeviceAlreadyRegisteredError,
  DeviceValidationError,
} from './device.types';

// Constants
const BCRYPT_COST = 12;
const REGISTRATION_CODE_LENGTH = 6;
const REGISTRATION_EXPIRY_SECONDS = 300; // 5 minutes; the agent then shows a new code
const DEVICE_TOKEN_EXPIRY_SECONDS = 365 * 24 * 60 * 60; // 1 year; revoked by deleting the device
const MAX_NAME_LENGTH = 255;

// Valid device types
const VALID_DEVICE_TYPES: DeviceType[] = ['WINDOWS', 'MACOS', 'LINUX'];

// Consonants and numbers (no vowels - for clarity in voice communication)
// Excludes: A, E, I, O, U, 0, 1, L, O (similar looking)
const REGISTRATION_CODE_ALPHABET = 'BCDFGHJKMNPQRSTVWXYZ23456789';

@Injectable()
export class DeviceRegistrationService {
  constructor(
    private db: DatabaseService,
    private pairings: PairingStore
  ) {}

  /**
   * Initialize device registration (called by the agent, no user auth)
   * SPEC: SPECS.md → Module 2 → Spec 2.1
   *
   * @throws DeviceAlreadyRegisteredError if device UUID already exists
   * @throws DeviceValidationError if deviceType not in ['WINDOWS', 'MACOS', 'LINUX']
   */
  async initializeRegistration(
    request: InitializeRegistrationRequest
  ): Promise<InitializeRegistrationResponse> {
    const { deviceType, deviceUuid } = request;
    const deviceName = (request.deviceName || '').trim().slice(0, MAX_NAME_LENGTH);

    if (!VALID_DEVICE_TYPES.includes(deviceType)) {
      throw new DeviceValidationError(`Invalid device type. Must be one of: ${VALID_DEVICE_TYPES.join(', ')}`);
    }
    if (!deviceUuid || !deviceName) {
      throw new DeviceValidationError('deviceName and deviceUuid are required');
    }

    const existingDevice = await this.db.queryOne(
      'SELECT id FROM devices WHERE device_uuid = $1 AND deleted_at IS NULL',
      [deviceUuid]
    );

    if (existingDevice) {
      throw new DeviceAlreadyRegisteredError();
    }

    const pairingId = randomUUID();
    const registrationCode = this.generateUniqueCode();

    this.pairings.add({
      pairingId,
      code: registrationCode,
      deviceName,
      deviceType,
      deviceUuid,
      expiresAt: Date.now() + REGISTRATION_EXPIRY_SECONDS * 1000,
    });

    return {
      registrationCode,
      registrationToken: signToken(
        { sub: pairingId, type: 'registration' },
        REGISTRATION_EXPIRY_SECONDS
      ),
      expiresIn: REGISTRATION_EXPIRY_SECONDS,
    };
  }

  /**
   * Confirm device registration (called by the owner, user auth required)
   * SPEC: SPECS.md → Module 2 → Spec 2.2
   *
   * @throws InvalidRegistrationCodeError if code unknown, expired or already used
   */
  async confirmRegistration(
    userId: string,
    request: ConfirmRegistrationRequest
  ): Promise<ConfirmRegistrationResponse> {
    const code = (request.registrationCode || '').trim().toUpperCase();
    if (code.length !== REGISTRATION_CODE_LENGTH) {
      throw new InvalidRegistrationCodeError();
    }

    const pairing = this.pairings.getByCode(code);
    if (!pairing || pairing.confirmedDeviceId) {
      throw new InvalidRegistrationCodeError();
    }

    let passwordHash: string | null = null;
    if (request.devicePassword) {
      passwordHash = await bcrypt.hash(request.devicePassword, BCRYPT_COST);
    }

    const deviceName =
      (request.deviceName || '').trim().slice(0, MAX_NAME_LENGTH) || pairing.deviceName;

    // SPEC: is_registered=true, is_active=false (becomes true when the agent connects)
    const device = await this.db.queryOne(
      `INSERT INTO devices (
        user_id, device_name, device_type, device_uuid,
        is_registered, is_active, is_password_protected, device_password_hash
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id, device_name`,
      [
        userId,
        deviceName,
        pairing.deviceType,
        pairing.deviceUuid,
        true,
        false,
        passwordHash !== null,
        passwordHash,
      ]
    );

    pairing.confirmedDeviceId = device.id;

    return {
      deviceId: device.id,
      deviceName: device.device_name,
      registrationSuccess: true,
    };
  }

  /**
   * Agent polls this until the owner confirms.
   * The device token is returned exactly once; the pairing is then discarded.
   *
   * @throws InvalidRegistrationCodeError if the token is invalid
   * @throws RegistrationExpiredError if the pairing expired or was already collected
   */
  async getRegistrationStatus(registrationToken: string): Promise<RegistrationStatusResponse> {
    let pairingId: string;
    try {
      pairingId = verifyToken(registrationToken, 'registration').sub;
    } catch (error) {
      if ((error as Error).name === 'TokenExpiredError') {
        throw new RegistrationExpiredError();
      }
      throw new InvalidRegistrationCodeError();
    }

    const pairing = this.pairings.getById(pairingId);
    if (!pairing) {
      throw new RegistrationExpiredError();
    }

    if (!pairing.confirmedDeviceId) {
      return { status: 'pending' };
    }

    this.pairings.remove(pairing);
    return {
      status: 'confirmed',
      deviceId: pairing.confirmedDeviceId,
      deviceToken: signToken(
        { sub: pairing.confirmedDeviceId, type: 'device' },
        DEVICE_TOKEN_EXPIRY_SECONDS
      ),
    };
  }

  /**
   * Generate a 6-character code (no vowels) that is not currently in use.
   * Uses crypto.randomInt: codes gate device ownership, so they must be unguessable.
   */
  private generateUniqueCode(): string {
    let code: string;
    do {
      code = '';
      for (let i = 0; i < REGISTRATION_CODE_LENGTH; i++) {
        code += REGISTRATION_CODE_ALPHABET[randomInt(REGISTRATION_CODE_ALPHABET.length)];
      }
    } while (this.pairings.hasCode(code));
    return code;
  }
}
