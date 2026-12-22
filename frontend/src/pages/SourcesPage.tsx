import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Edit3,
  ExternalLink,
  Plus,
  RefreshCw,
  Rss,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { formatRelativeTime } from '../lib/utils';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Modal,
  Skeleton,
  Toggle,
} from '../components/ui/Primitives';
import type { DiscoveredFeed, FeedPreview, Source, SourcePreset, SourceScope } from '../types';

const SOURCE_CATEGORIES = [
  'India News',
  'World News',
  'Business & Economy',
  'Politics',
  'Sports',
  'Entertainment',
  'Health & Lifestyle',
  'Education & Careers',
  'Artificial Intelligence',
  'Machine Learning',
  'Large Language Models',
  'Programming',
  'Web Development',
  'Startups',
  'Big Tech',
  'Cybersecurity',
  'Cloud Computing',
  'DevOps',
  'Open Source',
  'Hardware',
  'Mobile Technology',
  'Gadgets',
  'Space Technology',
  'Science',
  'Gaming',
];

export function SourcesPage() {
  const [filter, setFilter] = useState<'all' | 'tech' | 'general' | 'custom' | 'errors'>('all');
  const [q, setQ] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Source | null>(null);
  const [presetsOpen, setPresetsOpen] = useState(false);

  // Add/Edit form state
  const [discoverUrl, setDiscoverUrl] = useState('');
  const [discoveredFeeds, setDiscoveredFeeds] = useState<DiscoveredFeed[]>([]);
  const [preview, setPreview] = useState<FeedPreview | null>(null);
  const [name, setName] = useState('');
  const [feedUrl, setFeedUrl] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [category, setCategory] = useState('India News');
  const [scope, setScope] = useState<SourceScope>('general');
  const [reliability, setReliability] = useState(84);
  const [fetchNow, setFetchNow] = useState(true);

  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['sources'],
    queryFn: () => api.getSources(),
  });

  const { data: presetsData } = useQuery({
    queryKey: ['source-presets'],
    queryFn: () => api.getSourcePresets(),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['sources'] });
    queryClient.invalidateQueries({ queryKey: ['news'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
  };

  const openCreateModal = () => {
    setEditing(null);
    setDiscoverUrl('');
    setDiscoveredFeeds([]);
    setPreview(null);
    setName('');
    setFeedUrl('');
    setWebsiteUrl('');
    setCategory('India News');
    setScope('general');
    setReliability(84);
    setFetchNow(true);
    setModalOpen(true);
  };

  const openEditModal = (src: Source) => {
    setEditing(src);
    setDiscoverUrl('');
    setDiscoveredFeeds([]);
    setPreview(null);
    setName(src.name);
    setFeedUrl(src.feed_url);
    setWebsiteUrl(src.website_url);
    setCategory(src.category || 'General');
    setScope(src.scope || 'tech');
    setReliability(src.reliability_score ?? 80);
    setFetchNow(false);
    setModalOpen(true);
  };

  const discoverMutation = useMutation({
    mutationFn: (url: string) => api.discoverFeeds(url),
    onSuccess: (res) => {
      setDiscoveredFeeds(res.feeds || []);
      if (res.feeds?.length > 0) {
        setWebsiteUrl(res.websiteUrl);
        toast({
          title: `Found ${res.feeds.length} RSS feed(s)`,
          description: 'Select a feed below to auto-fill details.',
          variant: 'success',
        });
      } else {
        toast({
          title: 'No RSS feed auto-detected',
          description: 'Try pasting the site’s direct RSS/Atom XML URL below.',
          variant: 'info',
        });
      }
    },
    onError: (err: Error) => {
      toast({ title: 'Discovery failed', description: err.message, variant: 'error' });
    },
  });

  const testFeedMutation = useMutation({
    mutationFn: (url: string) => api.testFeedUrl(url),
    onSuccess: (res) => {
      setPreview(res.preview);
      if (!name.trim() && res.preview.title) setName(res.preview.title);
      if (!websiteUrl.trim() && res.preview.link) setWebsiteUrl(res.preview.link);
      toast({
        title: 'Feed verified!',
        description: `Parsed ${res.preview.itemCount} live items from "${res.preview.title}".`,
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      setPreview(null);
      toast({ title: 'Invalid feed', description: err.message, variant: 'error' });
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: Partial<Source> & { fetch_now?: boolean }) => api.createSource(payload),
    onSuccess: (res) => {
      invalidate();
      setModalOpen(false);
      toast({
        title: 'Source added',
        description:
          res.ingestResult && 'articlesInserted' in res.ingestResult
            ? `Fetched ${res.ingestResult.articlesInserted} articles immediately.`
            : 'Saved successfully.',
        variant: 'success',
      });
    },
    onError: (err: Error) => toast({ title: 'Could not add source', description: err.message, variant: 'error' }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<Source> }) => api.updateSource(id, patch),
    onSuccess: () => {
      invalidate();
      setModalOpen(false);
      toast({ title: 'Source updated', variant: 'success' });
    },
    onError: (err: Error) => toast({ title: 'Update failed', description: err.message, variant: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteSource(id),
    onSuccess: () => {
      invalidate();
      toast({ title: 'Source removed', variant: 'info' });
    },
    onError: (err: Error) => toast({ title: 'Delete failed', description: err.message, variant: 'error' }),
  });

  const fetchOneMutation = useMutation({
    mutationFn: (id: string) => api.fetchSourceNow(id),
    onSuccess: (res) => {
      invalidate();
      toast({
        title: 'Source synced',
        description: `Imported ${res.result.articlesInserted ?? 0} new articles from ${res.result.source || 'feed'}.`,
        variant: 'success',
      });
    },
    onError: (err: Error) => toast({ title: 'Fetch failed', description: err.message, variant: 'error' }),
  });

  const quickAddPreset = (preset: SourcePreset) => {
    createMutation.mutate({
      name: preset.name,
      feed_url: preset.feed_url,
      website_url: preset.website_url,
      favicon_url: preset.favicon_url,
      category: preset.category,
      scope: preset.scope,
      reliability_score: preset.reliability_score,
      enabled: true,
      fetch_now: true,
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !feedUrl.trim()) return;

    if (editing) {
      updateMutation.mutate({
        id: editing.id,
        patch: {
          name: name.trim(),
          feed_url: feedUrl.trim(),
          website_url: websiteUrl.trim() || undefined,
          category,
          scope,
          reliability_score: reliability,
        },
      });
    } else {
      createMutation.mutate({
        name: name.trim(),
        feed_url: feedUrl.trim(),
        website_url: websiteUrl.trim() || undefined,
        category,
        scope,
        reliability_score: reliability,
        enabled: true,
        fetch_now: fetchNow,
      });
    }
  };

  const allSources = data?.sources || [];
  const existingFeedUrls = new Set(allSources.map((s) => s.feed_url.toLowerCase()));

  const filtered = allSources.filter((src) => {
    const srcScope = src.scope || 'tech';
    if (filter === 'tech' && srcScope !== 'tech') return false;
    if (filter === 'general' && srcScope !== 'general') return false;
    if (filter === 'custom' && !src.is_custom) return false;
    if (filter === 'errors' && !src.last_error) return false;
    if (q.trim()) {
      const term = q.trim().toLowerCase();
      return (
        src.name.toLowerCase().includes(term) ||
        src.feed_url.toLowerCase().includes(term) ||
        (src.category || '').toLowerCase().includes(term)
      );
    }
    return true;
  });

  const techCount = allSources.filter((s) => (s.scope || 'tech') === 'tech').length;
  const generalCount = allSources.filter((s) => s.scope === 'general').length;
  const errorCount = allSources.filter((s) => Boolean(s.last_error)).length;

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">News Sources & Custom Feeds</h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Customize Tech & General sources, add Times of India, BBC, The Hindu, or auto-discover any RSS website.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setPresetsOpen(true)}>
            <Sparkles className="h-3.5 w-3.5" />
            Quick-Add Presets
          </Button>
          <Button variant="primary" size="sm" onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            Add Custom Source
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-3.5">
          <p className="text-[11px] text-zinc-500">Total Sources</p>
          <p className="text-xl font-semibold font-mono mt-1">{allSources.length}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-zinc-500">Tech Sources</p>
          <p className="text-xl font-semibold font-mono text-sky-500 mt-1">{techCount}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-zinc-500">General / World / India</p>
          <p className="text-xl font-semibold font-mono text-emerald-500 mt-1">{generalCount}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-zinc-500">Fetch Errors</p>
          <p className={`text-xl font-semibold font-mono mt-1 ${errorCount > 0 ? 'text-rose-500' : 'text-zinc-400'}`}>
            {errorCount}
          </p>
        </Card>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'tech', label: 'Tech' },
              { id: 'general', label: 'General' },
              { id: 'custom', label: 'Custom' },
              { id: 'errors', label: `Errors (${errorCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === tab.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white dark:bg-[#111114] border border-zinc-200 dark:border-[#222228] text-zinc-600 dark:text-zinc-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative sm:w-64">
          <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search sources..."
            className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] pl-8 pr-3 text-xs focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Source Cards */}
      {error ? (
        <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
      ) : isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Rss className="h-5 w-5" />}
          title="No sources match this filter"
          description="Add custom websites like Times of India, The Hindu, or BBC News using presets or auto-discovery."
          action={
            <Button variant="primary" size="sm" onClick={() => setPresetsOpen(true)}>
              <Sparkles className="h-3.5 w-3.5" /> Browse Presets
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filtered.map((src) => (
            <Card key={src.id} className={`p-4 flex flex-col justify-between ${!src.enabled ? 'opacity-65' : ''}`}>
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {src.favicon_url ? (
                      <img
                        src={src.favicon_url}
                        alt=""
                        className="h-5 w-5 rounded shrink-0 bg-zinc-100 dark:bg-zinc-800"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <Rss className="h-4 w-4 text-indigo-500 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <a
                        href={src.website_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-semibold hover:text-indigo-500 inline-flex items-center gap-1 truncate max-w-full"
                      >
                        <span className="truncate">{src.name}</span>
                        <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                      </a>
                      <p className="text-[11px] font-mono text-zinc-500 truncate">{src.feed_url}</p>
                    </div>
                  </div>
                  <Toggle
                    checked={src.enabled}
                    label={`Enable ${src.name}`}
                    onChange={(next) => updateMutation.mutate({ id: src.id, patch: { enabled: next } })}
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Badge variant={src.scope === 'general' ? 'emerald' : 'sky'}>
                    {src.scope === 'general' ? 'General' : 'Tech'}
                  </Badge>
                  <Badge variant="neutral">{src.category}</Badge>
                  {src.is_custom && <Badge variant="indigo">Custom</Badge>}
                  <Badge variant="neutral">Trust {src.reliability_score}</Badge>
                </div>

                {src.last_error ? (
                  <p className="mt-2.5 flex items-start gap-1.5 text-[11px] text-rose-500 bg-rose-500/5 border border-rose-500/20 rounded-lg p-2">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span className="line-clamp-2">{src.last_error}</span>
                  </p>
                ) : (
                  <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-zinc-500">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                    {src.last_success_at
                      ? `Synced ${formatRelativeTime(src.last_success_at)}`
                      : 'Ready for first sync'}
                  </p>
                )}
              </div>

              <div className="mt-3.5 pt-3 border-t border-zinc-100 dark:border-[#1c1c22] flex items-center justify-between gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => fetchOneMutation.mutate(src.id)}
                  disabled={fetchOneMutation.isPending}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${fetchOneMutation.isPending ? 'animate-spin' : ''}`} />
                  Fetch Now
                </Button>

                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="icon" onClick={() => openEditModal(src)} aria-label="Edit source">
                    <Edit3 className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => deleteMutation.mutate(src.id)}
                    aria-label="Delete source"
                    className="hover:text-rose-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Quick-Add Presets Modal */}
      <Modal
        open={presetsOpen}
        onClose={() => setPresetsOpen(false)}
        title="Popular News Source Presets"
        description="Add Times of India, The Hindu, NDTV, Indian Express, BBC, Al Jazeera, and more with one click."
        maxWidth="max-w-2xl"
      >
        <div className="space-y-2.5">
          {(presetsData?.presets || []).map((preset) => {
            const added = existingFeedUrls.has(preset.feed_url.toLowerCase());
            return (
              <div
                key={preset.feed_url}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 p-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold">{preset.name}</span>
                    <Badge variant={preset.scope === 'general' ? 'emerald' : 'sky'}>{preset.scope}</Badge>
                    <Badge variant="neutral">{preset.category}</Badge>
                  </div>
                  <p className="text-[11px] font-mono text-zinc-500 truncate mt-0.5">{preset.feed_url}</p>
                </div>
                <Button
                  variant={added ? 'ghost' : 'primary'}
                  size="sm"
                  disabled={added || createMutation.isPending}
                  onClick={() => quickAddPreset(preset)}
                >
                  {added ? 'Added' : 'Add Feed'}
                </Button>
              </div>
            );
          })}
        </div>
      </Modal>

      {/* Add / Edit Custom Source Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit News Source' : 'Add Custom News Source'}
        description="Paste any news website to auto-discover its RSS feed, or enter a direct RSS/Atom URL."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {!editing && (
            <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3 space-y-2">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                <Compass className="h-3.5 w-3.5" />
                Auto-discover RSS from any website
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={discoverUrl}
                  onChange={(e) => setDiscoverUrl(e.target.value)}
                  placeholder="e.g. https://timesofindia.indiatimes.com"
                  className="flex-1 h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0d0d10] px-2.5 text-xs focus:outline-none focus:border-indigo-500"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!discoverUrl.trim() || discoverMutation.isPending}
                  onClick={() => discoverMutation.mutate(discoverUrl.trim())}
                >
                  {discoverMutation.isPending ? 'Scanning...' : 'Discover'}
                </Button>
              </div>
              {discoveredFeeds.length > 0 && (
                <div className="space-y-1 pt-1">
                  {discoveredFeeds.map((df) => (
                    <button
                      key={df.feedUrl}
                      type="button"
                      onClick={() => {
                        setFeedUrl(df.feedUrl);
                        if (!name.trim()) setName(df.title);
                      }}
                      className="w-full text-left rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141419] px-2.5 py-1.5 text-[11px] hover:border-indigo-500"
                    >
                      <span className="font-medium block truncate">{df.title}</span>
                      <span className="font-mono text-zinc-500 block truncate">{df.feedUrl}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1">RSS / Atom Feed URL *</label>
            <div className="flex gap-2">
              <input
                type="url"
                required
                value={feedUrl}
                onChange={(e) => setFeedUrl(e.target.value)}
                placeholder="https://timesofindia.indiatimes.com/rssfeedstopstories.cms"
                className="flex-1 h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-3 text-xs font-mono focus:outline-none focus:border-indigo-500"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={!feedUrl.trim() || testFeedMutation.isPending}
                onClick={() => testFeedMutation.mutate(feedUrl.trim())}
              >
                {testFeedMutation.isPending ? 'Testing...' : 'Test Feed'}
              </Button>
            </div>
          </div>

          {preview && (
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3 text-xs space-y-1">
              <p className="font-semibold text-emerald-600 dark:text-emerald-400">
                ✓ {preview.title} ({preview.itemCount} items found)
              </p>
              <ul className="list-disc pl-4 text-[11px] text-zinc-600 dark:text-zinc-300 space-y-0.5">
                {preview.sampleItems.slice(0, 3).map((item, i) => (
                  <li key={i} className="truncate">
                    {item.title}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Source Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Times of India"
                className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-3 text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Website URL</label>
              <input
                type="url"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://timesofindia.indiatimes.com"
                className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-3 text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Feed Scope</label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as SourceScope)}
                className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-2.5 text-xs"
              >
                <option value="general">General News</option>
                <option value="tech">Tech News</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Default Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-2.5 text-xs"
              >
                {SOURCE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Trust Score ({reliability})</label>
              <input
                type="range"
                min={40}
                max={100}
                value={reliability}
                onChange={(e) => setReliability(Number(e.target.value))}
                className="w-full accent-indigo-600 mt-2"
              />
            </div>
          </div>

          {!editing && (
            <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={fetchNow}
                onChange={(e) => setFetchNow(e.target.checked)}
                className="rounded border-zinc-400 text-indigo-600 focus:ring-indigo-500"
              />
              Fetch latest articles from this feed immediately after saving
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={createMutation.isPending || updateMutation.isPending}>
              {editing ? 'Save Changes' : 'Add Source'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
