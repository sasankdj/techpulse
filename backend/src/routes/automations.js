import { Router } from 'express';
import { z } from 'zod';
import { requireSupabase, getSupabaseAdmin } from '../config/supabase.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { getSafeTimezone } from '../services/scheduler/recurrence.js';
import {
  buildCronExpression,
  describeSchedule,
  getNextRunAt,
  getNextRunDates,
  validateCronExpression,
} from '../services/automations/scheduleUtils.js';
import {
  DEFAULT_AUTOMATION_TEMPLATE,
  validateAutomationScript,
} from '../services/automations/scriptValidator.js';
import {
  getAutomationEngineHealth,
  kickAutomationRunner,
} from '../services/automations/dbScheduler.js';
import {
  publishAutomationEvent,
  publishCancelSignal,
  subscribeAutomationEvents,
} from '../services/automations/eventBus.js';
import { extractWebsitePreview } from '../services/automations/resultNormalizer.js';

const router = Router();

const scheduleConfigSchema = z.object({
  interval: z.number().int().min(1).max(59).optional(),
  minute: z.number().int().min(0).max(59).optional(),
  time: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/).optional(),
  days: z.array(z.number().int().min(0).max(6)).optional(),
  dayOfMonth: z.number().int().min(1).max(31).optional(),
  expression: z.string().max(120).optional(),
});

const createAutomationSchema = z.object({
  name: z.string().trim().min(2, 'Automation name is required').max(120),
  description: z.string().max(1000).nullable().optional(),
  script_code: z.string().min(10, 'JavaScript code is required'),
  filename: z.string().max(120).optional(),
  change_note: z.string().max(240).optional(),
  params: z.record(z.any()).default({}),
  schedule_type: z
    .enum(['manual', 'every_minutes', 'every_hours', 'daily', 'weekly', 'monthly', 'cron'])
    .default('daily'),
  schedule_config: scheduleConfigSchema.default({}),
  cron_expression: z.string().max(120).nullable().optional(),
  timezone: z.string().max(64).default('Asia/Kolkata'),
  is_active: z.boolean().default(true),
  notify_on_success: z.boolean().default(true),
  notify_on_failure: z.boolean().default(true),
  timeout_ms: z.number().int().min(5000).max(300000).default(60000),
  max_retries: z.number().int().min(0).max(3).default(1),
  screenshot_mode: z.enum(['on_failure', 'always', 'never']).default('on_failure'),
  allow_concurrent: z.boolean().default(false),
});

const updateAutomationSchema = createAutomationSchema.partial();

const validatePayloadSchema = z.object({
  script_code: z.string().optional(),
  filename: z.string().optional(),
  schedule_type: z
    .enum(['manual', 'every_minutes', 'every_hours', 'daily', 'weekly', 'monthly', 'cron'])
    .optional(),
  schedule_config: scheduleConfigSchema.optional(),
  cron_expression: z.string().max(120).nullable().optional(),
  timezone: z.string().max(64).optional(),
});

const restoreVersionSchema = z.object({
  version_number: z.number().int().min(1),
});

/**
 * SSE Real-Time Execution Stream (no Redis required)
 */
router.get('/events', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : String(req.query.token || '').trim();

    if (!token) {
      return res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
    }

    const supabase = getSupabaseAdmin();
    if (!supabase) {
      return res.status(503).json({ error: 'Supabase not configured', code: 'SUPABASE_NOT_CONFIGURED' });
    }

    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({ error: 'Invalid token', code: 'INVALID_TOKEN' });
    }

    const userId = data.user.id;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(`data: ${JSON.stringify({ type: 'connected', ts: new Date().toISOString() })}\n\n`);

    const unsubscribe = subscribeAutomationEvents((event) => {
      if (event.userId && event.userId !== userId) return;
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    });

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 25_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
      res.end();
    });
  } catch {
    res.end();
  }
});

router.use(requireAuth);

router.get('/status', async (_req, res) => {
  const health = await getAutomationEngineHealth();
  res.json({
    ...health,
    template: DEFAULT_AUTOMATION_TEMPLATE,
  });
});

