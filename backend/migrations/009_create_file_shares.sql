-- Migration: File sharing with access control
-- A share is a link (random token) to one or more files/folders on an owner's device.
-- access = 'restricted': only invited emails (and the owner), after signing in
-- access = 'anyone':     anyone with the link

CREATE TABLE file_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  token VARCHAR(64) NOT NULL UNIQUE,
  title VARCHAR(255) NOT NULL,
  access VARCHAR(16) NOT NULL,
  allow_download BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TIMESTAMP,

  CONSTRAINT file_shares_access_valid CHECK (access IN ('restricted', 'anyone'))
);

CREATE INDEX idx_file_shares_owner ON file_shares(owner_id, created_at DESC) WHERE revoked_at IS NULL;

CREATE TABLE file_share_items (
  share_id UUID NOT NULL REFERENCES file_shares(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  root VARCHAR(1024) NOT NULL,
  path VARCHAR(4096) NOT NULL,
  name VARCHAR(255) NOT NULL,
  item_type VARCHAR(8) NOT NULL,

  PRIMARY KEY (share_id, position),
  CONSTRAINT file_share_items_type_valid CHECK (item_type IN ('file', 'dir'))
);

CREATE TABLE file_share_recipients (
  share_id UUID NOT NULL REFERENCES file_shares(id) ON DELETE CASCADE,
  email VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  PRIMARY KEY (share_id, email)
);

CREATE INDEX idx_file_share_recipients_email ON file_share_recipients(email);

COMMENT ON TABLE file_shares IS 'Links to files/folders on a device, with access control';
COMMENT ON COLUMN file_shares.token IS 'Random URL token (/s/<token>); unguessable';
COMMENT ON COLUMN file_shares.access IS 'restricted = invited emails only (sign-in required); anyone = anyone with the link';
COMMENT ON TABLE file_share_recipients IS 'Emails allowed to open a restricted share (lowercase)';
