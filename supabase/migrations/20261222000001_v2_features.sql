-- TechPulse v2 Feature Migration
-- Migration: 20261222000001_v2_features.sql
-- Adds: Tech vs General news scope, Custom Sources, Task Alerts, Custom Feeds, Notes, General News Categories & Seeds

-- ============================================================
-- 1. SOURCES: scope (tech | general) + custom ownership metadata
-- ============================================================
ALTER TABLE public.sources
  ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'tech' CHECK (scope IN ('tech', 'general'));

ALTER TABLE public.sources
  ADD COLUMN IF NOT EXISTS is_custom BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.sources
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_sources_scope ON public.sources (scope);

-- ============================================================
-- 2. ARTICLES: scope (tech | general)
-- ============================================================
ALTER TABLE public.articles
  ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'tech' CHECK (scope IN ('tech', 'general'));

CREATE INDEX IF NOT EXISTS idx_articles_scope_published ON public.articles (scope, published_at DESC);

-- ============================================================
-- 3. CATEGORIES: scope (tech | general)
-- ============================================================
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'tech' CHECK (scope IN ('tech', 'general'));

-- ============================================================
-- 4. PROFILES: default_news_scope & custom_feeds
-- ============================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS default_news_scope TEXT NOT NULL DEFAULT 'all'
  CHECK (default_news_scope IN ('all', 'tech', 'general'));

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS custom_feeds JSONB NOT NULL DEFAULT '[]'::jsonb;

-- ============================================================
-- 5. NOTIFICATION_PREFERENCES: alert scope & refresh cadence
-- ============================================================
ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS news_alert_scope TEXT NOT NULL DEFAULT 'all'
  CHECK (news_alert_scope IN ('all', 'tech', 'general'));

ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS news_refresh_minutes SMALLINT NOT NULL DEFAULT 15
  CHECK (news_refresh_minutes BETWEEN 5 AND 180);

-- ============================================================
-- 6. TASKS: rich task reminder / alerting configuration
-- ============================================================
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS reminder_enabled BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS reminder_lead_minutes INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS reminder_channel TEXT NOT NULL DEFAULT 'both'
  CHECK (reminder_channel IN ('both', 'browser', 'telegram'));

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS reminder_recurrence_rule TEXT;

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS next_reminder_at TIMESTAMPTZ;

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS last_reminded_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_tasks_next_reminder
  ON public.tasks (reminder_enabled, next_reminder_at)
  WHERE reminder_enabled = TRUE AND status <> 'completed';

-- ============================================================
-- 7. NOTES: personal knowledge & reference notes (per user)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  tags TEXT[] NOT NULL DEFAULT '{}',
  color TEXT NOT NULL DEFAULT 'default',
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  linked_article_id UUID REFERENCES public.articles(id) ON DELETE SET NULL,
  linked_article_title TEXT,
  linked_article_url TEXT,
  linked_task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notes_user_pinned_updated
  ON public.notes (user_id, is_archived, is_pinned DESC, updated_at DESC);

ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own notes" ON public.notes;
CREATE POLICY "Users manage own notes"
  ON public.notes FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP TRIGGER IF EXISTS trg_notes_updated_at ON public.notes;
CREATE TRIGGER trg_notes_updated_at BEFORE UPDATE ON public.notes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================
-- 8. SEED GENERAL NEWS CATEGORIES
-- ============================================================
INSERT INTO public.categories (name, slug, group_name, scope) VALUES
  ('India News', 'india-news', 'General News', 'general'),
  ('World News', 'world-news', 'General News', 'general'),
  ('Business & Economy', 'business-economy', 'General News', 'general'),
  ('Politics', 'politics', 'General News', 'general'),
  ('Sports', 'sports', 'General News', 'general'),
  ('Entertainment', 'entertainment', 'General News', 'general'),
  ('Health & Lifestyle', 'health-lifestyle', 'General News', 'general'),
  ('Education & Careers', 'education-careers', 'General News', 'general')
ON CONFLICT (slug) DO UPDATE SET scope = EXCLUDED.scope, group_name = EXCLUDED.group_name;

-- ============================================================
-- 9. SEED MAJOR GENERAL & INDIA NEWS RSS SOURCES
-- ============================================================
INSERT INTO public.sources (name, feed_url, website_url, favicon_url, category, scope, reliability_score, enabled) VALUES
  ('Times of India — Top Stories', 'https://timesofindia.indiatimes.com/rssfeedstopstories.cms', 'https://timesofindia.indiatimes.com', 'https://timesofindia.indiatimes.com/favicon.ico', 'India News', 'general', 84, TRUE),
  ('Times of India — India', 'https://timesofindia.indiatimes.com/rssfeeds/-2128936835.cms', 'https://timesofindia.indiatimes.com/india', 'https://timesofindia.indiatimes.com/favicon.ico', 'India News', 'general', 84, TRUE),
  ('Times of India — World', 'https://timesofindia.indiatimes.com/rssfeeds/296589292.cms', 'https://timesofindia.indiatimes.com/world', 'https://timesofindia.indiatimes.com/favicon.ico', 'World News', 'general', 83, TRUE),
  ('Times of India — Business', 'https://timesofindia.indiatimes.com/rssfeeds/1898055.cms', 'https://timesofindia.indiatimes.com/business', 'https://timesofindia.indiatimes.com/favicon.ico', 'Business & Economy', 'general', 83, TRUE),
  ('Times of India — Tech', 'https://timesofindia.indiatimes.com/rssfeeds/66949542.cms', 'https://timesofindia.indiatimes.com/technology', 'https://timesofindia.indiatimes.com/favicon.ico', 'Mobile Technology', 'tech', 82, TRUE),
  ('The Hindu — National', 'https://www.thehindu.com/news/national/feeder/default.rss', 'https://www.thehindu.com', 'https://www.thehindu.com/favicon.ico', 'India News', 'general', 90, TRUE),
  ('The Indian Express', 'https://indianexpress.com/feed/', 'https://indianexpress.com', 'https://indianexpress.com/favicon.ico', 'India News', 'general', 88, TRUE),
  ('NDTV — Top Stories', 'https://feeds.feedburner.com/ndtvnews-top-stories', 'https://www.ndtv.com', 'https://www.ndtv.com/favicon.ico', 'India News', 'general', 82, TRUE),
  ('The Economic Times', 'https://economictimes.indiatimes.com/rssfeedstopstories.cms', 'https://economictimes.indiatimes.com', 'https://economictimes.indiatimes.com/favicon.ico', 'Business & Economy', 'general', 86, TRUE),
  ('BBC News — World', 'https://feeds.bbci.co.uk/news/world/rss.xml', 'https://www.bbc.com/news/world', 'https://www.bbc.com/favicon.ico', 'World News', 'general', 93, TRUE),
  ('BBC News — Technology', 'https://feeds.bbci.co.uk/news/technology/rss.xml', 'https://www.bbc.com/news/technology', 'https://www.bbc.com/favicon.ico', 'Big Tech', 'tech', 92, TRUE),
  ('Al Jazeera — World', 'https://www.aljazeera.com/xml/rss/all.xml', 'https://www.aljazeera.com', 'https://www.aljazeera.com/favicon.ico', 'World News', 'general', 86, TRUE)
ON CONFLICT (feed_url) DO NOTHING;

-- Backfill existing tech sources & articles scope cleanly
UPDATE public.sources SET scope = 'tech' WHERE scope IS NULL;
UPDATE public.articles a
SET scope = s.scope
FROM public.sources s
WHERE a.source_id = s.id AND a.scope IS DISTINCT FROM s.scope;
