import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileUp,
  Globe,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Square,
  StickyNote,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { frontendEnv, isSupabaseConfigured } from '../lib/env';
import { useToast } from '../context/ToastContext';
import { COMMON_TIMEZONES, formatDateTimeInTz, formatRelativeTime, getExecutionWebsitePreview, getSafeHttpUrl } from '../lib/utils';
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
import type {
  Automation,
  AutomationExecutionStatus,
  AutomationScheduleConfig,
  AutomationScheduleType,
} from '../types';

const STARTER_SCRIPT = `module.exports = async function run({ page, browser, params, previousResult, log }) {
  const targetUrl = params?.url || "https://example.com";

  log(\`Opening \${targetUrl}...\`);
  await page.goto(targetUrl, { waitUntil: "domcontentloaded" });

  const title = await page.title();
  const currentUrl = page.url();
  const website = new URL(currentUrl).hostname.replace(/^www\\./i, "");
  const prevTitle = previousResult?.data?.title || null;
  const changed = prevTitle ? prevTitle !== title : false;
  log(\`Title: \${title} | URL: \${currentUrl} (changed: \${changed})\`);

  return {
    success: true,
    message: changed ? \`Changed to: \${title}\` : \`Opened \${title || website} successfully!\`,
    data: {
      website,
      title,
      currentUrl,
      openUrl: currentUrl,
      pageLoaded: true,
      previousTitle: prevTitle,
      changed,
      checkedAt: new Date().toISOString()
    }
  };
};
`;

const DAY_CHIPS = [
  { index: 0, short: 'Sun' },
  { index: 1, short: 'Mon' },
  { index: 2, short: 'Tue' },
  { index: 3, short: 'Wed' },
  { index: 4, short: 'Thu' },
  { index: 5, short: 'Fri' },
  { index: 6, short: 'Sat' },
];

function StatusBadge({ status }: { status?: AutomationExecutionStatus | null }) {
  if (!status) return <Badge variant="neutral">Never Run</Badge>;
  switch (status) {
    case 'SUCCESS':
      return (
        <Badge variant="emerald">
          <CheckCircle2 className="h-3 w-3" /> SUCCESS
        </Badge>
      );
    case 'FAILED':
      return (
        <Badge variant="rose">
          <XCircle className="h-3 w-3" /> FAILED
        </Badge>
      );
    case 'RUNNING':
      return (
        <Badge variant="sky">
          <Loader2 className="h-3 w-3 animate-spin" /> RUNNING
        </Badge>
      );
    case 'PENDING':
      return (
        <Badge variant="amber">
          <Clock className="h-3 w-3" /> PENDING
        </Badge>
      );
    case 'CANCELLED':
      return <Badge variant="neutral">CANCELLED</Badge>;
  }
}

