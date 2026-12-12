-- DRESSVO Migration 012:
-- 1. Store nuanced pass_reason on swipe_decisions (wrong_color, wrong_category, wrong_fit, dislike_brand, not_for_me)
-- 2. Dedicated liked_items table synced on right-swipe (LIKE) and backfilled from swipe_decisions

ALTER TABLE swipe_decisions
  ADD COLUMN IF NOT EXISTS pass_reason TEXT;

CREATE TABLE IF NOT EXISTS liked_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_liked_items_user_created
  ON liked_items (user_id, created_at DESC);

-- Backfill any existing likes into liked_items
INSERT INTO liked_items (id, user_id, product_id, created_at)
SELECT 'lik_' || id, user_id, product_id, updated_at
FROM swipe_decisions
WHERE decision = 'like'
ON CONFLICT (user_id, product_id) DO NOTHING;
