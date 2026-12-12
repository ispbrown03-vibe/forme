-- DRESSVO MVP — Migration 004: Verified US shipping flag on products

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS ships_to_us BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS shipping_verified_at DATE;

CREATE INDEX IF NOT EXISTS idx_products_active_us ON products (active, ships_to_us, is_demo);
