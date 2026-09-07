/**
 * Migration: Create tunnel_configurations table
 * TDD Spec: SPECS.md → Module 2 → Device Registration Spec 2.2
 *
 * Stores tunnel setup for each device using Sish for reverse tunneling.
 * Each device has one active tunnel configuration.
 * Tunnel status tracks connection state: INACTIVE, ACTIVE, RECONNECTING, ERROR.
 */

-- Create ENUM type for tunnel types
CREATE TYPE tunnel_type AS ENUM ('SISH', 'NGROK', 'CUSTOM');

-- Create ENUM type for tunnel status
CREATE TYPE tunnel_status AS ENUM ('INACTIVE', 'ACTIVE', 'RECONNECTING', 'ERROR');

-- Create tunnel_configurations table
CREATE TABLE tunnel_configurations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id UUID NOT NULL UNIQUE REFERENCES devices(id) ON DELETE CASCADE,
  tunnel_type tunnel_type DEFAULT 'SISH',
  tunnel_status tunnel_status DEFAULT 'INACTIVE',
  tunnel_url VARCHAR(255),
  tunnel_key VARCHAR(255),
  reconnect_count INTEGER DEFAULT 0,
  last_error VARCHAR(500),
  last_connected_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP,

  -- Constraints
  CONSTRAINT tunnel_url_not_empty CHECK (tunnel_url IS NULL OR length(trim(tunnel_url)) > 0)
);

-- Indexes for common queries
CREATE INDEX idx_tunnel_configs_device_id ON tunnel_configurations(device_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_tunnel_configs_status ON tunnel_configurations(tunnel_status) WHERE deleted_at IS NULL;
CREATE INDEX idx_tunnel_configs_created_at ON tunnel_configurations(created_at) WHERE deleted_at IS NULL;

-- Comments for documentation
COMMENT ON TABLE tunnel_configurations IS 'Tunnel setup for each device (Sish/Ngrok/Custom)';
COMMENT ON COLUMN tunnel_configurations.id IS 'Unique tunnel config ID';
COMMENT ON COLUMN tunnel_configurations.device_id IS 'Associated device ID (FK, unique = one tunnel per device)';
COMMENT ON COLUMN tunnel_configurations.tunnel_type IS 'Tunnel provider: SISH (default), NGROK, or CUSTOM';
COMMENT ON COLUMN tunnel_configurations.tunnel_status IS 'Connection status: INACTIVE, ACTIVE, RECONNECTING, ERROR';
COMMENT ON COLUMN tunnel_configurations.tunnel_url IS 'Public URL for accessing device (e.g., https://device.sish.host:22)';
COMMENT ON COLUMN tunnel_configurations.tunnel_key IS 'Authentication key or token for tunnel service';
COMMENT ON COLUMN tunnel_configurations.reconnect_count IS 'Number of reconnection attempts';
COMMENT ON COLUMN tunnel_configurations.last_error IS 'Error message from last connection failure';
COMMENT ON COLUMN tunnel_configurations.last_connected_at IS 'Timestamp of last successful tunnel connection';
COMMENT ON COLUMN tunnel_configurations.deleted_at IS 'Soft delete timestamp (NULL = active tunnel)';
