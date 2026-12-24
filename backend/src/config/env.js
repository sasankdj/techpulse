import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load backend/.env regardless of working directory, then fallback to cwd .env
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

function normalizeSupabaseUrl(raw) {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (/^\/(rest|auth)\/v1/i.test(parsed.pathname)) {
      return parsed.origin;
    }
    return trimmed;
  } catch {
    return trimmed;
  }
}

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  tz: process.env.TZ || 'Asia/Kolkata',
  frontendUrl: (process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')
    .map((u) => u.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .join(','),

  supabaseUrl: normalizeSupabaseUrl(process.env.SUPABASE_URL),
  supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),

  telegramBotToken: (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
  credentialsEncryptionKey: (process.env.CREDENTIALS_ENCRYPTION_KEY || '').trim(),

  vapidPublicKey: (process.env.VAPID_PUBLIC_KEY || '').trim(),
  vapidPrivateKey: (process.env.VAPID_PRIVATE_KEY || '').trim(),
  vapidSubject: (process.env.VAPID_SUBJECT || 'mailto:admin@techpulse.local').trim(),

  enableScheduler: process.env.ENABLE_SCHEDULER !== 'false',
  ingestIntervalMinutes: Math.max(5, Math.min(60, Number(process.env.INGEST_INTERVAL_MINUTES || 15))),
  cronSecret: (process.env.CRON_SECRET || '').trim(),

  ollamaBaseUrl: (process.env.OLLAMA_BASE_URL || '').trim(),
  ollamaModel: (process.env.OLLAMA_MODEL || 'llama3.2').trim(),

  // Optional Free-Tier Gemini AI (strictly capped & cached — never auto-called during RSS ingestion)
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-flash-lite-latest')
    .trim()
    .toLowerCase()
    .replace(/^models\//, '')
    .replace(/\s+/g, '-'),
  geminiDailyLimit: Math.max(1, Math.min(200, Number(process.env.GEMINI_DAILY_LIMIT || 25))),
  geminiPerUserDailyLimit: Math.max(1, Math.min(100, Number(process.env.GEMINI_PER_USER_DAILY_LIMIT || 10))),
  geminiRpmLimit: Math.max(1, Math.min(15, Number(process.env.GEMINI_RPM_LIMIT || 4))),

  // Browser Automations (Playwright + Supabase persistent scheduler — no Redis/Docker required)
  automationConcurrency: Math.max(1, Math.min(3, Number(process.env.AUTOMATION_CONCURRENCY || 1))),
  automationDefaultTimeoutMs: Math.max(5000, Math.min(300000, Number(process.env.AUTOMATION_DEFAULT_TIMEOUT_MS || 60000))),
  playwrightHeadless: process.env.PLAYWRIGHT_HEADLESS !== 'false',
};

export function getCapabilities() {
  const supabaseConfigured = Boolean(env.supabaseUrl && env.supabaseServiceRoleKey);
  const webPushConfigured = Boolean(env.vapidPublicKey && env.vapidPrivateKey);
  const defaultTelegramConfigured = Boolean(env.telegramBotToken);
  const encryptionConfigured = Boolean(env.credentialsEncryptionKey && env.credentialsEncryptionKey.length >= 32);
  const ollamaConfigured = Boolean(env.ollamaBaseUrl);
  const geminiConfigured = Boolean(env.geminiApiKey);

  return {
    supabaseConfigured,
    webPushConfigured,
    defaultTelegramConfigured,
    encryptionConfigured,
    ollamaConfigured,
    geminiConfigured,
    geminiModel: geminiConfigured ? env.geminiModel : null,
    timezone: env.tz,
  };
}
