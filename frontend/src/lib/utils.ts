export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ');
}

export function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const absSec = Math.round(Math.abs(diffMs) / 1000);
  const future = diffMs < 0;

  if (absSec < 60) return future ? 'in <1m' : 'just now';
  const mins = Math.floor(absSec / 60);
  if (mins < 60) return future ? `in ${mins}m` : `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return future ? `in ${hrs}h` : `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return future ? `in ${days}d` : `${days}d ago`;
  return new Date(isoDate).toLocaleDateString('en-IN', {
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTimeInTz(isoDate: string, timeZone = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone,
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(isoDate));
  } catch {
    return new Date(isoDate).toLocaleString();
  }
}

export function getGreetingForTimezone(timeZone = 'Asia/Kolkata'): string {
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date());
    const hour = Number(hourStr);
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  } catch {
    return 'Welcome back';
  }
}

export function formatRecurrenceLabel(rule?: string | null): string {
  if (!rule || rule === 'once') return 'One-time';
  if (rule === 'every_minute') return 'Every minute';
  if (rule === 'hourly') return 'Every hour';
  if (rule === 'daily') return 'Daily';
  if (rule === 'weekly') return 'Weekly';
  if (rule === 'monthly') return 'Monthly';

  const singleTimeMatch = /^custom:time:([01]\d|2[0-3]):([0-5]\d)$/i.exec(rule);
  if (singleTimeMatch) {
    return `Daily at ${singleTimeMatch[1]}:${singleTimeMatch[2]}`;
  }

  if (rule.startsWith('custom:times:')) {
    const times = rule.replace('custom:times:', '').split(',').filter(Boolean);
    return `Daily at ${times.join(', ')}`;
  }

  const weekdayMatch = /^custom:weekdays:([0-6](?:,[0-6])*)(?:@([01]\d|2[0-3]):([0-5]\d))?$/i.exec(rule);
  if (weekdayMatch) {
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const days = weekdayMatch[1]
      .split(',')
      .map((d) => dayNames[Number(d)] || d)
      .join(', ');
    const timeSuffix = weekdayMatch[2] ? ` @ ${weekdayMatch[2]}:${weekdayMatch[3]}` : '';
    return `Every ${days}${timeSuffix}`;
  }

  const match = /^custom:(\d+):(minutes|hours|days|weeks)$/i.exec(rule);
  if (match) {
    const n = Number(match[1]);
    const unit = n === 1 ? match[2].replace(/s$/, '') : match[2];
    return `Every ${n} ${unit}`;
  }

  const daysAtTimeMatch = /^custom:(\d+):days@([01]\d|2[0-3]):([0-5]\d)$/i.exec(rule);
  if (daysAtTimeMatch) {
    const n = Number(daysAtTimeMatch[1]);
    return `Every ${n} ${n === 1 ? 'day' : 'days'} @ ${daysAtTimeMatch[2]}:${daysAtTimeMatch[3]}`;
  }

  if (rule.startsWith('custom:dates:')) {
    const tokens = rule.replace('custom:dates:', '').split(',').filter(Boolean);
    if (tokens.length === 0) return 'Custom dates';
    const preview = tokens.slice(0, 2).map((t) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(t);
      return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : t;
    });
    return tokens.length > 2 ? `${preview.join(', ')} +${tokens.length - 2} more` : preview.join(', ');
  }

  return rule;
}

/**
 * Converts a calendar date ("YYYY-MM-DD") and time ("HH:MM") interpreted in `timeZone`
 * into an exact UTC ISO string so scheduling e.g. 24/10/2026 11:30 AM IST works reliably
 * regardless of the browser's system timezone.
 */
export function localWallClockToUtcIso(dateStr: string, timeStr: string, timeZone = 'Asia/Kolkata'): string {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const tm = /^(\d{2}):(\d{2})$/.exec(timeStr.trim());
  if (!dm || !tm) {
    return new Date(`${dateStr}T${timeStr}:00`).toISOString();
  }

  const year = Number(dm[1]);
  const month = Number(dm[2]);
  const day = Number(dm[3]);
  const hour = Number(tm[1]);
  const minute = Number(tm[2]);

  try {
    let guess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    for (let i = 0; i < 2; i += 1) {
      const parts: Record<string, number> = {};
      for (const p of fmt.formatToParts(new Date(guess))) {
        if (p.type !== 'literal') parts[p.type] = Number(p.value);
      }
      const localAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, 0, 0);
      const desiredAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
      const diff = desiredAsUtc - localAsUtc;
      if (diff === 0) break;
      guess += diff;
    }
    return new Date(guess).toISOString();
  } catch {
    return new Date(`${dateStr}T${timeStr}:00`).toISOString();
  }
}

export const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Los_Angeles',
  'America/Chicago',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

/**
 * Strictly validates HTTP/HTTPS URLs before opening or displaying as clickable actions.
 * Blocks javascript:, data:, file:, vbscript:, malformed URLs, and embedded credentials.
 */
export function getSafeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (!parsed.hostname) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export interface SafeWebsitePreview {
  website: string;
  title: string | null;
  currentUrl: string;
  openUrl: string;
  pageLoaded: boolean;
}

/**
 * Extracts and re-validates a Website Preview from an automation execution record.
 * Prefers server-validated `website_preview`, with safe fallback parsing for raw `result`.
 */
export function getExecutionWebsitePreview(execution?: {
  website_preview?: Partial<SafeWebsitePreview> | null;
  result?: Record<string, unknown> | null;
} | null): SafeWebsitePreview | null {
  if (!execution) return null;

  const fromApi = execution.website_preview;
  if (fromApi) {
    const safeOpen = getSafeHttpUrl(fromApi.openUrl);
    if (safeOpen) {
      const safeCurrent = getSafeHttpUrl(fromApi.currentUrl) || safeOpen;
      let fallbackHost = 'Website';
      try {
        fallbackHost = new URL(safeOpen).hostname.replace(/^www\./i, '') || 'Website';
      } catch {
        // ignore
      }
      return {
        website: typeof fromApi.website === 'string' && fromApi.website.trim() ? fromApi.website.trim() : fallbackHost,
        title: typeof fromApi.title === 'string' && fromApi.title.trim() ? fromApi.title.trim() : null,
        currentUrl: safeCurrent,
        openUrl: safeOpen,
        pageLoaded: typeof fromApi.pageLoaded === 'boolean' ? fromApi.pageLoaded : true,
      };
    }
  }

  const res = execution.result;
  if (!res || typeof res !== 'object' || Array.isArray(res)) return null;
  const data = res.data && typeof res.data === 'object' && !Array.isArray(res.data)
    ? (res.data as Record<string, unknown>)
    : null;

  const safeOpen = getSafeHttpUrl(data?.openUrl ?? res.openUrl);
  if (!safeOpen) return null;

  const safeCurrent = getSafeHttpUrl(data?.currentUrl ?? res.currentUrl) || safeOpen;
  let host = 'Website';
  try {
    host = new URL(safeOpen).hostname.replace(/^www\./i, '') || 'Website';
  } catch {
    // ignore
  }

  const rawWebsite = data?.website ?? res.website;
  const rawTitle = data?.title ?? res.title;

  return {
    website: typeof rawWebsite === 'string' && rawWebsite.trim() ? rawWebsite.trim() : host,
    title: typeof rawTitle === 'string' && rawTitle.trim() ? rawTitle.trim() : null,
    currentUrl: safeCurrent,
    openUrl: safeOpen,
    pageLoaded: typeof data?.pageLoaded === 'boolean' ? data.pageLoaded : true,
  };
}
