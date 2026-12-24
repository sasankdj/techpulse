import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bookmark,
  Copy,
  Filter,
  Info,
  Loader2,
  Newspaper,
  Plus,
  RefreshCw,
  Rss,
  Search,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { ROUTE_TO_GROUP } from '../components/layout/navigation';
import { ArticleCard } from '../components/news/ArticleCard';
import { ArticleClusterModal } from '../components/news/ArticleClusterModal';
import { NewsScopeSwitch } from '../components/news/NewsScopeSwitch';
import { Pagination } from '../components/ui/Pagination';
import { Badge, Button, EmptyState, ErrorState, Skeleton } from '../components/ui/Primitives';
import type { Article, ArticleAiSummary, CustomFeed, NewsAiBriefing, NewsScope } from '../types';

export function NewsPage({ savedOnly = false }: { savedOnly?: boolean }) {
  const { topic } = useParams<{ topic?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const topicMeta = topic ? ROUTE_TO_GROUP[topic] : null;

  const [scope, setScope] = useState<NewsScope>(topicMeta?.defaultScope || 'all');
  const [q, setQ] = useState(searchParams.get('q') || '');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedSource, setSelectedSource] = useState('all');
  const [dateRange, setDateRange] = useState('all');
  const [sort, setSort] = useState(searchParams.get('sort') || 'latest');
  const [label, setLabel] = useState('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(Math.max(1, Number(searchParams.get('page')) || 1));
  const [pageSize, setPageSize] = useState(24);
  const [clusterId, setClusterId] = useState<string | null>(null);
  const [savingFeedName, setSavingFeedName] = useState('');
  const [showSaveFeedInput, setShowSaveFeedInput] = useState(false);
  const [aiBriefing, setAiBriefing] = useState<NewsAiBriefing | null>(null);
  const [aiSummaries, setAiSummaries] = useState<Record<string, ArticleAiSummary | null>>({});
  const [aiLoadingId, setAiLoadingId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedCategory('all');
    setPage(Math.max(1, Number(searchParams.get('page')) || 1));
    setAiBriefing(null);
    if (topicMeta?.defaultScope) {
      setScope(topicMeta.defaultScope);
    } else if (!topic) {
      setScope('all');
    }
    const urlQ = searchParams.get('q');
    if (urlQ !== null) setQ(urlQ);
    const urlSort = searchParams.get('sort');
    if (urlSort) setSort(urlSort);
    const urlScope = searchParams.get('scope');
    if (urlScope === 'tech' || urlScope === 'general' || urlScope === 'all') {
      setScope(urlScope);
    }
  }, [topic, savedOnly, searchParams]);

  const { data: aiStatus, refetch: refetchAiStatus } = useQuery({
    queryKey: ['ai-status'],
    queryFn: () => api.getAiStatus(),
    staleTime: 60000,
  });

  const { data: categoriesData } = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.getCategories(),
  });

  const { data: sourcesData } = useQuery({
    queryKey: ['sources'],
    queryFn: () => api.getSources(),
  });

  const { data: settingsData } = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.getSettings(),
  });

  const customFeeds: CustomFeed[] = settingsData?.profile?.custom_feeds || [];

  const visibleCategories = (categoriesData?.categories || []).filter((c) => {
    if (topicMeta) return c.group_name === topicMeta.groupName;
    if (scope === 'tech') return (c.scope || 'tech') === 'tech';
    if (scope === 'general') return c.scope === 'general';
    return true;
  });

  const visibleSources = (sourcesData?.sources || []).filter((s) =>
    scope === 'all' ? true : (s.scope || 'tech') === scope
  );

  const queryKeyParams = {
    scope: !topicMeta && scope !== 'all' ? scope : topicMeta?.defaultScope || undefined,
    q: q.trim() || undefined,
    category: selectedCategory !== 'all' ? selectedCategory : undefined,
    group: selectedCategory === 'all' && topicMeta ? topicMeta.groupName : undefined,
    source: selectedSource !== 'all' ? selectedSource : undefined,
    dateRange: dateRange !== 'all' ? dateRange : undefined,
    sort,
    label: label !== 'all' ? label : undefined,
    bookmarked: savedOnly ? 'true' : undefined,
    unread: unreadOnly ? 'true' : undefined,
    page: String(page),
    limit: String(pageSize),
  };

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['news', queryKeyParams],
    queryFn: () => api.getNews(queryKeyParams),
    placeholderData: (prev) => prev,
  });

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    const nextParams = new URLSearchParams(searchParams);
    if (nextPage > 1) nextParams.set('page', String(nextPage));
    else nextParams.delete('page');
    setSearchParams(nextParams, { replace: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const resetToFirstPage = () => {
    setPage(1);
    if (searchParams.has('page')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('page');
      setSearchParams(nextParams, { replace: true });
    }
  };

  const briefingMutation = useMutation({
    mutationFn: () =>
      api.generateAiBriefing({
        scope: !topicMeta ? scope : topicMeta.defaultScope || 'all',
        category: selectedCategory !== 'all' ? selectedCategory : undefined,
        group: selectedCategory === 'all' && topicMeta ? topicMeta.groupName : undefined,
      }),
    onSuccess: (res) => {
      setAiBriefing(res.briefing);
      refetchAiStatus();
      queryClient.invalidateQueries({ queryKey: ['ai-status'] });
      toast({
        title: res.briefing.cached ? 'AI Briefing loaded (cached — 0 quota used)' : 'AI Briefing ready',
        description: `Remaining today: ${res.briefing.quota?.userRemainingToday ?? '?'}/${res.briefing.quota?.userDailyLimit ?? '?'}`,
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      toast({ title: 'AI Briefing unavailable', description: err.message, variant: 'error' });
    },
  });

  const handleAiSummarizeArticle = async (article: Article) => {
    // Toggle hide if already displayed
    if (aiSummaries[article.id]) {
      setAiSummaries((prev) => ({ ...prev, [article.id]: null }));
      return;
    }
    setAiLoadingId(article.id);
    try {
      const res = await api.summarizeArticle({
        articleId: article.id,
        title: article.title,
        description: article.content_excerpt || article.description,
        sourceName: article.source?.name,
      });
      setAiSummaries((prev) => ({ ...prev, [article.id]: res.summary }));
      refetchAiStatus();
      queryClient.invalidateQueries({ queryKey: ['ai-status'] });
    } catch (err) {
      toast({
        title: 'AI Summary unavailable',
        description: (err as Error).message,
        variant: 'error',
      });
    } finally {
      setAiLoadingId(null);
    }
  };

  const handleSaveBriefingToNotes = () => {
    if (!aiBriefing) return;
    const content = [
      aiBriefing.bullets.map((b) => `• ${b}`).join('\n'),
      aiBriefing.watchNext ? `\nWatch next: ${aiBriefing.watchNext}` : '',
      `\n---\n${aiBriefing.disclaimer}`,
    ].join('\n');
    api
      .createNote({
        title: `AI Briefing: ${aiBriefing.headline}`,
        content,
        tags: ['ai-briefing', aiBriefing.scope],
        color: 'indigo',
      })
      .then(() => {
        queryClient.invalidateQueries({ queryKey: ['notes'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
        toast({ title: 'Briefing saved to Notes', variant: 'success' });
      })
      .catch((err: Error) => {
        toast({ title: 'Could not save note', description: err.message, variant: 'error' });
      });
  };

  const articleStateMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: { is_read?: boolean; is_bookmarked?: boolean } }) =>
      api.updateArticleState(id, patch),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['news'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
    },
  });

  const saveToNoteMutation = useMutation({
    mutationFn: (article: Article) =>
      api.createNote({
        title: article.title,
        content:
          `${article.content_excerpt || article.description || ''}\n\n` +
          `Source: ${article.source?.name || 'News'}\n` +
          `Link: ${article.url}`,
        tags: [
          article.scope === 'general' ? 'general-news' : 'tech-news',
          ...(article.categories || []).slice(0, 2).map((c) => c.slug),
        ],
        color: article.scope === 'general' ? 'emerald' : 'indigo',
        linked_article_id: /^[0-9a-f-]{36}$/i.test(article.id) ? article.id : null,
        linked_article_title: article.title,
        linked_article_url: article.url,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notes'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      toast({ title: 'Saved to Notes', description: 'Find it anytime in your Notes page.', variant: 'success' });
    },
    onError: (err: Error) => {
      toast({ title: 'Could not save note', description: err.message, variant: 'error' });
    },
  });

  const createTaskFromArticleMutation = useMutation({
    mutationFn: (article: Article) =>
      api.createTask({
        title: `Read: ${article.title.slice(0, 140)}`,
        description: `${article.source?.name || 'News'} — ${article.url}`,
        priority: article.importance_label === 'Breaking' ? 'high' : 'medium',
        category: 'Reading',
        status: 'todo',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      toast({ title: 'Added to Tasks', variant: 'success' });
    },
    onError: (err: Error) => {
      toast({ title: 'Could not create task', description: err.message, variant: 'error' });
    },
  });

  const saveCustomFeedsMutation = useMutation({
    mutationFn: (feeds: CustomFeed[]) => api.updateProfile({ custom_feeds: feeds }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (err: Error) => {
      toast({ title: 'Could not save custom feed', description: err.message, variant: 'error' });
    },
  });

  const refreshMutation = useMutation({
    mutationFn: () => api.refreshNewsFeeds(),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['news'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      if ((res.result.sourcesProcessed ?? res.result.sourcesSucceeded) === 0) {
        toast({
          title: 'No RSS sources configured in Supabase',
          description:
            'Run migration 20261117000003_seed_categories_and_sources.sql and 20261222000001_v2_features.sql in Supabase SQL Editor.',
          variant: 'error',
        });
        return;
      }
      toast({
        title: 'Feeds updated',
        description: `${res.result.articlesInserted} new articles indexed from ${res.result.sourcesSucceeded} feeds.`,
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      toast({ title: 'Could not refresh feeds', description: err.message, variant: 'error' });
    },
  });

  const handleSaveCurrentCustomFeed = () => {
    const trimmed = savingFeedName.trim();
    if (!trimmed) return;
    const newFeed: CustomFeed = {
      id: `cf-${Date.now()}`,
      name: trimmed,
      scope,
      categories: selectedCategory !== 'all' ? [selectedCategory] : [],
      q: q.trim(),
    };
    saveCustomFeedsMutation.mutate([...customFeeds, newFeed]);
    setSavingFeedName('');
    setShowSaveFeedInput(false);
    toast({ title: `Saved custom feed "${trimmed}"`, variant: 'success' });
  };

  const applyCustomFeed = (feed: CustomFeed) => {
    setScope(feed.scope);
    setSelectedCategory(feed.categories?.[0] || 'all');
    setQ(feed.q || '');
    resetToFirstPage();
  };

  const deleteCustomFeed = (id: string) => {
    saveCustomFeedsMutation.mutate(customFeeds.filter((f) => f.id !== id));
  };

  const clearFilters = () => {
    setQ('');
    setSelectedCategory('all');
    setSelectedSource('all');
    setDateRange('all');
    setLabel('all');
    setUnreadOnly(false);
    setSort('latest');
    setPage(1);
    if (!topicMeta) setScope('all');
    setSearchParams({});
  };

  const hasActiveFilters =
    Boolean(q) ||
    selectedCategory !== 'all' ||
    selectedSource !== 'all' ||
    dateRange !== 'all' ||
    label !== 'all' ||
    unreadOnly;

  const pageTitle = savedOnly
    ? 'Saved Articles'
    : topicMeta
    ? topicMeta.title
    : scope === 'tech'
    ? 'Technology News'
    : scope === 'general'
    ? 'General & World News'
    : 'All News (Tech & General)';

  const pageSubtitle = savedOnly
    ? 'Your bookmarked stories — preserved across feed updates.'
    : topicMeta
    ? topicMeta.subtitle
    : 'Switch between Tech, General, or All news. Customize sources like Times of India or save custom topic feeds.';

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{pageTitle}</h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{pageSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!savedOnly && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => briefingMutation.mutate()}
              disabled={briefingMutation.isPending || (aiStatus ? !aiStatus.configured : false)}
              title={
                aiStatus?.configured
                  ? `Generate cached AI briefing (${aiStatus.userRemainingToday}/${aiStatus.userDailyLimit} left today)`
                  : 'Set GEMINI_API_KEY on backend to enable optional free-tier AI briefing'
              }
            >
              {briefingMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
              )}
              AI Brief
              {aiStatus?.configured && (
                <span className="ml-0.5 font-mono text-[10px] text-zinc-400">
                  {aiStatus.userRemainingToday}/{aiStatus.userDailyLimit}
                </span>
              )}
            </Button>
          )}
          <Link to="/sources">
            <Button variant="secondary" size="sm">
              <Rss className="h-3.5 w-3.5" />
              Sources
            </Button>
          </Link>
          <Button
            variant="primary"
            size="sm"
            onClick={() => refreshMutation.mutate()}
            disabled={refreshMutation.isPending}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshMutation.isPending ? 'animate-spin' : ''}`} />
            Sync Feeds
          </Button>
        </div>
      </div>

      {/* Expandable Cached Gemini AI Briefing */}
      {aiBriefing && (
        <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-4 space-y-2.5 animate-fade-in">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-500 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{aiBriefing.headline}</h2>
                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                  <Badge variant="indigo">{aiBriefing.model}</Badge>
                  {aiBriefing.cached && <Badge variant="emerald">Cached · 0 quota</Badge>}
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Based on top {aiBriefing.headlinesCount} headlines
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  const text = [
                    aiBriefing.headline,
                    ...aiBriefing.bullets.map((b) => `• ${b}`),
                    aiBriefing.watchNext ? `Watch next: ${aiBriefing.watchNext}` : '',
                  ]
                    .filter(Boolean)
                    .join('\n');
                  navigator.clipboard?.writeText(text);
                  toast({ title: 'Briefing copied', variant: 'success' });
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </Button>
              <Button variant="ghost" size="sm" onClick={handleSaveBriefingToNotes}>
                <StickyNote className="h-3.5 w-3.5" />
                Save Note
              </Button>
              <Button variant="ghost" size="icon" onClick={() => setAiBriefing(null)} aria-label="Close briefing">
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          <ul className="list-disc pl-5 space-y-1 text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
            {aiBriefing.bullets.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>

          {aiBriefing.watchNext && (
            <p className="text-xs text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 rounded-lg px-3 py-2">
              <span className="font-semibold">Watch next:</span> {aiBriefing.watchNext}
            </p>
          )}

          <p className="text-[10px] text-zinc-500 dark:text-zinc-400">{aiBriefing.disclaimer}</p>
        </div>
      )}

      {/* Scope Switch + Custom Saved Feeds */}
      {!topicMeta && (
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <NewsScopeSwitch
              value={scope}
              onChange={(next) => {
                setScope(next);
                setSelectedCategory('all');
                setSelectedSource('all');
                setAiBriefing(null);
                resetToFirstPage();
              }}
            />

            {customFeeds.map((cf) => (
              <span
                key={cf.id}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-xs text-indigo-600 dark:text-indigo-300"
              >
                <button type="button" onClick={() => applyCustomFeed(cf)} className="font-medium hover:underline">
                  {cf.name}
                </button>
                <button
                  type="button"
                  onClick={() => deleteCustomFeed(cf.id)}
                  className="text-indigo-400 hover:text-rose-500 ml-0.5"
                  aria-label={`Remove ${cf.name}`}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>

          {!savedOnly && (
            showSaveFeedInput ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={savingFeedName}
                  onChange={(e) => setSavingFeedName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveCurrentCustomFeed();
                  }}
                  placeholder="Feed name (e.g. India + AI)"
                  className="h-8 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#111114] px-2.5 text-xs focus:outline-none focus:border-indigo-500"
                />
                <Button size="sm" variant="primary" onClick={handleSaveCurrentCustomFeed}>
                  Save
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setShowSaveFeedInput(false)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setShowSaveFeedInput(true)}>
                <Plus className="h-3.5 w-3.5" />
                Save Custom Feed
              </Button>
            )
          )}
        </div>
      )}

      {/* Filter Bar */}
      <div className="rounded-xl border border-zinc-200 dark:border-[#222228] bg-white dark:bg-[#111114] p-3.5 space-y-3">
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                resetToFirstPage();
              }}
              placeholder="Search headlines, descriptions, or sources..."
              className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0b0e] pl-8 pr-3 text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex flex-wrap gap-2">
            <select
              value={selectedSource}
              onChange={(e) => {
                setSelectedSource(e.target.value);
                resetToFirstPage();
              }}
              aria-label="Filter by source"
              className="h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0b0e] px-2.5 text-xs focus:outline-none focus:border-indigo-500"
            >
              <option value="all">All Sources ({visibleSources.length})</option>
              {visibleSources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              value={dateRange}
              onChange={(e) => {
                setDateRange(e.target.value);
                resetToFirstPage();
              }}
              aria-label="Filter by date"
              className="h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0b0e] px-2.5 text-xs focus:outline-none focus:border-indigo-500"
            >
              <option value="all">Any Time</option>
              <option value="24h">Last 24h</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>

            <select
              value={label}
              onChange={(e) => {
                setLabel(e.target.value);
                resetToFirstPage();
              }}
              aria-label="Filter by importance"
              className="h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0b0e] px-2.5 text-xs focus:outline-none focus:border-indigo-500"
            >
              <option value="all">All Signals</option>
              <option value="Breaking">Breaking</option>
              <option value="Trending">Trending</option>
              <option value="Important">Important</option>
              <option value="General">General</option>
            </select>

            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                resetToFirstPage();
              }}
              aria-label="Sort order"
              className="h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0b0e] px-2.5 text-xs focus:outline-none focus:border-indigo-500"
            >
              <option value="latest">Latest First</option>
              <option value="important">Most Important First</option>
            </select>
          </div>
        </div>

        {/* Category Pills + Unread Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
            <Filter className="h-3.5 w-3.5 text-zinc-400 shrink-0 mr-0.5" />
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('all');
                resetToFirstPage();
              }}
              className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                selectedCategory === 'all'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-zinc-100 dark:bg-[#18181f] text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              All
            </button>
            {visibleCategories.map((cat) => (
              <button
                key={cat.slug}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat.slug);
                  resetToFirstPage();
                }}
                className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  selectedCategory === cat.slug
                    ? 'bg-indigo-600 text-white'
                    : 'bg-zinc-100 dark:bg-[#18181f] text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer">
              <input
                type="checkbox"
                checked={unreadOnly}
                onChange={(e) => {
                  setUnreadOnly(e.target.checked);
                  resetToFirstPage();
                }}
                className="rounded border-zinc-400 text-indigo-600 focus:ring-indigo-500"
              />
              Unread only
            </label>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 text-xs text-rose-500 hover:underline"
              >
                <X className="h-3 w-3" /> Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Transparency Note & Total Count */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400 px-1">
        <div className="flex items-center gap-2">
          <Info className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
          <span>
            Feeds refresh every 15m. Ranking is free &amp; rule-based; optional Gemini AI summaries are on-demand &amp; cached.
          </span>
        </div>
        {data?.pagination && data.pagination.total > 0 && (
          <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
            Page {data.pagination.page} of {Math.max(1, data.pagination.totalPages)} ·{' '}
            {data.pagination.total.toLocaleString()} total
          </span>
        )}
      </div>

      {/* Articles Grid */}
      {error ? (
        <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
      ) : isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-48" />
          ))}
        </div>
      ) : (data?.articles || []).length === 0 ? (
        <EmptyState
          icon={savedOnly ? <Bookmark className="h-5 w-5" /> : <Newspaper className="h-5 w-5" />}
          title={savedOnly ? 'No saved articles yet' : 'No matching articles'}
          description={
            savedOnly
              ? 'Click the Bookmark button on any article to save it for later reading.'
              : 'Try broadening your filters, adding custom sources like Times of India, or syncing RSS feeds.'
          }
          action={
            hasActiveFilters ? (
              <Button variant="secondary" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : !savedOnly ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => refreshMutation.mutate()}
                disabled={refreshMutation.isPending}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshMutation.isPending ? 'animate-spin' : ''}`} />
                {refreshMutation.isPending ? 'Fetching RSS Feeds...' : 'Fetch Latest RSS Now'}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          <div className={`grid grid-cols-1 md:grid-cols-2 gap-4 transition-opacity ${isFetching ? 'opacity-70' : ''}`}>
            {(data?.articles || []).map((article) => (
              <ArticleCard
                key={article.id}
                article={article}
                onOpenCluster={(cid) => setClusterId(cid)}
                onSaveToNote={(a) => saveToNoteMutation.mutate(a)}
                onCreateTask={(a) => createTaskFromArticleMutation.mutate(a)}
                onAiSummarize={aiStatus?.configured ? handleAiSummarizeArticle : undefined}
                aiSummary={aiSummaries[article.id] || null}
                aiLoading={aiLoadingId === article.id}
                onToggleBookmark={(a) =>
                  articleStateMutation.mutate({
                    id: a.id,
                    patch: { is_bookmarked: !a.is_bookmarked },
                  })
                }
                onToggleRead={(a) =>
                  articleStateMutation.mutate({ id: a.id, patch: { is_read: !a.is_read } })
                }
              />
            ))}
          </div>

          {data?.pagination && (
            <Pagination
              page={data.pagination.page}
              limit={data.pagination.limit}
              total={data.pagination.total}
              totalPages={data.pagination.totalPages}
              isLoading={isFetching}
              onPageChange={handlePageChange}
              onLimitChange={(nextLimit) => {
                setPageSize(nextLimit);
                resetToFirstPage();
              }}
            />
          )}
        </div>
      )}

      <ArticleClusterModal clusterId={clusterId} onClose={() => setClusterId(null)} />
    </div>
  );
}
