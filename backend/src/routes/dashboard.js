import { Router } from 'express';
import { requireSupabase } from '../config/supabase.js';
import { optionalAuth } from '../middleware/auth.js';

const router = Router();

router.get('/stats', optionalAuth, async (req, res, next) => {
  try {
    const supabase = requireSupabase();
    const scope = req.query.scope === 'tech' || req.query.scope === 'general' ? req.query.scope : 'all';
    const since24h = new Date(Date.now() - 24 * 3600000).toISOString();

    let totalQuery = supabase.from('articles').select('id', { count: 'exact', head: true });
    let last24hQuery = supabase.from('articles').select('id', { count: 'exact', head: true }).gte('published_at', since24h);
    let breakingCountQuery = supabase
      .from('articles')
      .select('id', { count: 'exact', head: true })
      .in('importance_label', ['Breaking', 'Trending'])
      .gte('published_at', since24h);

    let breakingQuery = supabase
      .from('articles')
      .select('id, title, url, description, content_excerpt, image_url, scope, importance_score, importance_label, published_at, corroboration_count, cluster_id, sources(id, name, website_url, favicon_url, scope), article_categories(categories(id, name, slug, group_name))')
      .in('importance_label', ['Breaking', 'Trending', 'Important'])
      .order('importance_score', { ascending: false })
      .order('published_at', { ascending: false })
      .limit(6);

    let latestQuery = supabase
      .from('articles')
      .select('id, title, url, description, content_excerpt, image_url, scope, importance_score, importance_label, published_at, corroboration_count, cluster_id, sources(id, name, website_url, favicon_url, scope), article_categories(categories(id, name, slug, group_name))')
      .order('published_at', { ascending: false })
      .limit(8);

    if (scope !== 'all') {
      totalQuery = totalQuery.eq('scope', scope);
      last24hQuery = last24hQuery.eq('scope', scope);
      breakingCountQuery = breakingCountQuery.eq('scope', scope);
      breakingQuery = breakingQuery.eq('scope', scope);
      latestQuery = latestQuery.eq('scope', scope);
    }

    const [
      { count: totalArticles },
      { count: last24hArticles },
      { count: breakingCount },
      { count: activeSources },
      { data: lastSourceRow },
      breakingRes,
      latestRes,
    ] = await Promise.all([
      totalQuery,
      last24hQuery,
      breakingCountQuery,
      supabase.from('sources').select('id', { count: 'exact', head: true }).eq('enabled', true),
      supabase
        .from('sources')
        .select('last_success_at')
        .not('last_success_at', 'is', null)
        .order('last_success_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      breakingQuery,
      latestQuery,
    ]);

    let breakingNews = breakingRes.data;
    let latestNews = latestRes.data;

    // Fallback if v2 migration hasn't added `scope` column yet
    if (
      (breakingRes.error && String(breakingRes.error.message).includes('scope')) ||
      (latestRes.error && String(latestRes.error.message).includes('scope'))
    ) {
      const [b2, l2] = await Promise.all([
        supabase
          .from('articles')
          .select('id, title, url, description, content_excerpt, image_url, importance_score, importance_label, published_at, corroboration_count, cluster_id, sources(id, name, website_url, favicon_url), article_categories(categories(id, name, slug, group_name))')
          .in('importance_label', ['Breaking', 'Trending', 'Important'])
          .order('importance_score', { ascending: false })
          .order('published_at', { ascending: false })
          .limit(6),
        supabase
          .from('articles')
          .select('id, title, url, description, content_excerpt, image_url, importance_score, importance_label, published_at, corroboration_count, cluster_id, sources(id, name, website_url, favicon_url), article_categories(categories(id, name, slug, group_name))')
          .order('published_at', { ascending: false })
          .limit(8),
      ]);
      breakingNews = b2.data;
      latestNews = l2.data;
    }

    const stateMap = new Map();
    const allCardIds = Array.from(
      new Set([...(breakingNews || []), ...(latestNews || [])].map((a) => a.id))
    );
    if (req.user && allCardIds.length > 0) {
      const { data: userStates } = await supabase
        .from('user_articles')
        .select('article_id, is_read, is_bookmarked')
        .eq('user_id', req.user.id)
        .in('article_id', allCardIds);
      for (const st of userStates || []) {
        stateMap.set(st.article_id, st);
      }
    }

    const formatDashboardArticle = (row) => {
      const st = stateMap.get(row.id) || { is_read: false, is_bookmarked: false };
      return {
        ...row,
        scope: row.scope || row.sources?.scope || 'tech',
        source: row.sources || null,
        importance_score: Number(row.importance_score || 0),
        categories: (row.article_categories || []).map((ac) => ac.categories).filter(Boolean),
        is_read: Boolean(st.is_read),
        is_bookmarked: Boolean(st.is_bookmarked),
      };
    };

    let taskStats = { total: 0, completed: 0, pending: 0, overdue: 0, completionPercentage: 0 };
    let todayTasks = [];
    let upcomingReminders = [];
    let notificationStatus = {
      browserEnabled: false,
      telegramEnabled: false,
      digestTime: '08:00',
      timezone: 'Asia/Kolkata',
      newsAlertScope: 'all',
    };
    let bookmarkedCount = 0;
    let notesCount = 0;
    let recentNotes = [];
    let linksCount = 0;
    let recentLinks = [];

    if (req.user) {
      const [{ data: tasks }, { data: reminders }, { data: prefs }, { count: savedCount }, notesRes, linksRes] =
        await Promise.all([
          supabase.from('tasks').select('*').eq('user_id', req.user.id).order('due_at', { ascending: true }),
          supabase
            .from('reminders')
            .select('*')
            .eq('user_id', req.user.id)
            .eq('is_active', true)
            .eq('is_completed', false)
            .order('remind_at', { ascending: true })
            .limit(6),
          supabase.from('notification_preferences').select('*').eq('user_id', req.user.id).maybeSingle(),
          supabase
            .from('user_articles')
            .select('article_id', { count: 'exact', head: true })
            .eq('user_id', req.user.id)
            .eq('is_bookmarked', true),
          supabase
            .from('notes')
            .select('id, title, content, color, is_pinned, updated_at', { count: 'exact' })
            .eq('user_id', req.user.id)
            .eq('is_archived', false)
            .order('is_pinned', { ascending: false })
            .order('updated_at', { ascending: false })
            .limit(4),
          supabase
            .from('saved_links')
            .select('id, title, url, group_name, favicon_url, is_pinned', { count: 'exact' })
            .eq('user_id', req.user.id)
            .order('is_pinned', { ascending: false })
            .order('created_at', { ascending: false })
            .limit(6),
        ]);

      const now = new Date();
      const endOfToday = new Date(now);
      endOfToday.setHours(23, 59, 59, 999);

      const list = (tasks || []).map((t) =>
        t.status !== 'completed' && t.due_at && new Date(t.due_at).getTime() < now.getTime()
          ? { ...t, status: 'overdue' }
          : t
      );

      const total = list.length;
      const completed = list.filter((t) => t.status === 'completed').length;
      const overdue = list.filter((t) => t.status === 'overdue').length;
      taskStats = {
        total,
        completed,
        pending: total - completed,
        overdue,
        completionPercentage: total > 0 ? Math.round((completed / total) * 100) : 0,
      };

      todayTasks = list
        .filter((t) => t.status !== 'completed' && (!t.due_at || new Date(t.due_at).getTime() <= endOfToday.getTime()))
        .slice(0, 6);

      upcomingReminders = reminders || [];
      bookmarkedCount = savedCount || 0;
      notesCount = notesRes?.error ? 0 : notesRes?.count || 0;
      recentNotes = notesRes?.error ? [] : notesRes?.data || [];
      linksCount = linksRes?.error ? 0 : linksRes?.count || 0;
      recentLinks = linksRes?.error ? [] : linksRes?.data || [];

      if (prefs) {
        notificationStatus = {
          browserEnabled: Boolean(prefs.browser_enabled),
          telegramEnabled: Boolean(prefs.telegram_enabled),
          hourlyNewsEnabled: Boolean(prefs.hourly_news_enabled),
          dailyDigestEnabled: Boolean(prefs.daily_digest_enabled),
          digestTime: prefs.digest_time || '08:00',
          timezone: prefs.timezone || 'Asia/Kolkata',
          newsAlertScope: prefs.news_alert_scope || 'all',
        };
      }
    }

    res.json({
      scope,
      news: {
        totalArticles: totalArticles || 0,
        last24hArticles: last24hArticles || 0,
        breakingOrTrending24h: breakingCount || 0,
        activeSources: activeSources || 0,
        bookmarkedCount,
        lastSyncedAt: lastSourceRow?.last_success_at || null,
      },
      breakingNews: (breakingNews || []).map(formatDashboardArticle),
      latestNews: (latestNews || []).map(formatDashboardArticle),
      tasks: {
        stats: taskStats,
        today: todayTasks,
      },
      reminders: {
        upcoming: upcomingReminders,
      },
      notes: {
        count: notesCount,
        recent: recentNotes,
      },
      links: {
        count: linksCount,
        recent: recentLinks,
      },
      notifications: notificationStatus,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
