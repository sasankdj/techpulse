import { getSupabaseAdmin } from '../../config/supabase.js';
import { runIngestionCycle } from '../news/rssIngestor.js';
import { dispatchNotification } from '../notifications/notificationDispatcher.js';
import {
  formatDailyDigestTelegram,
  formatHourlyNewsTelegram,
  formatReminderTelegram,
  formatTaskDeadlineTelegram,
} from '../notifications/telegramService.js';
import { computeNextOccurrence, isDigestWindowDue, getSafeTimezone } from './recurrence.js';

function getEnabledChannels(prefs, requestedChannel = 'both') {
  const channels = [];
  if (prefs?.browser_enabled && (requestedChannel === 'both' || requestedChannel === 'browser')) {
    channels.push('browser');
  }
  if (prefs?.telegram_enabled && (requestedChannel === 'both' || requestedChannel === 'telegram')) {
    channels.push('telegram');
  }
  return channels;
}

/**
 * 1. Fresh RSS ingestion + important news alerts (respects user news_alert_scope: all | tech | general)
 */
export async function runHourlyNewsJob({
  supabase = getSupabaseAdmin(),
  ingestFn = runIngestionCycle,
  dispatcher = dispatchNotification,
  notifyUsers = true,
} = {}) {
  if (!supabase) {
    return { skipped: true, reason: 'SUPABASE_NOT_CONFIGURED' };
  }

  const ingestionResult = await ingestFn();
  if (!notifyUsers) {
    return { ingestionResult, usersNotified: 0, reason: 'INGEST_ONLY' };
  }

  const newIds = ingestionResult.newArticleIds || [];
  if (newIds.length === 0) {
    return { ingestionResult, usersNotified: 0, reason: 'NO_NEW_ARTICLES' };
  }

  let { data: newArticles, error: artErr } = await supabase
    .from('articles')
    .select('id, title, url, description, content_excerpt, scope, importance_score, importance_label, cluster_id, sources(name, scope)')
    .in('id', newIds)
    .order('importance_score', { ascending: false });

  if (artErr && String(artErr.message).includes('scope')) {
    const retry = await supabase
      .from('articles')
      .select('id, title, url, description, content_excerpt, importance_score, importance_label, cluster_id, sources(name)')
      .in('id', newIds)
      .order('importance_score', { ascending: false });
    newArticles = retry.data;
  }

  if (!newArticles || newArticles.length === 0) {
    return { ingestionResult, usersNotified: 0 };
  }

  // Deduplicate by event cluster_id
  const dedupedNewArticles = [];
  const seenClusters = new Set();
  for (const art of newArticles) {
    if (art.cluster_id && seenClusters.has(art.cluster_id)) continue;
    if (art.cluster_id) seenClusters.add(art.cluster_id);
    dedupedNewArticles.push(art);
  }

  const { data: prefsList } = await supabase
    .from('notification_preferences')
    .select('*')
    .eq('hourly_news_enabled', true);

  let usersNotified = 0;

  for (const prefs of prefsList || []) {
    const channels = getEnabledChannels(prefs, 'both');
    if (channels.length === 0) continue;

    const threshold = prefs.importance_threshold ?? 60;
    const alertScope = prefs.news_alert_scope || 'all';

    const qualifying = dedupedNewArticles
      .filter((a) => {
        const artScope = a.scope || a.sources?.scope || 'tech';
        if (alertScope !== 'all' && artScope !== alertScope) return false;
        return Number(a.importance_score) >= threshold;
      })
      .slice(0, 5);

    if (qualifying.length === 0) continue;

    const top = qualifying[0];
    const hourBucket = new Date().toISOString().slice(0, 13);
    const dedupeKey = `hourly:${hourBucket}:${top.id}`;

    await dispatcher({
      userId: prefs.user_id,
      notificationType: 'hourly_news',
      referenceId: top.id,
      dedupeKey,
      channels,
      browserPayload: {
        title:
          qualifying.length === 1
            ? `[${top.importance_label}] ${top.title}`
            : `${qualifying.length} important news updates`,
        body:
          qualifying.length === 1
            ? `${top.sources?.name || 'TechPulse'} — ${(top.content_excerpt || top.description || '').slice(0, 120)}`
            : `Top: ${top.title}`,
        url: qualifying.length === 1 ? top.url : '/news',
        type: 'hourly_news',
        referenceId: top.id,
        tag: `techpulse-hourly-${hourBucket}`,
      },
      telegramHtml: formatHourlyNewsTelegram(qualifying),
      supabase,
    });

    usersNotified += 1;
  }

  return { ingestionResult, usersNotified };
}

/**
 * 2. Daily Digest Job (default 08:00 Asia/Kolkata, respects each user's time, timezone & alert scope)
 */
