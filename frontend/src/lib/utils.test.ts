import { describe, it, expect } from 'vitest';
import {
  formatRecurrenceLabel,
  getExecutionWebsitePreview,
  getGreetingForTimezone,
  getSafeHttpUrl,
  localWallClockToUtcIso,
} from './utils';
import { SIDEBAR_NAV_ITEMS } from '../components/layout/navigation';

describe('TechPulse Frontend Utilities & Navigation', () => {
  it('formats recurrence rules into readable labels', () => {
    expect(formatRecurrenceLabel('once')).toBe('One-time');
    expect(formatRecurrenceLabel('every_minute')).toBe('Every minute');
    expect(formatRecurrenceLabel('custom:5:minutes')).toBe('Every 5 minutes');
    expect(formatRecurrenceLabel('hourly')).toBe('Every hour');
    expect(formatRecurrenceLabel('custom:2:hours')).toBe('Every 2 hours');
    expect(formatRecurrenceLabel('custom:time:08:30')).toBe('Daily at 08:30');
    expect(formatRecurrenceLabel('custom:times:08:00,20:00')).toBe('Daily at 08:00, 20:00');
    expect(formatRecurrenceLabel('daily')).toBe('Daily');
    expect(formatRecurrenceLabel('weekly')).toBe('Weekly');
    expect(formatRecurrenceLabel('monthly')).toBe('Monthly');
    expect(formatRecurrenceLabel('custom:3:days')).toBe('Every 3 days');
    expect(formatRecurrenceLabel('custom:3:days@11:30')).toBe('Every 3 days @ 11:30');
    expect(formatRecurrenceLabel('custom:dates:2026-10-24T11:30,2026-10-28T15:00')).toBe(
      '24/10/2026 11:30, 28/10/2026 15:00'
    );
    expect(formatRecurrenceLabel('custom:weekdays:0')).toBe('Every Sun');
    expect(formatRecurrenceLabel('custom:weekdays:1,3,5@09:30')).toBe('Every Mon, Wed, Fri @ 09:30');
  });

  it('converts exact wall-clock date/time in Asia/Kolkata to UTC ISO accurately', () => {
    // 24/10/2026 11:30 AM IST == 2026-10-24T06:00:00.000Z
    expect(localWallClockToUtcIso('2026-10-24', '11:30', 'Asia/Kolkata')).toBe(
      '2026-10-24T06:00:00.000Z'
    );
  });

  it('returns a valid greeting for Asia/Kolkata timezone', () => {
    const greeting = getGreetingForTimezone('Asia/Kolkata');
    expect(['Good morning', 'Good afternoon', 'Good evening']).toContain(greeting);
  });

  it('includes all sidebar navigation items including General News, Browser Automations, Notes, Important Links & Sources', () => {
    expect(SIDEBAR_NAV_ITEMS).toHaveLength(21);
    const labels = SIDEBAR_NAV_ITEMS.map((item) => item.label);
    expect(labels).toEqual([
      'Overview',
      'All News',
      'General News',
      'AI & Machine Learning',
      'Programming',
      'Startups',
      'Cybersecurity',
      'Hardware',
      'Cloud & DevOps',
      'Open Source',
      'Science & Space',
      'Gaming',
      'My Tasks',
      'Reminders',
      'Browser Automations',
      'Notes',
      'Important Links',
      'Saved Articles',
      'Sources',
      'Notifications',
      'Settings',
    ]);
  });

  it('validates automation Website Preview URLs safely and handles legacy results without openUrl', () => {
    expect(getSafeHttpUrl('https://www.youtube.com/')).toBe('https://www.youtube.com/');
    expect(getSafeHttpUrl('http://example.com/path')).toBe('http://example.com/path');
    expect(getSafeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(getSafeHttpUrl('data:text/html,<h1>x</h1>')).toBeNull();
    expect(getSafeHttpUrl('file:///C:/Windows/win.ini')).toBeNull();
    expect(getSafeHttpUrl('https://user:pass@example.com/')).toBeNull();
    expect(getSafeHttpUrl('not-a-url')).toBeNull();

    // Valid execution preview (YouTube)
    expect(
      getExecutionWebsitePreview({
        result: {
          success: true,
          message: 'YouTube opened successfully!',
          data: {
            website: 'YouTube',
            title: 'YouTube',
            currentUrl: 'https://www.youtube.com/',
            openUrl: 'https://www.youtube.com/',
            pageLoaded: true,
          },
        },
      })
    ).toEqual({
      website: 'YouTube',
      title: 'YouTube',
      currentUrl: 'https://www.youtube.com/',
      openUrl: 'https://www.youtube.com/',
      pageLoaded: true,
    });

    // Legacy result without openUrl returns null cleanly
    expect(
      getExecutionWebsitePreview({
        result: { success: true, message: 'Checked', data: { count: 5 } },
      })
    ).toBeNull();

    // Malicious openUrl rejected
    expect(
      getExecutionWebsitePreview({
        website_preview: { openUrl: 'javascript:alert(1)', website: 'Bad' },
      })
    ).toBeNull();
  });
});
