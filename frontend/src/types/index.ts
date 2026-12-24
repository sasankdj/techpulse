export type ImportanceLabel = 'Breaking' | 'Important' | 'Trending' | 'General';
export type NewsScope = 'all' | 'tech' | 'general';
export type SourceScope = 'tech' | 'general';

export interface Category {
  id: string;
  name: string;
  slug: string;
  group_name: string;
  scope?: SourceScope;
}

export interface Source {
  id: string;
  name: string;
  feed_url: string;
  website_url: string;
  favicon_url?: string | null;
  category: string;
  scope?: SourceScope;
  is_custom?: boolean;
  reliability_score: number;
  enabled: boolean;
  last_fetched_at?: string | null;
  last_success_at?: string | null;
  last_error?: string | null;
  failure_count?: number;
}

export interface SourcePreset {
  name: string;
  feed_url: string;
  website_url: string;
  favicon_url?: string | null;
  category: string;
  scope: SourceScope;
  reliability_score: number;
  group: string;
}

export interface FeedPreview {
  feedUrl: string;
  title: string;
  description: string;
  link: string;
  itemCount: number;
  sampleItems: Array<{ title: string; link: string; pubDate: string | null }>;
}

export interface DiscoveredFeed {
  title: string;
  feedUrl: string;
  type?: string;
  itemCount?: number;
}

export interface CustomFeed {
  id: string;
  name: string;
  scope: NewsScope;
  categories: string[];
  q: string;
}

export interface Article {
  id: string;
  title: string;
  url: string;
  normalized_url?: string;
  description?: string | null;
  content_excerpt?: string | null;
  summary_source?: 'rss_excerpt' | 'extractive' | 'ollama';
  image_url?: string | null;
  source_id?: string;
  scope?: SourceScope;
  source?: {
    id?: string;
    name: string;
    website_url?: string;
    favicon_url?: string | null;
    reliability_score?: number;
    scope?: SourceScope;
  } | null;
  published_at: string;
  fetched_at?: string;
  importance_score: number;
  importance_label: ImportanceLabel;
  cluster_id?: string | null;
  corroboration_count: number;
  keywords?: string[];
  categories: Category[];
  is_read: boolean;
  is_bookmarked: boolean;
}

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'todo' | 'in_progress' | 'completed' | 'overdue';

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
}

