/**
 * Supabase PostgreSQL-Backed Persistent Automation Scheduler & Queue.
 *
 * Uses ONLY your existing Supabase database + Node.js process (NO Redis, NO BullMQ, NO Docker).
 * - Schedules survive restarts/redeploys via `automations.next_run_at` & `cron_expression` in Supabase.
 * - Immediate runs enqueue a `PENDING` row in `automation_executions` and execute right away.
 * - Enforces per-automation concurrency locks, retries with backoff, cancellation, and full
 *   persistent result/log/screenshot storage for future use (and passes `previousResult` into scripts!).
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
import { env } from '../../config/env.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { getNextRunAt } from './scheduleUtils.js';
import { runPlaywrightInSandbox } from './sandboxRunner.js';
import { sendAutomationNotification } from './notifier.js';
import { publishAutomationEvent, subscribeCancelSignals } from './eventBus.js';

const activeAbortControllers = new Map();
let activeRunCount = 0;
let processingQueue = false;
let cancelSubscribed = false;

export function isPlaywrightChromiumInstalled() {
  try {
    const execPath = chromium.executablePath();
    return Boolean(execPath && fs.existsSync(execPath));
  } catch {
    return false;
  }
}

export function ensureCancelSubscription() {
  if (cancelSubscribed) return;
  cancelSubscribed = true;
  subscribeCancelSignals((executionId) => {
    const ctrl = activeAbortControllers.get(executionId);
    if (ctrl) {
      console.log(`[Automations] Cancelling active execution ${executionId}`);
      ctrl.abort();
    }
  });
}

/**
 * Reconciles orphaned RUNNING rows and missing `next_run_at` values on server boot.
 */
export async function reconcileAutomationsOnBoot(supabase = getSupabaseAdmin()) {
  if (!supabase) return { skipped: true };
  ensureCancelSubscription();

  // Recover orphaned RUNNING executions after crash/restart
  await supabase
    .from('automation_executions')
    .update({
      status: 'FAILED',
      ended_at: new Date().toISOString(),
      error_message: 'Server restarted while this automation was running.',
    })
    .eq('status', 'RUNNING');

  // Recompute missing next_run_at for active recurring automations
  const { data: activeAutos } = await supabase
    .from('automations')
    .select('id, cron_expression, timezone, schedule_type, next_run_at')
    .eq('is_active', true)
    .neq('schedule_type', 'manual');

  const now = new Date();
  let reconciled = 0;
  for (const auto of activeAutos || []) {
    if (!auto.cron_expression) continue;
    if (!auto.next_run_at || new Date(auto.next_run_at).getTime() < now.getTime() - 60_000) {
      const nextRunAt = getNextRunAt(auto.cron_expression, auto.timezone || 'Asia/Kolkata', now);
      if (nextRunAt) {
        await supabase.from('automations').update({ next_run_at: nextRunAt }).eq('id', auto.id);
        reconciled += 1;
      }
    }
  }

  return { reconciled };
}

/**
 * Scans Supabase for due recurring automations and enqueues `PENDING` execution rows.
 * Advances `next_run_at` immediately using an atomic conditional update so duplicate runs cannot occur.
 */
export async function enqueueDueAutomations(now = new Date(), supabase = getSupabaseAdmin()) {
  if (!supabase) return { enqueued: 0 };

  const nowIso = now.toISOString();
  const { data: dueAutos, error } = await supabase
    .from('automations')
    .select('*')
    .eq('is_active', true)
    .neq('schedule_type', 'manual')
    .not('next_run_at', 'is', null)
    .lte('next_run_at', nowIso);

  if (error || !dueAutos || dueAutos.length === 0) {
    return { enqueued: 0 };
  }

  let enqueued = 0;
  for (const auto of dueAutos) {
    const nextRunAt = getNextRunAt(auto.cron_expression, auto.timezone || 'Asia/Kolkata', now);

    // Optimistic lock: only advance if next_run_at hasn't already been updated by another tick/instance
    const { data: claimed } = await supabase
      .from('automations')
      .update({ next_run_at: nextRunAt })
      .eq('id', auto.id)
      .eq('next_run_at', auto.next_run_at)
      .select('id')
      .maybeSingle();

    if (!claimed) continue;

    // Prevent concurrent run unless allowed
    if (!auto.allow_concurrent) {
      const { data: activeRows } = await supabase
        .from('automation_executions')
        .select('id')
        .eq('automation_id', auto.id)
        .in('status', ['PENDING', 'RUNNING'])
        .limit(1);
      if (Array.isArray(activeRows) && activeRows.length > 0) {
        continue;
      }
    }

    const { data: createdExec } = await supabase
      .from('automation_executions')
      .insert({
        automation_id: auto.id,
        user_id: auto.user_id,
        trigger_type: 'scheduled',
        status: 'PENDING',
        script_version: auto.current_version || 1,
      })
      .select('*')
      .single();

    if (createdExec) {
      enqueued += 1;
      publishAutomationEvent({
        userId: auto.user_id,
        type: 'execution_update',
        automationId: auto.id,
        executionId: createdExec.id,
        status: 'PENDING',
        nextRunAt,
      });
    }
  }

  return { enqueued };
}

