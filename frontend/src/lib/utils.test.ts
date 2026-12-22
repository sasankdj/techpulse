import { describe, it, expect } from 'vitest';
import { formatRecurrenceLabel, getGreetingForTimezone } from './utils';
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
    expect(formatRecurrenceLabel('custom:weekdays:0')).toBe('Every Sun');
    expect(formatRecurrenceLabel('custom:weekdays:1,3,5@09:30')).toBe('Every Mon, Wed, Fri @ 09:30');
  });

  it('returns a valid greeting for Asia/Kolkata timezone', () => {
    const greeting = getGreetingForTimezone('Asia/Kolkata');
    expect(['Good morning', 'Good afternoon', 'Good evening']).toContain(greeting);
  });

  it('includes all sidebar navigation items including General News, Notes & Sources', () => {
    expect(SIDEBAR_NAV_ITEMS).toHaveLength(19);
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
      'Notes',
      'Saved Articles',
      'Sources',
      'Notifications',
      'Settings',
    ]);
  });
});
