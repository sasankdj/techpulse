import { Router } from 'express';
import { z } from 'zod';
import { requireSupabase } from '../config/supabase.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { getSafeTimezone } from '../services/scheduler/recurrence.js';
import {
  GeminiError,
  generateBriefingWithGemini,
  getGeminiStatus,
  parseReminderWithGemini,
  summarizeArticleWithGemini,
} from '../services/ai/geminiService.js';

const router = Router();

const summarizeSchema = z.object({
  articleId: z.string().trim().min(1).max(120).optional(),
  title: z.string().trim().min(3).max(300).optional(),
  description: z.string().max(3000).optional(),
  sourceName: z.string().max(120).optional(),
});

const briefingSchema = z.object({
  scope: z.enum(['all', 'tech', 'general']).default('all'),
  category: z.string().trim().max(100).optional(),
  group: z.string().trim().max(100).optional(),
});

const parseReminderSchema = z.object({
  text: z.string().trim().min(2).max(300),
  timezone: z.string().max(64).optional(),
});

function handleGeminiError(err, res, next) {
  if (err instanceof GeminiError) {
    return res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
    });
  }
  return next(err);
}

router.get('/status', optionalAuth, (req, res) => {
  res.json(getGeminiStatus(req.user?.id || null));
});

router.post('/summarize-article', requireAuth, validateBody(summarizeSchema), async (req, res, next) => {
  try {
    let article = null;
    if (req.body.articleId && /^[0-9a-f-]{36}$/i.test(req.body.articleId)) {
      const supabase = requireSupabase();
      const { data, error } = await supabase
        .from('articles')
        .select('id, title, description, content_excerpt, sources(name)')
        .eq('id', req.body.articleId)
        .maybeSingle();
      if (error) throw error;
      if (data) {
        article = {
          id: data.id,
          title: data.title,
          description: data.description,
          content_excerpt: data.content_excerpt,
          source: data.sources,
        };
      }
    }

    if (!article) {
      if (!req.body.title) {
        return res.status(400).json({ error: 'Provide either a valid articleId or title.', code: 'VALIDATION_ERROR' });
      }
      article = {
        id: req.body.articleId || null,
        title: req.body.title,
        description: req.body.description || '',
        source_name: req.body.sourceName || 'News',
      };
    }

    const summary = await summarizeArticleWithGemini({ article, userId: req.user.id });
    res.json({ summary });
  } catch (err) {
    handleGeminiError(err, res, next);
  }
});

router.post('/briefing', requireAuth, validateBody(briefingSchema), async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const { scope, category, group } = req.body;

    let selectStr = 'id, title, importance_label, importance_score, published_at, sources(name)';
    let catIds = null;

    if (category || group) {
      let catQ = supabase.from('categories').select('id');
      if (category) {
        catQ = catQ.in('slug', category.split(',').map((s) => s.trim()).filter(Boolean));
      } else if (group) {
        catQ = catQ.eq('group_name', group);
      }
      const { data: catRows } = await catQ;
      catIds = (catRows || []).map((c) => c.id);
      if (catIds.length > 0) {
        selectStr += ', ac_filter:article_categories!inner(category_id)';
      }
    }

    let query = supabase
      .from('articles')
      .select(selectStr)
      .order('importance_score', { ascending: false })
      .order('published_at', { ascending: false })
      .limit(12);

    if (scope === 'tech' || scope === 'general') {
      query = query.eq('scope', scope);
    }
    if (catIds && catIds.length > 0) {
      query = query.in('ac_filter.category_id', catIds);
    }

    const { data, error } = await query;
    if (error) throw error;

    const briefing = await generateBriefingWithGemini({
      articles: data || [],
      scope,
      userId: req.user.id,
    });
    res.json({ briefing });
  } catch (err) {
    handleGeminiError(err, res, next);
  }
});

router.post('/parse-reminder', requireAuth, validateBody(parseReminderSchema), async (req, res, next) => {
  try {
    const result = await parseReminderWithGemini({
      text: req.body.text,
      timezone: getSafeTimezone(req.body.timezone),
      userId: req.user.id,
    });
    res.json(result);
  } catch (err) {
    handleGeminiError(err, res, next);
  }
});

export default router;
