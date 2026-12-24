import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  buildCronExpression,
  validateCronExpression,
  getNextRunDates,
  describeSchedule,
} from '../src/services/automations/scheduleUtils.js';
import {
  validateAutomationScript,
  DEFAULT_AUTOMATION_TEMPLATE,
  MAX_SCRIPT_BYTES,
} from '../src/services/automations/scriptValidator.js';
import {
  isPrivateIp,
  isUrlAllowedForBrowser,
} from '../src/services/automations/networkGuard.js';
import { sendAutomationNotification } from '../src/services/automations/notifier.js';

describe('Playwright Browser Automation System', () => {
  const app = createApp();

  it('builds and validates all recurring schedule types in Asia/Kolkata', () => {
    expect(buildCronExpression('manual')).toBeNull();
    expect(buildCronExpression('every_minutes', { interval: 15 })).toBe('*/15 * * * *');
    expect(buildCronExpression('every_hours', { interval: 2, minute: 30 })).toBe('30 */2 * * *');
    expect(buildCronExpression('daily', { time: '09:15' })).toBe('15 9 * * *');
    expect(buildCronExpression('weekly', { time: '11:30', days: [1, 3, 5] })).toBe('30 11 * * 1,3,5');
    expect(buildCronExpression('monthly', { time: '08:00', dayOfMonth: 24 })).toBe('0 8 24 * *');
    expect(buildCronExpression('cron', {}, '0 */6 * * *')).toBe('0 */6 * * *');

    expect(validateCronExpression('30 11 * * 1,3,5', 'Asia/Kolkata').valid).toBe(true);
    expect(validateCronExpression('bad cron', 'Asia/Kolkata').valid).toBe(false);

    const nextRuns = getNextRunDates('0 9 * * *', 'Asia/Kolkata', 3, new Date('2026-12-24T00:00:00Z'));
    expect(nextRuns).toHaveLength(3);
    // 09:00 IST == 03:30 UTC
    expect(nextRuns[0]).toBe('2026-12-24T03:30:00.000Z');
    expect(describeSchedule('weekly', { days: [1, 5], time: '10:00' })).toContain('Mon, Fri');
  });

  it('validates user JavaScript scripts and blocks unsafe patterns & bad file types', () => {
    expect(validateAutomationScript(DEFAULT_AUTOMATION_TEMPLATE, 'check.js').valid).toBe(true);
    expect(validateAutomationScript(DEFAULT_AUTOMATION_TEMPLATE, 'check.txt').valid).toBe(false);
    expect(validateAutomationScript('const a = {{{', 'broken.js').valid).toBe(false);
    expect(validateAutomationScript('const cp = require("child_process");', 'evil.js').valid).toBe(false);
    expect(validateAutomationScript('console.log(process.env.SECRET);', 'leak.js').valid).toBe(false);
    expect(validateAutomationScript('a'.repeat(MAX_SCRIPT_BYTES + 10), 'huge.js').valid).toBe(false);
  });

  it('blocks private, loopback, metadata IPs and unsafe protocols (SSRF guard)', async () => {
    expect(isPrivateIp('127.0.0.1')).toBe(true);
    expect(isPrivateIp('10.0.0.5')).toBe(true);
    expect(isPrivateIp('172.16.5.4')).toBe(true);
    expect(isPrivateIp('192.168.1.10')).toBe(true);
    expect(isPrivateIp('169.254.169.254')).toBe(true);
    expect(isPrivateIp('::1')).toBe(true);
    expect(isPrivateIp('93.184.216.34')).toBe(false);

    expect((await isUrlAllowedForBrowser('http://localhost:5000/api/health')).allowed).toBe(false);
    expect((await isUrlAllowedForBrowser('http://127.0.0.1/admin')).allowed).toBe(false);
    expect((await isUrlAllowedForBrowser('http://169.254.169.254/latest/meta-data')).allowed).toBe(false);
    expect((await isUrlAllowedForBrowser('file:///etc/passwd')).allowed).toBe(false);
    expect((await isUrlAllowedForBrowser('https://93.184.216.34/')).allowed).toBe(true);
  });

  it('dispatches deduplicated SUCCESS/FAILED notifications and respects per-automation toggles', async () => {
    const dispatcher = vi.fn().mockResolvedValue({ telegram: { ok: true } });
    const mockSupabase = {
      from() {
        return {
          select() {
            return {
              eq() {
                return {
                  maybeSingle() {
                    return Promise.resolve({
                      data: { browser_enabled: true, telegram_enabled: true, timezone: 'Asia/Kolkata' },
                    });
                  },
                };
              },
            };
          },
        };
      },
    };

    const automation = {
      id: 'auto-1',
      user_id: 'user-1',
      name: 'Price Monitor',
      timezone: 'Asia/Kolkata',
      notify_on_success: false,
      notify_on_failure: true,
    };

    const skippedSuccess = await sendAutomationNotification({
      automation,
      execution: { id: 'exec-1', status: 'SUCCESS', ended_at: new Date().toISOString(), duration_ms: 2100 },
      supabase: mockSupabase,
      dispatcher,
    });
    expect(skippedSuccess.skipped).toBe(true);
    expect(dispatcher).not.toHaveBeenCalled();

    await sendAutomationNotification({
      automation,
      execution: {
        id: 'exec-2',
        status: 'FAILED',
        ended_at: new Date().toISOString(),
        duration_ms: 4200,
        error_message: 'Selector timeout',
      },
      supabase: mockSupabase,
      dispatcher,
    });

    expect(dispatcher).toHaveBeenCalledTimes(1);
    const call = dispatcher.mock.calls[0][0];
    expect(call.notificationType).toBe('automation_failure');
    expect(call.dedupeKey).toBe('automation:exec-2:FAILED');
    expect(call.browserPayload.url).toBe('/automations?execution=exec-2');
    expect(call.telegramHtml).toContain('Price Monitor');
    expect(call.telegramHtml).toContain('Selector timeout');
  });

  it('protects all /api/automations endpoints with Supabase authentication', async () => {
    const [listRes, statusRes, execsRes, runRes, exportRes] = await Promise.all([
      request(app).get('/api/automations'),
      request(app).get('/api/automations/status'),
      request(app).get('/api/automations/executions/all'),
      request(app).post('/api/automations/abc/run'),
      request(app).get('/api/automations/abc/results/export?format=csv'),
    ]);

    expect(listRes.status).toBe(401);
    expect(statusRes.status).toBe(401);
    expect(execsRes.status).toBe(401);
    expect(runRes.status).toBe(401);
    expect(exportRes.status).toBe(401);
  });
});
