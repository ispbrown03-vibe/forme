-- DRESSVO Private Beta — Migration 006: Privacy-safe beta activity analytics
-- Stores ONLY internal account ID, event name, UTC date, and timestamp.
-- Never stores uploaded photos or Ask the Stylist query text.

CREATE TABLE IF NOT EXISTS analytics_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_name TEXT NOT NULL,
  event_day DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_analytics_user_day
  ON analytics_events (user_id, event_day, event_name);

CREATE INDEX IF NOT EXISTS idx_analytics_event_name
  ON analytics_events (event_name, created_at);
