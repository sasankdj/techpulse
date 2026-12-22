import { createApp } from './app.js';
import { env, getCapabilities } from './config/env.js';
import { getSupabaseAdmin } from './config/supabase.js';
import { startScheduler, stopScheduler } from './services/scheduler/scheduler.js';
import { runIngestionCycle } from './services/news/rssIngestor.js';

const app = createApp();
const capabilities = getCapabilities();

async function bootstrapInitialNewsIfEmpty() {
  if (!capabilities.supabaseConfigured) return;
  try {
    const supabase = getSupabaseAdmin();
    const { count, error } = await supabase
      .from('articles')
      .select('id', { count: 'exact', head: true });

    if (error) {
      console.error('[TechPulse Bootstrap] Unable to check articles table:', error.message);
      return;
    }

    if ((count || 0) === 0) {
      console.log('[TechPulse Bootstrap] Articles table is empty — starting initial RSS ingestion...');
      const result = await runIngestionCycle();
      console.log(
        `[TechPulse Bootstrap] Initial ingestion complete: ${result.articlesInserted} articles inserted from ${result.sourcesSucceeded}/${result.sourcesProcessed} sources.`
      );
      if (result.sourcesProcessed === 0) {
        console.warn(
          '[TechPulse Bootstrap] WARNING: 0 RSS sources found in `sources` table. Please run supabase/migrations/20261117000003_seed_categories_and_sources.sql in Supabase SQL Editor.'
        );
      }
    }
  } catch (err) {
    console.error('[TechPulse Bootstrap] Initial RSS ingestion failed:', err?.message || err);
  }
}

const server = app.listen(env.port, () => {
  console.log(`\n[TechPulse API] Listening on http://localhost:${env.port}`);
  console.log(`[TechPulse API] Timezone: ${env.tz}`);
  console.log(`[TechPulse API] Capabilities:`, JSON.stringify(capabilities));
  startScheduler();
  bootstrapInitialNewsIfEmpty();
});

function shutdown(signal) {
  console.log(`\n[TechPulse API] Received ${signal}. Shutting down cleanly...`);
  stopScheduler();
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
