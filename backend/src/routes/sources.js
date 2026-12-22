import { Router } from 'express';
import { z } from 'zod';
import { requireSupabase } from '../config/supabase.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  SOURCE_PRESETS,
  discoverFeedsFromWebsite,
  isSafePublicFeedUrl,
  testFeedUrl,
} from '../services/news/feedDiscovery.js';
import { runSingleSourceIngestion } from '../services/news/rssIngestor.js';

const router = Router();

const createSourceSchema = z.object({
  name: z.string().trim().min(2, 'Source name is required').max(120),
  feed_url: z.string().trim().url('A valid RSS/Atom feed URL is required').max(500),
  website_url: z.string().trim().url('A valid website URL is required').max(500).optional(),
  favicon_url: z.string().trim().url().max(500).nullable().optional(),
  category: z.string().trim().min(1).max(60).default('India News'),
  scope: z.enum(['tech', 'general']).default('general'),
  reliability_score: z.number().int().min(10).max(100).default(80),
  enabled: z.boolean().default(true),
  fetch_now: z.boolean().default(true),
});

const updateSourceSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  feed_url: z.string().trim().url().max(500).optional(),
  website_url: z.string().trim().url().max(500).optional(),
  favicon_url: z.string().trim().url().max(500).nullable().optional(),
  category: z.string().trim().min(1).max(60).optional(),
  scope: z.enum(['tech', 'general']).optional(),
  reliability_score: z.number().int().min(10).max(100).optional(),
  enabled: z.boolean().optional(),
});

const discoverSchema = z.object({
  url: z.string().trim().min(4, 'Website URL is required').max(400),
});

const testFeedSchema = z.object({
  feed_url: z.string().trim().url('Valid RSS/Atom URL required').max(500),
});

router.get('/presets', (_req, res) => {
  res.json({ presets: SOURCE_PRESETS });
});

router.get('/', async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const { scope, enabled, q } = req.query;

    let query = supabase.from('sources').select('*').order('name');
    if (scope === 'tech' || scope === 'general') {
      query = query.eq('scope', scope);
    }
    if (enabled === 'true') {
      query = query.eq('enabled', true);
    } else if (enabled === 'false') {
      query = query.eq('enabled', false);
    }

    let { data, error } = await query;

    // Graceful fallback if v2 migration hasn't added `scope` column yet
    if (error && String(error.message).includes('scope')) {
      const retry = await supabase.from('sources').select('*').order('name');
      data = (retry.data || []).map((s) => ({ ...s, scope: 'tech', is_custom: false }));
      error = retry.error;
    }

    if (error) throw error;

    let list = data || [];
    if (q && String(q).trim()) {
      const term = String(q).trim().toLowerCase();
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(term) ||
          s.feed_url.toLowerCase().includes(term) ||
          (s.category || '').toLowerCase().includes(term)
      );
    }

    res.json({ sources: list });
  } catch (err) {
    next(err);
  }
});

router.post('/discover', requireAuth, validateBody(discoverSchema), async (req, res, next) => {
  try {
    const result = await discoverFeedsFromWebsite(req.body.url);
    res.json(result);
  } catch (err) {
    return res.status(400).json({
      error: err?.message || 'Unable to discover RSS feeds from that URL.',
      code: 'DISCOVERY_FAILED',
    });
  }
});

router.post('/test', requireAuth, validateBody(testFeedSchema), async (req, res) => {
  try {
    const preview = await testFeedUrl(req.body.feed_url);
    res.json({ ok: true, preview });
  } catch (err) {
    return res.status(400).json({
      ok: false,
      error: err?.message || 'Unable to parse RSS/Atom feed.',
      code: 'FEED_TEST_FAILED',
    });
  }
});

router.post('/', requireAuth, validateBody(createSourceSchema), async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    if (!isSafePublicFeedUrl(req.body.feed_url)) {
      return res.status(400).json({
        error: 'Feed URL must be a valid public http/https URL.',
        code: 'INVALID_URL',
      });
    }

    const origin = req.body.website_url || new URL(req.body.feed_url).origin;
    const faviconUrl = req.body.favicon_url || `${new URL(origin).origin}/favicon.ico`;

    const payload = {
      name: req.body.name,
      feed_url: req.body.feed_url,
      website_url: origin,
      favicon_url: faviconUrl,
      category: req.body.category,
      scope: req.body.scope,
      reliability_score: req.body.reliability_score,
      enabled: req.body.enabled,
      is_custom: true,
      created_by: req.user.id,
    };

    const { data, error } = await supabase
      .from('sources')
      .insert(payload)
      .select('*')
      .single();

    if (error) {
      if (String(error.message).includes('duplicate') || error.code === '23505') {
        return res.status(409).json({
          error: 'This RSS feed URL is already added.',
          code: 'DUPLICATE_SOURCE',
        });
      }
      throw error;
    }

    let ingestResult = null;
    if (req.body.fetch_now && data?.enabled) {
      try {
        ingestResult = await runSingleSourceIngestion(data.id);
      } catch (err) {
        ingestResult = { error: err?.message || 'Initial fetch failed' };
      }
    }

    res.status(201).json({ source: data, ingestResult });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', requireAuth, validateBody(updateSourceSchema), async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    if (req.body.feed_url && !isSafePublicFeedUrl(req.body.feed_url)) {
      return res.status(400).json({
        error: 'Feed URL must be a valid public http/https URL.',
        code: 'INVALID_URL',
      });
    }

    const { data, error } = await supabase
      .from('sources')
      .update(req.body)
      .eq('id', req.params.id)
      .select('*')
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ error: 'Source not found', code: 'NOT_FOUND' });
    }
    res.json({ source: data });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/fetch', requireAuth, async (req, res, next) => {
  try {
    requireSupabase();
    const result = await runSingleSourceIngestion(req.params.id);
    res.json({ message: 'Source fetched', result });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Fetch failed', code: 'SOURCE_FETCH_FAILED' });
  }
});

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const { data, error } = await supabase
      .from('sources')
      .delete()
      .eq('id', req.params.id)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      return res.status(404).json({ error: 'Source not found', code: 'NOT_FOUND' });
    }
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

export default router;
