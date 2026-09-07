-- Migration: Create sessions table
-- Purpose: Track user sessions for security and audit
-- Created: 2026-09-07

-- Drop table if exists
DROP TABLE IF EXISTS sessions CASCADE;

-- Create sessions table
CREATE TABLE sessions (
  id VARCHAR(255) PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id UUID REFERENCES devices(id) ON DELETE SET NULL,
  session_data JSONB NOT NULL,
  ip_address VARCHAR(45) NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP NOT NULL,

  -- Constraints
  CONSTRAINT valid_ip CHECK (ip_address ~ '^(\d{1,3}\.){3}\d{1,3}$|^([0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}$'),
  CONSTRAINT expires_in_future CHECK (expires_at > created_at)
);

-- Create indexes for efficient lookups
CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_device_id ON sessions(device_id);
CREATE INDEX idx_sessions_expires_at ON sessions(expires_at);
CREATE INDEX idx_sessions_created_at ON sessions(created_at DESC);

-- Auto-expire old sessions (PostgreSQL feature)
-- This is optional; you can also clean up in application code
CREATE INDEX idx_sessions_active ON sessions(expires_at)
  WHERE expires_at > CURRENT_TIMESTAMP;

-- Comments
COMMENT ON TABLE sessions IS 'User session tracking for security and audit';
COMMENT ON COLUMN sessions.id IS 'Session ID (usually JWT token hash)';
COMMENT ON COLUMN sessions.user_id IS 'Reference to users table';
COMMENT ON COLUMN sessions.device_id IS 'Optional device reference (for device-specific sessions)';
COMMENT ON COLUMN sessions.session_data IS 'JSON data: { userId, email, loginTime, device, ... }';
COMMENT ON COLUMN sessions.ip_address IS 'IP address where session was created';
COMMENT ON COLUMN sessions.user_agent IS 'HTTP User-Agent header (browser/device info)';
COMMENT ON COLUMN sessions.expires_at IS 'Session expiration time (7 days from created_at)';

-- Grant permissions
-- GRANT SELECT, INSERT, DELETE ON sessions TO app_user;
