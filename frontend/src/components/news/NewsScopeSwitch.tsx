import { Cpu, Globe, Layers } from 'lucide-react';
import type { NewsScope } from '../../types';
import { cn } from '../../lib/utils';

const OPTIONS: Array<{ id: NewsScope; label: string; icon: typeof Layers }> = [
  { id: 'all', label: 'All News', icon: Layers },
  { id: 'tech', label: 'Tech', icon: Cpu },
  { id: 'general', label: 'General', icon: Globe },
];

export function NewsScopeSwitch({
  value,
  onChange,
  size = 'sm',
}: {
  value: NewsScope;
  onChange: (next: NewsScope) => void;
  size?: 'sm' | 'md';
}) {
  return (
    <div
      role="tablist"
      aria-label="News scope filter"
      className="inline-flex items-center rounded-lg border border-zinc-200 dark:border-[#24242d] bg-zinc-100/80 dark:bg-[#121216] p-0.5"
    >
      {OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md font-medium transition-all whitespace-nowrap',
              size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-xs sm:text-sm',
              active
                ? 'bg-white dark:bg-[#22222b] text-zinc-900 dark:text-zinc-100 shadow-xs'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
