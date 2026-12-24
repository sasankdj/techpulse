import cron from 'node-cron';
import { env, getCapabilities } from '../../config/env.js';
import {
  runHourlyNewsJob,
  runDailyDigestCheckJob,
  runDueRemindersJob,
  runTaskDeadlineAlertsJob,
} from './jobs.js';
import {
  reconcileAutomationsOnBoot,
  runAutomationSchedulerTick,
} from '../automations/dbScheduler.js';

const activeLocks = new Set();
const scheduledTasks = [];

async function runWithLock(name, fn) {
  if (activeLocks.has(name)) {
    return;
  }
  activeLocks.add(name);
  try {
    const result = await fn();
    if (!result?.skipped) {
      console.log(`[Scheduler:${name}]`, JSON.stringify(result));
    }
  } catch (err) {
    console.error(`[Scheduler:${name}] Failed:`, err?.message || err);
  } finally {
    activeLocks.delete(name);
  }
}

export function startScheduler() {
  const { supabaseConfigured } = getCapabilities();
  if (!env.enableScheduler) {
    console.log('[Scheduler] Disabled via ENABLE_SCHEDULER=false');
    return [];
  }

  if (!supabaseConfigured) {
    console.log('[Scheduler] Waiting for Supabase credentials (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY) — background jobs will remain idle until configured.');
    return [];
  }

  const options = { timezone: env.tz || 'Asia/Kolkata' };
  const ingestInterval = env.ingestIntervalMinutes || 15;

  // Reconcile persisted automation schedules & orphaned runs on boot (Supabase-backed, no Redis needed)
  reconcileAutomationsOnBoot().catch((err) => {
    console.warn('[Scheduler:automations_boot] Skipped:', err?.message);
  });

  // Every minute: check due reminders, custom task alerts, and recurring Playwright automations
  scheduledTasks.push(
    cron.schedule(
      '* * * * *',
      async () => {
        await runWithLock('reminders', runDueRemindersJob);
        await runWithLock('task_alerts', runTaskDeadlineAlertsJob);
        await runWithLock('automations', () => runAutomationSchedulerTick());
      },
      options
    )
  );

  // Every 5 minutes: check daily digest window (per-user timezone & time)
  scheduledTasks.push(
    cron.schedule('*/5 * * * *', () => runWithLock('daily_digest', runDailyDigestCheckJob), options)
  );

  // Fresh RSS ingestion every N minutes (default 15m) so news stays up to date
  scheduledTasks.push(
    cron.schedule(
      `*/${ingestInterval} * * * *`,
      () => runWithLock('fresh_rss_ingest', () => runHourlyNewsJob({ notifyUsers: false })),
      options
    )
  );

  // Top of every hour: send hourly important news alerts
  scheduledTasks.push(
    cron.schedule('0 * * * *', () => runWithLock('hourly_news', () => runHourlyNewsJob({ notifyUsers: true })), options)
  );

  console.log(
    `[Scheduler] Started persistent cron jobs (timezone: ${options.timezone}, RSS refresh every ${ingestInterval}m)`
  );
  return scheduledTasks;
}

export function stopScheduler() {
  for (const task of scheduledTasks) {
    task.stop();
  }
  scheduledTasks.length = 0;
}
