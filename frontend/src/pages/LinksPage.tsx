import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Copy,
  Edit3,
  ExternalLink,
  FolderPlus,
  LayoutGrid,
  Link2,
  List,
  Pin,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { Badge, Button, Card, EmptyState, ErrorState, Modal, Skeleton } from '../components/ui/Primitives';
import type { SavedLink } from '../types';

function getDomain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function LinksPage() {
  const [selectedGroup, setSelectedGroup] = useState('all');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [viewMode, setViewMode] = useState<'grouped' | 'flat'>('grouped');
  const [q, setQ] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SavedLink | null>(null);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [groupName, setGroupName] = useState('General');
  const [customGroupInput, setCustomGroupInput] = useState('');
  const [useNewGroup, setUseNewGroup] = useState(false);
  const [isPinned, setIsPinned] = useState(false);

  const [renameModalOpen, setRenameModalOpen] = useState(false);
  const [groupToRename, setGroupToRename] = useState('');
  const [newGroupName, setNewGroupName] = useState('');

  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['links', { selectedGroup, pinnedOnly, q }],
    queryFn: () =>
      api.getLinks({
        group: selectedGroup !== 'all' ? selectedGroup : undefined,
        pinned: pinnedOnly ? 'true' : undefined,
        q: q.trim() || undefined,
      }),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['links'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: Partial<SavedLink>) => api.createLink(payload),
    onSuccess: () => {
      invalidate();
      setModalOpen(false);
      toast({ title: 'Link saved', description: 'Click it anytime to open in a new tab.', variant: 'success' });
    },
    onError: (err: Error) => toast({ title: 'Could not save link', description: err.message, variant: 'error' }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<SavedLink> }) => api.updateLink(id, patch),
    onSuccess: () => {
      invalidate();
      setModalOpen(false);
      toast({ title: 'Link updated', variant: 'success' });
    },
    onError: (err: Error) => toast({ title: 'Update failed', description: err.message, variant: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteLink(id),
    onSuccess: () => {
      invalidate();
      toast({ title: 'Link removed', variant: 'info' });
    },
  });

  const renameGroupMutation = useMutation({
    mutationFn: ({ oldName, newName }: { oldName: string; newName: string }) =>
      api.renameLinkGroup(oldName, newName),
    onSuccess: (_res, vars) => {
      if (selectedGroup === vars.oldName) setSelectedGroup(vars.newName);
      setRenameModalOpen(false);
      invalidate();
      toast({ title: `Renamed group to "${vars.newName}"`, variant: 'success' });
    },
    onError: (err: Error) => toast({ title: 'Rename failed', description: err.message, variant: 'error' }),
  });

  const groups = data?.groups || [];
  const groupCounts = data?.groupCounts || {};
  const links = data?.links || [];
  const stats = data?.stats || { total: 0, groups: 0, pinned: 0 };

  const groupedLinks = useMemo(() => {
    const map = new Map<string, SavedLink[]>();
    for (const link of links) {
      const g = link.group_name || 'General';
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(link);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [links]);

  const openCreate = (presetGroup?: string) => {
    setEditing(null);
    setTitle('');
    setUrl('');
    setDescription('');
    setGroupName(presetGroup || (selectedGroup !== 'all' ? selectedGroup : groups[0] || 'General'));
    setCustomGroupInput('');
    setUseNewGroup(false);
    setIsPinned(false);
    setModalOpen(true);
  };

  const openEdit = (link: SavedLink) => {
    setEditing(link);
    setTitle(link.title);
    setUrl(link.url);
    setDescription(link.description || '');
    setGroupName(link.group_name || 'General');
    setCustomGroupInput('');
    setUseNewGroup(false);
    setIsPinned(Boolean(link.is_pinned));
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !url.trim()) return;
    const finalGroup = (useNewGroup ? customGroupInput : groupName).trim() || 'General';

    if (editing) {
      updateMutation.mutate({
        id: editing.id,
        patch: {
          title: title.trim(),
          url: url.trim(),
          description: description.trim() || null,
          group_name: finalGroup,
          is_pinned: isPinned,
        },
      });
    } else {
      createMutation.mutate({
        title: title.trim(),
        url: url.trim(),
        description: description.trim() || null,
        group_name: finalGroup,
        is_pinned: isPinned,
      });
    }
  };

  const handleLinkOpen = (link: SavedLink) => {
    api.recordLinkClick(link.id).then(() => {
      queryClient.invalidateQueries({ queryKey: ['links'] });
    }).catch(() => {});
  };

  const handleCopy = async (link: SavedLink) => {
    try {
      await navigator.clipboard.writeText(link.url);
      toast({ title: 'URL copied to clipboard', variant: 'success' });
    } catch {
      toast({ title: 'Could not copy URL', variant: 'error' });
    }
  };

  const renderLinkCard = (link: SavedLink) => (
    <Card
      key={link.id}
      className="p-4 flex flex-col justify-between hover:border-indigo-500/40 transition-colors"
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => handleLinkOpen(link)}
            className="flex items-start gap-2.5 min-w-0 group flex-1"
          >
            {link.favicon_url ? (
              <img
                src={link.favicon_url}
                alt=""
                className="h-5 w-5 rounded mt-0.5 shrink-0 bg-zinc-100 dark:bg-zinc-800"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
            ) : (
              <Link2 className="h-4 w-4 text-indigo-500 mt-1 shrink-0" />
            )}
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors flex items-center gap-1.5">
                <span className="truncate">{link.title}</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-60 group-hover:opacity-100" />
              </h3>
              <p className="text-[11px] font-mono text-zinc-500 truncate mt-0.5">{getDomain(link.url)}</p>
            </div>
          </a>

          <button
            type="button"
            onClick={() => updateMutation.mutate({ id: link.id, patch: { is_pinned: !link.is_pinned } })}
            title={link.is_pinned ? 'Unpin' : 'Pin link'}
            className={`p-1 rounded-md shrink-0 ${
              link.is_pinned ? 'text-indigo-500 bg-indigo-500/10' : 'text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
            }`}
          >
            <Pin className="h-3.5 w-3.5" />
          </button>
        </div>

        {link.description && (
          <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-relaxed">
            {link.description}
          </p>
        )}
      </div>

      <div className="mt-3.5 pt-2.5 border-t border-zinc-100 dark:border-[#1e1e24] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Badge variant="indigo">{link.group_name}</Badge>
          {link.click_count > 0 && (
            <span className="text-[10px] font-mono text-zinc-500">{link.click_count} opens</span>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <Button variant="ghost" size="icon" onClick={() => handleCopy(link)} title="Copy URL">
            <Copy className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => openEdit(link)} title="Edit link">
            <Edit3 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => deleteMutation.mutate(link.id)}
            title="Delete link"
            className="hover:text-rose-500"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </Card>
  );

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Important Links</h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Save important websites with headers, organize them into custom groups, and click any link to open it directly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {groups.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setGroupToRename(selectedGroup !== 'all' ? selectedGroup : groups[0]);
                setNewGroupName(selectedGroup !== 'all' ? selectedGroup : groups[0]);
                setRenameModalOpen(true);
              }}
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Rename Group
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={() => openCreate()}>
            <Plus className="h-4 w-4" />
            Add Link
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        <Card className="p-3.5">
          <p className="text-[11px] text-zinc-500">Saved Links</p>
          <p className="text-xl font-semibold font-mono mt-1">{stats.total}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-zinc-500">Custom Groups</p>
          <p className="text-xl font-semibold font-mono text-indigo-500 mt-1">{stats.groups}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-zinc-500">Pinned</p>
          <p className="text-xl font-semibold font-mono text-emerald-500 mt-1">{stats.pinned}</p>
        </Card>
      </div>

      {/* Search + Group Pills + View Toggle */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search saved links, URLs, or groups..."
              className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] pl-8 pr-3 text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant={pinnedOnly ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setPinnedOnly((p) => !p)}
            >
              <Pin className="h-3.5 w-3.5" />
              Pinned
            </Button>

            <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grouped')}
                title="Group by category"
                className={`p-1.5 rounded-md ${viewMode === 'grouped' ? 'bg-indigo-600 text-white' : 'text-zinc-500'}`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('flat')}
                title="Flat grid"
                className={`p-1.5 rounded-md ${viewMode === 'flat' ? 'bg-indigo-600 text-white' : 'text-zinc-500'}`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Custom group tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            onClick={() => setSelectedGroup('all')}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              selectedGroup === 'all'
                ? 'bg-indigo-600 text-white'
                : 'bg-white dark:bg-[#111114] border border-zinc-200 dark:border-[#222228] text-zinc-600 dark:text-zinc-400'
            }`}
          >
            All ({stats.total})
          </button>
          {groups.map((g) => (
            <button
              key={g}
              onClick={() => setSelectedGroup(g)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                selectedGroup === g
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white dark:bg-[#111114] border border-zinc-200 dark:border-[#222228] text-zinc-600 dark:text-zinc-400'
              }`}
            >
              {g} ({groupCounts[g] || 0})
            </button>
          ))}
        </div>
      </div>

      {/* Links List */}
      {error ? (
        <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
      ) : isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      ) : links.length === 0 ? (
        <EmptyState
          icon={<Link2 className="h-5 w-5" />}
          title="No saved links yet"
          description="Add any important website with a custom header and group (e.g. DSA Prep, College, Work, Finance)."
          action={
            <Button variant="primary" size="sm" onClick={() => openCreate()}>
              <Plus className="h-3.5 w-3.5" /> Add First Link
            </Button>
          }
        />
      ) : viewMode === 'grouped' && selectedGroup === 'all' ? (
        <div className="space-y-6">
          {groupedLinks.map(([gName, items]) => (
            <section key={gName} className="space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-zinc-200 dark:border-[#1e1e24] pb-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold">{gName}</h2>
                  <Badge variant="neutral">{items.length}</Badge>
                </div>
                <Button variant="ghost" size="sm" onClick={() => openCreate(gName)}>
                  <Plus className="h-3.5 w-3.5" /> Add to {gName}
                </Button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {items.map(renderLinkCard)}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {links.map(renderLinkCard)}
        </div>
      )}

      {/* Add / Edit Link Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Saved Link' : 'Add Important Link'}
        description="Save a header and URL under any group you choose. Click anytime to redirect."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Header / Title *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. College Portal / LeetCode Sheet / Tax Login"
              className="w-full h-10 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-3 text-sm focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Link URL *</label>
            <input
              type="text"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              className="w-full h-10 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-3 text-xs font-mono focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium">Group</label>
              <button
                type="button"
                onClick={() => setUseNewGroup((v) => !v)}
                className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                {useNewGroup ? 'Pick existing group' : '+ Create new group'}
              </button>
            </div>
            {useNewGroup ? (
              <input
                type="text"
                required
                value={customGroupInput}
                onChange={(e) => setCustomGroupInput(e.target.value)}
                placeholder="e.g. DSA Prep, Work, College, Finance"
                className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-3 text-xs focus:outline-none focus:border-indigo-500"
              />
            ) : (
              <select
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-2.5 text-xs focus:outline-none focus:border-indigo-500"
              >
                {Array.from(new Set(['General', ...groups])).map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Short Note (optional)</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional reminder about why this link is important..."
              className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] p-2.5 text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
              className="rounded border-zinc-400 text-indigo-600 focus:ring-indigo-500"
            />
            Pin this link to the top
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={createMutation.isPending || updateMutation.isPending}>
              {editing ? 'Save Changes' : 'Save Link'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Rename Group Modal */}
      <Modal
        open={renameModalOpen}
        onClose={() => setRenameModalOpen(false)}
        title="Rename Link Group"
        description="Moves all links in the selected group under the new name."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!groupToRename || !newGroupName.trim()) return;
            renameGroupMutation.mutate({ oldName: groupToRename, newName: newGroupName.trim() });
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium mb-1">Select Group</label>
            <select
              value={groupToRename}
              onChange={(e) => {
                setGroupToRename(e.target.value);
                setNewGroupName(e.target.value);
              }}
              className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-2.5 text-xs"
            >
              {groups.map((g) => (
                <option key={g} value={g}>
                  {g} ({groupCounts[g] || 0})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">New Group Name</label>
            <input
              type="text"
              required
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-3 text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <Button type="button" variant="ghost" onClick={() => setRenameModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={renameGroupMutation.isPending}>
              Rename Group
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
