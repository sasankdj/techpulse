import { frontendEnv, isSupabaseConfigured } from './env';
import { getSupabaseClient } from './supabase';
import { PREVIEW_CATEGORIES, PREVIEW_SOURCE_PRESETS, previewStore } from './mockData';
import type {
  Article,
  ArticleAiSummary,
  Automation,
  AutomationExecution,
  AutomationScheduleConfig,
  AutomationStats,
  AutomationSystemStatus,
  AutomationVersion,
  Category,
  DashboardStatsResponse,
  DiscoveredFeed,
  FeedPreview,
  GeminiStatus,
  LinksStats,
  NewsAiBriefing,
  NewsScope,
  Note,
  NoteStats,
  NotificationLog,
  NotificationPreferences,
  PaginationInfo,
  Reminder,
  SavedLink,
  Source,
  SourcePreset,
  Task,
  TaskStats,
  TelegramStatus,
  UserProfile,
} from '../types';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 500, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function getAccessToken(): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token || null;
}

async function requestJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${frontendEnv.apiBaseUrl}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      'Unable to reach the TechPulse backend API. Make sure the backend server is running on ' +
        frontendEnv.apiBaseUrl,
      0,
      'NETWORK_ERROR'
    );
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(
      data.error || data.message || `Request failed with HTTP ${response.status}`,
      response.status,
      data.code || 'API_ERROR'
    );
  }
  return data as T;
}

