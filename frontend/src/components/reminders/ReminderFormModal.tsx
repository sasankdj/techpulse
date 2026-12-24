import React, { useEffect, useState } from 'react';
import { CalendarClock, Loader2, Sparkles } from 'lucide-react';
import type { NotificationChannel, Reminder } from '../../types';
import { api } from '../../lib/api';
import { COMMON_TIMEZONES, formatDateTimeInTz, localWallClockToUtcIso } from '../../lib/utils';
import { Button, Modal } from '../ui/Primitives';
import { RecurrenceBuilder } from '../common/RecurrenceBuilder';

interface ReminderFormModalProps {
  open: boolean;
  onClose: () => void;
  initialReminder?: Reminder | null;
  onSubmit: (payload: Partial<Reminder>) => Promise<void>;
  submitting?: boolean;
}

function getDefaultDateTime() {
  const d = new Date(Date.now() + 3600000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

function formatDateInput(offsetDays: number) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function ReminderFormModal({
  open,
  onClose,
  initialReminder,
  onSubmit,
  submitting,
}: ReminderFormModalProps) {
  const [quickText, setQuickText] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [recurrenceRule, setRecurrenceRule] = useState('once');
  const [channel, setChannel] = useState<NotificationChannel>('both');
  const [aiParsing, setAiParsing] = useState(false);
  const [parseNote, setParseNote] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      const defaults = getDefaultDateTime();
      setQuickText('');
      setParseNote(null);
      if (initialReminder) {
        const d = new Date(initialReminder.remind_at);
        const pad = (n: number) => String(n).padStart(2, '0');
        setTitle(initialReminder.title);
        setDescription(initialReminder.description || '');
        setDate(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
        setTime(`${pad(d.getHours())}:${pad(d.getMinutes())}`);
        setTimezone(initialReminder.timezone || 'Asia/Kolkata');
        setRecurrenceRule(initialReminder.recurrence_rule || 'once');
        setChannel(initialReminder.notification_channel || 'both');
      } else {
        setTitle('');
        setDescription('');
        setDate(defaults.date);
        setTime(defaults.time);
        setTimezone('Asia/Kolkata');
        setRecurrenceRule('once');
        setChannel('both');
      }
    }
  }, [open, initialReminder]);

  const applyQuickFill = () => {
    const raw = quickText.trim();
    if (!raw) return;

    const target = new Date();
    let rec = 'once';
    let explicitDate: string | null = null;

    // Parse DD/MM/YYYY or DD-MM-YYYY e.g. "24/10/2026"
    const dmy = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/.exec(raw);
    if (dmy) {
      const day = String(Number(dmy[1])).padStart(2, '0');
      const month = String(Number(dmy[2])).padStart(2, '0');
      explicitDate = `${dmy[3]}-${month}-${day}`;
    }

    if (/\bevery\s+minute\b/i.test(raw)) rec = 'every_minute';
    else if (/\bevery\s+(\d+)\s*min/i.test(raw)) {
      const m = /\bevery\s+(\d+)\s*min/i.exec(raw);
      rec = `custom:${m ? m[1] : 5}:minutes`;
    } else if (/\bevery\s+hour\b|\bhourly\b/i.test(raw)) rec = 'hourly';
    else if (/\bevery\s+(\d+)\s*hour/i.test(raw)) {
      const m = /\bevery\s+(\d+)\s*hour/i.exec(raw);
      rec = `custom:${m ? m[1] : 2}:hours`;
    } else if (/\bevery\s+(\d+)\s*day/i.test(raw)) {
      const m = /\bevery\s+(\d+)\s*day/i.exec(raw);
      rec = `custom:${m ? m[1] : 2}:days@11:30`;
    } else if (/\bevery\s+day\b|\bdaily\b/i.test(raw)) rec = 'daily';
    else if (/\bevery\s+sunday\b/i.test(raw)) rec = 'custom:weekdays:0@09:00';
    else if (/\bevery\s+monday\b/i.test(raw)) rec = 'custom:weekdays:1@09:00';
    else if (/\bevery\s+week\b|\bweekly\b/i.test(raw)) rec = 'weekly';
    else if (/\bevery\s+month\b|\bmonthly\b/i.test(raw)) rec = 'monthly';

    const inDays = /\bin\s+(\d+)\s*days?\b/i.exec(raw);
    if (inDays) {
      target.setDate(target.getDate() + Number(inDays[1]));
    } else if (/\btomorrow\b/i.test(raw)) {
      target.setDate(target.getDate() + 1);
    }

    const timeMatch = /\b(?:at|on)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b|\bat\s+(\d{1,2})(?::(\d{2}))?\b/i.exec(raw);
    const pad = (n: number) => String(n).padStart(2, '0');
    let parsedTime = '09:00';
    if (timeMatch) {
      let h = Number(timeMatch[1] || timeMatch[4]);
      const m = Number(timeMatch[2] || timeMatch[5] || 0);
      const ap = (timeMatch[3] || '').toLowerCase();
      if (ap === 'pm' && h < 12) h += 12;
      if (ap === 'am' && h === 12) h = 0;
      parsedTime = `${pad(h)}:${pad(m)}`;
      if (rec.startsWith('custom:weekdays:')) {
        rec = rec.replace(/@\d{2}:\d{2}$/, `@${parsedTime}`);
      } else if (/^custom:\d+:days@/.test(rec)) {
        rec = rec.replace(/@\d{2}:\d{2}$/, `@${parsedTime}`);
      }
    } else if (rec === 'every_minute' || rec.endsWith(':minutes')) {
      target.setMinutes(target.getMinutes() + 1, 0, 0);
      parsedTime = `${pad(target.getHours())}:${pad(target.getMinutes())}`;
    }

    const cleaned = raw
      .replace(/^remind me (to |about )?/i, '')
      .replace(/\b(on\s+)?\d{1,2}[/-]\d{1,2}[/-]\d{4}\b/gi, '')
      .replace(/\b(in\s+\d+\s*days?|tomorrow|today|every\s+(\d+\s*)?(minute|min|hour|day|week|month|sunday|monday))\b/gi, '')
      .replace(/\b(?:at|on)\s+\d{1,2}(?::\d{2})?\s*(am|pm)?\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    setTitle(cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : raw);
    setDate(explicitDate || `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}`);
    setTime(parsedTime);
    setRecurrenceRule(rec);
    setParseNote('Filled locally (0 AI quota used).');
  };

  const applyAiQuickFill = async () => {
    const raw = quickText.trim();
    if (!raw) return;
    setAiParsing(true);
    setParseNote(null);
    try {
      const res = await api.parseReminderWithAi({ text: raw, timezone });
      if (!res.parsed) {
        applyQuickFill();
        return;
      }
      const d = new Date(res.parsed.remindAt);
      if (!Number.isNaN(d.getTime())) {
        const parts = new Intl.DateTimeFormat('en-CA', {
          timeZone: timezone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).formatToParts(d);
        const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
        const hh = get('hour') === '24' ? '00' : get('hour');
        setDate(`${get('year')}-${get('month')}-${get('day')}`);
        setTime(`${hh}:${get('minute')}`);
      }
      setTitle(res.parsed.title || raw);
      if (res.parsed.recurrenceRule) setRecurrenceRule(res.parsed.recurrenceRule);
      setParseNote(
        res.engine === 'gemini'
          ? res.cached
            ? 'Parsed by Gemini (cached · 0 quota used).'
            : 'Parsed by Gemini AI.'
          : 'Parsed with local fallback parser (0 AI quota used).'
      );
    } catch {
      applyQuickFill();
    } finally {
      setAiParsing(false);
    }
  };

  const previewUtcIso = date && time ? localWallClockToUtcIso(date, time, timezone) : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !date || !time) return;

    let effectiveDate = date;
    let effectiveTime = time;
    // If user picked Specific Dates and added items, anchor first trigger at earliest custom date
    if (recurrenceRule.startsWith('custom:dates:')) {
      const first = recurrenceRule.replace('custom:dates:', '').split(',')[0];
      const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(first || '');
      if (m) {
        effectiveDate = m[1];
        effectiveTime = m[2];
      }
    }

    const remindAtIso = localWallClockToUtcIso(effectiveDate, effectiveTime, timezone);

    await onSubmit({
      title: title.trim(),
      description: description.trim() || null,
      remind_at: remindAtIso,
      timezone,
      recurrence_rule: recurrenceRule || 'once',
      notification_channel: channel,
      is_active: true,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initialReminder ? 'Edit Reminder' : 'Schedule Custom Reminder'}
      description="Schedule an exact date & time (e.g. 24/10/2026 at 11:30 AM), every N days, specific weekdays, every hour, or every minute."
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {!initialReminder && (
          <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3">
            <label className="flex items-center gap-1.5 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 mb-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              Quick natural-language fill
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                placeholder='e.g. "Pay bill on 24/10/2026 at 11:30 am" or "Study every 3 days at 7 pm"'
                className="flex-1 h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0d0d10] px-2.5 text-xs focus:outline-none focus:border-indigo-500"
              />
              <Button type="button" size="sm" variant="secondary" onClick={applyQuickFill}>
                Fill
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={applyAiQuickFill}
                disabled={aiParsing || !quickText.trim()}
                title="Parse with Gemini AI (falls back to local parser if unconfigured or cap reached)"
              >
                {aiParsing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-indigo-500" />}
                AI
              </Button>
            </div>
            {parseNote && (
              <p className="text-[10px] text-zinc-500 dark:text-zinc-400 mt-1.5">{parseNote}</p>
            )}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
            Title *
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Exam registration / Project deadline / Water break"
            className="w-full h-10 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-3 text-sm focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
            Description
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional notes included in your notification..."
            className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] p-2.5 text-sm focus:outline-none focus:border-indigo-500"
          />
        </div>

        {/* Exact Custom Date & Time Picker */}
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#121216] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
              <CalendarClock className="h-4 w-4 text-indigo-500" />
              Custom Date & Time
            </label>
            <span className="text-[11px] font-mono text-zinc-500">{timezone}</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-500 mb-1">Date (DD/MM/YYYY)</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0d0d10] px-2.5 text-xs font-mono focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-500 mb-1">Time (AM/PM or 24h)</label>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0d0d10] px-2.5 text-xs font-mono focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { label: 'Today', offset: 0 },
              { label: 'Tomorrow', offset: 1 },
              { label: 'In 2 days', offset: 2 },
              { label: 'In 5 days', offset: 5 },
              { label: 'In 7 days', offset: 7 },
            ].map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => setDate(formatDateInput(chip.offset))}
                className="rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#1a1a22] px-2 py-0.5 text-[11px] text-zinc-600 dark:text-zinc-300 hover:border-indigo-500"
              >
                {chip.label}
              </button>
            ))}
          </div>

          {previewUtcIso && (
            <p className="text-[11px] text-indigo-600 dark:text-indigo-400 font-mono">
              Will trigger: {formatDateTimeInTz(previewUtcIso, timezone)} ({timezone})
            </p>
          )}
        </div>

        {/* Full Recurrence Builder (Specific Dates, Every N Days @ Time, Specific Weekdays, Daily Times, Every Hour, Every Minute) */}
        <RecurrenceBuilder value={recurrenceRule} onChange={setRecurrenceRule} />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Notification Channel
            </label>
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as NotificationChannel)}
              className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-2.5 text-xs focus:outline-none focus:border-indigo-500"
            >
              <option value="both">Browser Push + Telegram</option>
              <option value="browser">Browser Push only</option>
              <option value="telegram">Telegram only</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Timezone
            </label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-2.5 text-xs focus:outline-none focus:border-indigo-500"
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? 'Saving...' : initialReminder ? 'Save Reminder' : 'Schedule Reminder'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
