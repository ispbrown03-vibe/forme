-- DRESSVO Migration 011:
-- 1. Store multi-select clothing sizes as JSONB array and shoe_size as a separate column
-- 2. Optional min_budget_cents for tiered budget chips (Under $50, $50-$150, $150+)
-- 3. Ensure all catalog products carry affiliate_feed image_permission

ALTER TABLE taste_profiles
  ADD COLUMN IF NOT EXISTS clothing_sizes JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS shoe_size TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS min_budget_cents INTEGER;

-- Backfill clothing_sizes from legacy preferred_size where empty
UPDATE taste_profiles
SET clothing_sizes = jsonb_build_array(UPPER(TRIM(preferred_size)))
WHERE COALESCE(TRIM(preferred_size), '') <> ''
  AND clothing_sizes = '[]'::jsonb;

-- Ensure all catalog items have affiliate_feed image_permission
UPDATE products
SET image_permission = 'affiliate_feed'
WHERE discovery_source = 'catalog';
