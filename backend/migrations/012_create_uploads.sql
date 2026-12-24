-- Migration: Uploads (chunked, resumable) and their history
-- The bytes go to the PC agent; this table tracks each upload for progress,
-- pause/resume across sessions, and the Uploads history screen.

CREATE TABLE uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  root TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '',
  name VARCHAR(255) NOT NULL,
  size BIGINT NOT NULL,
  chunk_size INTEGER NOT NULL,
  received_bytes BIGINT NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  final_name VARCHAR(255),
  error TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP,

  CONSTRAINT uploads_status_valid CHECK (status IN ('active', 'paused', 'completed', 'cancelled')),
  CONSTRAINT uploads_size_valid CHECK (size >= 0)
);

CREATE INDEX idx_uploads_user ON uploads(user_id, created_at DESC);
