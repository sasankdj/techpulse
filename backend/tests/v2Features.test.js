import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  computeNextOccurrence,
  isValidRecurrenceRule,
} from '../src/services/scheduler/recurrence.js';
import {
  extractFeedsFromHtml,
  isSafePublicFeedUrl,
} from '../src/services/news/feedDiscovery.js';
import { classifyArticle } from '../src/services/news/categorizer.js';

describe('v2 Features — Recurrence, General News, Discovery & Notes', () => {
  const app = createApp();

  it('validates and computes every-minute, N-minute, hourly, custom-time & custom-weekday recurrences', () => {
    const base = '2026-12-22T02:30:00.000Z'; // 08:00 IST (Tuesday)
    const now = new Date('2026-12-22T02:30:10.000Z');

    expect(isValidRecurrenceRule('every_minute')).toBe(true);
    expect(isValidRecurrenceRule('custom:15:minutes')).toBe(true);
    expect(isValidRecurrenceRule('hourly')).toBe(true);
    expect(isValidRecurrenceRule('custom:time:08:30')).toBe(true);
    expect(isValidRecurrenceRule('custom:times:08:00,14:00,20:00')).toBe(true);
    expect(isValidRecurrenceRule('custom:weekdays:1,3,5@09:30')).toBe(true);
    expect(isValidRecurrenceRule('invalid:rule:xyz')).toBe(false);

    expect(computeNextOccurrence(base, 'every_minute', now, 'Asia/Kolkata')).toBe(
      '2026-12-22T02:31:00.000Z'
    );
    expect(computeNextOccurrence(base, 'custom:15:minutes', now, 'Asia/Kolkata')).toBe(
      '2026-12-22T02:45:00.000Z'
    );
    expect(computeNextOccurrence(base, 'hourly', now, 'Asia/Kolkata')).toBe(
      '2026-12-22T03:30:00.000Z'
    );

    // Multi-times: 08:00 IST passed, next should be 14:00 IST (08:30 UTC)
    expect(
      computeNextOccurrence(base, 'custom:times:08:00,14:00,20:00', now, 'Asia/Kolkata')
    ).toBe('2026-12-22T08:30:00.000Z');

    // Custom weekdays: Tue 2026-12-22 -> next Wed (3) at 09:30 IST (04:00 UTC)
    expect(
      computeNextOccurrence(base, 'custom:weekdays:1,3,5@09:30', now, 'Asia/Kolkata')
    ).toBe('2026-12-23T04:00:00.000Z');

    // Every 3 days at 11:30 IST (06:00 UTC): same day 11:30 IST hasn't passed at 08:00 IST
    expect(
      computeNextOccurrence(base, 'custom:3:days@11:30', now, 'Asia/Kolkata')
    ).toBe('2026-12-22T06:00:00.000Z');

    // Specific custom dates (24/10/2026 11:30 IST == 06:00 UTC, 28/10/2026 15:00 IST == 09:30 UTC)
    const datesRule = 'custom:dates:2026-10-24T11:30,2026-10-28T15:00';
    expect(isValidRecurrenceRule(datesRule)).toBe(true);
    expect(
      computeNextOccurrence('2026-10-24T06:00:00.000Z', datesRule, new Date('2026-10-24T06:00:10.000Z'), 'Asia/Kolkata')
    ).toBe('2026-10-28T09:30:00.000Z');
  });

  it('classifies general news into India/World/Sports/Business without falsely assigning programming', () => {
    const cricket = classifyArticle({
      title: 'India wins thrilling Test match series after stunning bowling spell',
      description: 'Major cricket victory wrapped up on Day 5.',
      sourceCategory: 'India News',
      sourceScope: 'general',
    });
    expect(cricket).toContain('sports');
    expect(cricket).not.toContain('programming');

    const fallback = classifyArticle({
      title: 'Local civic council approves morning park renovation',
      description: 'Community update for residents.',
      sourceCategory: '',
      sourceScope: 'general',
    });
    expect(fallback).toContain('world-news');
    expect(fallback).not.toContain('programming');
  });

  it('blocks private/SSRF URLs and extracts RSS links from HTML pages', () => {
    expect(isSafePublicFeedUrl('https://timesofindia.indiatimes.com/rssfeedstopstories.cms')).toBe(true);
    expect(isSafePublicFeedUrl('http://127.0.0.1:5000/secret')).toBe(false);
    expect(isSafePublicFeedUrl('http://localhost/admin')).toBe(false);
    expect(isSafePublicFeedUrl('http://192.168.1.1/rss')).toBe(false);
    expect(isSafePublicFeedUrl('http://169.254.169.254/latest/meta-data')).toBe(false);

    const html = `
      <html><head>
        <link rel="alternate" type="application/rss+xml" title="Times of India Top" href="/rssfeedstopstories.cms" />
        <link rel="alternate" type="application/atom+xml" title="Local Bad" href="http://127.0.0.1/bad.xml" />
      </head></html>
    `;
    const feeds = extractFeedsFromHtml(html, 'https://timesofindia.indiatimes.com');
    expect(feeds).toHaveLength(1);
    expect(feeds[0].feedUrl).toBe('https://timesofindia.indiatimes.com/rssfeedstopstories.cms');
  });

  it('exposes Times of India & global news presets and protects /api/notes and /api/sources writes', async () => {
    const presetsRes = await request(app).get('/api/sources/presets');
    expect(presetsRes.status).toBe(200);
    expect(presetsRes.body.presets.some((p) => p.name.includes('Times of India'))).toBe(true);

    const [notesRes, linksRes, addSourceRes] = await Promise.all([
      request(app).get('/api/notes'),
      request(app).get('/api/links'),
      request(app).post('/api/sources').send({ name: 'Test', feed_url: 'https://example.com/rss' }),
    ]);

    expect(notesRes.status).toBe(401);
    expect(linksRes.status).toBe(401);
    expect(addSourceRes.status).toBe(401);
  });
});
