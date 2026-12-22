import { useEffect, useState } from 'react';
import { Clock, Plus, Repeat, X } from 'lucide-react';
import { formatRecurrenceLabel } from '../../lib/utils';
import { cn } from '../../lib/utils';

type Mode = 'once' | 'minutes' | 'hours' | 'daily_times' | 'weekdays' | 'weekly' | 'monthly' | 'days';

const DAYS = [
  { index: 0, short: 'Sun' },
  { index: 1, short: 'Mon' },
  { index: 2, short: 'Tue' },
  { index: 3, short: 'Wed' },
  { index: 4, short: 'Thu' },
  { index: 5, short: 'Fri' },
  { index: 6, short: 'Sat' },
];

function parseRule(rule?: string | null): {
  mode: Mode;
  minuteInterval: number;
  hourInterval: number;
  dayInterval: number;
  times: string[];
  weekdays: number[];
  weekdayTime: string;
} {
  const defaults = {
    mode: 'once' as Mode,
    minuteInterval: 1,
    hourInterval: 1,
    dayInterval: 2,
    times: ['08:00'],
    weekdays: [1, 3, 5],
    weekdayTime: '09:00',
  };

  if (!rule || rule === 'once') return defaults;
  if (rule === 'every_minute') return { ...defaults, mode: 'minutes', minuteInterval: 1 };
  if (rule === 'hourly') return { ...defaults, mode: 'hours', hourInterval: 1 };
  if (rule === 'daily') return { ...defaults, mode: 'daily_times', times: ['08:00'] };
  if (rule === 'weekly') return { ...defaults, mode: 'weekly' };
  if (rule === 'monthly') return { ...defaults, mode: 'monthly' };

  const minMatch = /^custom:(\d+):minutes$/i.exec(rule);
  if (minMatch) return { ...defaults, mode: 'minutes', minuteInterval: Math.max(1, Number(minMatch[1])) };

  const hrMatch = /^custom:(\d+):hours$/i.exec(rule);
  if (hrMatch) return { ...defaults, mode: 'hours', hourInterval: Math.max(1, Number(hrMatch[1])) };

  const dayMatch = /^custom:(\d+):days$/i.exec(rule);
  if (dayMatch) return { ...defaults, mode: 'days', dayInterval: Math.max(1, Number(dayMatch[1])) };

  const singleTime = /^custom:time:([01]\d|2[0-3]):([0-5]\d)$/i.exec(rule);
  if (singleTime) return { ...defaults, mode: 'daily_times', times: [`${singleTime[1]}:${singleTime[2]}`] };

  if (rule.startsWith('custom:times:')) {
    const tokens = rule.replace('custom:times:', '').split(',').filter(Boolean);
    return { ...defaults, mode: 'daily_times', times: tokens.length ? tokens : ['08:00'] };
  }

  const wdMatch = /^custom:weekdays:([0-6](?:,[0-6])*)(?:@([01]\d|2[0-3]):([0-5]\d))?$/i.exec(rule);
  if (wdMatch) {
    return {
      ...defaults,
      mode: 'weekdays',
      weekdays: wdMatch[1].split(',').map(Number),
      weekdayTime: wdMatch[2] ? `${wdMatch[2]}:${wdMatch[3]}` : '09:00',
    };
  }

  return defaults;
}

