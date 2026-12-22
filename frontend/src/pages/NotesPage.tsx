import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Pin,
  Plus,
  Search,
  StickyNote,
  Tag,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { formatRelativeTime } from '../lib/utils';
import { Badge, Button, Card, EmptyState, ErrorState, Modal, Skeleton } from '../components/ui/Primitives';
import type { Note, NoteColor } from '../types';

const COLOR_STYLES: Record<NoteColor, string> = {
  default: 'border-zinc-200/90 dark:border-[#222228]',
  indigo: 'border-indigo-500/40 bg-indigo-500/[0.03]',
  emerald: 'border-emerald-500/40 bg-emerald-500/[0.03]',
  amber: 'border-amber-500/40 bg-amber-500/[0.03]',
  rose: 'border-rose-500/40 bg-rose-500/[0.03]',
  sky: 'border-sky-500/40 bg-sky-500/[0.03]',
};

const COLOR_DOTS: Array<{ id: NoteColor; bg: string; label: string }> = [
  { id: 'default', bg: 'bg-zinc-400', label: 'Default' },
  { id: 'indigo', bg: 'bg-indigo-500', label: 'Indigo' },
  { id: 'emerald', bg: 'bg-emerald-500', label: 'Emerald' },
  { id: 'amber', bg: 'bg-amber-500', label: 'Amber' },
  { id: 'rose', bg: 'bg-rose-500', label: 'Rose' },
  { id: 'sky', bg: 'bg-sky-500', label: 'Sky' },
];

