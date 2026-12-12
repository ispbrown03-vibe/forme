-- DRESSVO Migration 009:
-- 1. Image provenance & permission gate on products (defaults to 'none')
-- 2. Single-use SHA-256 hashed beta invite codes

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS image_permission TEXT NOT NULL DEFAULT 'none';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'products_image_permission_check'
  ) THEN
    ALTER TABLE products
      ADD CONSTRAINT products_image_permission_check
      CHECK (image_permission IN ('affiliate_feed', 'aggregator', 'owned', 'none'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS products_displayable_idx
  ON products (retailer)
  WHERE image_permission <> 'none';

CREATE TABLE IF NOT EXISTS invites (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  used_at TIMESTAMPTZ,
  used_by_email TEXT,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invites_unused
  ON invites (code_hash)
  WHERE used_at IS NULL;
