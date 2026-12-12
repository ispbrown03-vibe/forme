-- DRESSVO Private Beta Final Pass — Migration 007:
-- 1. Optional season preference on taste_profiles
-- 2. One-per-account beta_feedback table

ALTER TABLE taste_profiles
  ADD COLUMN IF NOT EXISTS preferred_season TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS beta_feedback (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  would_buy TEXT NOT NULL CHECK (would_buy IN ('yes', 'maybe', 'no')),
  style_detection TEXT NOT NULL CHECK (style_detection IN ('not_well', 'somewhat_well', 'very_well')),
  would_recommend TEXT NOT NULL CHECK (would_recommend IN ('yes', 'maybe', 'no')),
  comments TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_beta_feedback_updated ON beta_feedback (updated_at DESC);
