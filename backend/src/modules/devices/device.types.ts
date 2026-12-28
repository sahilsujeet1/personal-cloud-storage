/**
 * Device Module Types
 * TypeScript interfaces for device registration and management
 */

export type DeviceType = 'WINDOWS' | 'MACOS' | 'LINUX';
export type TunnelType = 'SISH' | 'NGROK' | 'CUSTOM';
export type TunnelStatus = 'INACTIVE' | 'ACTIVE' | 'RECONNECTING' | 'ERROR';

export interface Device {
  id: string;
  user_id: string;
  device_name: string;
  device_type: DeviceType;
  device_uuid: string;
  is_registered: boolean;
  is_active: boolean;
  is_password_protected: boolean;
  device_password_hash?: string;
  last_seen_at?: Date;
  created_at: Date;
  updated_at: Date;
  deleted_at?: Date | null;
}

export interface TunnelConfiguration {
  id: string;
  device_id: string;
  tunnel_type: TunnelType;
  tunnel_status: TunnelStatus;
  tunnel_url?: string;
  tunnel_key?: string;
  reconnect_count: number;
  last_error?: string;
  last_connected_at?: Date;
  created_at: Date;
  updated_at: Date;
  deleted_at?: Date | null;
}

// Request/Response DTOs

export interface InitializeRegistrationRequest {
  deviceName: string;
  deviceType: DeviceType;
  deviceUuid: string;
}

export interface InitializeRegistrationResponse {
  registrationCode: string;
  registrationToken: string;
  expiresIn: number; // seconds (3600 = 1 hour)
}

export interface ConfirmRegistrationRequest {
  registrationCode: string;
  devicePassword?: string; // optional
  deviceName?: string; // optional rename at confirmation time
}

export interface ConfirmRegistrationResponse {
  deviceId: string;
  deviceName: string;
  registrationSuccess: boolean;
}

export type RegistrationStatusResponse =
  | { status: 'pending' }
  | { status: 'confirmed'; deviceId: string; deviceToken: string };

export interface GetDeviceResponse {
  id: string;
  name: string;
  type: DeviceType;
  isActive: boolean; // agent currently connected to the relay
  isPasswordProtected: boolean;
  isHost: boolean; // the computer running the PCS server (no agent setup needed)
  lastSeenAt?: Date;
  createdAt: Date;
}

export interface UnlockDeviceResponse {
  unlockToken: string;
  expiresIn: number;
}

export interface UpdateDeviceRequest {
  name?: string;
}

export interface UpdateDeviceResponse {
  id: string;
  name: string;
  type: DeviceType;
  isActive: boolean;
  updatedAt: Date;
}

export interface DeleteDeviceResponse {
  success: boolean;
  message: string;
}

// Custom error types

export class DeviceError extends Error {
  constructor(message: string, public code: string) {
    super(message);
    this.name = 'DeviceError';
  }
}

export class InvalidRegistrationCodeError extends DeviceError {
  constructor() {
    super('Invalid registration code', 'INVALID_REGISTRATION_CODE');
  }
}

export class RegistrationExpiredError extends DeviceError {
  constructor() {
    super('Registration code has expired. Please re-register.', 'REGISTRATION_EXPIRED');
  }
}

export class DeviceAlreadyRegisteredError extends DeviceError {
  constructor() {
    super('Device already registered', 'DEVICE_ALREADY_REGISTERED');
  }
}

export class DeviceNotFoundError extends DeviceError {
  constructor() {
    super('Device not found', 'DEVICE_NOT_FOUND');
  }
}

export class ForbiddenError extends DeviceError {
  constructor(message = 'Not authorized to perform this action') {
    super(message, 'FORBIDDEN');
  }
}

export class DevicePasswordError extends DeviceError {
  constructor(message = 'Invalid device password') {
    super(message, 'INVALID_PASSWORD');
  }
}

export class DeviceValidationError extends DeviceError {
  constructor(message: string) {
    super(message, 'VALIDATION_ERROR');
  }
}
