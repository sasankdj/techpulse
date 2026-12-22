import { Router } from 'express';
import { z } from 'zod';
import { requireSupabase } from '../config/supabase.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

function normalizeLinkUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

const createLinkSchema = z.object({
  title: z.string().trim().min(1, 'Header / title is required').max(160),
  url: z.string().trim().min(3, 'Link URL is required').max(1000),
  description: z.string().max(600).nullable().optional(),
  group_name: z.string().trim().min(1).max(60).default('General'),
  is_pinned: z.boolean().default(false),
});

const updateLinkSchema = createLinkSchema.partial();

const renameGroupSchema = z.object({
  old_name: z.string().trim().min(1).max(60),
  new_name: z.string().trim().min(1).max(60),
});

router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const { group, q, pinned } = req.query;

    const { data, error } = await supabase
      .from('saved_links')
      .select('*')
      .eq('user_id', req.user.id)
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) throw error;

    const allLinks = data || [];
    const groupCounts = {};
    for (const link of allLinks) {
      const g = link.group_name || 'General';
      groupCounts[g] = (groupCounts[g] || 0) + 1;
    }
    const groups = Object.keys(groupCounts).sort((a, b) => a.localeCompare(b));

    let filtered = allLinks;
    if (group && String(group) !== 'all') {
      const target = String(group).toLowerCase();
      filtered = filtered.filter((l) => (l.group_name || 'General').toLowerCase() === target);
    }
    if (pinned === 'true') {
      filtered = filtered.filter((l) => l.is_pinned);
    }
    if (q && String(q).trim()) {
      const term = String(q).trim().toLowerCase();
      filtered = filtered.filter(
        (l) =>
          l.title.toLowerCase().includes(term) ||
          l.url.toLowerCase().includes(term) ||
          (l.description || '').toLowerCase().includes(term) ||
          (l.group_name || '').toLowerCase().includes(term)
      );
    }

    res.json({
      links: filtered,
      groups,
      groupCounts,
      stats: {
        total: allLinks.length,
        groups: groups.length,
        pinned: allLinks.filter((l) => l.is_pinned).length,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody(createLinkSchema), async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const safeUrl = normalizeLinkUrl(req.body.url);
    if (!safeUrl) {
      return res.status(400).json({
        error: 'Please enter a valid http/https URL (e.g. https://github.com).',
        code: 'INVALID_URL',
      });
    }

    const origin = new URL(safeUrl).origin;
    const { data, error } = await supabase
      .from('saved_links')
      .insert({
        user_id: req.user.id,
        title: req.body.title,
        url: safeUrl,
        description: req.body.description || null,
        group_name: req.body.group_name || 'General',
        favicon_url: `${origin}/favicon.ico`,
        is_pinned: req.body.is_pinned,
      })
      .select('*')
      .single();

    if (error) throw error;
    res.status(201).json({ link: data });
  } catch (err) {
    next(err);
  }
});

router.post('/groups/rename', validateBody(renameGroupSchema), async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const { data, error } = await supabase
      .from('saved_links')
      .update({ group_name: req.body.new_name })
      .eq('user_id', req.user.id)
      .eq('group_name', req.body.old_name)
      .select('id');

    if (error) throw error;
    res.json({ updated: (data || []).length, old_name: req.body.old_name, new_name: req.body.new_name });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody(updateLinkSchema), async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const updates = { ...req.body };

    if (updates.url !== undefined) {
      const safeUrl = normalizeLinkUrl(updates.url);
      if (!safeUrl) {
        return res.status(400).json({
          error: 'Please enter a valid http/https URL.',
          code: 'INVALID_URL',
        });
      }
      updates.url = safeUrl;
      updates.favicon_url = `${new URL(safeUrl).origin}/favicon.ico`;
    }

    const { data, error } = await supabase
      .from('saved_links')
      .update(updates)
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select('*')
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ error: 'Saved link not found', code: 'NOT_FOUND' });
    }
    res.json({ link: data });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/click', async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const { data: existing } = await supabase
      .from('saved_links')
      .select('click_count')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .maybeSingle();

    if (!existing) {
      return res.status(404).json({ error: 'Saved link not found', code: 'NOT_FOUND' });
    }

    const { data, error } = await supabase
      .from('saved_links')
      .update({ click_count: (existing.click_count || 0) + 1 })
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select('id, click_count')
      .single();

    if (error) throw error;
    res.json({ link: data });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const { data, error } = await supabase
      .from('saved_links')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      return res.status(404).json({ error: 'Saved link not found', code: 'NOT_FOUND' });
    }
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

export default router;
