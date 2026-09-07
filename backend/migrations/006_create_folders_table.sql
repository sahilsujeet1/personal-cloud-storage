/**
 * Migration: Create folders table
 * TDD Spec: SPECS.md → Module 4 → Spec 4.4: Folders Table
 *
 * Supports hierarchical folder structure within drives.
 * Each folder can have a parent folder (self-referential FK).
 * Optional password protection per folder.
 */

CREATE TABLE folders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  drive_id UUID NOT NULL REFERENCES drives(id) ON DELETE CASCADE,
  parent_folder_id UUID REFERENCES folders(id) ON DELETE CASCADE,
  folder_name VARCHAR(255) NOT NULL,
  folder_path VARCHAR(1000) NOT NULL,
  is_password_protected BOOLEAN DEFAULT FALSE,
  password_hash VARCHAR(255),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP,

  -- Constraints
  CONSTRAINT folder_name_not_empty CHECK (length(trim(folder_name)) > 0),
  CONSTRAINT folder_path_not_empty CHECK (length(trim(folder_path)) > 0),
  CONSTRAINT unique_path_per_drive UNIQUE (drive_id, folder_path)
);

-- Indexes for common queries
CREATE INDEX idx_folders_drive_id ON folders(drive_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_folders_parent_folder_id ON folders(parent_folder_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_folders_folder_path ON folders(folder_path) WHERE deleted_at IS NULL;
CREATE INDEX idx_folders_created_at ON folders(created_at) WHERE deleted_at IS NULL;
CREATE INDEX idx_folders_deleted_at ON folders(deleted_at);

-- Comments for documentation
COMMENT ON TABLE folders IS 'Hierarchical folder structure within drives';
COMMENT ON COLUMN folders.id IS 'Unique folder identifier (UUID)';
COMMENT ON COLUMN folders.drive_id IS 'Associated drive ID (FK)';
COMMENT ON COLUMN folders.parent_folder_id IS 'Parent folder ID for hierarchy (self-referential FK, NULL = root)';
COMMENT ON COLUMN folders.folder_name IS 'Folder name (e.g., "Documents", "Photos")';
COMMENT ON COLUMN folders.folder_path IS 'Absolute path (e.g., "C:\Users\John\Documents")';
COMMENT ON COLUMN folders.is_password_protected IS 'TRUE if folder requires password to access';
COMMENT ON COLUMN folders.password_hash IS 'bcrypt hash of folder password (optional)';
COMMENT ON COLUMN folders.deleted_at IS 'Soft delete timestamp (NULL = active folder)';
