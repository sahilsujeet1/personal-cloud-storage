/**
 * Migration: Create devices table
 * TDD Spec: SPECS.md → Module 2 → Device Registration & Management
 *
 * Stores information about registered devices and their registration status.
 * Devices belong to users (user_id FK).
 * Each device can have optional password protection.
 * Device status tracked via heartbeat (last_seen_at).
 * Soft delete support (deleted_at).
 */

-- Create ENUM type for device types
CREATE TYPE device_type AS ENUM ('WINDOWS', 'MACOS', 'LINUX');

-- Create devices table
CREATE TABLE devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_name VARCHAR(255) NOT NULL,
  device_type device_type NOT NULL,
  device_uuid VARCHAR(255) UNIQUE NOT NULL,
  is_registered BOOLEAN DEFAULT FALSE,
  is_active BOOLEAN DEFAULT FALSE,
  is_password_protected BOOLEAN DEFAULT FALSE,
  device_password_hash VARCHAR(255),
  last_seen_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP,

  -- Constraints
  CONSTRAINT device_name_not_empty CHECK (length(trim(device_name)) > 0),
  CONSTRAINT device_uuid_not_empty CHECK (length(trim(device_uuid)) > 0)
);

-- Indexes for common queries
CREATE INDEX idx_devices_user_id ON devices(user_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_devices_device_uuid ON devices(device_uuid) WHERE deleted_at IS NULL;
CREATE INDEX idx_devices_created_at ON devices(created_at) WHERE deleted_at IS NULL;
CREATE INDEX idx_devices_last_seen_at ON devices(last_seen_at) WHERE deleted_at IS NULL;
CREATE INDEX idx_devices_is_active ON devices(is_active) WHERE deleted_at IS NULL;

-- Soft-delete filter index
CREATE INDEX idx_devices_deleted_at ON devices(deleted_at);

-- Comments for documentation
COMMENT ON TABLE devices IS 'Registered user devices (Windows, macOS, Linux)';
COMMENT ON COLUMN devices.id IS 'Unique device identifier (UUID)';
COMMENT ON COLUMN devices.user_id IS 'Owner user ID (FK to users table)';
COMMENT ON COLUMN devices.device_name IS 'User-friendly device name (e.g., "My MacBook", "Desktop")';
COMMENT ON COLUMN devices.device_type IS 'Operating system type: WINDOWS, MACOS, or LINUX';
COMMENT ON COLUMN devices.device_uuid IS 'Unique hardware identifier from device';
COMMENT ON COLUMN devices.is_registered IS 'TRUE = fully registered, FALSE = awaiting confirmation';
COMMENT ON COLUMN devices.is_active IS 'TRUE = heartbeat within 5 minutes, FALSE = offline/no heartbeat';
COMMENT ON COLUMN devices.is_password_protected IS 'TRUE = device requires password to access, FALSE = open access';
COMMENT ON COLUMN devices.device_password_hash IS 'bcrypt hash of device password (optional)';
COMMENT ON COLUMN devices.last_seen_at IS 'Timestamp of last heartbeat from device';
COMMENT ON COLUMN devices.deleted_at IS 'Soft delete timestamp (NULL = active device)';