export function RecurrenceBuilder({
  value,
  onChange,
  label = 'Repeat / Alert Schedule',
  compact = false,
}: {
  value: string;
  onChange: (nextRule: string) => void;
  label?: string;
  compact?: boolean;
}) {
  const initial = parseRule(value);
  const [mode, setMode] = useState<Mode>(initial.mode);
  const [minuteInterval, setMinuteInterval] = useState(initial.minuteInterval);
  const [hourInterval, setHourInterval] = useState(initial.hourInterval);
  const [dayInterval, setDayInterval] = useState(initial.dayInterval);
  const [times, setTimes] = useState<string[]>(initial.times);
  const [newTime, setNewTime] = useState('18:00');
  const [weekdays, setWeekdays] = useState<number[]>(initial.weekdays);
  const [weekdayTime, setWeekdayTime] = useState(initial.weekdayTime);

  useEffect(() => {
    const parsed = parseRule(value);
    setMode(parsed.mode);
    setMinuteInterval(parsed.minuteInterval);
    setHourInterval(parsed.hourInterval);
    setDayInterval(parsed.dayInterval);
    setTimes(parsed.times);
    setWeekdays(parsed.weekdays);
    setWeekdayTime(parsed.weekdayTime);
  }, [value]);

  const emit = (
    nextMode: Mode,
    overrides: Partial<{
      minuteInterval: number;
      hourInterval: number;
      dayInterval: number;
      times: string[];
      weekdays: number[];
      weekdayTime: string;
    }> = {}
  ) => {
    const mInt = overrides.minuteInterval ?? minuteInterval;
    const hInt = overrides.hourInterval ?? hourInterval;
    const dInt = overrides.dayInterval ?? dayInterval;
    const tList = overrides.times ?? times;
    const wdList = overrides.weekdays ?? weekdays;
    const wdTime = overrides.weekdayTime ?? weekdayTime;

    if (nextMode === 'once') onChange('once');
    else if (nextMode === 'minutes') {
      onChange(mInt <= 1 ? 'every_minute' : `custom:${Math.min(120, Math.max(1, mInt))}:minutes`);
    } else if (nextMode === 'hours') {
      onChange(hInt <= 1 ? 'hourly' : `custom:${Math.min(48, Math.max(1, hInt))}:hours`);
    } else if (nextMode === 'daily_times') {
      const unique = Array.from(new Set(tList)).sort();
      if (unique.length === 0) onChange('daily');
      else if (unique.length === 1) onChange(`custom:time:${unique[0]}`);
      else onChange(`custom:times:${unique.join(',')}`);
    } else if (nextMode === 'weekdays') {
      const sorted = Array.from(new Set(wdList)).sort((a, b) => a - b);
      if (sorted.length === 0) onChange('weekly');
      else onChange(`custom:weekdays:${sorted.join(',')}@${wdTime || '09:00'}`);
    } else if (nextMode === 'weekly') onChange('weekly');
    else if (nextMode === 'monthly') onChange('monthly');
    else if (nextMode === 'days') onChange(`custom:${Math.min(90, Math.max(1, dInt))}:days`);
  };

  const modes: Array<{ id: Mode; label: string }> = [
    { id: 'once', label: 'Once' },
    { id: 'minutes', label: 'Every Min' },
    { id: 'hours', label: 'Every Hour' },
    { id: 'daily_times', label: 'Custom Time' },
    { id: 'weekdays', label: 'Custom Week' },
    { id: 'weekly', label: 'Weekly' },
    { id: 'monthly', label: 'Monthly' },
    { id: 'days', label: 'Every N Days' },
  ];

  const toggleWeekday = (dayIdx: number) => {
    const next = weekdays.includes(dayIdx)
      ? weekdays.filter((d) => d !== dayIdx)
      : [...weekdays, dayIdx];
    const safeNext = next.length > 0 ? next : [dayIdx];
    setWeekdays(safeNext);
    emit('weekdays', { weekdays: safeNext });
  };

  const addTimeSlot = () => {
    if (!newTime) return;
    if (times.includes(newTime)) return;
    const next = [...times, newTime].sort();
    setTimes(next);
    emit('daily_times', { times: next });
  };

  const removeTimeSlot = (slot: string) => {
    const next = times.filter((t) => t !== slot);
    const safeNext = next.length > 0 ? next : ['08:00'];
    setTimes(safeNext);
    emit('daily_times', { times: safeNext });
  };

  return (
    <div className={cn('space-y-2.5', compact && 'space-y-2')}>
      <div className="flex items-center justify-between gap-2">
        <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
          <Repeat className="h-3.5 w-3.5 text-indigo-500" />
          {label}
        </label>
        <span className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400">
          {formatRecurrenceLabel(value)}
        </span>
      </div>

      {/* Mode chips */}
      <div className="flex flex-wrap gap-1.5">
        {modes.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => {
              setMode(opt.id);
              emit(opt.id);
            }}
            className={cn(
              'rounded-md border px-2 py-1 text-[11px] font-medium transition-colors',
              mode === opt.id
                ? 'border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#141419] text-zinc-600 dark:text-zinc-400 hover:border-zinc-300 dark:hover:border-zinc-700'
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Minute interval options */}
      {mode === 'minutes' && (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#121216] p-2.5 space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {[1, 5, 10, 15, 30, 45].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => {
                  setMinuteInterval(n);
                  emit('minutes', { minuteInterval: n });
                }}
                className={cn(
                  'rounded-md px-2 py-1 text-[11px] font-mono border',
                  minuteInterval === n
                    ? 'border-indigo-500 bg-indigo-600 text-white'
                    : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                )}
              >
                {n === 1 ? '1m' : `${n}m`}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-zinc-500">Custom every</span>
            <input
              type="number"
              min={1}
              max={120}
              value={minuteInterval}
              onChange={(e) => {
                const n = Math.max(1, Math.min(120, Number(e.target.value) || 1));
                setMinuteInterval(n);
                emit('minutes', { minuteInterval: n });
              }}
              className="w-16 h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0d0d10] px-2 text-xs font-mono"
            />
            <span className="text-zinc-500">minute(s)</span>
          </div>
        </div>
      )}

      {/* Hour interval options */}
      {mode === 'hours' && (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#121216] p-2.5 space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3, 4, 6, 8, 12].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => {
                  setHourInterval(n);
                  emit('hours', { hourInterval: n });
                }}
                className={cn(
                  'rounded-md px-2 py-1 text-[11px] font-mono border',
                  hourInterval === n
                    ? 'border-indigo-500 bg-indigo-600 text-white'
                    : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                )}
              >
                {n}h
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-zinc-500">Custom every</span>
            <input
              type="number"
              min={1}
              max={48}
              value={hourInterval}
              onChange={(e) => {
                const n = Math.max(1, Math.min(48, Number(e.target.value) || 1));
                setHourInterval(n);
                emit('hours', { hourInterval: n });
              }}
              className="w-16 h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0d0d10] px-2 text-xs font-mono"
            />
            <span className="text-zinc-500">hour(s)</span>
          </div>
        </div>
      )}

      {/* Daily custom time(s) */}
      {mode === 'daily_times' && (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#121216] p-2.5 space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {times.map((slot) => (
              <span
                key={slot}
                className="inline-flex items-center gap-1 rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-1 text-[11px] font-mono text-indigo-600 dark:text-indigo-300"
              >
                <Clock className="h-3 w-3" />
                {slot}
                {times.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeTimeSlot(slot)}
                    className="hover:text-rose-500"
                    aria-label={`Remove ${slot}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="time"
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              className="h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0d0d10] px-2 text-xs font-mono"
            />
            <button
              type="button"
              onClick={addTimeSlot}
              className="inline-flex items-center gap-1 h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#1a1a22] px-2.5 text-xs font-medium hover:border-indigo-500"
            >
              <Plus className="h-3 w-3" /> Add time
            </button>
          </div>
        </div>
      )}

      {/* Custom weekdays + custom time */}
      {mode === 'weekdays' && (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#121216] p-2.5 space-y-2.5">
          <div className="grid grid-cols-7 gap-1">
            {DAYS.map((day) => {
              const active = weekdays.includes(day.index);
              return (
                <button
                  key={day.index}
                  type="button"
                  onClick={() => toggleWeekday(day.index)}
                  className={cn(
                    'rounded-md py-1.5 text-[11px] font-medium border transition-colors',
                    active
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400'
                  )}
                >
                  {day.short}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-zinc-500">Alert at</span>
            <input
              type="time"
              value={weekdayTime}
              onChange={(e) => {
                setWeekdayTime(e.target.value);
                emit('weekdays', { weekdayTime: e.target.value });
              }}
              className="h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0d0d10] px-2 text-xs font-mono"
            />
            <span className="text-zinc-500 text-[11px]">local time</span>
          </div>
        </div>
      )}

      {/* Custom N days */}
      {mode === 'days' && (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#121216] p-2.5 flex items-center gap-2 text-xs">
          <span className="text-zinc-500">Repeat every</span>
          <input
            type="number"
            min={1}
            max={90}
            value={dayInterval}
            onChange={(e) => {
              const n = Math.max(1, Math.min(90, Number(e.target.value) || 1));
              setDayInterval(n);
              emit('days', { dayInterval: n });
            }}
            className="w-16 h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0d0d10] px-2 text-xs font-mono"
          />
          <span className="text-zinc-500">day(s)</span>
        </div>
      )}
    </div>
  );
}