router.post('/validate', validateBody(validatePayloadSchema), (req, res) => {
  const { script_code, filename, schedule_type, schedule_config, cron_expression, timezone } = req.body;
  const tz = getSafeTimezone(timezone);

  const response = { script: null, schedule: null };

  if (script_code !== undefined) {
    response.script = validateAutomationScript(script_code, filename);
  }

  if (schedule_type) {
    try {
      const expr = buildCronExpression(schedule_type, schedule_config || {}, cron_expression);
      if (!expr) {
        response.schedule = {
          valid: true,
          cronExpression: null,
          description: 'Manual only',
          nextRuns: [],
        };
      } else {
        const check = validateCronExpression(expr, tz);
        if (!check.valid) {
          response.schedule = { valid: false, error: check.error };
        } else {
          response.schedule = {
            valid: true,
            cronExpression: expr,
            timezone: tz,
            description: describeSchedule(schedule_type, schedule_config, expr),
            nextRuns: getNextRunDates(expr, tz, 5),
          };
        }
      }
    } catch (err) {
      response.schedule = { valid: false, error: err?.message || 'Invalid schedule configuration' };
    }
  }

  res.json(response);
});

router.get('/executions/all', async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 60));
    const { status, automationId, q } = req.query;

    let query = supabase
      .from('automation_executions')
      .select('id, automation_id, trigger_type, status, script_version, started_at, ended_at, duration_ms, result, error_message, created_at, automations(name)')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (status && ['PENDING', 'RUNNING', 'SUCCESS', 'FAILED', 'CANCELLED'].includes(String(status))) {
      query = query.eq('status', String(status));
    }
    if (automationId && /^[0-9a-f-]{36}$/i.test(String(automationId))) {
      query = query.eq('automation_id', String(automationId));
    }

    const { data, error } = await query;
    if (error) throw error;

    let list = data || [];
    if (q && String(q).trim()) {
      const term = String(q).trim().toLowerCase();
      list = list.filter(
        (exec) =>
          (exec.automations?.name || '').toLowerCase().includes(term) ||
          (exec.error_message || '').toLowerCase().includes(term) ||
          JSON.stringify(exec.result || '').toLowerCase().includes(term)
      );
    }

    res.json({
      executions: list.map((exec) => ({
        ...exec,
        website_preview: extractWebsitePreview(exec.result),
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/executions/:executionId', async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const { data, error } = await supabase
      .from('automation_executions')
      .select('*, automations(id, name, timezone, current_version)')
      .eq('id', req.params.executionId)
      .eq('user_id', req.user.id)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ error: 'Execution not found', code: 'NOT_FOUND' });
    }
    res.json({
      execution: {
        ...data,
        website_preview: extractWebsitePreview(data.result),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/executions/:executionId/cancel', async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const { data: exec, error } = await supabase
      .from('automation_executions')
      .select('*')
      .eq('id', req.params.executionId)
      .eq('user_id', req.user.id)
      .maybeSingle();

    if (error) throw error;
    if (!exec) {
      return res.status(404).json({ error: 'Execution not found', code: 'NOT_FOUND' });
    }

    if (!['PENDING', 'RUNNING'].includes(exec.status)) {
      return res.status(400).json({ error: `Cannot cancel execution in ${exec.status} state.` });
    }

    if (exec.status === 'RUNNING') {
      publishCancelSignal(exec.id);
    }

    const endedAt = new Date().toISOString();
    const { data: updated } = await supabase
      .from('automation_executions')
      .update({
        status: 'CANCELLED',
        ended_at: endedAt,
        error_message: 'Cancelled by user.',
      })
      .eq('id', exec.id)
      .select('*')
      .single();

    await supabase
      .from('automations')
      .update({ last_status: 'CANCELLED' })
      .eq('id', exec.automation_id);

    publishAutomationEvent({
      userId: req.user.id,
      type: 'execution_update',
      automationId: exec.automation_id,
      executionId: exec.id,
      status: 'CANCELLED',
      endedAt,
    });

    res.json({ execution: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const { data: automations, error } = await supabase
      .from('automations')
      .select('*')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false });

    if (error) throw error;

    const { data: recentExecs } = await supabase
      .from('automation_executions')
      .select('status')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false })
      .limit(100);

    const list = automations || [];
    const execList = recentExecs || [];
    const completedExecs = execList.filter((e) => e.status === 'SUCCESS' || e.status === 'FAILED');
    const successCount = execList.filter((e) => e.status === 'SUCCESS').length;
    const successRate =
      completedExecs.length > 0 ? Math.round((successCount / completedExecs.length) * 100) : 0;

    res.json({
      automations: list.map((a) => ({
        ...a,
        schedule_label: describeSchedule(a.schedule_type, a.schedule_config, a.cron_expression),
      })),
      stats: {
        total: list.length,
        active: list.filter((a) => a.is_active).length,
        paused: list.filter((a) => !a.is_active).length,
        recentRuns: execList.length,
        successRate,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const [{ data: automation, error }, { data: versions }] = await Promise.all([
      supabase
        .from('automations')
        .select('*')
        .eq('id', req.params.id)
        .eq('user_id', req.user.id)
        .maybeSingle(),
      supabase
        .from('automation_versions')
        .select('*')
        .eq('automation_id', req.params.id)
        .eq('user_id', req.user.id)
        .order('version_number', { ascending: false })
        .limit(20),
    ]);

    if (error) throw error;
    if (!automation) {
      return res.status(404).json({ error: 'Automation not found', code: 'NOT_FOUND' });
    }

    res.json({
      automation: {
        ...automation,
        schedule_label: describeSchedule(
          automation.schedule_type,
          automation.schedule_config,
          automation.cron_expression
        ),
        next_runs: automation.cron_expression
          ? getNextRunDates(automation.cron_expression, automation.timezone, 5)
          : [],
      },
      versions: versions || [],
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Exports all stored execution results for an automation as JSON or CSV for future reuse.
 */
router.get('/:id/results/export', async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const format = req.query.format === 'csv' ? 'csv' : 'json';

    const [{ data: automation }, { data: rows, error }] = await Promise.all([
      supabase
        .from('automations')
        .select('id, name')
        .eq('id', req.params.id)
        .eq('user_id', req.user.id)
        .maybeSingle(),
      supabase
        .from('automation_executions')
        .select('id, trigger_type, status, script_version, started_at, ended_at, duration_ms, result, error_message')
        .eq('automation_id', req.params.id)
        .eq('user_id', req.user.id)
        .order('created_at', { ascending: false })
        .limit(500),
    ]);

    if (error) throw error;
    if (!automation) {
      return res.status(404).json({ error: 'Automation not found', code: 'NOT_FOUND' });
    }

    const safeName = automation.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

    if (format === 'csv') {
      const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const header = ['execution_id', 'status', 'trigger', 'version', 'started_at', 'ended_at', 'duration_ms', 'result_json', 'error_message'].join(',');
      const lines = (rows || []).map((r) =>
        [
          esc(r.id),
          esc(r.status),
          esc(r.trigger_type),
          esc(r.script_version),
          esc(r.started_at),
          esc(r.ended_at),
          esc(r.duration_ms),
          esc(r.result ? JSON.stringify(r.result) : ''),
          esc(r.error_message),
        ].join(',')
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}-results.csv"`);
      return res.send([header, ...lines].join('\n'));
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}-results.json"`);
    return res.send(JSON.stringify({ automation: automation.name, exportedAt: new Date().toISOString(), results: rows || [] }, null, 2));
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody(createAutomationSchema), async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const scriptCheck = validateAutomationScript(req.body.script_code, req.body.filename);
    if (!scriptCheck.valid) {
      return res.status(400).json({ error: scriptCheck.error, code: 'INVALID_SCRIPT' });
    }

    const tz = getSafeTimezone(req.body.timezone);
    let cronExpr = null;
    try {
      cronExpr = buildCronExpression(
        req.body.schedule_type,
        req.body.schedule_config,
        req.body.cron_expression
      );
      if (cronExpr) {
        const cronCheck = validateCronExpression(cronExpr, tz);
        if (!cronCheck.valid) {
          return res.status(400).json({ error: cronCheck.error, code: 'INVALID_CRON' });
        }
      }
    } catch (err) {
      return res.status(400).json({ error: err.message, code: 'INVALID_SCHEDULE' });
    }

    const nextRunAt = req.body.is_active && cronExpr ? getNextRunAt(cronExpr, tz) : null;

    const { data: created, error } = await supabase
      .from('automations')
      .insert({
        user_id: req.user.id,
        name: req.body.name,
        description: req.body.description || null,
        script_code: req.body.script_code,
        current_version: 1,
        params: req.body.params || {},
        schedule_type: req.body.schedule_type,
        schedule_config: req.body.schedule_config || {},
        cron_expression: cronExpr,
        timezone: tz,
        is_active: req.body.is_active,
        notify_on_success: req.body.notify_on_success,
        notify_on_failure: req.body.notify_on_failure,
        timeout_ms: req.body.timeout_ms,
        max_retries: req.body.max_retries,
        screenshot_mode: req.body.screenshot_mode,
        allow_concurrent: req.body.allow_concurrent,
        next_run_at: nextRunAt,
        bullmq_job_key: null,
      })
      .select('*')
      .single();

    if (error) throw error;

    await supabase.from('automation_versions').insert({
      automation_id: created.id,
      user_id: req.user.id,
      version_number: 1,
      script_code: created.script_code,
      change_note: req.body.change_note || 'Initial version',
    });

    res.status(201).json({
      automation: {
        ...created,
        schedule_label: describeSchedule(created.schedule_type, created.schedule_config, created.cron_expression),
      },
      warnings: scriptCheck.warnings,
    });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody(updateAutomationSchema), async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const { data: existing, error: fetchErr } = await supabase
      .from('automations')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!existing) {
      return res.status(404).json({ error: 'Automation not found', code: 'NOT_FOUND' });
    }

    let warnings = [];
    const scriptChanged =
      req.body.script_code !== undefined && req.body.script_code !== existing.script_code;
    if (req.body.script_code !== undefined) {
      const check = validateAutomationScript(req.body.script_code, req.body.filename);
      if (!check.valid) {
        return res.status(400).json({ error: check.error, code: 'INVALID_SCRIPT' });
      }
      warnings = check.warnings;
    }

    const nextScheduleType = req.body.schedule_type ?? existing.schedule_type;
    const nextScheduleConfig = req.body.schedule_config ?? existing.schedule_config;
    const nextRawCron =
      req.body.cron_expression !== undefined ? req.body.cron_expression : existing.cron_expression;
    const nextTz = getSafeTimezone(req.body.timezone ?? existing.timezone);
    const nextIsActive = req.body.is_active ?? existing.is_active;

    let cronExpr = null;
    try {
      cronExpr = buildCronExpression(nextScheduleType, nextScheduleConfig, nextRawCron);
      if (cronExpr) {
        const cronCheck = validateCronExpression(cronExpr, nextTz);
        if (!cronCheck.valid) {
          return res.status(400).json({ error: cronCheck.error, code: 'INVALID_CRON' });
        }
      }
    } catch (err) {
      return res.status(400).json({ error: err.message, code: 'INVALID_SCHEDULE' });
    }

    const nextVersion = scriptChanged ? (existing.current_version || 1) + 1 : existing.current_version;
    const nextRunAt = nextIsActive && cronExpr ? getNextRunAt(cronExpr, nextTz) : null;

    const updates = {
      ...(req.body.name !== undefined ? { name: req.body.name } : {}),
      ...(req.body.description !== undefined ? { description: req.body.description } : {}),
      ...(req.body.script_code !== undefined ? { script_code: req.body.script_code } : {}),
      ...(req.body.params !== undefined ? { params: req.body.params } : {}),
      ...(req.body.notify_on_success !== undefined ? { notify_on_success: req.body.notify_on_success } : {}),
      ...(req.body.notify_on_failure !== undefined ? { notify_on_failure: req.body.notify_on_failure } : {}),
      ...(req.body.timeout_ms !== undefined ? { timeout_ms: req.body.timeout_ms } : {}),
      ...(req.body.max_retries !== undefined ? { max_retries: req.body.max_retries } : {}),
      ...(req.body.screenshot_mode !== undefined ? { screenshot_mode: req.body.screenshot_mode } : {}),
      ...(req.body.allow_concurrent !== undefined ? { allow_concurrent: req.body.allow_concurrent } : {}),
      schedule_type: nextScheduleType,
      schedule_config: nextScheduleConfig,
      cron_expression: cronExpr,
      timezone: nextTz,
      is_active: nextIsActive,
      current_version: nextVersion,
      next_run_at: nextRunAt,
    };

    const { data: updated, error } = await supabase
      .from('automations')
      .update(updates)
      .eq('id', existing.id)
      .eq('user_id', req.user.id)
      .select('*')
      .single();

    if (error) throw error;

    if (scriptChanged) {
      await supabase.from('automation_versions').insert({
        automation_id: updated.id,
        user_id: req.user.id,
        version_number: nextVersion,
        script_code: updated.script_code,
        change_note: req.body.change_note || `Updated to v${nextVersion}`,
      });
    }

    res.json({
      automation: {
        ...updated,
        schedule_label: describeSchedule(updated.schedule_type, updated.schedule_config, updated.cron_expression),
      },
      warnings,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/toggle', async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const { data: existing, error: fetchErr } = await supabase
      .from('automations')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!existing) {
      return res.status(404).json({ error: 'Automation not found', code: 'NOT_FOUND' });
    }

    const nextActive = typeof req.body?.is_active === 'boolean' ? req.body.is_active : !existing.is_active;
    const nextRunAt =
      nextActive && existing.cron_expression && existing.schedule_type !== 'manual'
        ? getNextRunAt(existing.cron_expression, existing.timezone)
        : null;

    const { data: updated, error } = await supabase
      .from('automations')
      .update({ is_active: nextActive, next_run_at: nextRunAt })
      .eq('id', existing.id)
      .eq('user_id', req.user.id)
      .select('*')
      .single();

    if (error) throw error;
    res.json({ automation: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/run', async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const { data: automation, error: fetchErr } = await supabase
      .from('automations')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!automation) {
      return res.status(404).json({ error: 'Automation not found', code: 'NOT_FOUND' });
    }

    const { data: execution, error: execErr } = await supabase
      .from('automation_executions')
      .insert({
        automation_id: automation.id,
        user_id: req.user.id,
        trigger_type: 'manual',
        status: 'PENDING',
        script_version: automation.current_version || 1,
      })
      .select('*')
      .single();

    if (execErr) throw execErr;

    await supabase
      .from('automations')
      .update({ last_status: 'PENDING' })
      .eq('id', automation.id);

    publishAutomationEvent({
      userId: req.user.id,
      type: 'execution_update',
      automationId: automation.id,
      executionId: execution.id,
      status: 'PENDING',
    });

    // Trigger background execution right away (no Redis needed)
    kickAutomationRunner();

    res.status(202).json({
      execution,
      message: 'Automation queued and starting in isolated Playwright sandbox.',
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/restore-version', validateBody(restoreVersionSchema), async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const { data: version, error: verErr } = await supabase
      .from('automation_versions')
      .select('*')
      .eq('automation_id', req.params.id)
      .eq('user_id', req.user.id)
      .eq('version_number', req.body.version_number)
      .maybeSingle();

    if (verErr) throw verErr;
    if (!version) {
      return res.status(404).json({ error: 'Version not found', code: 'NOT_FOUND' });
    }

    const { data: automation } = await supabase
      .from('automations')
      .select('current_version')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .single();

    const newVerNum = (automation?.current_version || 1) + 1;

    const { data: updated, error } = await supabase
      .from('automations')
      .update({
        script_code: version.script_code,
        current_version: newVerNum,
      })
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select('*')
      .single();

    if (error) throw error;

    await supabase.from('automation_versions').insert({
      automation_id: req.params.id,
      user_id: req.user.id,
      version_number: newVerNum,
      script_code: version.script_code,
      change_note: `Restored from v${req.body.version_number}`,
    });

    res.json({ automation: updated, restoredFrom: req.body.version_number });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/executions', async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
    const { data, error } = await supabase
      .from('automation_executions')
      .select('id, automation_id, trigger_type, status, script_version, started_at, ended_at, duration_ms, result, error_message, created_at')
      .eq('automation_id', req.params.id)
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw error;
    res.json({ executions: data || [] });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const { data, error } = await supabase
      .from('automations')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      return res.status(404).json({ error: 'Automation not found', code: 'NOT_FOUND' });
    }
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

export default router;
