import { Router } from 'express';
import { z } from 'zod';
import { requireSupabase } from '../config/supabase.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

const createNoteSchema = z.object({
  title: z.string().trim().min(1, 'Note title is required').max(200),
  content: z.string().max(25000).default(''),
  tags: z.array(z.string().trim().min(1).max(32)).max(15).default([]),
  color: z.enum(['default', 'indigo', 'emerald', 'amber', 'rose', 'sky']).default('default'),
  is_pinned: z.boolean().default(false),
  is_archived: z.boolean().default(false),
  linked_article_id: z.string().uuid().nullable().optional(),
  linked_article_title: z.string().max(320).nullable().optional(),
  linked_article_url: z.string().url().max(1000).nullable().optional(),
  linked_task_id: z.string().uuid().nullable().optional(),
});

const updateNoteSchema = createNoteSchema.partial();

router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const { q, tag, archived = 'false' } = req.query;

    const { data, error } = await supabase
      .from('notes')
      .select('*')
      .eq('user_id', req.user.id)
      .order('is_pinned', { ascending: false })
      .order('updated_at', { ascending: false });

    if (error) throw error;

    const allNotes = data || [];
    const tagSet = new Set();
    for (const note of allNotes) {
      for (const t of note.tags || []) {
        tagSet.add(t);
      }
    }

    let filtered = allNotes.filter((n) =>
      archived === 'true' ? Boolean(n.is_archived) : archived === 'all' ? true : !n.is_archived
    );

    if (tag && String(tag) !== 'all') {
      const targetTag = String(tag).toLowerCase();
      filtered = filtered.filter((n) => (n.tags || []).some((t) => t.toLowerCase() === targetTag));
    }

    if (q && String(q).trim()) {
      const term = String(q).trim().toLowerCase();
      filtered = filtered.filter(
        (n) =>
          n.title.toLowerCase().includes(term) ||
          (n.content || '').toLowerCase().includes(term) ||
          (n.tags || []).some((t) => t.toLowerCase().includes(term)) ||
          (n.linked_article_title || '').toLowerCase().includes(term)
      );
    }

    res.json({
      notes: filtered,
      tags: Array.from(tagSet).sort((a, b) => a.localeCompare(b)),
      stats: {
        total: allNotes.length,
        active: allNotes.filter((n) => !n.is_archived).length,
        pinned: allNotes.filter((n) => n.is_pinned && !n.is_archived).length,
        archived: allNotes.filter((n) => n.is_archived).length,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody(createNoteSchema), async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const cleanedTags = Array.from(
      new Set((req.body.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean))
    );

    const { data, error } = await supabase
      .from('notes')
      .insert({
        ...req.body,
        tags: cleanedTags,
        user_id: req.user.id,
      })
      .select('*')
      .single();

    if (error) throw error;
    res.status(201).json({ note: data });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody(updateNoteSchema), async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const updates = { ...req.body };
    if (updates.tags) {
      updates.tags = Array.from(
        new Set(updates.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))
      );
    }

    const { data, error } = await supabase
      .from('notes')
      .update(updates)
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select('*')
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ error: 'Note not found', code: 'NOT_FOUND' });
    }
    res.json({ note: data });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const { data, error } = await supabase
      .from('notes')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      return res.status(404).json({ error: 'Note not found', code: 'NOT_FOUND' });
    }
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

export default router;
