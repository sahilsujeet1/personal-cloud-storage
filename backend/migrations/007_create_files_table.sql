/**
 * Migration: Create files table
 * TDD Spec: SPECS.md → Module 4 → Spec 4.5: Files Table
 *
 * Tracks file metadata without storing actual file content.
 * Files are stored on local drives; this table tracks references.
 * Each file can have optional password protection.
 * Supports file versioning and modification tracking.
 */

CREATE TABLE files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  folder_id UUID NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  file_name VARCHAR(255) NOT NULL,
  file_path VARCHAR(1000) NOT NULL,
  size_bytes BIGINT NOT NULL,
  mime_type VARCHAR(100),
  is_password_protected BOOLEAN DEFAULT FALSE,
  password_hash VARCHAR(255),
  file_hash VARCHAR(64),
  last_modified_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP,

  -- Constraints
  CONSTRAINT file_name_not_empty CHECK (length(trim(file_name)) > 0),
  CONSTRAINT file_path_not_empty CHECK (length(trim(file_path)) > 0),
  CONSTRAINT size_non_negative CHECK (size_bytes >= 0),
  CONSTRAINT unique_path_per_folder UNIQUE (folder_id, file_path)
);

-- Indexes for common queries
CREATE INDEX idx_files_folder_id ON files(folder_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_files_file_path ON files(file_path) WHERE deleted_at IS NULL;
CREATE INDEX idx_files_mime_type ON files(mime_type) WHERE deleted_at IS NULL;
CREATE INDEX idx_files_created_at ON files(created_at) WHERE deleted_at IS NULL;
CREATE INDEX idx_files_last_modified_at ON files(last_modified_at) WHERE deleted_at IS NULL;
CREATE INDEX idx_files_deleted_at ON files(deleted_at);

-- Full-text search index (for searching by filename)
CREATE INDEX idx_files_file_name_tsvector ON files
  USING gin(to_tsvector('english', file_name))
  WHERE deleted_at IS NULL;

-- Comments for documentation
COMMENT ON TABLE files IS 'File metadata (content stored on local drives)';
COMMENT ON COLUMN files.id IS 'Unique file identifier (UUID)';
COMMENT ON COLUMN files.folder_id IS 'Parent folder ID (FK)';
COMMENT ON COLUMN files.file_name IS 'Filename with extension (e.g., "document.pdf")';
COMMENT ON COLUMN files.file_path IS 'Absolute path (e.g., "C:\Users\John\Documents\file.pdf")';
COMMENT ON COLUMN files.size_bytes IS 'File size in bytes';
COMMENT ON COLUMN files.mime_type IS 'MIME type (e.g., "application/pdf", "image/jpeg")';
COMMENT ON COLUMN files.is_password_protected IS 'TRUE if file requires password to download';
COMMENT ON COLUMN files.password_hash IS 'bcrypt hash of file password (optional)';
COMMENT ON COLUMN files.file_hash IS 'SHA-256 hash of file content (for deduplication)';
COMMENT ON COLUMN files.last_modified_at IS 'Last modification timestamp on local drive';
COMMENT ON COLUMN files.deleted_at IS 'Soft delete timestamp (NULL = active file)';
