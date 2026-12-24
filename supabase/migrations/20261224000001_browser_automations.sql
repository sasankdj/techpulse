-- TechPulse Migration: Recurring Playwright Browser Automation System
-- Migration: 20261224000001_browser_automations.sql

-- ============================================================
-- 1. AUTOMATIONS (Per-user Playwright JS automations)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.automations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  script_code TEXT NOT NULL,
  current_version INTEGER NOT NULL DEFAULT 1,
  params JSONB NOT NULL DEFAULT '{}'::jsonb,
  schedule_type TEXT NOT NULL DEFAULT 'daily'
    CHECK (schedule_type IN ('manual', 'every_minutes', 'every_hours', 'daily', 'weekly', 'monthly', 'cron')),
  schedule_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  cron_expression TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notify_on_success BOOLEAN NOT NULL DEFAULT TRUE,
  notify_on_failure BOOLEAN NOT NULL DEFAULT TRUE,
  timeout_ms INTEGER NOT NULL DEFAULT 60000 CHECK (timeout_ms BETWEEN 5000 AND 300000),
  max_retries SMALLINT NOT NULL DEFAULT 1 CHECK (max_retries BETWEEN 0 AND 3),
  screenshot_mode TEXT NOT NULL DEFAULT 'on_failure'
    CHECK (screenshot_mode IN ('on_failure', 'always', 'never')),
  allow_concurrent BOOLEAN NOT NULL DEFAULT FALSE,
  last_run_at TIMESTAMPTZ,
  next_run_at TIMESTAMPTZ,
  last_status TEXT CHECK (last_status IS NULL OR last_status IN ('PENDING', 'RUNNING', 'SUCCESS', 'FAILED', 'CANCELLED')),
  last_result JSONB,
  bullmq_job_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automations_user_active ON public.automations (user_id, is_active);
CREATE INDEX IF NOT EXISTS idx_automations_next_run ON public.automations (is_active, next_run_at) WHERE is_active = TRUE;

-- ============================================================
-- 2. AUTOMATION_VERSIONS (Immutable script version history)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.automation_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  automation_id UUID NOT NULL REFERENCES public.automations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  script_code TEXT NOT NULL,
  change_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (automation_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_automation_versions_auto ON public.automation_versions (automation_id, version_number DESC);

-- ============================================================
-- 3. AUTOMATION_EXECUTIONS (Run history, logs, errors & screenshots)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.automation_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  automation_id UUID NOT NULL REFERENCES public.automations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  trigger_type TEXT NOT NULL DEFAULT 'manual' CHECK (trigger_type IN ('manual', 'scheduled', 'retry')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'RUNNING', 'SUCCESS', 'FAILED', 'CANCELLED')),
  script_version INTEGER NOT NULL DEFAULT 1,
  bullmq_job_id TEXT,
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  duration_ms INTEGER,
  result JSONB,
  console_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
  error_message TEXT,
  error_stack TEXT,
  screenshot_data TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automation_execs_user_created ON public.automation_executions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_automation_execs_auto_created ON public.automation_executions (automation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_automation_execs_status ON public.automation_executions (status) WHERE status IN ('PENDING', 'RUNNING');

-- ============================================================
-- 4. EXTEND NOTIFICATION_LOGS FOR AUTOMATION ALERTS
-- ============================================================
ALTER TABLE public.notification_logs
  DROP CONSTRAINT IF EXISTS notification_logs_notification_type_check;

ALTER TABLE public.notification_logs
  ADD CONSTRAINT notification_logs_notification_type_check CHECK (
    notification_type IN (
      'daily_digest',
      'hourly_news',
      'reminder',
      'task_deadline',
      'test',
      'automation_success',
      'automation_failure'
    )
  );

-- ============================================================
-- 5. RLS POLICIES & UPDATED_AT TRIGGERS
-- ============================================================
ALTER TABLE public.automations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_executions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own automations" ON public.automations;
CREATE POLICY "Users manage own automations"
  ON public.automations FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own automation versions" ON public.automation_versions;
CREATE POLICY "Users manage own automation versions"
  ON public.automation_versions FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users view own automation executions" ON public.automation_executions;
CREATE POLICY "Users view own automation executions"
  ON public.automation_executions FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP TRIGGER IF EXISTS trg_automations_updated_at ON public.automations;
CREATE TRIGGER trg_automations_updated_at BEFORE UPDATE ON public.automations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_automation_executions_updated_at ON public.automation_executions;
CREATE TRIGGER trg_automation_executions_updated_at BEFORE UPDATE ON public.automation_executions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