/**
 * Executes a single claimed automation execution row with retry support & persistent storage.
 */
async function executeClaimedRow(exec, supabase) {
  const { data: automation } = await supabase
    .from('automations')
    .select('*')
    .eq('id', exec.automation_id)
    .maybeSingle();

  if (!automation) {
    await supabase
      .from('automation_executions')
      .update({
        status: 'CANCELLED',
        ended_at: new Date().toISOString(),
        error_message: 'Automation was deleted before execution.',
      })
      .eq('id', exec.id);
    return;
  }

  // Prevent concurrent run of same automation unless allowed
  if (!automation.allow_concurrent) {
    const { data: otherRunning } = await supabase
      .from('automation_executions')
      .select('id')
      .eq('automation_id', automation.id)
      .eq('status', 'RUNNING')
      .neq('id', exec.id)
      .limit(1);

    if (Array.isArray(otherRunning) && otherRunning.length > 0) {
      await supabase
        .from('automation_executions')
        .update({
          status: 'CANCELLED',
          ended_at: new Date().toISOString(),
          error_message: 'Skipped because another run of this automation is already in progress.',
        })
        .eq('id', exec.id);
      return;
    }
  }

  // Load previous successful result so user scripts can compare against past data
  const { data: prevSuccess } = await supabase
    .from('automation_executions')
    .select('result')
    .eq('automation_id', automation.id)
    .eq('status', 'SUCCESS')
    .not('result', 'is', null)
    .order('ended_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const startedAtIso = new Date().toISOString();
  await supabase
    .from('automations')
    .update({ last_status: 'RUNNING', last_run_at: startedAtIso })
    .eq('id', automation.id);

  publishAutomationEvent({
    userId: automation.user_id,
    type: 'execution_update',
    automationId: automation.id,
    executionId: exec.id,
    status: 'RUNNING',
    startedAt: startedAtIso,
  });

  const abortController = new AbortController();
  activeAbortControllers.set(exec.id, abortController);

  const maxAttempts = Math.max(1, (automation.max_retries ?? 1) + 1);
  let outcome = null;
  let attempt = 0;

  try {
    while (attempt < maxAttempts) {
      attempt += 1;
      outcome = await runPlaywrightInSandbox({
        scriptCode: automation.script_code,
        params: automation.params || {},
        previousResult: prevSuccess?.result ?? automation.last_result ?? null,
        timeoutMs: automation.timeout_ms || env.automationDefaultTimeoutMs,
        screenshotMode: automation.screenshot_mode || 'on_failure',
        signal: abortController.signal,
        onLog: (entry) => {
          publishAutomationEvent({
            userId: automation.user_id,
            type: 'execution_log',
            automationId: automation.id,
            executionId: exec.id,
            entry,
          });
        },
      });

      if (outcome.status === 'SUCCESS' || outcome.status === 'CANCELLED') break;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  } finally {
    activeAbortControllers.delete(exec.id);
  }

  const endedAtIso = new Date().toISOString();
  const nextRunAt =
    automation.is_active && automation.cron_expression && automation.schedule_type !== 'manual'
      ? getNextRunAt(automation.cron_expression, automation.timezone || 'Asia/Kolkata')
      : null;

  const { data: finalExecution } = await supabase
    .from('automation_executions')
    .update({
      status: outcome.status,
      ended_at: endedAtIso,
      duration_ms: outcome.durationMs,
      result: outcome.result,
      console_logs: outcome.consoleLogs,
      error_message: outcome.errorMessage,
      error_stack: outcome.errorStack,
      screenshot_data: outcome.screenshotData,
    })
    .eq('id', exec.id)
    .select('*')
    .single();

  await supabase
    .from('automations')
    .update({
      last_status: outcome.status,
      ...(outcome.status === 'SUCCESS' ? { last_result: outcome.result } : {}),
      last_run_at: startedAtIso,
      next_run_at: nextRunAt,
    })
    .eq('id', automation.id);

  publishAutomationEvent({
    userId: automation.user_id,
    type: 'execution_update',
    automationId: automation.id,
    executionId: exec.id,
    status: outcome.status,
    endedAt: endedAtIso,
    durationMs: outcome.durationMs,
    nextRunAt,
  });

  if (outcome.status === 'SUCCESS' || outcome.status === 'FAILED') {
    try {
      await sendAutomationNotification({
        automation,
        execution: finalExecution || { ...outcome, id: exec.id, ended_at: endedAtIso },
        supabase,
      });
    } catch (notifyErr) {
      console.error('[Automations] Notification error:', notifyErr?.message);
    }
  }
}

/**
 * Drains PENDING execution rows respecting `env.automationConcurrency`.
 */
export async function processPendingAutomationRuns(supabase = getSupabaseAdmin()) {
  if (!supabase || processingQueue) return { processed: 0 };
  ensureCancelSubscription();
  processingQueue = true;

  let processed = 0;
  try {
    while (activeRunCount < env.automationConcurrency) {
      const { data: nextPending } = await supabase
        .from('automation_executions')
        .select('*')
        .eq('status', 'PENDING')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (!nextPending) break;

      // Atomically claim PENDING -> RUNNING
      const { data: claimed } = await supabase
        .from('automation_executions')
        .update({ status: 'RUNNING', started_at: new Date().toISOString() })
        .eq('id', nextPending.id)
        .eq('status', 'PENDING')
        .select('*')
        .maybeSingle();

      if (!claimed) continue;

      activeRunCount += 1;
      processed += 1;
      try {
        await executeClaimedRow(claimed, supabase);
      } finally {
        activeRunCount -= 1;
      }
    }
  } finally {
    processingQueue = false;
  }

  return { processed };
}

/**
 * Full tick called every minute by node-cron scheduler.
 */
export async function runAutomationSchedulerTick(supabase = getSupabaseAdmin()) {
  if (!supabase) return { skipped: true, reason: 'SUPABASE_NOT_CONFIGURED' };
  const enq = await enqueueDueAutomations(new Date(), supabase);
  const proc = await processPendingAutomationRuns(supabase);
  return { ...enq, ...proc };
}

/**
 * Kicks the queue immediately after a user clicks "Run Now".
 */
export function kickAutomationRunner() {
  setImmediate(() => {
    processPendingAutomationRuns().catch((err) => {
      console.error('[Automations] Runner error:', err?.message);
    });
  });
}

export async function getAutomationEngineHealth(supabase = getSupabaseAdmin()) {
  const chromiumInstalled = isPlaywrightChromiumInstalled();
  let scheduledCount = 0;
  let pendingCount = 0;
  let runningCount = 0;

  if (supabase) {
    const [{ count: sched }, { count: pend }, { count: run }] = await Promise.all([
      supabase
        .from('automations')
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true)
        .neq('schedule_type', 'manual'),
      supabase
        .from('automation_executions')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'PENDING'),
      supabase
        .from('automation_executions')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'RUNNING'),
    ]);
    scheduledCount = sched || 0;
    pendingCount = pend || 0;
    runningCount = run || 0;
  }

  return {
    engine: 'supabase-db-scheduler',
    ready: Boolean(supabase && chromiumInstalled),
    connected: Boolean(supabase),
    chromiumInstalled,
    scheduledCount,
    counts: {
      waiting: pendingCount,
      active: runningCount,
    },
    ...(chromiumInstalled
      ? {}
      : {
          error:
            'Playwright Chromium binary is not installed yet on this server. Add `npx playwright install chromium` to your Render Build Command or run `npm --prefix backend run playwright:install`.',
        }),
  };
}
