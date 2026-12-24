import cronParser from 'cron-parser';
import { getSafeTimezone } from '../scheduler/recurrence.js';

/**
 * Converts structured automation schedule settings into a standard 5-field cron expression.
 * Returns null for `manual` automations.
 */
export function buildCronExpression(scheduleType, scheduleConfig = {}, rawCron = null) {
  switch (scheduleType) {
    case 'manual':
      return null;

    case 'every_minutes': {
      const interval = Math.max(1, Math.min(59, Number(scheduleConfig.interval) || 15));
      return interval === 1 ? '* * * * *' : `*/${interval} * * * *`;
    }

    case 'every_hours': {
      const interval = Math.max(1, Math.min(23, Number(scheduleConfig.interval) || 1));
      const minute = Math.max(0, Math.min(59, Number(scheduleConfig.minute) || 0));
      return interval === 1 ? `${minute} * * * *` : `${minute} */${interval} * * *`;
    }

    case 'daily': {
      const { hour, minute } = parseHHMM(scheduleConfig.time || '09:00');
      return `${minute} ${hour} * * *`;
    }

    case 'weekly': {
      const { hour, minute } = parseHHMM(scheduleConfig.time || '09:00');
      const days = Array.isArray(scheduleConfig.days)
        ? Array.from(new Set(scheduleConfig.days.map(Number).filter((d) => d >= 0 && d <= 6))).sort((a, b) => a - b)
        : [1];
      const dayExpr = days.length > 0 ? days.join(',') : '1';
      return `${minute} ${hour} * * ${dayExpr}`;
    }

    case 'monthly': {
      const { hour, minute } = parseHHMM(scheduleConfig.time || '09:00');
      const dayOfMonth = Math.max(1, Math.min(31, Number(scheduleConfig.dayOfMonth) || 1));
      return `${minute} ${hour} ${dayOfMonth} * *`;
    }

    case 'cron': {
      const cleaned = String(rawCron || scheduleConfig.expression || '').trim();
      if (!cleaned) {
        throw new Error('Custom cron expression is required.');
      }
      return cleaned;
    }

    default:
      throw new Error(`Unsupported schedule type: ${scheduleType}`);
  }
}

function parseHHMM(timeStr) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(timeStr || '09:00').trim());
  if (!match) return { hour: 9, minute: 0 };
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

/**
 * Validates a 5-field cron expression in the given IANA timezone.
 */
export function validateCronExpression(expression, timezone = 'Asia/Kolkata') {
  if (!expression || typeof expression !== 'string') {
    return { valid: false, error: 'Cron expression must be a non-empty string.' };
  }
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) {
    return { valid: false, error: 'Expected a standard 5-field cron expression (min hour dom month dow).' };
  }

  try {
    cronParser.parseExpression(expression.trim(), { tz: getSafeTimezone(timezone) });
    return { valid: true, expression: expression.trim() };
  } catch (err) {
    return { valid: false, error: err?.message || 'Invalid cron expression.' };
  }
}

/**
 * Computes the next N execution timestamps in ISO UTC format respecting timezone & DST.
 */
export function getNextRunDates(cronExpression, timezone = 'Asia/Kolkata', count = 5, fromDate = new Date()) {
  if (!cronExpression) return [];
  try {
    const interval = cronParser.parseExpression(cronExpression, {
      currentDate: fromDate,
      tz: getSafeTimezone(timezone),
    });
    const dates = [];
    for (let i = 0; i < count; i += 1) {
      dates.push(interval.next().toDate().toISOString());
    }
    return dates;
  } catch {
    return [];
  }
}

export function getNextRunAt(cronExpression, timezone = 'Asia/Kolkata', fromDate = new Date()) {
  const dates = getNextRunDates(cronExpression, timezone, 1, fromDate);
  return dates[0] || null;
}

export function describeSchedule(scheduleType, scheduleConfig = {}, cronExpression = null) {
  switch (scheduleType) {
    case 'manual':
      return 'Manual only';
    case 'every_minutes': {
      const n = Number(scheduleConfig.interval) || 15;
      return n === 1 ? 'Every minute' : `Every ${n} minutes`;
    }
    case 'every_hours': {
      const n = Number(scheduleConfig.interval) || 1;
      return n === 1 ? 'Every hour' : `Every ${n} hours`;
    }
    case 'daily':
      return `Daily at ${scheduleConfig.time || '09:00'}`;
    case 'weekly': {
      const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const days = (scheduleConfig.days || [1]).map((d) => names[Number(d)] || d).join(', ');
      return `Weekly (${days}) at ${scheduleConfig.time || '09:00'}`;
    }
    case 'monthly':
      return `Monthly on day ${scheduleConfig.dayOfMonth || 1} at ${scheduleConfig.time || '09:00'}`;
    case 'cron':
      return cronExpression ? `Cron: ${cronExpression}` : 'Custom cron';
    default:
      return scheduleType;
  }
}
