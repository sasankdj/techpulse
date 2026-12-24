import { describe, it, expect, afterEach, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { setSupabaseClientForTests } from '../src/config/supabase.js';
import {
  getGeminiStatus,
  resetGeminiStateForTests,
  summarizeArticleWithGemini,
} from '../src/services/ai/geminiService.js';

describe('Gemini free-tier caps, caching & News pagination/Warp fix', () => {
  const app = createApp();
  const originalKey = env.geminiApiKey;
  const originalDaily = env.geminiDailyLimit;
  const originalUserDaily = env.geminiPerUserDailyLimit;

  afterEach(() => {
    env.geminiApiKey = originalKey;
    env.geminiDailyLimit = originalDaily;
    env.geminiPerUserDailyLimit = originalUserDaily;
    resetGeminiStateForTests();
    setSupabaseClientForTests(null);
    vi.restoreAllMocks();
  });

  it('GET /api/ai/status never leaks GEMINI_API_KEY and reports caps', async () => {
    env.geminiApiKey = 'secret-test-key-never-expose';
    const res = await request(app).get('/api/ai/status');
    expect(res.status).toBe(200);
    expect(res.body.configured).toBe(true);
    expect(res.body.dailyLimit).toBe(env.geminiDailyLimit);
    expect(JSON.stringify(res.body)).not.toContain('secret-test-key-never-expose');
  });

  it('protects AI summarize/briefing endpoints behind auth', async () => {
    const [sumRes, briefRes] = await Promise.all([
      request(app).post('/api/ai/summarize-article').send({ title: 'Test headline' }),
      request(app).post('/api/ai/briefing').send({ scope: 'tech' }),
    ]);
    expect(sumRes.status).toBe(401);
    expect(briefRes.status).toBe(401);
  });

  it('caches article summaries and enforces free-tier per-user daily cap', async () => {
    env.geminiApiKey = 'test-key';
    env.geminiDailyLimit = 10;
    env.geminiPerUserDailyLimit = 1;

    // Mock Supabase so the test never calls the network for ai_cache reads/writes
    setSupabaseClientForTests({
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
        upsert: async () => ({ data: null, error: null }),
      }),
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    bullets: ['First key takeaway', 'Second key takeaway'],
                    whyItMatters: 'Shows impact on developers.',
                  }),
                },
              ],
            },
          },
        ],
      }),
    });

    const first = await summarizeArticleWithGemini({
      article: { id: 'a-1', title: 'Article One', description: 'Body one', source: { name: 'HN' } },
      userId: 'u-1',
    });
    expect(first.cached).toBe(false);
    expect(first.bullets).toHaveLength(2);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][0]).toContain('generativelanguage.googleapis.com');
    expect(fetchSpy.mock.calls[0][1].headers['x-goog-api-key']).toBe('test-key');
    expect(getGeminiStatus('u-1').userRemainingToday).toBe(0);

    // Same article hits cache -> 0 extra API calls even though cap is reached
    const second = await summarizeArticleWithGemini({
      article: { id: 'a-1', title: 'Article One', description: 'Body one', source: { name: 'HN' } },
      userId: 'u-1',
    });
    expect(second.cached).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Different article should hit free-tier cap (429)
    await expect(
      summarizeArticleWithGemini({
        article: { id: 'a-2', title: 'Article Two', description: 'Body two', source: { name: 'HN' } },
        userId: 'u-1',
      })
    ).rejects.toMatchObject({ statusCode: 429, code: 'GEMINI_USER_LIMIT' });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('uses !inner join instead of huge article_id IN (...) lists for category/group news filtering (Warp fix)', async () => {
    const calls = [];
    const makeBuilder = (table, selectStr) => {
      const state = { table, selectStr, filters: [] };
      calls.push(state);
      const b = {
        eq: (k, v) => { state.filters.push(['eq', k, v]); return b; },
        in: (k, v) => { state.filters.push(['in', k, v]); return b; },
        not: (k, op, v) => { state.filters.push(['not', k, op, v]); return b; },
        ilike: (k, v) => { state.filters.push(['ilike', k, v]); return b; },
        or: (v) => { state.filters.push(['or', v]); return b; },
        gte: (k, v) => { state.filters.push(['gte', k, v]); return b; },
        order: () => b,
        range: () => b,
        then: (resolve) => {
          if (table === 'categories') {
            return resolve({ data: [{ id: 'cat-1' }, { id: 'cat-2' }], error: null });
          }
          if (table === 'articles') {
            return resolve({
              data: [
                {
                  id: 'art-1',
                  title: 'World News Item',
                  url: 'https://example.com/1',
                  scope: 'general',
                  sources: { id: 'src-1', name: 'BBC', scope: 'general' },
                  published_at: new Date().toISOString(),
                },
              ],
              count: 55,
              error: null,
            });
          }
          if (table === 'article_categories') {
            return resolve({
              data: [{ article_id: 'art-1', categories: { id: 'cat-1', name: 'World News', slug: 'world-news', group_name: 'General News' } }],
              error: null,
            });
          }
          return resolve({ data: [], error: null });
        },
      };
      return b;
    };

    setSupabaseClientForTests({
      from: (table) => ({
        select: (selectStr) => makeBuilder(table, selectStr),
      }),
    });

    const res = await request(app).get('/api/news?group=General%20News&page=2&limit=20');
    expect(res.status).toBe(200);
    expect(res.body.pagination).toEqual({
      page: 2,
      limit: 20,
      total: 55,
      totalPages: 3,
      hasPrev: true,
      hasNext: true,
    });
    expect(res.body.articles).toHaveLength(1);
    expect(res.body.articles[0].categories[0].slug).toBe('world-news');

    // Verify articles query used ac_filter:article_categories!inner and NEVER .in('id', [...])
    const articlesCall = calls.find((c) => c.table === 'articles');
    expect(articlesCall.selectStr).toContain('ac_filter:article_categories!inner(category_id)');
    expect(articlesCall.filters.find((f) => f[0] === 'in' && f[1] === 'id')).toBeUndefined();
    expect(articlesCall.filters.find((f) => f[0] === 'in' && f[1] === 'ac_filter.category_id')).toEqual([
      'in',
      'ac_filter.category_id',
      ['cat-1', 'cat-2'],
    ]);
  });
});
