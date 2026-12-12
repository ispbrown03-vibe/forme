-- DRESSVO MVP — Migration 002: Onboarding style lean & inspiration links

ALTER TABLE taste_profiles
  ADD COLUMN IF NOT EXISTS style_lean TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS instagram_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS pinterest_url TEXT NOT NULL DEFAULT '';