export const api = {
  isPreviewMode: () => !isSupabaseConfigured,

  async getHealth() {
    try {
      return await requestJson<{
        status: string;
        timezone: string;
        database: { status: string; error?: string };
        capabilities: {
          supabaseConfigured: boolean;
          webPushConfigured: boolean;
          defaultTelegramConfigured: boolean;
          encryptionConfigured: boolean;
          ollamaConfigured: boolean;
        };
      }>('/api/health');
    } catch {
      return null;
    }
  },

  async getDashboardStats(scope: NewsScope = 'all'): Promise<DashboardStatsResponse> {
    if (!isSupabaseConfigured) return previewStore.getDashboardStats(scope);
    const qs = scope !== 'all' ? `?scope=${encodeURIComponent(scope)}` : '';
    return requestJson<DashboardStatsResponse>(`/api/dashboard/stats${qs}`);
  },

  async getCategories(): Promise<{ categories: Category[] }> {
    if (!isSupabaseConfigured) return { categories: PREVIEW_CATEGORIES };
    return requestJson<{ categories: Category[] }>('/api/news/categories');
  },

  async getSources(params: Record<string, string | undefined> = {}): Promise<{ sources: Source[] }> {
    if (!isSupabaseConfigured) return previewStore.getSources(params);
    const search = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v && v !== 'all') search.set(k, v);
    });
    const qs = search.toString();
    return requestJson<{ sources: Source[] }>(`/api/sources${qs ? `?${qs}` : ''}`);
  },

  async getSourcePresets(): Promise<{ presets: SourcePreset[] }> {
    if (!isSupabaseConfigured) return { presets: PREVIEW_SOURCE_PRESETS };
    return requestJson<{ presets: SourcePreset[] }>('/api/sources/presets');
  },

  async discoverFeeds(url: string): Promise<{ websiteUrl: string; feeds: DiscoveredFeed[] }> {
    if (!isSupabaseConfigured) {
      throw new ApiError(
        'Live RSS discovery requires the backend server with Supabase configured.',
        503,
        'SUPABASE_NOT_CONFIGURED'
      );
    }
    return requestJson('/api/sources/discover', {
      method: 'POST',
      body: JSON.stringify({ url }),
    });
  },

  async testFeedUrl(feed_url: string): Promise<{ ok: boolean; preview: FeedPreview }> {
    if (!isSupabaseConfigured) {
      throw new ApiError(
        'Live RSS testing requires the backend server with Supabase configured.',
        503,
        'SUPABASE_NOT_CONFIGURED'
      );
    }
    return requestJson('/api/sources/test', {
      method: 'POST',
      body: JSON.stringify({ feed_url }),
    });
  },

  async createSource(payload: Partial<Source> & { fetch_now?: boolean }): Promise<{
    source: Source;
    ingestResult?: { articlesInserted?: number; error?: string } | null;
  }> {
    if (!isSupabaseConfigured) return previewStore.createSource(payload);
    return requestJson('/api/sources', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateSource(id: string, payload: Partial<Source>): Promise<{ source: Source }> {
    if (!isSupabaseConfigured) return previewStore.updateSource(id, payload);
    return requestJson(`/api/sources/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async deleteSource(id: string) {
    if (!isSupabaseConfigured) return previewStore.deleteSource(id);
    return requestJson(`/api/sources/${id}`, { method: 'DELETE' });
  },

  async fetchSourceNow(id: string): Promise<{
    message: string;
    result: { articlesInserted?: number; source?: string };
  }> {
    if (!isSupabaseConfigured) {
      throw new ApiError(
        'Fetching live RSS requires Supabase configured on the backend.',
        503,
        'SUPABASE_NOT_CONFIGURED'
      );
    }
    return requestJson(`/api/sources/${id}/fetch`, { method: 'POST' });
  },

  async getNews(params: Record<string, string | undefined>): Promise<{
    articles: Article[];
    pagination: PaginationInfo;
  }> {
    if (!isSupabaseConfigured) return previewStore.getNews(params);
    const search = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== 'all') search.set(k, v);
    });
    const qs = search.toString();
    return requestJson(`/api/news${qs ? `?${qs}` : ''}`);
  },

  async getClusterArticles(clusterId: string): Promise<{ clusterId: string; articles: Article[] }> {
    if (!isSupabaseConfigured) return previewStore.getCluster(clusterId);
    return requestJson(`/api/news/clusters/${encodeURIComponent(clusterId)}`);
  },

  async updateArticleState(articleId: string, patch: { is_read?: boolean; is_bookmarked?: boolean }) {
    if (!isSupabaseConfigured) return previewStore.updateArticleState(articleId, patch);
    return requestJson(`/api/news/${articleId}/state`, {
      method: 'POST',
      body: JSON.stringify(patch),
    });
  },

  async refreshNewsFeeds() {
    if (!isSupabaseConfigured) {
      throw new ApiError(
        'Live RSS ingestion requires Supabase credentials. Configure backend/.env & frontend/.env to ingest live feeds.',
        503,
        'SUPABASE_NOT_CONFIGURED'
      );
    }
    return requestJson<{
      message: string;
      result: { articlesInserted: number; sourcesSucceeded: number; sourcesProcessed?: number };
    }>('/api/news/refresh', { method: 'POST' });
  },

  async getTasks(params: Record<string, string | undefined> = {}): Promise<{ tasks: Task[]; stats: TaskStats }> {
    if (!isSupabaseConfigured) return previewStore.getTasks(params);
    const search = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v && v !== 'all') search.set(k, v);
    });
    const qs = search.toString();
    return requestJson(`/api/tasks${qs ? `?${qs}` : ''}`);
  },

  async createTask(payload: Partial<Task>): Promise<{ task: Task }> {
    if (!isSupabaseConfigured) return previewStore.createTask(payload);
    return requestJson('/api/tasks', { method: 'POST', body: JSON.stringify(payload) });
  },

  async updateTask(id: string, payload: Partial<Task>): Promise<{ task: Task; spawnedNextTask?: Task | null }> {
    if (!isSupabaseConfigured) return previewStore.updateTask(id, payload);
    return requestJson(`/api/tasks/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },

  async deleteTask(id: string) {
    if (!isSupabaseConfigured) return previewStore.deleteTask(id);
    return requestJson(`/api/tasks/${id}`, { method: 'DELETE' });
  },

  async getReminders(status?: string): Promise<{ reminders: Reminder[] }> {
    if (!isSupabaseConfigured) return previewStore.getReminders();
    const qs = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
    return requestJson(`/api/reminders${qs}`);
  },

  async createReminder(payload: Partial<Reminder>): Promise<{ reminder: Reminder }> {
    if (!isSupabaseConfigured) return previewStore.createReminder(payload);
    return requestJson('/api/reminders', { method: 'POST', body: JSON.stringify(payload) });
  },

  async updateReminder(id: string, payload: Partial<Reminder>): Promise<{ reminder: Reminder }> {
    if (!isSupabaseConfigured) return previewStore.updateReminder(id, payload);
    return requestJson(`/api/reminders/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },

  async snoozeReminder(id: string, minutes: number): Promise<{ reminder: Reminder }> {
    if (!isSupabaseConfigured) return previewStore.snoozeReminder(id, minutes);
    return requestJson(`/api/reminders/${id}/snooze`, {
      method: 'POST',
      body: JSON.stringify({ minutes }),
    });
  },

  async deleteReminder(id: string) {
    if (!isSupabaseConfigured) return previewStore.deleteReminder(id);
    return requestJson(`/api/reminders/${id}`, { method: 'DELETE' });
  },

  async getNotes(params: Record<string, string | undefined> = {}): Promise<{
    notes: Note[];
    tags: string[];
    stats: NoteStats;
  }> {
    if (!isSupabaseConfigured) return previewStore.getNotes(params);
    const search = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v && v !== 'all') search.set(k, v);
    });
    const qs = search.toString();
    return requestJson(`/api/notes${qs ? `?${qs}` : ''}`);
  },

  async createNote(payload: Partial<Note>): Promise<{ note: Note }> {
    if (!isSupabaseConfigured) return previewStore.createNote(payload);
    return requestJson('/api/notes', { method: 'POST', body: JSON.stringify(payload) });
  },

  async updateNote(id: string, payload: Partial<Note>): Promise<{ note: Note }> {
    if (!isSupabaseConfigured) return previewStore.updateNote(id, payload);
    return requestJson(`/api/notes/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },

  async deleteNote(id: string) {
    if (!isSupabaseConfigured) return previewStore.deleteNote(id);
    return requestJson(`/api/notes/${id}`, { method: 'DELETE' });
  },

  async getLinks(params: Record<string, string | undefined> = {}): Promise<{
    links: SavedLink[];
    groups: string[];
    groupCounts: Record<string, number>;
    stats: LinksStats;
  }> {
    if (!isSupabaseConfigured) return previewStore.getLinks(params);
    const search = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v && v !== 'all') search.set(k, v);
    });
    const qs = search.toString();
    return requestJson(`/api/links${qs ? `?${qs}` : ''}`);
  },

  async createLink(payload: Partial<SavedLink>): Promise<{ link: SavedLink }> {
    if (!isSupabaseConfigured) return previewStore.createLink(payload);
    return requestJson('/api/links', { method: 'POST', body: JSON.stringify(payload) });
  },

  async updateLink(id: string, payload: Partial<SavedLink>): Promise<{ link: SavedLink }> {
    if (!isSupabaseConfigured) return previewStore.updateLink(id, payload);
    return requestJson(`/api/links/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },

  async recordLinkClick(id: string) {
    if (!isSupabaseConfigured) return previewStore.recordLinkClick(id);
    return requestJson(`/api/links/${id}/click`, { method: 'POST' });
  },

  async renameLinkGroup(old_name: string, new_name: string) {
    if (!isSupabaseConfigured) return previewStore.renameLinkGroup(old_name, new_name);
    return requestJson('/api/links/groups/rename', {
      method: 'POST',
      body: JSON.stringify({ old_name, new_name }),
    });
  },

  async deleteLink(id: string) {
    if (!isSupabaseConfigured) return previewStore.deleteLink(id);
    return requestJson(`/api/links/${id}`, { method: 'DELETE' });
  },

  async getAutomationStatus(): Promise<AutomationSystemStatus> {
    if (!isSupabaseConfigured) {
      return {
        engine: 'preview',
        ready: false,
        connected: false,
        chromiumInstalled: false,
        template: `module.exports = async function run({ page, browser, params, previousResult, log }) {\n  await page.goto(params?.url || "https://example.com");\n  const title = await page.title();\n  const currentUrl = page.url();\n  const website = new URL(currentUrl).hostname.replace(/^www\\./i, "");\n  log("Loaded: " + title);\n  return { success: true, message: "Done", data: { website, title, currentUrl, openUrl: currentUrl, pageLoaded: true, previousTitle: previousResult?.data?.title || null } };\n};`,
      };
    }
    return requestJson('/api/automations/status');
  },

  async getAutomations(): Promise<{ automations: Automation[]; stats: AutomationStats }> {
    if (!isSupabaseConfigured) return { automations: [], stats: { total: 0, active: 0, paused: 0, recentRuns: 0, successRate: 0 } };
    return requestJson('/api/automations');
  },

  async getAutomationDetail(id: string): Promise<{ automation: Automation; versions: AutomationVersion[] }> {
    return requestJson(`/api/automations/${id}`);
  },

  async validateAutomation(payload: {
    script_code?: string;
    filename?: string;
    schedule_type?: string;
    schedule_config?: AutomationScheduleConfig;
    cron_expression?: string | null;
    timezone?: string;
  }): Promise<{
    script: { valid: boolean; error?: string; warnings?: string[]; byteLength?: number } | null;
    schedule: { valid: boolean; error?: string; cronExpression?: string | null; description?: string; nextRuns?: string[] } | null;
  }> {
    return requestJson('/api/automations/validate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async createAutomation(payload: Partial<Automation> & { filename?: string; change_note?: string }): Promise<{
    automation: Automation;
    warnings?: string[];
  }> {
    return requestJson('/api/automations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateAutomation(
    id: string,
    payload: Partial<Automation> & { filename?: string; change_note?: string }
  ): Promise<{ automation: Automation; warnings?: string[] }> {
    return requestJson(`/api/automations/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async toggleAutomation(id: string, is_active: boolean): Promise<{ automation: Automation }> {
    return requestJson(`/api/automations/${id}/toggle`, {
      method: 'POST',
      body: JSON.stringify({ is_active }),
    });
  },

  async runAutomationNow(id: string): Promise<{ execution: AutomationExecution; message: string }> {
    return requestJson(`/api/automations/${id}/run`, { method: 'POST' });
  },

  async restoreAutomationVersion(id: string, version_number: number) {
    return requestJson(`/api/automations/${id}/restore-version`, {
      method: 'POST',
      body: JSON.stringify({ version_number }),
    });
  },

  async deleteAutomation(id: string) {
    return requestJson(`/api/automations/${id}`, { method: 'DELETE' });
  },

  async getAllExecutions(
    params: { limit?: number; status?: string; automationId?: string; q?: string } = {}
  ): Promise<{ executions: AutomationExecution[] }> {
    if (!isSupabaseConfigured) return { executions: [] };
    const search = new URLSearchParams();
    search.set('limit', String(params.limit || 60));
    if (params.status && params.status !== 'all') search.set('status', params.status);
    if (params.automationId && params.automationId !== 'all') search.set('automationId', params.automationId);
    if (params.q?.trim()) search.set('q', params.q.trim());
    return requestJson(`/api/automations/executions/all?${search.toString()}`);
  },

  async exportAutomationResults(id: string, format: 'json' | 'csv' = 'json') {
    const token = await getAccessToken();
    const res = await fetch(
      `${frontendEnv.apiBaseUrl}/api/automations/${id}/results/export?format=${format}`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }
    );
    if (!res.ok) {
      throw new ApiError('Failed to export results', res.status, 'EXPORT_ERROR');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `automation-results.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  },

  async getAutomationExecutions(id: string): Promise<{ executions: AutomationExecution[] }> {
    return requestJson(`/api/automations/${id}/executions`);
  },

  async getExecutionDetail(executionId: string): Promise<{ execution: AutomationExecution }> {
    return requestJson(`/api/automations/executions/${executionId}`);
  },

  async cancelExecution(executionId: string): Promise<{ execution: AutomationExecution }> {
    return requestJson(`/api/automations/executions/${executionId}/cancel`, { method: 'POST' });
  },

  async getAccessTokenForSse(): Promise<string | null> {
    return getAccessToken();
  },

  async getSettings(): Promise<{ profile: UserProfile; notificationPreferences: NotificationPreferences }> {
    if (!isSupabaseConfigured) return previewStore.getSettings();
    return requestJson('/api/settings');
  },

  async updateProfile(patch: Partial<UserProfile>): Promise<{ profile: UserProfile }> {
    if (!isSupabaseConfigured) return previewStore.updateProfile(patch);
    return requestJson('/api/settings/profile', { method: 'PUT', body: JSON.stringify(patch) });
  },

  async updateNotificationPreferences(
    patch: Partial<NotificationPreferences>
  ): Promise<{ notificationPreferences: NotificationPreferences }> {
    if (!isSupabaseConfigured) return previewStore.updateNotificationPrefs(patch);
    return requestJson('/api/settings/notifications', { method: 'PUT', body: JSON.stringify(patch) });
  },

  async getVapidPublicKey(): Promise<{ configured: boolean; publicKey: string }> {
    return requestJson('/api/notifications/vapid-public-key');
  },

  async getNotificationStatus(): Promise<{
    capabilities: Record<string, boolean | string>;
    preferences: NotificationPreferences | null;
    browserSubscriptionCount: number;
    telegram: { connected: boolean; chatId?: string; botUsername?: string };
    recentLogs: NotificationLog[];
  }> {
    if (!isSupabaseConfigured) {
      const { notificationPreferences } = previewStore.getSettings();
      return {
        capabilities: {
          supabaseConfigured: false,
          webPushConfigured: false,
          defaultTelegramConfigured: false,
          encryptionConfigured: false,
        },
        preferences: notificationPreferences,
        browserSubscriptionCount: 0,
        telegram: { connected: false },
        recentLogs: [],
      };
    }
    return requestJson('/api/notifications/status');
  },

  async subscribePush(subscription: PushSubscriptionJSON) {
    if (!isSupabaseConfigured) {
      throw new ApiError(
        'Web Push subscriptions require Supabase + VAPID keys configured on the backend.',
        503,
        'SUPABASE_NOT_CONFIGURED'
      );
    }
    return requestJson('/api/notifications/subscribe', {
      method: 'POST',
      body: JSON.stringify({ subscription, userAgent: navigator.userAgent }),
    });
  },

  async unsubscribePush(endpoint: string) {
    if (!isSupabaseConfigured) return { unsubscribed: true };
    return requestJson('/api/notifications/unsubscribe', {
      method: 'POST',
      body: JSON.stringify({ endpoint }),
    });
  },

  async testBrowserPush() {
    if (!isSupabaseConfigured) {
      throw new ApiError(
        'Cannot send a real Web Push notification in Preview Mode. Configure Supabase and VAPID keys in backend/.env first.',
        503,
        'SUPABASE_NOT_CONFIGURED'
      );
    }
    return requestJson<{ delivered: boolean; message: string }>('/api/notifications/test', {
      method: 'POST',
    });
  },

  async getTelegramStatus(): Promise<TelegramStatus> {
    if (!isSupabaseConfigured) return previewStore.getTelegramStatus();
    return requestJson('/api/telegram/status');
  },

  async connectTelegram(payload: { botToken?: string; chatId: string; enabled: boolean }) {
    if (!isSupabaseConfigured) {
      throw new ApiError(
        'Saving Telegram credentials requires Supabase + CREDENTIALS_ENCRYPTION_KEY configured on the backend.',
        503,
        'SUPABASE_NOT_CONFIGURED'
      );
    }
    return requestJson<{ connected: boolean; message: string; botUsername: string }>('/api/telegram/connect', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async disconnectTelegram() {
    if (!isSupabaseConfigured) return { disconnected: true };
    return requestJson('/api/telegram/disconnect', { method: 'POST' });
  },

  async testTelegram() {
    if (!isSupabaseConfigured) {
      throw new ApiError(
        'Cannot deliver a Telegram message in Preview Mode. Configure Supabase and connect your Telegram bot first.',
        503,
        'SUPABASE_NOT_CONFIGURED'
      );
    }
    return requestJson<{ delivered: boolean; message: string }>('/api/telegram/test', {
      method: 'POST',
    });
  },

  async getAiStatus(): Promise<GeminiStatus> {
    if (!isSupabaseConfigured) {
      return {
        configured: false,
        model: null,
        dailyLimit: 25,
        usedToday: 0,
        remainingToday: 25,
        userDailyLimit: 10,
        userUsedToday: 0,
        userRemainingToday: 10,
        rpmLimit: 4,
        resetDateUtc: new Date().toISOString().slice(0, 10),
      };
    }
    return requestJson('/api/ai/status');
  },

  async summarizeArticle(payload: {
    articleId?: string;
    title: string;
    description?: string | null;
    sourceName?: string;
  }): Promise<{ summary: ArticleAiSummary }> {
    if (!isSupabaseConfigured) {
      throw new ApiError(
        'Gemini AI summaries require the backend server with GEMINI_API_KEY configured.',
        503,
        'GEMINI_NOT_CONFIGURED'
      );
    }
    return requestJson('/api/ai/summarize-article', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async generateAiBriefing(payload: {
    scope: NewsScope;
    category?: string;
    group?: string;
  }): Promise<{ briefing: NewsAiBriefing }> {
    if (!isSupabaseConfigured) {
      throw new ApiError(
        'Gemini AI briefing requires the backend server with GEMINI_API_KEY configured.',
        503,
        'GEMINI_NOT_CONFIGURED'
      );
    }
    return requestJson('/api/ai/briefing', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async parseReminderWithAi(payload: {
    text: string;
    timezone?: string;
  }): Promise<{
    parsed: { title: string; remindAt: string; timezone: string; recurrenceRule: string; parser: string } | null;
    engine: string;
    fallbackReason?: string;
    cached?: boolean;
    quota?: GeminiStatus;
  }> {
    if (!isSupabaseConfigured) {
      return { parsed: null, engine: 'preview' };
    }
    return requestJson('/api/ai/parse-reminder', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
