-- DRESSVO MVP — Migration 001: Core schema (Neon Postgres)
-- Three core app tables (products, swipe_decisions, taste_profiles) plus auth/session tables.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  retailer TEXT NOT NULL,
  retailer_item_key TEXT NOT NULL,
  canonical_url TEXT NOT NULL,
  brand TEXT NOT NULL,
  name TEXT NOT NULL,
  image_url TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  category TEXT NOT NULL,
  color TEXT NOT NULL,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  price_checked_at DATE NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  look_label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (retailer, retailer_item_key)
);

CREATE INDEX IF NOT EXISTS idx_products_active_demo ON products (active, is_demo);
CREATE INDEX IF NOT EXISTS idx_products_category_price ON products (category, price_cents);

CREATE TABLE IF NOT EXISTS swipe_decisions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  decision TEXT NOT NULL CHECK (decision IN ('like', 'pass')),
  client_request_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_swipe_decisions_user_created
  ON swipe_decisions (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS taste_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  board_tags JSONB NOT NULL DEFAULT '{}'::jsonb,
  board_summary JSONB NOT NULL DEFAULT '{"style":[],"color":[],"category":[],"silhouette":[]}'::jsonb,
  board_status TEXT NOT NULL DEFAULT 'none' CHECK (board_status IN ('none', 'skipped', 'analyzed')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
