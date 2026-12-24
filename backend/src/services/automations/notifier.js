import { getSupabaseAdmin } from '../../config/supabase.js';
import { dispatchNotification } from '../notifications/notificationDispatcher.js';
import { escapeHtml } from '../notifications/telegramService.js';
import { env } from '../../config/env.js';

/**
 * Sends a deduplicated SUCCESS or FAILED notification using TechPulse's existing
 * Browser Push + Telegram notification dispatcher.
 */
export async function sendAutomationNotification({
  automation,
  execution,
  supabase = getSupabaseAdmin(),
  dispatcher = dispatchNotification,
}) {
  if (!supabase || !automation || !execution) return { skipped: true };

  const isSuccess = execution.status === 'SUCCESS';
  const isFailure = execution.status === 'FAILED';
  if (!isSuccess && !isFailure) return { skipped: true, reason: 'NON_TERMINAL_STATUS' };

  if (isSuccess && !automation.notify_on_success) return { skipped: true, reason: 'DISABLED_SUCCESS' };
  if (isFailure && !automation.notify_on_failure) return { skipped: true, reason: 'DISABLED_FAILURE' };

  const { data: prefs } = await supabase
    .from('notification_preferences')
    .select('browser_enabled, telegram_enabled, timezone')
    .eq('user_id', automation.user_id)
    .maybeSingle();

  const channels = [];
  if (prefs?.browser_enabled) channels.push('browser');
  if (prefs?.telegram_enabled) channels.push('telegram');
  if (channels.length === 0) return { skipped: true, reason: 'NO_CHANNELS_ENABLED' };

  const tz = automation.timezone || prefs?.timezone || 'Asia/Kolkata';
  const executedAtLabel = new Date(execution.ended_at || Date.now()).toLocaleString('en-IN', {
    timeZone: tz,
  });
  const durationSec = execution.duration_ms ? `${(execution.duration_ms / 1000).toFixed(1)}s` : 'n/a';
  const logsPath = `/automations?execution=${encodeURIComponent(execution.id)}`;
  const logsFullUrl = `${env.frontendUrl.split(',')[0].trim()}${logsPath}`;

  const summary = isSuccess
    ? typeof execution.result?.message === 'string'
      ? execution.result.message
      : `Completed cleanly in ${durationSec}.`
    : (execution.error_message || 'Execution failed.').slice(0, 180);

  const notificationType = isSuccess ? 'automation_success' : 'automation_failure';
  const dedupeKey = `automation:${execution.id}:${execution.status}`;

  const telegramHtml = [
    `<b>${isSuccess ? '✅' : '❌'} Automation ${execution.status}: ${escapeHtml(automation.name)}</b>`,
    `<i>Time:</i> ${escapeHtml(executedAtLabel)} (${escapeHtml(tz)}) · <i>Duration:</i> ${escapeHtml(durationSec)}`,
    `<i>${isSuccess ? 'Result' : 'Error'}:</i> ${escapeHtml(summary)}`,
    `<a href="${escapeHtml(logsFullUrl)}">View complete execution logs</a>`,
  ].join('\n');

  const browserPayload = {
    title: `${isSuccess ? '✅' : '❌'} ${automation.name} — ${execution.status}`,
    body: `${summary} (${durationSec})`,
    url: logsPath,
    type: notificationType,
    referenceId: execution.id,
    tag: `techpulse-automation-${automation.id}`,
  };

  return dispatcher({
    userId: automation.user_id,
    notificationType,
    referenceId: execution.id,
    dedupeKey,
    channels,
    browserPayload,
    telegramHtml,
    supabase,
  });
}
