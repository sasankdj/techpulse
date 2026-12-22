import React, { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { NotificationChannel, Reminder } from '../../types';
import { COMMON_TIMEZONES } from '../../lib/utils';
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

  useEffect(() => {
    if (open) {
      const defaults = getDefaultDateTime();
      setQuickText('');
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
    if (/\bevery\s+minute\b/i.test(raw)) rec = 'every_minute';
    else if (/\bevery\s+(\d+)\s*min/i.test(raw)) {
      const m = /\bevery\s+(\d+)\s*min/i.exec(raw);
      rec = `custom:${m ? m[1] : 5}:minutes`;
    } else if (/\bevery\s+hour\b|\bhourly\b/i.test(raw)) rec = 'hourly';
    else if (/\bevery\s+(\d+)\s*hour/i.test(raw)) {
      const m = /\bevery\s+(\d+)\s*hour/i.exec(raw);
      rec = `custom:${m ? m[1] : 2}:hours`;
    } else if (/\bevery\s+day\b|\bdaily\b/i.test(raw)) rec = 'daily';
    else if (/\bevery\s+sunday\b/i.test(raw)) rec = 'custom:weekdays:0@09:00';
    else if (/\bevery\s+monday\b/i.test(raw)) rec = 'custom:weekdays:1@09:00';
    else if (/\bevery\s+week\b|\bweekly\b/i.test(raw)) rec = 'weekly';
    else if (/\bevery\s+month\b|\bmonthly\b/i.test(raw)) rec = 'monthly';

    if (/\btomorrow\b/i.test(raw)) {
      target.setDate(target.getDate() + 1);
    }

    const timeMatch = /\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i.exec(raw);
    if (timeMatch) {
      let h = Number(timeMatch[1]);
      const m = Number(timeMatch[2] || 0);
      const ap = (timeMatch[3] || '').toLowerCase();
      if (ap === 'pm' && h < 12) h += 12;
      if (ap === 'am' && h === 12) h = 0;
      target.setHours(h, m, 0, 0);
      if (rec.startsWith('custom:weekdays:')) {
        const pad = (n: number) => String(n).padStart(2, '0');
        rec = rec.replace(/@\d{2}:\d{2}$/, `@${pad(h)}:${pad(m)}`);
      }
    } else if (rec === 'every_minute' || rec.endsWith(':minutes')) {
      target.setMinutes(target.getMinutes() + 1, 0, 0);
    } else {
      target.setHours(9, 0, 0, 0);
    }

    const cleaned = raw
      .replace(/^remind me (to |about )?/i, '')
      .replace(/\b(tomorrow|today|every\s+(\d+\s*)?(minute|min|hour|day|week|month|sunday|monday))\b/gi, '')
      .replace(/\bat\s+\d{1,2}(?::\d{2})?\s*(am|pm)?\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    const pad = (n: number) => String(n).padStart(2, '0');
    setTitle(cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : raw);
    setDate(`${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}`);
    setTime(`${pad(target.getHours())}:${pad(target.getMinutes())}`);
    setRecurrenceRule(rec);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !date || !time) return;

    const remindAtIso = new Date(`${date}T${time}:00`).toISOString();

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
      title={initialReminder ? 'Edit Reminder' : 'Schedule Reminder'}
      description="Supports every minute, every hour, custom daily times, and custom weekday alerts."
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {!initialReminder && (
          <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3">
            <label className="flex items-center gap-1.5 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 mb-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              Quick natural-language fill (rule-based, AI-ready)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                placeholder='e.g. "Drink water every hour" or "Study DSA tomorrow at 7 AM"'
                className="flex-1 h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0d0d10] px-2.5 text-xs focus:outline-none focus:border-indigo-500"
              />
              <Button type="button" size="sm" variant="secondary" onClick={applyQuickFill}>
                Fill
              </Button>
            </div>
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
            placeholder="e.g. Check server logs / Drink water / Study DSA"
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

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              First Trigger Date *
            </label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-3 text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              First Trigger Time *
            </label>
            <input
              type="time"
              required
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-3 text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        {/* Full Recurrence Builder */}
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