export async function runDailyDigestCheckJob({ now = new Date(), supabase = getSupabaseAdmin(), dispatcher = dispatchNotification } = {}) {
  if (!supabase) {
    return { skipped: true, reason: 'SUPABASE_NOT_CONFIGURED' };
  }

  const { data: prefsList } = await supabase
    .from('notification_preferences')
    .select('*')
    .eq('daily_digest_enabled', true);

  if (!prefsList || prefsList.length === 0) {
    return { checked: 0, sent: 0 };
  }

  const sinceIso = new Date(now.getTime() - 24 * 3600000).toISOString();
  let { data: recentArticles, error: artErr } = await supabase
    .from('articles')
    .select('id, title, url, description, content_excerpt, scope, importance_score, importance_label, cluster_id, published_at, sources(name, scope)')
    .gte('published_at', sinceIso)
    .order('importance_score', { ascending: false })
    .limit(60);

  if (artErr && String(artErr.message).includes('scope')) {
    const retry = await supabase
      .from('articles')
      .select('id, title, url, description, content_excerpt, importance_score, importance_label, cluster_id, published_at, sources(name)')
      .gte('published_at', sinceIso)
      .order('importance_score', { ascending: false })
      .limit(60);
    recentArticles = retry.data;
  }

  if (!recentArticles || recentArticles.length === 0) {
    return { checked: prefsList.length, sent: 0, reason: 'NO_RECENT_ARTICLES' };
  }

  let sent = 0;

  for (const prefs of prefsList) {
    const channels = getEnabledChannels(prefs, 'both');
    if (channels.length === 0) continue;

    const tz = getSafeTimezone(prefs.timezone);
    const windowCheck = isDigestWindowDue({
      digestTime: prefs.digest_time || '08:00',
      timezone: tz,
      now,
      graceMinutes: 30,
    });

    if (!windowCheck.due) continue;

    const alertScope = prefs.news_alert_scope || 'all';
    const topDigestArticles = [];
    const seenClusters = new Set();
    for (const art of recentArticles) {
      const artScope = art.scope || art.sources?.scope || 'tech';
      if (alertScope !== 'all' && artScope !== alertScope) continue;
      if (art.cluster_id && seenClusters.has(art.cluster_id)) continue;
      if (art.cluster_id) seenClusters.add(art.cluster_id);
      topDigestArticles.push(art);
      if (topDigestArticles.length >= 8) break;
    }

    if (topDigestArticles.length === 0) continue;

    const dedupeKey = `daily_digest:${windowCheck.dateKey}`;
    const res = await dispatcher({
      userId: prefs.user_id,
      notificationType: 'daily_digest',
      referenceId: windowCheck.dateKey,
      dedupeKey,
      channels,
      browserPayload: {
        title: `TechPulse Daily Digest (${windowCheck.dateKey})`,
        body: `Top ${topDigestArticles.length} stories: ${topDigestArticles[0].title}`,
        url: alertScope === 'general' ? '/news/general' : '/news',
        type: 'daily_digest',
        referenceId: windowCheck.dateKey,
        tag: `techpulse-digest-${windowCheck.dateKey}`,
      },
      telegramHtml: formatDailyDigestTelegram(topDigestArticles, `${windowCheck.dateKey} (${tz})`),
      supabase,
    });

    if (Object.values(res).some((r) => r.ok && !r.skipped)) {
      sent += 1;
    }
  }

  return { checked: prefsList.length, sent };
}

/**
 * 3. Due Reminders Job — checks every minute for one-time, per-minute, hourly, custom time & custom weekday reminders.
 */
export async function runDueRemindersJob({ now = new Date(), supabase = getSupabaseAdmin(), dispatcher = dispatchNotification } = {}) {
  if (!supabase) {
    return { skipped: true, reason: 'SUPABASE_NOT_CONFIGURED' };
  }

  const nowIso = now.toISOString();
  const { data: activeReminders, error } = await supabase
    .from('reminders')
    .select('*')
    .eq('is_active', true)
    .eq('is_completed', false);

  if (error || !activeReminders) {
    return { processed: 0, error: error?.message };
  }

  const dueReminders = activeReminders.filter((r) => {
    const effectiveTrigger = r.snoozed_until || r.remind_at;
    return effectiveTrigger && new Date(effectiveTrigger).getTime() <= now.getTime();
  });

  if (dueReminders.length === 0) {
    return { processed: 0 };
  }

  let processed = 0;

  for (const reminder of dueReminders) {
    const { data: prefs } = await supabase
      .from('notification_preferences')
      .select('*')
      .eq('user_id', reminder.user_id)
      .maybeSingle();

    const channels = getEnabledChannels(prefs, reminder.notification_channel || 'both');
    const triggerStamp = reminder.snoozed_until || reminder.remind_at;
    const dedupeKey = `reminder:${reminder.id}:${new Date(triggerStamp).toISOString()}`;

    if (channels.length > 0) {
      await dispatcher({
        userId: reminder.user_id,
        notificationType: 'reminder',
        referenceId: reminder.id,
        dedupeKey,
        channels,
        browserPayload: {
          title: `Reminder: ${reminder.title}`,
          body: reminder.description || 'Scheduled TechPulse reminder is due now.',
          url: '/reminders',
          type: 'reminder',
          referenceId: reminder.id,
          tag: `techpulse-reminder-${reminder.id}`,
        },
        telegramHtml: formatReminderTelegram(reminder),
        supabase,
      });
    }

    const nextRun = computeNextOccurrence(
      reminder.remind_at,
      reminder.recurrence_rule,
      now,
      reminder.timezone || 'Asia/Kolkata'
    );

    if (nextRun) {
      await supabase
        .from('reminders')
        .update({
          remind_at: nextRun,
          snoozed_until: null,
          last_triggered_at: nowIso,
        })
        .eq('id', reminder.id);
    } else {
      await supabase
        .from('reminders')
        .update({
          is_active: false,
          is_completed: true,
          snoozed_until: null,
          last_triggered_at: nowIso,
        })
        .eq('id', reminder.id);
    }

    processed += 1;
  }

  return { processed };
}

