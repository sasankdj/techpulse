/**
 * Timezone-aware scheduling & recurrence utilities.
 * Default timezone: Asia/Kolkata (IST).
 *
 * Supported recurrence rules:
 * - 'once'
 * - 'every_minute'              (every 1 minute)
 * - 'hourly'                    (every 1 hour)
 * - 'daily'                     (every day)
 * - 'weekly'                    (every 7 days)
 * - 'monthly'                   (every month)
 * - 'custom:N:minutes'          (e.g. 'custom:5:minutes', 'custom:15:minutes')
 * - 'custom:N:hours'            (e.g. 'custom:2:hours', 'custom:6:hours')
 * - 'custom:N:days'             (e.g. 'custom:3:days')
 * - 'custom:N:days@HH:MM'       (e.g. 'custom:3:days@11:30' — every N days at exact local time)
 * - 'custom:N:weeks'            (e.g. 'custom:2:weeks')
 * - 'custom:time:HH:MM'         (every day at specific local HH:MM)
 * - 'custom:times:08:00,20:00'  (multiple local times per day)
 * - 'custom:weekdays:0,2,4'     (0=Sun .. 6=Sat)
 * - 'custom:weekdays:1,3,5@09:30' (specific local weekdays AT specific local HH:MM)
 * - 'custom:dates:2026-10-24T11:30,2026-10-28T15:00' (specific custom calendar dates & times)
 */

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

const WEEKDAY_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function isValidTimezone(tz) {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function getSafeTimezone(tz) {
  return isValidTimezone(tz) ? tz : DEFAULT_TIMEZONE;
}

/**
 * Returns local calendar & clock parts for a Date in the given IANA timezone.
 */
export function getLocalTimeParts(date = new Date(), timeZone = DEFAULT_TIMEZONE) {
  const safeTz = getSafeTimezone(timeZone);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });

  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value;
    }
  }

  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    timeHHMM: `${parts.hour}:${parts.minute}`,
    weekday: parts.weekday,
    weekdayIndex: WEEKDAY_INDEX[parts.weekday] ?? new Date(date).getUTCDay(),
    timezone: safeTz,
  };
}

/**
 * Converts a local calendar date+time in `timeZone` into a UTC Date.
 */
export function localDateTimeToUtcDate({ year, month, day, hour, minute }, timeZone = DEFAULT_TIMEZONE) {
  const safeTz = getSafeTimezone(timeZone);
  // Start with UTC guess matching wall clock fields
  let guess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  // Refine twice to account for DST transitions accurately
  for (let i = 0; i < 2; i += 1) {
    const local = getLocalTimeParts(new Date(guess), safeTz);
    const localAsUtc = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, 0, 0);
    const desiredAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
    const diff = desiredAsUtc - localAsUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess);
}

/**
 * Adds days to a { year, month, day } calendar date.
 */
function addCalendarDays({ year, month, day }, deltaDays) {
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    weekdayIndex: d.getUTCDay(),
  };
}

function parseTimeToken(token) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(token || '').trim());
  if (!match) return null;
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

/**
 * Validates whether a recurrence rule string is supported.
 */
export function isValidRecurrenceRule(rule) {
  if (!rule || rule === 'once') return true;
  if (['every_minute', 'hourly', 'daily', 'weekly', 'monthly'].includes(rule)) return true;
  if (/^custom:\d+:(minutes|hours|days|weeks)$/i.test(rule)) return true;
  if (/^custom:\d+:days@([01]\d|2[0-3]):([0-5]\d)$/i.test(rule)) return true;
  if (/^custom:time:([01]\d|2[0-3]):([0-5]\d)$/i.test(rule)) return true;
  if (/^custom:times:(([01]\d|2[0-3]):([0-5]\d))(,(([01]\d|2[0-3]):([0-5]\d)))*$/i.test(rule)) return true;
  if (/^custom:weekdays:[0-6](,[0-6])*(@([01]\d|2[0-3]):([0-5]\d))?$/i.test(rule)) return true;
  if (/^custom:dates:(\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):([0-5]\d))(,(\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):([0-5]\d)))*$/i.test(rule)) return true;
  return false;
}