export interface Task {
  id: string;
  user_id?: string;
  title: string;
  description?: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  category: string;
  subtasks: Subtask[];
  recurrence_rule?: string | null;
  due_at?: string | null;
  completed_at?: string | null;
  reminder_enabled?: boolean;
  reminder_lead_minutes?: number;
  reminder_channel?: NotificationChannel;
  reminder_recurrence_rule?: string | null;
  next_reminder_at?: string | null;
  last_reminded_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface TaskStats {
  total: number;
  completed: number;
  pending: number;
  overdue: number;
  completionPercentage: number;
}

export type NotificationChannel = 'both' | 'browser' | 'telegram';

export interface Reminder {
  id: string;
  user_id?: string;
  title: string;
  description?: string | null;
  remind_at: string;
  timezone: string;
  recurrence_rule: string;
  notification_channel: NotificationChannel;
  is_active: boolean;
  is_completed: boolean;
  snoozed_until?: string | null;
  last_triggered_at?: string | null;
  created_at: string;
}

export type NoteColor = 'default' | 'indigo' | 'emerald' | 'amber' | 'rose' | 'sky';

export interface Note {
  id: string;
  user_id?: string;
  title: string;
  content: string;
  tags: string[];
  color: NoteColor;
  is_pinned: boolean;
  is_archived: boolean;
  linked_article_id?: string | null;
  linked_article_title?: string | null;
  linked_article_url?: string | null;
  linked_task_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface NoteStats {
  total: number;
  active: number;
  pinned: number;
  archived: number;
}

export interface SavedLink {
  id: string;
  user_id?: string;
  title: string;
  url: string;
  description?: string | null;
  group_name: string;
  favicon_url?: string | null;
  is_pinned: boolean;
  click_count: number;
  created_at: string;
  updated_at?: string;
}

export interface LinksStats {
  total: number;
  groups: number;
  pinned: number;
}

export type AutomationScheduleType =
  | 'manual'
  | 'every_minutes'
  | 'every_hours'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'cron';

export type AutomationExecutionStatus = 'PENDING' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'CANCELLED';

export interface AutomationScheduleConfig {
  interval?: number;
  minute?: number;
  time?: string;
  days?: number[];
  dayOfMonth?: number;
  expression?: string;
}

export interface Automation {
  id: string;
  user_id?: string;
  name: string;
  description?: string | null;
  script_code: string;
  current_version: number;
  params: Record<string, unknown>;
  schedule_type: AutomationScheduleType;
  schedule_config: AutomationScheduleConfig;
  cron_expression?: string | null;
  schedule_label?: string;
  timezone: string;
  is_active: boolean;
  notify_on_success: boolean;
  notify_on_failure: boolean;
  timeout_ms: number;
  max_retries: number;
  screenshot_mode: 'on_failure' | 'always' | 'never';
  allow_concurrent: boolean;
  last_run_at?: string | null;
  next_run_at?: string | null;
  next_runs?: string[];
  last_status?: AutomationExecutionStatus | null;
  last_result?: Record<string, unknown> | null;
  created_at: string;
  updated_at?: string;
}

export interface AutomationVersion {
  id: string;
  automation_id: string;
  version_number: number;
  script_code: string;
  change_note?: string | null;
  created_at: string;
}

export interface AutomationLogEntry {
  ts: string;
  level: 'info' | 'warn' | 'error' | 'browser';
  message: string;
}

export interface AutomationWebsitePreview {
  website: string;
  title?: string | null;
  currentUrl: string;
  openUrl: string;
  pageLoaded: boolean;
}

export interface AutomationExecution {
  id: string;
  automation_id: string;
  trigger_type: 'manual' | 'scheduled' | 'retry';
  status: AutomationExecutionStatus;
  script_version: number;
  started_at?: string | null;
  ended_at?: string | null;
  duration_ms?: number | null;
  result?: Record<string, unknown> | null;
  website_preview?: AutomationWebsitePreview | null;
  console_logs?: AutomationLogEntry[];
  error_message?: string | null;
  error_stack?: string | null;
  screenshot_data?: string | null;
  created_at: string;
  automations?: { id?: string; name: string; timezone?: string; current_version?: number } | null;
}

export interface AutomationStats {
  total: number;
  active: number;
  paused: number;
  recentRuns: number;
  successRate: number;
}

export interface AutomationSystemStatus {
  engine?: string;
  ready?: boolean;
  connected: boolean;
  chromiumInstalled?: boolean;
  scheduledCount?: number;
  counts?: Record<string, number>;
  error?: string;
  template: string;
}

export interface NotificationPreferences {
  browser_enabled: boolean;
  telegram_enabled: boolean;
  hourly_news_enabled: boolean;
  daily_digest_enabled: boolean;
  digest_time: string;
  importance_threshold: number;
  news_alert_scope?: NewsScope;
  news_refresh_minutes?: number;
  timezone: string;
}

export interface UserProfile {
  id: string;
  email: string;
  display_name: string;
  timezone: string;
  default_news_scope?: NewsScope;
  custom_feeds?: CustomFeed[];
  preferred_categories: string[];
  preferred_sources: string[];
}

export interface NotificationLog {
  id: string;
  notification_type: 'daily_digest' | 'hourly_news' | 'reminder' | 'task_deadline' | 'test';
  reference_id?: string | null;
  channel: 'browser' | 'telegram';
  status: 'pending' | 'sent' | 'failed' | 'retrying';
  attempt_count: number;
  sent_at: string;
  error_message?: string | null;
}

export interface TelegramStatus {
  connected: boolean;
  enabled: boolean;
  chatId: string | null;
  botUsername: string | null;
  hasCustomBotToken: boolean;
  isVerified: boolean;
  defaultServerBotAvailable: boolean;
  encryptionConfigured: boolean;
  updatedAt?: string | null;
}

export interface DashboardStatsResponse {
  scope?: NewsScope;
  news: {
    totalArticles: number;
    last24hArticles: number;
    breakingOrTrending24h: number;
    activeSources: number;
    bookmarkedCount: number;
    lastSyncedAt?: string | null;
  };
  breakingNews: Article[];
  latestNews: Article[];
  tasks: {
    stats: TaskStats;
    today: Task[];
  };
  reminders: {
    upcoming: Reminder[];
  };
  notes?: {
    count: number;
    recent?: Array<Pick<Note, 'id' | 'title' | 'content' | 'color' | 'is_pinned' | 'updated_at'>>;
  };
  links?: {
    count: number;
    recent?: Array<Pick<SavedLink, 'id' | 'title' | 'url' | 'group_name' | 'favicon_url' | 'is_pinned'>>;
  };
  notifications: {
    browserEnabled: boolean;
    telegramEnabled: boolean;
    hourlyNewsEnabled?: boolean;
    dailyDigestEnabled?: boolean;
    digestTime: string;
    timezone: string;
    newsAlertScope?: NewsScope;
  };
}

export interface GeminiStatus {
  configured: boolean;
  model: string | null;
  dailyLimit: number;
  usedToday: number;
  remainingToday: number;
  userDailyLimit: number;
  userUsedToday: number;
  userRemainingToday: number;
  rpmLimit: number;
  resetDateUtc: string;
}

export interface ArticleAiSummary {
  bullets: string[];
  whyItMatters: string;
  model: string;
  generatedAt: string;
  disclaimer: string;
  cached?: boolean;
  quota?: GeminiStatus;
}

export interface NewsAiBriefing {
  scope: NewsScope;
  headline: string;
  bullets: string[];
  watchNext: string;
  headlinesCount: number;
  model: string;
  generatedAt: string;
  disclaimer: string;
  cached?: boolean;
  quota?: GeminiStatus;
}

export interface PaginationInfo {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasPrev?: boolean;
  hasNext?: boolean;
}