/**
 * 4. Task Deadline & Custom Recurring Task Reminder Job
 * Runs every minute to support per-minute, hourly, custom-time & custom-weekday task reminders.
 */
export async function runTaskDeadlineAlertsJob({ now = new Date(), supabase = getSupabaseAdmin(), dispatcher = dispatchNotification } = {}) {
  if (!supabase) {
    return { skipped: true, reason: 'SUPABASE_NOT_CONFIGURED' };
  }

  const nowIso = now.toISOString();
  const soonIso = new Date(now.getTime() + 60 * 60000).toISOString();

  // Mark past-due non-completed tasks as 'overdue'
  await supabase
    .from('tasks')
    .update({ status: 'overdue' })
    .in('status', ['todo', 'in_progress'])
    .lt('due_at', nowIso);

  let notified = 0;

  // 4A. Custom task reminders (`reminder_enabled = true` and `next_reminder_at <= now`)
  const { data: customTaskAlerts, error: customAlertErr } = await supabase
    .from('tasks')
    .select('*')
    .neq('status', 'completed')
    .eq('reminder_enabled', true)
    .not('next_reminder_at', 'is', null)
    .lte('next_reminder_at', nowIso);

  if (!customAlertErr && Array.isArray(customTaskAlerts)) {
    for (const task of customTaskAlerts) {
      const { data: prefs } = await supabase
        .from('notification_preferences')
        .select('*')
        .eq('user_id', task.user_id)
        .maybeSingle();

      const tz = getSafeTimezone(prefs?.timezone || 'Asia/Kolkata');
      const channels = getEnabledChannels(prefs, task.reminder_channel || 'both');
      const dedupeKey = `task_alert:${task.id}:${new Date(task.next_reminder_at).toISOString()}`;

      if (channels.length > 0) {
        await dispatcher({
          userId: task.user_id,
          notificationType: 'task_deadline',
          referenceId: task.id,
          dedupeKey,
          channels,
          browserPayload: {
            title: `Task Reminder: ${task.title}`,
            body: `Priority: ${(task.priority || 'medium').toUpperCase()}${task.description ? ` — ${task.description.slice(0, 100)}` : ''}`,
            url: '/tasks',
            type: 'task_deadline',
            referenceId: task.id,
            tag: `techpulse-task-alert-${task.id}`,
          },
          telegramHtml: formatTaskDeadlineTelegram(task),
          supabase,
        });
      }

      const recurrence = task.reminder_recurrence_rule || 'once';
      const nextReminderAt = computeNextOccurrence(task.next_reminder_at, recurrence, now, tz);

      await supabase
        .from('tasks')
        .update({
          last_reminded_at: nowIso,
          next_reminder_at: nextReminderAt,
          deadline_notified_at: nowIso,
        })
        .eq('id', task.id);

      notified += 1;
    }
  }

  // 4B. Default deadline warning for tasks without custom reminder schedule
  const { data: dueTasks } = await supabase
    .from('tasks')
    .select('*')
    .neq('status', 'completed')
    .is('deadline_notified_at', null)
    .not('due_at', 'is', null)
    .lte('due_at', soonIso);

  for (const task of dueTasks || []) {
    if (task.reminder_enabled && task.next_reminder_at) continue;

    const { data: prefs } = await supabase
      .from('notification_preferences')
      .select('*')
      .eq('user_id', task.user_id)
      .maybeSingle();

    const channels = getEnabledChannels(prefs, 'both');
    const dedupeKey = `task_deadline:${task.id}:${task.due_at}`;

    if (channels.length > 0) {
      await dispatcher({
        userId: task.user_id,
        notificationType: 'task_deadline',
        referenceId: task.id,
        dedupeKey,
        channels,
        browserPayload: {
          title: `Task Due Soon: ${task.title}`,
          body: `Priority: ${task.priority.toUpperCase()}${task.description ? ` — ${task.description.slice(0, 100)}` : ''}`,
          url: '/tasks',
          type: 'task_deadline',
          referenceId: task.id,
          tag: `techpulse-task-${task.id}`,
        },
        telegramHtml: formatTaskDeadlineTelegram(task),
        supabase,
      });
    }

    await supabase
      .from('tasks')
      .update({ deadline_notified_at: nowIso })
      .eq('id', task.id);

    notified += 1;
  }

  return { notified };
}