export function AutomationsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<'automations' | 'history'>('automations');

  // Create / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Automation | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [scriptCode, setScriptCode] = useState(STARTER_SCRIPT);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [paramsText, setParamsText] = useState('{\n  "url": "https://example.com"\n}');
  const [changeNote, setChangeNote] = useState('');
  const [scheduleType, setScheduleType] = useState<AutomationScheduleType>('daily');
  const [intervalValue, setIntervalValue] = useState(15);
  const [hourMinute, setHourMinute] = useState(0);
  const [scheduleTime, setScheduleTime] = useState('09:00');
  const [weeklyDays, setWeeklyDays] = useState<number[]>([1, 3, 5]);
  const [monthlyDay, setMonthlyDay] = useState(1);
  const [customCron, setCustomCron] = useState('0 9 * * *');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [timeoutSec, setTimeoutSec] = useState(60);
  const [maxRetries, setMaxRetries] = useState(1);
  const [screenshotMode, setScreenshotMode] = useState<'on_failure' | 'always' | 'never'>('on_failure');
  const [allowConcurrent, setAllowConcurrent] = useState(false);
  const [notifyOnSuccess, setNotifyOnSuccess] = useState(true);
  const [notifyOnFailure, setNotifyOnFailure] = useState(true);
  const [validationResult, setValidationResult] = useState<{
    scriptError?: string;
    scriptWarnings?: string[];
    scheduleError?: string;
    cronExpression?: string | null;
    nextRuns?: string[];
  } | null>(null);

  // Inspection modals & history filters
  const [selectedExecutionId, setSelectedExecutionId] = useState<string | null>(
    searchParams.get('execution')
  );
  const [versionsAutoId, setVersionsAutoId] = useState<string | null>(null);
  const [histStatus, setHistStatus] = useState('all');
  const [histAutoId, setHistAutoId] = useState('all');
  const [histQuery, setHistQuery] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // Status & lists
  const { data: sysStatus } = useQuery({
    queryKey: ['automation-status'],
    queryFn: () => api.getAutomationStatus(),
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['automations'],
    queryFn: () => api.getAutomations(),
  });

  const { data: execsData } = useQuery({
    queryKey: ['automation-executions-all', { histStatus, histAutoId, histQuery }],
    queryFn: () =>
      api.getAllExecutions({
        limit: 80,
        status: histStatus !== 'all' ? histStatus : undefined,
        automationId: histAutoId !== 'all' ? histAutoId : undefined,
        q: histQuery.trim() || undefined,
      }),
    refetchInterval: (q) => {
      const list = q.state.data?.executions || [];
      return list.some((e) => e.status === 'PENDING' || e.status === 'RUNNING') ? 3000 : false;
    },
  });

  const { data: execDetailData, isLoading: execDetailLoading } = useQuery({
    queryKey: ['automation-execution-detail', selectedExecutionId],
    queryFn: () => api.getExecutionDetail(selectedExecutionId!),
    enabled: Boolean(selectedExecutionId),
    refetchInterval: (q) => {
      const status = q.state.data?.execution?.status;
      return status === 'PENDING' || status === 'RUNNING' ? 2000 : false;
    },
  });

  const { data: versionsData, isLoading: versionsLoading } = useQuery({
    queryKey: ['automation-detail', versionsAutoId],
    queryFn: () => api.getAutomationDetail(versionsAutoId!),
    enabled: Boolean(versionsAutoId),
  });

  // Live SSE updates
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let source: EventSource | null = null;
    let cancelled = false;

    api.getAccessTokenForSse().then((token) => {
      if (cancelled || !token) return;
      source = new EventSource(
        `${frontendEnv.apiBaseUrl}/api/automations/events?token=${encodeURIComponent(token)}`
      );
      source.onmessage = (evt) => {
        try {
          const payload = JSON.parse(evt.data);
          if (payload.type === 'execution_update') {
            queryClient.invalidateQueries({ queryKey: ['automations'] });
            queryClient.invalidateQueries({ queryKey: ['automation-executions-all'] });
            if (payload.executionId) {
              queryClient.invalidateQueries({
                queryKey: ['automation-execution-detail', payload.executionId],
              });
            }
          }
        } catch {
          // ignore ping / parse error
        }
      };
    });

    return () => {
      cancelled = true;
      source?.close();
    };
  }, [queryClient]);

  useEffect(() => {
    const paramExec = searchParams.get('execution');
    if (paramExec) {
      setSelectedExecutionId(paramExec);
      setActiveTab('history');
    }
  }, [searchParams]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['automations'] });
    queryClient.invalidateQueries({ queryKey: ['automation-executions-all'] });
    queryClient.invalidateQueries({ queryKey: ['automation-status'] });
  };

  const buildScheduleConfig = (): AutomationScheduleConfig => {
    if (scheduleType === 'every_minutes') return { interval: intervalValue };
    if (scheduleType === 'every_hours') return { interval: intervalValue, minute: hourMinute };
    if (scheduleType === 'daily') return { time: scheduleTime };
    if (scheduleType === 'weekly') return { time: scheduleTime, days: weeklyDays };
    if (scheduleType === 'monthly') return { time: scheduleTime, dayOfMonth: monthlyDay };
    if (scheduleType === 'cron') return { expression: customCron.trim() };
    return {};
  };

  const openCreateModal = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setScriptCode(STARTER_SCRIPT);
    setUploadedFileName(null);
    setParamsText('{\n  "url": "https://example.com"\n}');
    setChangeNote('Initial version');
    setScheduleType('daily');
    setIntervalValue(15);
    setHourMinute(0);
    setScheduleTime('09:00');
    setWeeklyDays([1, 3, 5]);
    setMonthlyDay(1);
    setCustomCron('0 9 * * *');
    setTimezone('Asia/Kolkata');
    setTimeoutSec(60);
    setMaxRetries(1);
    setScreenshotMode('on_failure');
    setAllowConcurrent(false);
    setNotifyOnSuccess(true);
    setNotifyOnFailure(true);
    setValidationResult(null);
    setFormOpen(true);
  };

  const openEditModal = (auto: Automation) => {
    setEditing(auto);
    setName(auto.name);
    setDescription(auto.description || '');
    setScriptCode(auto.script_code);
    setUploadedFileName(null);
    setParamsText(JSON.stringify(auto.params || {}, null, 2));
    setChangeNote('');
    setScheduleType(auto.schedule_type);
    setIntervalValue(Number(auto.schedule_config?.interval) || 15);
    setHourMinute(Number(auto.schedule_config?.minute) || 0);
    setScheduleTime(auto.schedule_config?.time || '09:00');
    setWeeklyDays(Array.isArray(auto.schedule_config?.days) ? auto.schedule_config.days : [1, 3, 5]);
    setMonthlyDay(Number(auto.schedule_config?.dayOfMonth) || 1);
    setCustomCron(auto.cron_expression || '0 9 * * *');
    setTimezone(auto.timezone || 'Asia/Kolkata');
    setTimeoutSec(Math.round((auto.timeout_ms || 60000) / 1000));
    setMaxRetries(auto.max_retries ?? 1);
    setScreenshotMode(auto.screenshot_mode || 'on_failure');
    setAllowConcurrent(Boolean(auto.allow_concurrent));
    setNotifyOnSuccess(Boolean(auto.notify_on_success));
    setNotifyOnFailure(Boolean(auto.notify_on_failure));
    setValidationResult(null);
    setFormOpen(true);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.js')) {
      toast({ title: 'Invalid file type', description: 'Only .js JavaScript files are allowed.', variant: 'error' });
      return;
    }
    if (file.size > 256 * 1024) {
      toast({ title: 'File too large', description: 'Maximum script size is 256 KB.', variant: 'error' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setScriptCode(String(reader.result || ''));
      setUploadedFileName(file.name);
      if (!name.trim()) setName(file.name.replace(/\.js$/i, ''));
      toast({ title: `Loaded ${file.name}`, variant: 'success' });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const validateMutation = useMutation({
    mutationFn: () =>
      api.validateAutomation({
        script_code: scriptCode,
        filename: uploadedFileName || undefined,
        schedule_type: scheduleType,
        schedule_config: buildScheduleConfig(),
        cron_expression: scheduleType === 'cron' ? customCron : undefined,
        timezone,
      }),
    onSuccess: (res) => {
      setValidationResult({
        scriptError: res.script?.valid ? undefined : res.script?.error,
        scriptWarnings: res.script?.warnings || [],
        scheduleError: res.schedule?.valid ? undefined : res.schedule?.error,
        cronExpression: res.schedule?.cronExpression,
        nextRuns: res.schedule?.nextRuns || [],
      });
      if (res.script?.valid && res.schedule?.valid) {
        toast({ title: 'Script & schedule look good!', variant: 'success' });
      }
    },
    onError: (err: Error) => toast({ title: 'Validation failed', description: err.message, variant: 'error' }),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      let parsedParams: Record<string, unknown> = {};
      try {
        parsedParams = paramsText.trim() ? JSON.parse(paramsText) : {};
      } catch {
        throw new Error('Parameters must be valid JSON.');
      }

      const payload: Partial<Automation> & { filename?: string; change_note?: string } = {
        name: name.trim(),
        description: description.trim() || null,
        script_code: scriptCode,
        filename: uploadedFileName || undefined,
        change_note: changeNote.trim() || undefined,
        params: parsedParams,
        schedule_type: scheduleType,
        schedule_config: buildScheduleConfig(),
        cron_expression: scheduleType === 'cron' ? customCron.trim() : null,
        timezone,
        timeout_ms: timeoutSec * 1000,
        max_retries: maxRetries,
        screenshot_mode: screenshotMode,
        allow_concurrent: allowConcurrent,
        notify_on_success: notifyOnSuccess,
        notify_on_failure: notifyOnFailure,
      };

      if (editing) return api.updateAutomation(editing.id, payload);
      return api.createAutomation(payload);
    },
    onSuccess: (res) => {
      invalidate();
      setFormOpen(false);
      toast({
        title: editing ? 'Automation updated' : 'Automation created',
        description: res.warnings?.[0] || 'Schedule synced.',
        variant: 'success',
      });
    },
    onError: (err: Error) => toast({ title: 'Save failed', description: err.message, variant: 'error' }),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, next }: { id: string; next: boolean }) => api.toggleAutomation(id, next),
    onSuccess: (_res, vars) => {
      invalidate();
      toast({ title: vars.next ? 'Automation resumed' : 'Automation paused', variant: 'info' });
    },
    onError: (err: Error) => toast({ title: 'Toggle failed', description: err.message, variant: 'error' }),
  });

  const runNowMutation = useMutation({
    mutationFn: (id: string) => api.runAutomationNow(id),
    onSuccess: (res) => {
      invalidate();
      setSelectedExecutionId(res.execution.id);
      toast({ title: 'Automation queued', description: 'Running on Playwright worker...', variant: 'success' });
    },
    onError: (err: Error) => toast({ title: 'Could not run automation', description: err.message, variant: 'error' }),
  });

  const cancelMutation = useMutation({
    mutationFn: (execId: string) => api.cancelExecution(execId),
    onSuccess: () => {
      invalidate();
      if (selectedExecutionId) {
        queryClient.invalidateQueries({ queryKey: ['automation-execution-detail', selectedExecutionId] });
      }
      toast({ title: 'Execution cancelled', variant: 'info' });
    },
    onError: (err: Error) => toast({ title: 'Cancel failed', description: err.message, variant: 'error' }),
  });

  const restoreVersionMutation = useMutation({
    mutationFn: ({ id, versionNumber }: { id: string; versionNumber: number }) =>
      api.restoreAutomationVersion(id, versionNumber),
    onSuccess: () => {
      invalidate();
      if (versionsAutoId) {
        queryClient.invalidateQueries({ queryKey: ['automation-detail', versionsAutoId] });
      }
      toast({ title: 'Script version restored', variant: 'success' });
    },
    onError: (err: Error) => toast({ title: 'Restore failed', description: err.message, variant: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteAutomation(id),
    onSuccess: () => {
      invalidate();
      toast({ title: 'Automation deleted', variant: 'info' });
    },
    onError: (err: Error) => toast({ title: 'Delete failed', description: err.message, variant: 'error' }),
  });

  const saveResultToNoteMutation = useMutation({
    mutationFn: (exec: { id: string; status: string; automations?: { name?: string } | null; result?: Record<string, unknown> | null; error_message?: string | null; ended_at?: string | null }) =>
      api.createNote({
        title: `Automation Result: ${exec.automations?.name || 'Script'} (${exec.status})`,
        content:
          `Executed: ${exec.ended_at ? formatDateTimeInTz(exec.ended_at) : 'Recently'}\n` +
          `Status: ${exec.status}\n\n` +
          (exec.error_message ? `Error: ${exec.error_message}\n\n` : '') +
          (exec.result ? `Result JSON:\n${JSON.stringify(exec.result, null, 2)}` : ''),
        tags: ['automation', exec.status.toLowerCase()],
        color: exec.status === 'SUCCESS' ? 'emerald' : 'rose',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notes'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      toast({ title: 'Saved result to Notes', variant: 'success' });
    },
    onError: (err: Error) => toast({ title: 'Could not save note', description: err.message, variant: 'error' }),
  });

  const handleExport = async (autoId: string, format: 'json' | 'csv') => {
    try {
      await api.exportAutomationResults(autoId, format);
      toast({ title: `Exported results as ${format.toUpperCase()}`, variant: 'success' });
    } catch (err) {
      toast({ title: 'Export failed', description: (err as Error).message, variant: 'error' });
    }
  };

  const handleOpenInNewTab = (rawUrl: unknown) => {
    const safeUrl = getSafeHttpUrl(rawUrl);
    if (!safeUrl) {
      toast({
        title: 'Unsafe or invalid URL blocked',
        description: 'Only valid HTTP and HTTPS URLs can be opened.',
        variant: 'error',
      });
      return;
    }
    window.open(safeUrl, '_blank', 'noopener,noreferrer');
  };

  const handleCopyUrl = async (rawUrl: unknown) => {
    const safeUrl = getSafeHttpUrl(rawUrl);
    if (!safeUrl) {
      toast({ title: 'Invalid URL', variant: 'error' });
      return;
    }
    try {
      await navigator.clipboard.writeText(safeUrl);
      toast({ title: 'URL copied to clipboard', description: safeUrl, variant: 'success' });
    } catch {
      toast({ title: 'Could not copy URL', variant: 'error' });
    }
  };

  const automations = data?.automations || [];
  const stats = data?.stats || { total: 0, active: 0, paused: 0, recentRuns: 0, successRate: 0 };
  const executions = execsData?.executions || [];

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <Bot className="h-5 w-5 text-indigo-500" />
            Browser Automations
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Upload or paste Playwright JavaScript scripts. Uses your existing Supabase &amp; Node.js service (no Redis/Docker) and stores every result for future reuse.
          </p>
        </div>

        <Button variant="primary" size="sm" onClick={openCreateModal}>
          <Plus className="h-4 w-4" />
          New Automation
        </Button>
      </div>

      {/* Supabase Scheduler / Chromium Readiness Banner */}
      {sysStatus && sysStatus.connected && !sysStatus.chromiumInstalled && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
          <div>
            <p className="font-semibold">Chromium binary not installed yet on server</p>
            <p className="mt-0.5 opacity-90">
              {sysStatus.error ||
                'Add `PLAYWRIGHT_BROWSERS_PATH=.playwright npx playwright install chromium` to your Render Build Command. No Redis or Docker required.'}
            </p>
          </div>
        </div>
      )}

      {sysStatus?.connected && sysStatus.chromiumInstalled && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3.5 py-2.5 text-xs">
          <span className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-medium">
            <ShieldCheck className="h-4 w-4" />
            Supabase Scheduler + Playwright Chromium Ready · {sysStatus.scheduledCount ?? 0} scheduled job(s)
          </span>
          <span className="text-[11px] font-mono text-zinc-500">
            Waiting: {sysStatus.counts?.waiting ?? 0} · Active: {sysStatus.counts?.active ?? 0} · No Redis/Docker
          </span>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-3.5">
          <p className="text-[11px] text-zinc-500">Total Automations</p>
          <p className="text-xl font-semibold font-mono mt-1">{stats.total}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-zinc-500">Active Schedules</p>
          <p className="text-xl font-semibold font-mono text-emerald-500 mt-1">{stats.active}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-zinc-500">Paused</p>
          <p className="text-xl font-semibold font-mono text-zinc-400 mt-1">{stats.paused}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-zinc-500">Success Rate</p>
          <p className="text-xl font-semibold font-mono text-indigo-500 mt-1">{stats.successRate}%</p>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => setActiveTab('automations')}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
            activeTab === 'automations'
              ? 'bg-indigo-600 text-white'
              : 'bg-white dark:bg-[#111114] border border-zinc-200 dark:border-[#222228] text-zinc-600 dark:text-zinc-400'
          }`}
        >
          Automations ({automations.length})
        </button>
        <button
          onClick={() => setActiveTab('history')}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
            activeTab === 'history'
              ? 'bg-indigo-600 text-white'
              : 'bg-white dark:bg-[#111114] border border-zinc-200 dark:border-[#222228] text-zinc-600 dark:text-zinc-400'
          }`}
        >
          Execution History ({executions.length})
        </button>
      </div>

      {/* Content */}
      {error ? (
        <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
      ) : activeTab === 'automations' ? (
        isLoading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <Skeleton className="h-44" />
            <Skeleton className="h-44" />
          </div>
        ) : automations.length === 0 ? (
          <EmptyState
            icon={<Bot className="h-5 w-5" />}
            title="No browser automations yet"
            description="Upload a .js Playwright script or paste code directly, pick a recurring schedule, and let Render run it automatically."
            action={
              <Button variant="primary" size="sm" onClick={openCreateModal}>
                <Plus className="h-3.5 w-3.5" /> Create First Automation
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {automations.map((auto) => (
              <Card key={auto.id} className={`p-4 flex flex-col justify-between ${!auto.is_active ? 'opacity-75' : ''}`}>
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-semibold truncate">{auto.name}</h3>
                        <Badge variant="neutral">v{auto.current_version}</Badge>
                        <StatusBadge status={auto.last_status} />
                      </div>
                      {auto.description && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 line-clamp-2">
                          {auto.description}
                        </p>
                      )}
                    </div>
                    <Toggle
                      checked={auto.is_active}
                      label={`Toggle ${auto.name}`}
                      onChange={(next) => toggleMutation.mutate({ id: auto.id, next })}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <Badge variant="indigo">
                      <Clock className="h-3 w-3" />
                      {auto.schedule_label || auto.schedule_type}
                    </Badge>
                    <Badge variant="neutral">{auto.timezone}</Badge>
                    {auto.notify_on_success && <Badge variant="emerald">Alert: OK</Badge>}
                    {auto.notify_on_failure && <Badge variant="rose">Alert: Fail</Badge>}
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-lg bg-zinc-50 dark:bg-[#141419] border border-zinc-100 dark:border-[#1e1e26] p-2.5 text-[11px] font-mono text-zinc-500">
                    <div>
                      <span className="block text-[10px] uppercase text-zinc-400">Last Run</span>
                      {auto.last_run_at ? formatRelativeTime(auto.last_run_at) : '—'}
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase text-zinc-400">Next Run</span>
                      {auto.is_active && auto.next_run_at
                        ? formatDateTimeInTz(auto.next_run_at, auto.timezone)
                        : auto.is_active
                        ? 'Manual'
                        : 'Paused'}
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-zinc-100 dark:border-[#1c1c22] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={runNowMutation.isPending}
                      onClick={() => runNowMutation.mutate(auto.id)}
                    >
                      <Play className="h-3.5 w-3.5" /> Run Now
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => toggleMutation.mutate({ id: auto.id, next: !auto.is_active })}
                    >
                      {auto.is_active ? (
                        <>
                          <Pause className="h-3.5 w-3.5" /> Pause
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" /> Resume
                        </>
                      )}
                    </Button>
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Export stored results (JSON)"
                      onClick={() => handleExport(auto.id, 'json')}
                    >
                      <Download className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Script versions"
                      onClick={() => setVersionsAutoId(auto.id)}
                    >
                      <History className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Edit automation"
                      onClick={() => openEditModal(auto)}
                    >
                      <Edit3 className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Delete automation"
                      className="hover:text-rose-500"
                      onClick={() => deleteMutation.mutate(auto.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : (
        /* Execution History & Stored Results Vault Tab */
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={histQuery}
                  onChange={(e) => setHistQuery(e.target.value)}
                  placeholder="Search stored results or errors..."
                  className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] pl-8 pr-3 text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>
              <select
                value={histAutoId}
                onChange={(e) => setHistAutoId(e.target.value)}
                aria-label="Filter by automation"
                className="h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] px-2.5 text-xs"
              >
                <option value="all">All Automations</option>
                {automations.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <select
                value={histStatus}
                onChange={(e) => setHistStatus(e.target.value)}
                aria-label="Filter by status"
                className="h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] px-2.5 text-xs"
              >
                <option value="all">All Statuses</option>
                <option value="SUCCESS">Success</option>
                <option value="FAILED">Failed</option>
                <option value="RUNNING">Running</option>
                <option value="PENDING">Pending</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>

            {histAutoId !== 'all' && (
              <div className="flex gap-1.5">
                <Button variant="secondary" size="sm" onClick={() => handleExport(histAutoId, 'csv')}>
                  <Download className="h-3.5 w-3.5" /> CSV
                </Button>
                <Button variant="secondary" size="sm" onClick={() => handleExport(histAutoId, 'json')}>
                  <Download className="h-3.5 w-3.5" /> JSON
                </Button>
              </div>
            )}
          </div>

          <Card className="overflow-hidden">
          {executions.length === 0 ? (
            <div className="p-10 text-center text-xs text-zinc-500">
              No executions recorded yet. Click <strong>Run Now</strong> on any automation to test it.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 bg-zinc-50/70 dark:bg-[#131318]">
                    <th className="py-2.5 px-4 font-medium">Automation</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium">Trigger</th>
                    <th className="py-2.5 px-4 font-medium">Duration</th>
                    <th className="py-2.5 px-4 font-medium">Started</th>
                    <th className="py-2.5 px-4 font-medium">Summary</th>
                    <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                  {executions.map((exec) => (
                    <tr key={exec.id} className="hover:bg-zinc-50/60 dark:hover:bg-[#15151b]">
                      <td className="py-2.5 px-4 font-medium">
                        {exec.automations?.name || 'Automation'}{' '}
                        <span className="text-[10px] font-mono text-zinc-400">v{exec.script_version}</span>
                      </td>
                      <td className="py-2.5 px-4">
                        <StatusBadge status={exec.status} />
                      </td>
                      <td className="py-2.5 px-4 capitalize text-zinc-500">{exec.trigger_type}</td>
                      <td className="py-2.5 px-4 font-mono text-zinc-500">
                        {exec.duration_ms ? `${(exec.duration_ms / 1000).toFixed(1)}s` : '—'}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-zinc-500 whitespace-nowrap">
                        {formatDateTimeInTz(exec.started_at || exec.created_at)}
                      </td>
                      <td className="py-2.5 px-4 text-zinc-500 max-w-xs truncate">
                        {exec.error_message ||
                          (typeof exec.result?.message === 'string' ? exec.result.message : '—')}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                        {(() => {
                          const rowPreview = getExecutionWebsitePreview(exec);
                          return rowPreview ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              title={`Open ${rowPreview.openUrl} in a new tab`}
                              onClick={() => handleOpenInNewTab(rowPreview.openUrl)}
                            >
                              <ExternalLink className="h-3 w-3" /> Open
                            </Button>
                          ) : null;
                        })()}
                        {['PENDING', 'RUNNING'].includes(exec.status) && (
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => cancelMutation.mutate(exec.id)}
                          >
                            <Square className="h-3 w-3" /> Cancel
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setSelectedExecutionId(exec.id)}
                        >
                          <Terminal className="h-3 w-3" /> Logs
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </Card>
        </div>
      )}

      {/* Create / Edit Automation Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Automation (${editing.name})` : 'Create Playwright Automation'}
        description="Write or upload a .js Playwright script. Browser launch/cleanup and SSRF protection are handled automatically."
        maxWidth="max-w-3xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Automation Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Check Product Price / Portal Login"
                className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-3 text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Timezone</label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-2.5 text-xs"
              >
                {COMMON_TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What does this automation do?"
              className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-3 text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* Script Editor & Upload */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold">
                <Code2 className="h-3.5 w-3.5 text-indigo-500" />
                JavaScript Playwright Script
                {uploadedFileName && <Badge variant="sky">{uploadedFileName}</Badge>}
              </label>

              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".js"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FileUp className="h-3.5 w-3.5" /> Upload .js
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setScriptCode(STARTER_SCRIPT)}
                >
                  Template
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={validateMutation.isPending}
                  onClick={() => validateMutation.mutate()}
                >
                  Validate & Preview Runs
                </Button>
              </div>
            </div>

            <textarea
              rows={12}
              value={scriptCode}
              onChange={(e) => setScriptCode(e.target.value)}
              spellCheck={false}
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-950 text-zinc-100 p-3 text-xs font-mono leading-relaxed focus:outline-none focus:border-indigo-500"
            />
            <p className="text-[11px] text-zinc-500">
              Runs in an isolated sandboxed child process with zero access to server secrets. Internal/private IPs are blocked.
            </p>
          </div>

          {/* Schedule Config */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#121216] p-3.5 space-y-3">
            <label className="text-xs font-semibold flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-indigo-500" />
              Recurring Schedule (Saved in Supabase)
            </label>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'every_minutes', label: 'Every X min' },
                  { id: 'every_hours', label: 'Every X hrs' },
                  { id: 'daily', label: 'Daily' },
                  { id: 'weekly', label: 'Weekly' },
                  { id: 'monthly', label: 'Monthly' },
                  { id: 'cron', label: 'Custom Cron' },
                  { id: 'manual', label: 'Manual Only' },
                ] as Array<{ id: AutomationScheduleType; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScheduleType(opt.id)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                    scheduleType === opt.id
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {scheduleType === 'every_minutes' && (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-zinc-500">Every</span>
                <input
                  type="number"
                  min={1}
                  max={59}
                  value={intervalValue}
                  onChange={(e) => setIntervalValue(Math.max(1, Math.min(59, Number(e.target.value) || 15)))}
                  className="w-16 h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0d0d10] px-2 font-mono"
                />
                <span className="text-zinc-500">minute(s)</span>
              </div>
            )}

            {scheduleType === 'every_hours' && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-zinc-500">Every</span>
                <input
                  type="number"
                  min={1}
                  max={23}
                  value={intervalValue}
                  onChange={(e) => setIntervalValue(Math.max(1, Math.min(23, Number(e.target.value) || 1)))}
                  className="w-16 h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0d0d10] px-2 font-mono"
                />
                <span className="text-zinc-500">hour(s) at minute</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={hourMinute}
                  onChange={(e) => setHourMinute(Math.max(0, Math.min(59, Number(e.target.value) || 0)))}
                  className="w-16 h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0d0d10] px-2 font-mono"
                />
              </div>
            )}

            {scheduleType === 'daily' && (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-zinc-500">Daily at</span>
                <input
                  type="time"
                  value={scheduleTime}
                  onChange={(e) => setScheduleTime(e.target.value)}
                  className="h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0d0d10] px-2 font-mono"
                />
                <span className="text-zinc-500">{timezone}</span>
              </div>
            )}

            {scheduleType === 'weekly' && (
              <div className="space-y-2">
                <div className="grid grid-cols-7 gap-1">
                  {DAY_CHIPS.map((d) => {
                    const active = weeklyDays.includes(d.index);
                    return (
                      <button
                        key={d.index}
                        type="button"
                        onClick={() =>
                          setWeeklyDays((prev) =>
                            prev.includes(d.index)
                              ? prev.length > 1
                                ? prev.filter((x) => x !== d.index)
                                : prev
                              : [...prev, d.index].sort()
                          )
                        }
                        className={`rounded-md py-1 text-[11px] font-medium border ${
                          active
                            ? 'border-indigo-500 bg-indigo-600 text-white'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-500'
                        }`}
                      >
                        {d.short}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-zinc-500">At</span>
                  <input
                    type="time"
                    value={scheduleTime}
                    onChange={(e) => setScheduleTime(e.target.value)}
                    className="h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0d0d10] px-2 font-mono"
                  />
                  <span className="text-zinc-500">{timezone}</span>
                </div>
              </div>
            )}

            {scheduleType === 'monthly' && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-zinc-500">Day of month</span>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={monthlyDay}
                  onChange={(e) => setMonthlyDay(Math.max(1, Math.min(31, Number(e.target.value) || 1)))}
                  className="w-16 h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0d0d10] px-2 font-mono"
                />
                <span className="text-zinc-500">at</span>
                <input
                  type="time"
                  value={scheduleTime}
                  onChange={(e) => setScheduleTime(e.target.value)}
                  className="h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0d0d10] px-2 font-mono"
                />
              </div>
            )}

            {scheduleType === 'cron' && (
              <div className="space-y-1">
                <input
                  type="text"
                  value={customCron}
                  onChange={(e) => setCustomCron(e.target.value)}
                  placeholder="*/30 * * * *"
                  className="w-full h-9 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0d0d10] px-3 text-xs font-mono"
                />
                <p className="text-[11px] text-zinc-500">5-field cron: minute hour day-of-month month day-of-week</p>
              </div>
            )}
          </div>

          {/* Validation Output */}
          {validationResult && (
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3 text-xs space-y-1.5">
              {validationResult.scriptError && (
                <p className="text-rose-500">Script error: {validationResult.scriptError}</p>
              )}
              {validationResult.scheduleError && (
                <p className="text-rose-500">Schedule error: {validationResult.scheduleError}</p>
              )}
              {(validationResult.scriptWarnings || []).map((w, i) => (
                <p key={i} className="text-amber-500">
                  Warning: {w}
                </p>
              ))}
              {validationResult.nextRuns && validationResult.nextRuns.length > 0 && (
                <div className="text-emerald-600 dark:text-emerald-400">
                  <p className="font-medium">
                    Next runs ({validationResult.cronExpression} · {timezone}):
                  </p>
                  <ul className="list-disc pl-4 font-mono text-[11px] mt-0.5">
                    {validationResult.nextRuns.slice(0, 3).map((r) => (
                      <li key={r}>{formatDateTimeInTz(r, timezone)}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Params & Change Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Parameters (JSON passed as `params`)</label>
              <textarea
                rows={4}
                value={paramsText}
                onChange={(e) => setParamsText(e.target.value)}
                spellCheck={false}
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] p-2.5 text-xs font-mono"
              />
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Version Note (optional)</label>
                <input
                  type="text"
                  value={changeNote}
                  onChange={(e) => setChangeNote(e.target.value)}
                  placeholder="e.g. Updated selector for login button"
                  className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-2.5 text-xs"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] text-zinc-500 mb-1">Timeout (s)</label>
                  <input
                    type="number"
                    min={5}
                    max={300}
                    value={timeoutSec}
                    onChange={(e) => setTimeoutSec(Math.max(5, Math.min(300, Number(e.target.value) || 60)))}
                    className="w-full h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-500 mb-1">Retries</label>
                  <input
                    type="number"
                    min={0}
                    max={3}
                    value={maxRetries}
                    onChange={(e) => setMaxRetries(Math.max(0, Math.min(3, Number(e.target.value) || 0)))}
                    className="w-full h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-500 mb-1">Screenshot</label>
                  <select
                    value={screenshotMode}
                    onChange={(e) => setScreenshotMode(e.target.value as 'on_failure' | 'always' | 'never')}
                    className="w-full h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0d0d10] px-1 text-[11px]"
                  >
                    <option value="on_failure">On failure</option>
                    <option value="always">Always</option>
                    <option value="never">Never</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Toggles */}
          <div className="flex flex-wrap items-center gap-5 pt-1 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyOnSuccess}
                onChange={(e) => setNotifyOnSuccess(e.target.checked)}
                className="rounded border-zinc-400 text-indigo-600"
              />
              Notify on SUCCESS
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyOnFailure}
                onChange={(e) => setNotifyOnFailure(e.target.checked)}
                className="rounded border-zinc-400 text-indigo-600"
              />
              Notify on FAILED
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={allowConcurrent}
                onChange={(e) => setAllowConcurrent(e.target.checked)}
                className="rounded border-zinc-400 text-indigo-600"
              />
              Allow concurrent runs
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-zinc-200 dark:border-zinc-800">
            <Button type="button" variant="ghost" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : editing ? 'Save & Update Schedule' : 'Create Automation'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Execution Detail Modal (Logs, Result, Errors, Screenshot) */}
      <Modal
        open={Boolean(selectedExecutionId)}
        onClose={() => {
          setSelectedExecutionId(null);
          if (searchParams.has('execution')) {
            searchParams.delete('execution');
            setSearchParams(searchParams);
          }
        }}
        title="Execution Details & Logs"
        maxWidth="max-w-3xl"
      >
        {execDetailLoading || !execDetailData?.execution ? (
          <div className="space-y-3">
            <Skeleton className="h-16" />
            <Skeleton className="h-48" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <StatusBadge status={execDetailData.execution.status} />
                <span className="text-xs font-medium">
                  {execDetailData.execution.automations?.name}
                </span>
                <Badge variant="neutral">v{execDetailData.execution.script_version}</Badge>
                <span className="text-xs font-mono text-zinc-500">
                  {execDetailData.execution.duration_ms
                    ? `${(execDetailData.execution.duration_ms / 1000).toFixed(2)}s`
                    : 'Running...'}
                </span>
              </div>

              {['PENDING', 'RUNNING'].includes(execDetailData.execution.status) && (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => cancelMutation.mutate(execDetailData.execution.id)}
                >
                  <Square className="h-3 w-3" /> Cancel Run
                </Button>
              )}
            </div>

            {execDetailData.execution.error_message && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-3 text-xs space-y-1">
                <p className="font-semibold text-rose-500">{execDetailData.execution.error_message}</p>
                {execDetailData.execution.error_stack && (
                  <pre className="text-[10px] font-mono text-rose-400/90 overflow-x-auto max-h-40">
                    {execDetailData.execution.error_stack}
                  </pre>
                )}
              </div>
            )}

            {/* Website Preview (rendered strictly when execution result has a valid HTTP/HTTPS openUrl) */}
            {(() => {
              const preview = getExecutionWebsitePreview(execDetailData.execution);
              if (!preview) return null;
              return (
                <div className="rounded-xl border border-indigo-500/30 bg-zinc-50 dark:bg-[#13131a] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Globe className="h-4 w-4 text-indigo-500 shrink-0" />
                      <h3 className="text-xs font-semibold tracking-wide uppercase text-zinc-700 dark:text-zinc-200">
                        Website Preview
                      </h3>
                    </div>
                    {preview.pageLoaded && (
                      <Badge variant="emerald">
                        <CheckCircle2 className="h-3 w-3" /> Page Loaded
                      </Badge>
                    )}
                  </div>

                  <dl className="grid grid-cols-1 sm:grid-cols-[90px_1fr] gap-x-3 gap-y-1.5 text-xs">
                    <dt className="text-zinc-500 dark:text-zinc-400">Website</dt>
                    <dd className="font-medium text-zinc-900 dark:text-zinc-100 break-words">
                      {preview.website}
                    </dd>

                    {preview.title && (
                      <>
                        <dt className="text-zinc-500 dark:text-zinc-400">Title</dt>
                        <dd className="text-zinc-800 dark:text-zinc-200 break-words">
                          {preview.title}
                        </dd>
                      </>
                    )}

                    <dt className="text-zinc-500 dark:text-zinc-400">URL</dt>
                    <dd className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 break-all">
                      {preview.currentUrl}
                    </dd>
                  </dl>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => handleOpenInNewTab(preview.openUrl)}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open in New Tab
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => handleCopyUrl(preview.openUrl)}
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy URL
                    </Button>
                  </div>
                </div>
              );
            })()}

            {execDetailData.execution.result && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-xs font-semibold">Stored Result (available to future runs as `previousResult`)</p>
                  <div className="flex gap-1.5">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await navigator.clipboard.writeText(JSON.stringify(execDetailData.execution.result, null, 2));
                        toast({ title: 'Copied result JSON', variant: 'success' });
                      }}
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => saveResultToNoteMutation.mutate(execDetailData.execution)}
                    >
                      <StickyNote className="h-3 w-3" /> Save to Notes
                    </Button>
                  </div>
                </div>
                <pre className="rounded-lg bg-zinc-950 text-emerald-300 p-3 text-[11px] font-mono overflow-x-auto max-h-44">
                  {JSON.stringify(execDetailData.execution.result, null, 2)}
                </pre>
              </div>
            )}

            <div>
              <p className="text-xs font-semibold mb-1 flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5" /> Console Logs
              </p>
              <div className="rounded-lg bg-zinc-950 text-zinc-200 p-3 text-[11px] font-mono space-y-1 max-h-60 overflow-y-auto">
                {(execDetailData.execution.console_logs || []).length === 0 ? (
                  <span className="text-zinc-500">Waiting for logs...</span>
                ) : (
                  (execDetailData.execution.console_logs || []).map((entry, idx) => (
                    <div key={idx} className="flex gap-2">
                      <span className="text-zinc-500 shrink-0">
                        {new Date(entry.ts).toLocaleTimeString()}
                      </span>
                      <span
                        className={
                          entry.level === 'error'
                            ? 'text-rose-400'
                            : entry.level === 'warn'
                            ? 'text-amber-400'
                            : entry.level === 'browser'
                            ? 'text-sky-400'
                            : 'text-zinc-200'
                        }
                      >
                        {entry.message}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {execDetailData.execution.screenshot_data && (
              <div>
                <p className="text-xs font-semibold mb-1 flex items-center gap-1.5">
                  <ImageIcon className="h-3.5 w-3.5" /> Captured Screenshot
                </p>
                <img
                  src={execDetailData.execution.screenshot_data}
                  alt="Automation screenshot"
                  className="rounded-lg border border-zinc-200 dark:border-zinc-800 max-h-96 w-full object-contain bg-black"
                />
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Script Versions Modal */}
      <Modal
        open={Boolean(versionsAutoId)}
        onClose={() => setVersionsAutoId(null)}
        title="Script Version History"
        description="Restore any previous version of your automation script."
        maxWidth="max-w-2xl"
      >
        {versionsLoading ? (
          <Skeleton className="h-40" />
        ) : (
          <div className="space-y-3">
            {(versionsData?.versions || []).map((ver) => (
              <div
                key={ver.id}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="indigo">
                      <Layers className="h-3 w-3" /> v{ver.version_number}
                    </Badge>
                    <span className="text-xs text-zinc-500">
                      {ver.change_note || 'Saved version'} · {formatDateTimeInTz(ver.created_at)}
                    </span>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={
                      ver.version_number === versionsData?.automation?.current_version ||
                      restoreVersionMutation.isPending
                    }
                    onClick={() =>
                      restoreVersionMutation.mutate({
                        id: versionsAutoId!,
                        versionNumber: ver.version_number,
                      })
                    }
                  >
                    <RotateCcw className="h-3 w-3" />
                    {ver.version_number === versionsData?.automation?.current_version
                      ? 'Current'
                      : 'Restore'}
                  </Button>
                </div>
                <pre className="rounded-lg bg-zinc-950 text-zinc-300 p-2.5 text-[10px] font-mono overflow-x-auto max-h-28">
                  {ver.script_code}
                </pre>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
