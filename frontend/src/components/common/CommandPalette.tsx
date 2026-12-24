import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BellRing,
  Bot,
  CheckSquare,
  Globe,
  Link2,
  Moon,
  Newspaper,
  Rss,
  Search,
  StickyNote,
  Sun,
} from 'lucide-react';
import { SIDEBAR_NAV_ITEMS } from '../layout/navigation';
import { useTheme } from '../../context/ThemeContext';

interface CommandItem {
  id: string;
  label: string;
  group: string;
  icon: typeof Newspaper;
  action: () => void;
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const { resolvedTheme, toggleTheme } = useTheme();

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const quick: CommandItem[] = [
      {
        id: 'qa-general-news',
        label: 'Browse General & World News',
        group: 'Quick Actions',
        icon: Globe,
        action: () => navigate('/news/general'),
      },
      {
        id: 'qa-sources',
        label: 'Add Custom RSS Source (Times of India, BBC, etc.)',
        group: 'Quick Actions',
        icon: Rss,
        action: () => navigate('/sources'),
      },
      {
        id: 'qa-note',
        label: 'Open Notes & Knowledge Base',
        group: 'Quick Actions',
        icon: StickyNote,
        action: () => navigate('/notes'),
      },
      {
        id: 'qa-links',
        label: 'Open Important Links & Custom Groups',
        group: 'Quick Actions',
        icon: Link2,
        action: () => navigate('/links'),
      },
      {
        id: 'qa-task',
        label: 'Manage Tasks & Alerts',
        group: 'Quick Actions',
        icon: CheckSquare,
        action: () => navigate('/tasks'),
      },
      {
        id: 'qa-reminder',
        label: 'Schedule Custom Reminder',
        group: 'Quick Actions',
        icon: BellRing,
        action: () => navigate('/reminders'),
      },
      {
        id: 'qa-automations',
        label: 'Browser Automations (Playwright Scripts)',
        group: 'Quick Actions',
        icon: Bot,
        action: () => navigate('/automations'),
      },
      {
        id: 'qa-theme',
        label: `Switch to ${resolvedTheme === 'dark' ? 'Light' : 'Dark'} Mode`,
        group: 'Quick Actions',
        icon: resolvedTheme === 'dark' ? Sun : Moon,
        action: () => toggleTheme(),
      },
    ];

    const navItems: CommandItem[] = SIDEBAR_NAV_ITEMS.map((n) => ({
      id: `nav-${n.id}`,
      label: n.label,
      group: 'Navigation',
      icon: n.icon,
      action: () => navigate(n.path),
    }));

    return [...quick, ...navItems];
  }, [navigate, resolvedTheme, toggleTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) => i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-start justify-center pt-[12vh] px-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-zinc-200 dark:border-[#2a2a33] bg-white dark:bg-[#111115] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-zinc-200 dark:border-[#202028] px-4 py-3">
          <Search className="h-4 w-4 text-zinc-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && query.trim() && filtered.length === 0) {
                navigate(`/news?q=${encodeURIComponent(query.trim())}`);
                onClose();
              } else if (e.key === 'Enter' && filtered[0]) {
                filtered[0].action();
                onClose();
              }
            }}
            placeholder="Jump to a page, action, or press Enter to search news..."
            className="flex-1 bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
          />
          <kbd className="rounded border border-zinc-200 dark:border-zinc-700 px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <button
              type="button"
              onClick={() => {
                navigate(`/news?q=${encodeURIComponent(query.trim())}`);
                onClose();
              }}
              className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10"
            >
              <Search className="h-4 w-4" />
              Search all news for &ldquo;{query.trim()}&rdquo;
            </button>
          ) : (
            filtered.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    item.action();
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs hover:bg-zinc-100 dark:hover:bg-[#1a1a22] transition-colors"
                >
                  <span className="flex items-center gap-2.5 text-zinc-800 dark:text-zinc-200 font-medium">
                    <Icon className="h-4 w-4 text-zinc-400" />
                    {item.label}
                  </span>
                  <span className="text-[10px] text-zinc-400">{item.group}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
