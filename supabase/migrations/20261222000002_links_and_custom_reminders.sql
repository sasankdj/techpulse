-- TechPulse Migration: Important Links with Custom Grouping
-- Migration: 20261222000002_links_and_custom_reminders.sql

-- ============================================================
-- 1. SAVED_LINKS (Per-user Important Links with Custom Groups)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.saved_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  description TEXT,
  group_name TEXT NOT NULL DEFAULT 'General',
  favicon_url TEXT,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  click_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_saved_links_user_group
  ON public.saved_links (user_id, group_name, is_pinned DESC, created_at DESC);

ALTER TABLE public.saved_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own saved links" ON public.saved_links;
CREATE POLICY "Users manage own saved links"
  ON public.saved_links FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP TRIGGER IF EXISTS trg_saved_links_updated_at ON public.saved_links;
CREATE TRIGGER trg_saved_links_updated_at BEFORE UPDATE ON public.saved_links
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
