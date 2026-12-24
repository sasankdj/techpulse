-- Optional persistent cache for free-tier Gemini AI summaries & briefings
-- Migration: 20261224000002_gemini_cache.sql
-- Keeps API usage ultra-low across restarts. App also falls back to in-memory cache if not yet run.

CREATE TABLE IF NOT EXISTS public.ai_cache (
  cache_key TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('article_summary', 'briefing', 'reminder_parse')),
  model TEXT NOT NULL,
  payload JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_cache_expires_at ON public.ai_cache (expires_at);

ALTER TABLE public.ai_cache ENABLE ROW LEVEL SECURITY;

-- Service-role backend manages cache exclusively; authenticated users read via API routes
DROP POLICY IF EXISTS "No direct client writes to ai_cache" ON public.ai_cache;
CREATE POLICY "No direct client writes to ai_cache"
  ON public.ai_cache FOR SELECT
  TO authenticated
  USING (false);
