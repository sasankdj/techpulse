/**
 * Optional standalone Node.js worker for running Playwright automations separately
 * WITHOUT Redis or Docker. Uses Supabase PostgreSQL as the persistent queue & scheduler.
 */
import { env, getCapabilities } from './config/env.js';
import {
  reconcileAutomationsOnBoot,
  runAutomationSchedulerTick,
} from './services/automations/dbScheduler.js';

async function main() {
  const caps = getCapabilities();
  console.log(`[AutomationWorker] Starting Supabase-backed Playwright worker (TZ: ${env.tz})`);
  if (!caps.supabaseConfigured) {
    console.error('[AutomationWorker] Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY.');
    process.exit(1);
  }

  await reconcileAutomationsOnBoot();

  const timer = setInterval(async () => {
    try {
      const res = await runAutomationSchedulerTick();
      if (res?.enqueued > 0 || res?.processed > 0) {
        console.log('[AutomationWorker] Tick:', JSON.stringify(res));
      }
    } catch (err) {
      console.error('[AutomationWorker] Tick error:', err?.message);
    }
  }, 15_000);

  const shutdown = (sig) => {
    console.log(`[AutomationWorker] Received ${sig}. Exiting cleanly...`);
    clearInterval(timer);
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main();
