-- Migration: Create users table
-- Purpose: Store user accounts with secure password hashing
-- Created: 2026-09-07

-- Drop table if exists (for development; never use in production)
DROP TABLE IF EXISTS users CASCADE;

-- Create users table
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) NOT NULL UNIQUE,
  username VARCHAR(100) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP DEFAULT NULL,

  -- Constraints
  CONSTRAINT email_not_empty CHECK (email != ''),
  CONSTRAINT username_not_empty CHECK (username != ''),
  CONSTRAINT password_hash_not_empty CHECK (password_hash != '')
);

-- Create indexes for fast lookups
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_username ON users(username);
CREATE INDEX idx_users_created_at ON users(created_at DESC);
CREATE INDEX idx_users_deleted_at ON users(deleted_at) WHERE deleted_at IS NOT NULL;

-- Comments for documentation
COMMENT ON TABLE users IS 'User accounts with bcrypt-hashed passwords';
COMMENT ON COLUMN users.id IS 'Unique user ID (UUID)';
COMMENT ON COLUMN users.email IS 'User email address (unique, normalized)';
COMMENT ON COLUMN users.username IS 'User display name (unique, case-sensitive)';
COMMENT ON COLUMN users.password_hash IS 'bcrypt hashed password (cost 12, never plaintext)';
COMMENT ON COLUMN users.deleted_at IS 'Soft delete timestamp (NULL = active)';

-- Grant permissions (adjust as needed)
-- GRANT SELECT, INSERT, UPDATE ON users TO app_user;
