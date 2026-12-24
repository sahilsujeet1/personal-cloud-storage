-- Migration: Storage devices (disks and folders shared by a computer) linked to the account
-- The PC agent decides what is shared; a row exists only once the owner registers a disk,
-- renames a storage, or protects it with a password. Ownership comes from devices.user_id.

CREATE TABLE storage_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  root_id TEXT NOT NULL, -- the agent's share id (opaque)
  volume_key VARCHAR(256), -- disk identity (serial / UUID) for registered disks
  kind VARCHAR(10) NOT NULL DEFAULT 'folder',
  source VARCHAR(10) NOT NULL DEFAULT 'ui',
  name VARCHAR(100), -- name chosen in the app (NULL = the agent's name)
  last_path TEXT, -- last known location on the PC (shown to the owner)
  total_bytes BIGINT,
  last_attached_at TIMESTAMP,
  is_password_protected BOOLEAN NOT NULL DEFAULT FALSE,
  password_hash VARCHAR(255),
  password_version INTEGER NOT NULL DEFAULT 0, -- bumped on every change; old unlock tokens and links stop working
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP,

  CONSTRAINT storage_devices_kind_valid CHECK (kind IN ('volume', 'folder')),
  CONSTRAINT storage_devices_source_valid CHECK (source IN ('ui', 'env'))
);

CREATE UNIQUE INDEX idx_storage_devices_root ON storage_devices(device_id, root_id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX idx_storage_devices_volume ON storage_devices(device_id, volume_key)
  WHERE deleted_at IS NULL AND volume_key IS NOT NULL;
CREATE INDEX idx_storage_devices_protected ON storage_devices(device_id)
  WHERE deleted_at IS NULL AND is_password_protected;
