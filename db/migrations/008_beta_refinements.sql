-- DRESSVO Private Beta Refinements — Migration 008:
-- 1. Optional delivery preference + ZIP on taste_profiles
-- 2. Persistent feedback_dismissed_at so review form shows once per beta account
-- 3. Optional verified delivery_estimate_days on products (NULL unless carrier/retailer ETA is verified)

ALTER TABLE taste_profiles
  ADD COLUMN IF NOT EXISTS prefer_fast_delivery BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS delivery_zip TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS feedback_dismissed_at TIMESTAMPTZ;

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS delivery_estimate_days INTEGER;

-- Fix any "Cap Sleeve" tops previously misclassified as accessories
UPDATE products
SET category = 'tops', updated_at = NOW()
WHERE category = 'accessories'
  AND LOWER(name) LIKE '%cap sleeve%';
