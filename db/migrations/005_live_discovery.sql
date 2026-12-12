-- DRESSVO MVP — Migration 005: Size, budget, and live product discovery verification columns

ALTER TABLE taste_profiles
  ADD COLUMN IF NOT EXISTS preferred_size TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS max_budget_cents INTEGER;

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS available_sizes TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS size_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS discovery_source TEXT NOT NULL DEFAULT 'catalog';

CREATE INDEX IF NOT EXISTS idx_products_discovery_source
  ON products (discovery_source, size_verified_at);
