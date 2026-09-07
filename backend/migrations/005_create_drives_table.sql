/**
 * Migration: Create drives table
 * TDD Spec: SPECS.md → Module 4 → Spec 4.3: Drives Table
 *
 * Tracks mounted drives per device.
 * Each device can have multiple drives registered.
 * Drive information includes mount point, capacity, and file system type.
 */

CREATE TABLE drives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  mount_point VARCHAR(500) NOT NULL,
  drive_name VARCHAR(255) NOT NULL,
  total_size_bytes BIGINT NOT NULL,
  used_size_bytes BIGINT NOT NULL,
  file_system_type VARCHAR(50),
  is_accessible BOOLEAN DEFAULT TRUE,
  is_system_drive BOOLEAN DEFAULT FALSE,
  last_scanned_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP,

  -- Constraints
  CONSTRAINT mount_point_not_empty CHECK (length(trim(mount_point)) > 0),
  CONSTRAINT drive_name_not_empty CHECK (length(trim(drive_name)) > 0),
  CONSTRAINT total_size_positive CHECK (total_size_bytes > 0),
  CONSTRAINT used_size_valid CHECK (used_size_bytes >= 0 AND used_size_bytes <= total_size_bytes),
  CONSTRAINT unique_mount_per_device UNIQUE (device_id, mount_point)
);

-- Indexes for common queries
CREATE INDEX idx_drives_device_id ON drives(device_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_drives_mount_point ON drives(mount_point) WHERE deleted_at IS NULL;
CREATE INDEX idx_drives_is_accessible ON drives(is_accessible) WHERE deleted_at IS NULL;
CREATE INDEX idx_drives_is_system_drive ON drives(is_system_drive) WHERE deleted_at IS NULL;
CREATE INDEX idx_drives_created_at ON drives(created_at) WHERE deleted_at IS NULL;
CREATE INDEX idx_drives_deleted_at ON drives(deleted_at);

-- Comments for documentation
COMMENT ON TABLE drives IS 'Mounted drives detected on registered devices';
COMMENT ON COLUMN drives.id IS 'Unique drive identifier (UUID)';
COMMENT ON COLUMN drives.device_id IS 'Associated device ID (FK)';
COMMENT ON COLUMN drives.mount_point IS 'Mount point or drive path (e.g., "C:\", "/Volumes/Macintosh HD", "/home")';
COMMENT ON COLUMN drives.drive_name IS 'User-friendly drive name (e.g., "C:", "Macintosh HD", "sda1")';
COMMENT ON COLUMN drives.total_size_bytes IS 'Total drive capacity in bytes';
COMMENT ON COLUMN drives.used_size_bytes IS 'Used space in bytes';
COMMENT ON COLUMN drives.file_system_type IS 'File system type (NTFS, ext4, APFS, FAT32, etc.)';
COMMENT ON COLUMN drives.is_accessible IS 'TRUE if drive is currently accessible, FALSE if disconnected/unmounted';
COMMENT ON COLUMN drives.is_system_drive IS 'TRUE if this is the OS system drive (C:\ on Windows, / on Linux, etc.)';
COMMENT ON COLUMN drives.last_scanned_at IS 'Timestamp of last drive enumeration scan';
COMMENT ON COLUMN drives.deleted_at IS 'Soft delete timestamp (NULL = active drive)';
