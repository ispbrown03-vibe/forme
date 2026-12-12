-- DRESSVO MVP — Migration 003: Favored brands on taste_profiles

ALTER TABLE taste_profiles
  ADD COLUMN IF NOT EXISTS favored_brands JSONB NOT NULL DEFAULT '[]'::jsonb;