export function NotesPage() {
  const [q, setQ] = useState('');
  const [selectedTag, setSelectedTag] = useState('all');
  const [showArchived, setShowArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Note | null>(null);
  const [editorMode, setEditorMode] = useState<'write' | 'preview'>('write');

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [color, setColor] = useState<NoteColor>('default');
  const [isPinned, setIsPinned] = useState(false);

  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['notes', { q, selectedTag, showArchived }],
    queryFn: () =>
      api.getNotes({
        q: q.trim() || undefined,
        tag: selectedTag !== 'all' ? selectedTag : undefined,
        archived: showArchived ? 'true' : 'false',
      }),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['notes'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: Partial<Note>) => api.createNote(payload),
    onSuccess: () => {
      invalidate();
      setModalOpen(false);
      toast({ title: 'Note saved', variant: 'success' });
    },
    onError: (err: Error) => toast({ title: 'Save failed', description: err.message, variant: 'error' }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<Note> }) => api.updateNote(id, patch),
    onSuccess: () => {
      invalidate();
      setModalOpen(false);
    },
    onError: (err: Error) => toast({ title: 'Update failed', description: err.message, variant: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteNote(id),
    onSuccess: () => {
      invalidate();
      toast({ title: 'Note deleted', variant: 'info' });
    },
  });

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setContent('');
    setTagsInput('');
    setColor('default');
    setIsPinned(false);
    setEditorMode('write');
    setModalOpen(true);
  };

  const openEdit = (note: Note) => {
    setEditing(note);
    setTitle(note.title);
    setContent(note.content);
    setTagsInput((note.tags || []).join(', '));
    setColor(note.color || 'default');
    setIsPinned(Boolean(note.is_pinned));
    setEditorMode('write');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const tags = Array.from(
      new Set(
        tagsInput
          .split(',')
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean)
      )
    );

    if (editing) {
      updateMutation.mutate({
        id: editing.id,
        patch: { title: title.trim(), content, tags, color, is_pinned: isPinned },
      });
    } else {
      createMutation.mutate({
        title: title.trim(),
        content,
        tags,
        color,
        is_pinned: isPinned,
      });
    }
  };

  const handleCopy = async (note: Note) => {
    try {
      await navigator.clipboard.writeText(`${note.title}\n\n${note.content}`);
      toast({ title: 'Copied note to clipboard', variant: 'success' });
    } catch {
      toast({ title: 'Copy failed', variant: 'error' });
    }
  };

  const handleExportMarkdown = () => {
    const notesList = data?.notes || [];
    if (notesList.length === 0) return;
    const md = notesList
      .map(
        (n) =>
          `# ${n.title}\n` +
          (n.tags.length ? `_Tags: ${n.tags.map((t) => `#${t}`).join(' ')}_\n` : '') +
          (n.linked_article_url ? `_Source: ${n.linked_article_url}_\n` : '') +
          `\n${n.content}\n\n---\n`
      )
      .join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `techpulse-notes-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: 'Notes exported as Markdown', variant: 'success' });
  };

  const notes = data?.notes || [];
  const tags = data?.tags || [];
  const stats = data?.stats || { total: 0, active: 0, pinned: 0, archived: 0 };

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Notes & References</h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Capture insights, code snippets, study points, and article takeaways to refer back anytime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {notes.length > 0 && (
            <Button variant="secondary" size="sm" onClick={handleExportMarkdown}>
              <Download className="h-3.5 w-3.5" />
              Export .md
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            New Note
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        <Card className="p-3.5">
          <p className="text-[11px] text-zinc-500">Active Notes</p>
          <p className="text-xl font-semibold font-mono mt-1">{stats.active}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-zinc-500">Pinned</p>
          <p className="text-xl font-semibold font-mono text-indigo-500 mt-1">{stats.pinned}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-zinc-500">Archived</p>
          <p className="text-xl font-semibold font-mono text-zinc-400 mt-1">{stats.archived}</p>
        </Card>
      </div>

      {/* Search + Tag Pills + Archive Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search notes, content, or tags..."
            className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] pl-8 pr-3 text-xs focus:outline-none focus:border-indigo-500"
          />
        </div>

        <Button
          variant={showArchived ? 'primary' : 'secondary'}
          size="sm"
          onClick={() => setShowArchived((v) => !v)}
        >
          <Archive className="h-3.5 w-3.5" />
          {showArchived ? 'Viewing Archived' : 'Show Archived'}
        </Button>
      </div>

      {tags.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <Tag className="h-3.5 w-3.5 text-zinc-400 shrink-0 mr-0.5" />
          <button
            onClick={() => setSelectedTag('all')}
            className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium ${
              selectedTag === 'all'
                ? 'bg-indigo-600 text-white'
                : 'bg-zinc-100 dark:bg-[#18181f] text-zinc-600 dark:text-zinc-400'
            }`}
          >
            All tags
          </button>
          {tags.map((t) => (
            <button
              key={t}
              onClick={() => setSelectedTag(t)}
              className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium ${
                selectedTag === t
                  ? 'bg-indigo-600 text-white'
                  : 'bg-zinc-100 dark:bg-[#18181f] text-zinc-600 dark:text-zinc-400'
              }`}
            >
              #{t}
            </button>
          ))}
        </div>
      )}

      {/* Notes Grid */}
      {error ? (
        <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
      ) : isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
      ) : notes.length === 0 ? (
        <EmptyState
          icon={<StickyNote className="h-5 w-5" />}
          title={showArchived ? 'No archived notes' : 'No notes yet'}
          description="Create a quick note or click the Note icon on any news article to capture key takeaways."
          action={
            !showArchived ? (
              <Button variant="primary" size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" /> Create First Note
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {notes.map((note) => (
            <Card
              key={note.id}
              className={`p-4 flex flex-col justify-between ${COLOR_STYLES[note.color || 'default']}`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold leading-snug text-zinc-900 dark:text-zinc-100">
                    {note.title}
                  </h3>
                  <button
                    type="button"
                    onClick={() => updateMutation.mutate({ id: note.id, patch: { is_pinned: !note.is_pinned } })}
                    title={note.is_pinned ? 'Unpin note' : 'Pin note'}
                    className={`p-1 rounded-md shrink-0 transition-colors ${
                      note.is_pinned
                        ? 'text-indigo-500 bg-indigo-500/10'
                        : 'text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Pin className="h-3.5 w-3.5" />
                  </button>
                </div>

                {note.content && (
                  <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap line-clamp-6 leading-relaxed">
                    {note.content}
                  </p>
                )}

                {note.linked_article_url && (
                  <a
                    href={note.linked_article_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#141419] px-2.5 py-1.5 text-[11px] text-indigo-600 dark:text-indigo-400 hover:border-indigo-500/40"
                  >
                    <ExternalLink className="h-3 w-3 shrink-0" />
                    <span className="truncate">{note.linked_article_title || note.linked_article_url}</span>
                  </a>
                )}

                {(note.tags || []).length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1">
                    {note.tags.map((t) => (
                      <Badge key={t} variant="neutral">
                        #{t}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-zinc-100 dark:border-[#1e1e24] flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono text-zinc-500">
                  Updated {formatRelativeTime(note.updated_at)}
                </span>
                <div className="flex items-center gap-0.5">
                  <Button variant="ghost" size="icon" onClick={() => handleCopy(note)} title="Copy note">
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => updateMutation.mutate({ id: note.id, patch: { is_archived: !note.is_archived } })}
                    title={note.is_archived ? 'Restore note' : 'Archive note'}
                  >
                    <Archive className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => openEdit(note)} title="Edit note">
                    <Edit3 className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => deleteMutation.mutate(note.id)}
                    title="Delete note"
                    className="hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Note Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Note' : 'Create Note'}
        description="Store references, summaries, commands, or ideas for later."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Title *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Postgres Indexing Cheat Sheet"
              className="w-full h-10 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-3 text-sm focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium">Content</label>
              <div className="flex rounded-md border border-zinc-200 dark:border-zinc-800 overflow-hidden text-[11px]">
                <button
                  type="button"
                  onClick={() => setEditorMode('write')}
                  className={`px-2 py-0.5 ${editorMode === 'write' ? 'bg-indigo-600 text-white' : 'text-zinc-500'}`}
                >
                  Write
                </button>
                <button
                  type="button"
                  onClick={() => setEditorMode('preview')}
                  className={`px-2 py-0.5 ${editorMode === 'preview' ? 'bg-indigo-600 text-white' : 'text-zinc-500'}`}
                >
                  Preview
                </button>
              </div>
            </div>
            {editorMode === 'write' ? (
              <textarea
                rows={7}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write notes, bullet points, links, or snippets..."
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] p-3 text-xs font-mono leading-relaxed focus:outline-none focus:border-indigo-500"
              />
            ) : (
              <div className="min-h-[160px] rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] p-3 text-xs whitespace-pre-wrap leading-relaxed">
                {content || <span className="text-zinc-400">Nothing to preview yet.</span>}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Tags (comma separated)</label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="e.g. dsa, linux, news, career"
              className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-3 text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-500">Accent:</span>
              {COLOR_DOTS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  title={c.label}
                  onClick={() => setColor(c.id)}
                  className={`h-5 w-5 rounded-full ${c.bg} transition-transform ${
                    color === c.id ? 'ring-2 ring-offset-2 ring-indigo-500 dark:ring-offset-[#111114] scale-110' : 'opacity-70'
                  }`}
                />
              ))}
            </div>

            <label className="flex items-center gap-1.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="rounded border-zinc-400 text-indigo-600 focus:ring-indigo-500"
              />
              Pin note to top
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={createMutation.isPending || updateMutation.isPending}>
              {editing ? 'Save Changes' : 'Save Note'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
