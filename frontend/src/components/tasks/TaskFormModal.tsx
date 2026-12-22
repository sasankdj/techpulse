import React, { useEffect, useState } from 'react';
import { BellRing, Plus, Trash2 } from 'lucide-react';
import type { NotificationChannel, Subtask, Task, TaskPriority, TaskStatus } from '../../types';
import { Button, Modal, Toggle } from '../ui/Primitives';
import { RecurrenceBuilder } from '../common/RecurrenceBuilder';

interface TaskFormModalProps {
  open: boolean;
  onClose: () => void;
  initialTask?: Task | null;
  onSubmit: (payload: Partial<Task>) => Promise<void>;
  submitting?: boolean;
}

const CATEGORIES = ['General', 'Engineering', 'Learning', 'DevOps', 'Personal', 'Projects', 'Research', 'Reading'];

function toLocalDateTimeInput(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function TaskFormModal({ open, onClose, initialTask, onSubmit, submitting }: TaskFormModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [status, setStatus] = useState<TaskStatus>('todo');
  const [category, setCategory] = useState('General');
  const [dueLocal, setDueLocal] = useState('');
  const [recurrenceRule, setRecurrenceRule] = useState('once');
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [newSubtask, setNewSubtask] = useState('');

  // Task Reminder / Alert settings
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [reminderLeadMinutes, setReminderLeadMinutes] = useState(0);
  const [reminderChannel, setReminderChannel] = useState<NotificationChannel>('both');
  const [reminderRecurrence, setReminderRecurrence] = useState('once');

  useEffect(() => {
    if (open) {
      setTitle(initialTask?.title || '');
      setDescription(initialTask?.description || '');
      setPriority(initialTask?.priority || 'medium');
      setStatus(initialTask?.status || 'todo');
      setCategory(initialTask?.category || 'General');
      setDueLocal(toLocalDateTimeInput(initialTask?.due_at));
      setRecurrenceRule(initialTask?.recurrence_rule || 'once');
      setSubtasks(initialTask?.subtasks || []);
      setNewSubtask('');

      setReminderEnabled(Boolean(initialTask?.reminder_enabled));
      setReminderLeadMinutes(initialTask?.reminder_lead_minutes ?? 0);
      setReminderChannel(initialTask?.reminder_channel || 'both');
      setReminderRecurrence(initialTask?.reminder_recurrence_rule || 'once');
    }
  }, [open, initialTask]);

  const handleAddSubtask = () => {
    const trimmed = newSubtask.trim();
    if (!trimmed) return;
    setSubtasks((prev) => [
      ...prev,
      { id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, title: trimmed, completed: false },
    ]);
    setNewSubtask('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    await onSubmit({
      title: title.trim(),
      description: description.trim() || null,
      priority,
      status,
      category,
      subtasks,
      recurrence_rule: recurrenceRule === 'once' ? null : recurrenceRule,
      due_at: dueLocal ? new Date(dueLocal).toISOString() : null,
      reminder_enabled: reminderEnabled,
      reminder_lead_minutes: reminderLeadMinutes,
      reminder_channel: reminderChannel,
      reminder_recurrence_rule: reminderEnabled ? reminderRecurrence : null,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initialTask ? 'Edit Task' : 'Create Task'}
      description="Organize deadlines, priorities, subtasks, and custom alerting schedules."
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
            Title *
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Review daily news digest & submit report"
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
            placeholder="Optional context or checklist notes..."
            className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] p-2.5 text-sm focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Priority
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-2.5 text-xs focus:outline-none focus:border-indigo-500"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as TaskStatus)}
              className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-2.5 text-xs focus:outline-none focus:border-indigo-500"
            >
              <option value="todo">Todo</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-2.5 text-xs focus:outline-none focus:border-indigo-500"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Deadline
            </label>
            <input
              type="datetime-local"
              value={dueLocal}
              onChange={(e) => setDueLocal(e.target.value)}
              className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-2.5 text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Task Repeat (after completing)
            </label>
            <select
              value={recurrenceRule}
              onChange={(e) => setRecurrenceRule(e.target.value)}
              className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-2.5 text-xs focus:outline-none focus:border-indigo-500"
            >
              <option value="once">One-time</option>
              <option value="hourly">Every Hour</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>
        </div>

        {/* Rich Task Reminder & Alerting Section */}
        <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-indigo-500" />
              <div>
                <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Task Reminder Alerts
                </p>
                <p className="text-[11px] text-zinc-500">
                  Alert every minute, every hour, at custom times, or specific weekdays.
                </p>
              </div>
            </div>
            <Toggle
              checked={reminderEnabled}
              onChange={setReminderEnabled}
              label="Enable task reminder alerts"
            />
          </div>

          {reminderEnabled && (
            <div className="space-y-3 pt-2 border-t border-indigo-500/15">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                    Notify Channel
                  </label>
                  <select
                    value={reminderChannel}
                    onChange={(e) => setReminderChannel(e.target.value as NotificationChannel)}
                    className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0d0d10] px-2.5 text-xs"
                  >
                    <option value="both">Browser Push + Telegram</option>
                    <option value="browser">Browser Push only</option>
                    <option value="telegram">Telegram only</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                    Start Alerting Before Deadline
                  </label>
                  <select
                    value={reminderLeadMinutes}
                    onChange={(e) => setReminderLeadMinutes(Number(e.target.value))}
                    className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0d0d10] px-2.5 text-xs"
                  >
                    <option value={0}>At deadline (or immediately)</option>
                    <option value={5}>5 minutes before</option>
                    <option value={15}>15 minutes before</option>
                    <option value={30}>30 minutes before</option>
                    <option value={60}>1 hour before</option>
                    <option value={1440}>1 day before</option>
                  </select>
                </div>
              </div>

              <RecurrenceBuilder
                value={reminderRecurrence}
                onChange={setReminderRecurrence}
                label="Alert Frequency"
                compact
              />
            </div>
          )}
        </div>

        {/* Subtasks */}
        <div>
          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
            Subtasks
          </label>
          <div className="flex gap-2 mb-2">
            <input
              type="text"
              value={newSubtask}
              onChange={(e) => setNewSubtask(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddSubtask();
                }
              }}
              placeholder="Add a subtask..."
              className="flex-1 h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-3 text-xs focus:outline-none focus:border-indigo-500"
            />
            <Button type="button" variant="secondary" size="sm" onClick={handleAddSubtask}>
              <Plus className="h-3.5 w-3.5" />
              Add
            </Button>
          </div>

          {subtasks.length > 0 && (
            <ul className="space-y-1.5 max-h-32 overflow-y-auto">
              {subtasks.map((st) => (
                <li
                  key={st.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-zinc-100/70 dark:bg-[#17171d] px-2.5 py-1.5 text-xs"
                >
                  <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={st.completed}
                      onChange={() =>
                        setSubtasks((prev) =>
                          prev.map((x) => (x.id === st.id ? { ...x, completed: !x.completed } : x))
                        )
                      }
                      className="rounded border-zinc-400 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className={st.completed ? 'line-through text-zinc-400 truncate' : 'truncate'}>
                      {st.title}
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setSubtasks((prev) => prev.filter((x) => x.id !== st.id))}
                    className="text-zinc-400 hover:text-rose-500"
                    aria-label="Remove subtask"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? 'Saving...' : initialTask ? 'Save Changes' : 'Create Task'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
