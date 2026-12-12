-- DRESSVO Migration 010:
-- Support simple 4-digit single-use invite codes stored in invites.code
-- (retains code_hash for backward compatibility).

ALTER TABLE invites
  ADD COLUMN IF NOT EXISTS code TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_invites_code_unique
  ON invites (code)
  WHERE code IS NOT NULL;