/**
 * Determines if a daily digest scheduled at `digestTime` ("HH:MM") should fire now
 * within a configurable catch-up grace window (default 30 minutes).
 */
export function isDigestWindowDue({ digestTime = '08:00', timezone = DEFAULT_TIMEZONE, now = new Date(), graceMinutes = 30 }) {
  const parsed = parseTimeToken(digestTime) || { hour: 8, minute: 0 };
  const local = getLocalTimeParts(now, timezone);
  const currentTotalMinutes = local.hour * 60 + local.minute;
  const targetTotalMinutes = parsed.hour * 60 + parsed.minute;
  const diff = currentTotalMinutes - targetTotalMinutes;

  return {
    due: diff >= 0 && diff <= graceMinutes,
    dateKey: local.dateKey,
    localTime: local.timeHHMM,
  };
}

/**
 * Computes the next ISO timestamp for a recurring reminder or task.
 * Returns null if recurrenceRule is 'once' or invalid.
 */
export function computeNextOccurrence(currentIso, recurrenceRule, now = new Date(), timezone = DEFAULT_TIMEZONE) {
  if (!recurrenceRule || recurrenceRule === 'once') {
    return null;
  }

  const rule = String(recurrenceRule).trim();
  const base = new Date(currentIso);
  if (Number.isNaN(base.getTime())) {
    return null;
  }

  const nowMs = new Date(now).getTime();
  const safeTz = getSafeTimezone(timezone);

  // Specific custom dates & times: 'custom:dates:2026-10-24T11:30,2026-10-28T15:00'
  const datesMatch = /^custom:dates:(.+)$/i.exec(rule);
  if (datesMatch) {
    const anchorMs = Math.max(base.getTime(), nowMs);
    const parsedDates = datesMatch[1]
      .split(',')
      .map((token) => {
        const m = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)$/.exec(token.trim());
        if (!m) return null;
        return localDateTimeToUtcDate(
          {
            year: Number(m[1]),
            month: Number(m[2]),
            day: Number(m[3]),
            hour: Number(m[4]),
            minute: Number(m[5]),
          },
          safeTz
        );
      })
      .filter((d) => d && !Number.isNaN(d.getTime()))
      .sort((a, b) => a.getTime() - b.getTime());

    const nextDate = parsedDates.find((d) => d.getTime() > anchorMs);
    return nextDate ? nextDate.toISOString() : null;
  }

  // Every N days at specific local time: 'custom:3:days@11:30'
  const daysAtTimeMatch = /^custom:(\d+):days@([01]\d|2[0-3]):([0-5]\d)$/i.exec(rule);
  if (daysAtTimeMatch) {
    const stepDays = Math.max(1, Number(daysAtTimeMatch[1]));
    const targetTime = { hour: Number(daysAtTimeMatch[2]), minute: Number(daysAtTimeMatch[3]) };
    const anchorMs = Math.max(base.getTime(), nowMs);
    const baseLocal = getLocalTimeParts(base, safeTz);
    let cal = { year: baseLocal.year, month: baseLocal.month, day: baseLocal.day };
    let candidate = localDateTimeToUtcDate({ ...cal, ...targetTime }, safeTz);
    let guard = 0;
    while (candidate.getTime() <= anchorMs && guard < 366) {
      cal = addCalendarDays(cal, stepDays);
      candidate = localDateTimeToUtcDate({ ...cal, ...targetTime }, safeTz);
      guard += 1;
    }
    return candidate.getTime() > anchorMs ? candidate.toISOString() : null;
  }

  // Fast arithmetic jump for minute & hourly intervals (prevents long loops after downtime)
  if (rule === 'every_minute') {
    return computeFixedIntervalNext(base.getTime(), 60_000, nowMs);
  }
  if (rule === 'hourly') {
    return computeFixedIntervalNext(base.getTime(), 3_600_000, nowMs);
  }
  const intervalMatch = /^custom:(\d+):(minutes|hours|days|weeks)$/i.exec(rule);
  if (intervalMatch) {
    const amount = Math.max(1, Number(intervalMatch[1]));
    const unit = intervalMatch[2].toLowerCase();
    const unitMs =
      unit === 'minutes'
        ? 60_000
        : unit === 'hours'
        ? 3_600_000
        : unit === 'days'
        ? 86_400_000
        : 7 * 86_400_000;
    return computeFixedIntervalNext(base.getTime(), amount * unitMs, nowMs);
  }

  // Custom daily single or multiple local times: 'custom:time:08:30' or 'custom:times:08:00,14:00,20:00'
  const singleTimeMatch = /^custom:time:([01]\d|2[0-3]):([0-5]\d)$/i.exec(rule);
  const multiTimeMatch = /^custom:times:(.+)$/i.exec(rule);
  if (singleTimeMatch || multiTimeMatch) {
    const rawTokens = singleTimeMatch
      ? [`${singleTimeMatch[1]}:${singleTimeMatch[2]}`]
      : multiTimeMatch[1].split(',');
    const times = rawTokens
      .map(parseTimeToken)
      .filter(Boolean)
      .sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));

    if (times.length === 0) return null;

    // Anchor from max(base, now) so missed times don't replay stale alarms
    const anchor = new Date(Math.max(base.getTime(), nowMs));
    const local = getLocalTimeParts(anchor, safeTz);

    for (let dayOffset = 0; dayOffset <= 2; dayOffset += 1) {
      const cal = addCalendarDays(local, dayOffset);
      for (const t of times) {
        const candidate = localDateTimeToUtcDate({ ...cal, ...t }, safeTz);
        if (candidate.getTime() > Math.max(base.getTime(), nowMs)) {
          return candidate.toISOString();
        }
      }
    }
    return null;
  }

  // Custom weekdays with optional local time: 'custom:weekdays:0,2,4' or 'custom:weekdays:1,3,5@09:30'
  const weekdayMatch = /^custom:weekdays:([0-6](?:,[0-6])*)(?:@([01]\d|2[0-3]):([0-5]\d))?$/i.exec(rule);
  if (weekdayMatch) {
    const allowedDays = new Set(weekdayMatch[1].split(',').map(Number));
    const baseLocal = getLocalTimeParts(base, safeTz);
    const targetTime = weekdayMatch[2]
      ? { hour: Number(weekdayMatch[2]), minute: Number(weekdayMatch[3]) }
      : { hour: baseLocal.hour, minute: baseLocal.minute };

    const anchorMs = Math.max(base.getTime(), nowMs);
    const anchorLocal = getLocalTimeParts(new Date(anchorMs), safeTz);

    for (let dayOffset = 0; dayOffset <= 14; dayOffset += 1) {
      const cal = addCalendarDays(anchorLocal, dayOffset);
      if (!allowedDays.has(cal.weekdayIndex)) continue;
      const candidate = localDateTimeToUtcDate({ ...cal, ...targetTime }, safeTz);
      if (candidate.getTime() > anchorMs) {
        return candidate.toISOString();
      }
    }
    return null;
  }

  // Standard daily / weekly / monthly stepping
  let next = new Date(base.getTime());
  const stepOnce = (d) => {
    const copy = new Date(d.getTime());
    if (rule === 'daily') {
      copy.setUTCDate(copy.getUTCDate() + 1);
      return copy;
    }
    if (rule === 'weekly') {
      copy.setUTCDate(copy.getUTCDate() + 7);
      return copy;
    }
    if (rule === 'monthly') {
      const origDay = copy.getUTCDate();
      copy.setUTCMonth(copy.getUTCMonth() + 1);
      if (copy.getUTCDate() < origDay) {
        copy.setUTCDate(0);
      }
      return copy;
    }
    return null;
  };

  let guard = 0;
  do {
    next = stepOnce(next);
    if (!next) return null;
    guard += 1;
  } while (next.getTime() <= nowMs && guard < 366);

  return next.toISOString();
}

function computeFixedIntervalNext(baseMs, intervalMs, nowMs) {
  let nextMs = baseMs + intervalMs;
  if (nextMs <= nowMs) {
    const elapsedSteps = Math.floor((nowMs - baseMs) / intervalMs) + 1;
    nextMs = baseMs + elapsedSteps * intervalMs;
  }
  return new Date(nextMs).toISOString();
}
