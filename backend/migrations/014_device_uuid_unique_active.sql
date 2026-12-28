-- Migration: a removed computer can be paired again
-- Removing a computer only marks it deleted (deleted_at), but device_uuid was
-- unique across all rows, so pairing the same computer again failed with a
-- duplicate-key error. The id now only has to be unique among active computers.

DO $$
DECLARE
  name text;
BEGIN
  FOR name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'devices'::regclass AND contype = 'u' AND pg_get_constraintdef(oid) = 'UNIQUE (device_uuid)'
  LOOP
    EXECUTE format('ALTER TABLE devices DROP CONSTRAINT %I', name);
  END LOOP;
END $$;

DROP INDEX IF EXISTS idx_devices_device_uuid;
CREATE UNIQUE INDEX IF NOT EXISTS idx_devices_device_uuid_active ON devices(device_uuid) WHERE deleted_at IS NULL;
