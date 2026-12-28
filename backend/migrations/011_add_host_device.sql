-- Migration: The computer running the PCS server can share its own disks
-- The server runs a built-in agent for its own machine, linked to one account
-- (HOST_STORAGE_OWNER, or the first account outside production). Its device row is
-- created automatically and marked here; deleting it turns the feature off for that account.

ALTER TABLE devices ADD COLUMN is_host BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX idx_devices_host ON devices(user_id) WHERE is_host;
