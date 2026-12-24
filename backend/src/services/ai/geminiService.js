import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { parseNaturalLanguageReminder } from '../reminders/nlParser.js';

/**
 * Free-Tier-Safe Gemini AI Service.
 *
 * Design principles:
 * - Strictly optional: requires GEMINI_API_KEY in backend env (never exposed to frontend).
 * - Never auto-called during RSS ingestion — ONLY on explicit user click.
 * - Strict daily global cap, per-user daily cap, and per-minute throttle.
 * - Aggressive caching (in-memory + optional Supabase `ai_cache` table if migration applied)
 *   so repeated views of the same article summary or briefing cost 0 API requests.
 * - Uses `x-goog-api-key` header (key never placed in URL query strings or logs).
 */

export class GeminiError extends Error {
  constructor(message, statusCode = 500, code = 'GEMINI_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

const memoryCache = new Map(); // key -> { value, expiresAt }
const MAX_MEMORY_CACHE_ENTRIES = 300;
const ARTICLE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const BRIEFING_CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const PARSE_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// Quota counters keyed by YYYY-MM-DD (UTC)
let quotaDay = '';
let globalUsedToday = 0;
const userUsedToday = new Map(); // userId -> count
let recentRequestTimestamps = []; // timestamps within last 60s

function getTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

function rolloverQuotaIfNeeded() {
  const today = getTodayKey();
  if (quotaDay !== today) {
    quotaDay = today;
    globalUsedToday = 0;
    userUsedToday.clear();
  }
  const minuteAgo = Date.now() - 60000;
  recentRequestTimestamps = recentRequestTimestamps.filter((ts) => ts > minuteAgo);
}

function sha256(str) {
  return crypto.createHash('sha256').update(String(str)).digest('hex');
}

function pruneMemoryCache() {
  const now = Date.now();
  for (const [key, entry] of memoryCache.entries()) {
    if (entry.expiresAt <= now) {
      memoryCache.delete(key);
    }
  }
  if (memoryCache.size > MAX_MEMORY_CACHE_ENTRIES) {
    const excess = memoryCache.size - MAX_MEMORY_CACHE_ENTRIES;
    let i = 0;
    for (const key of memoryCache.keys()) {
      memoryCache.delete(key);
      i += 1;
      if (i >= excess) break;
    }
  }
}

function getFromMemoryCache(key) {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value;
}

function setInMemoryCache(key, value, ttlMs) {
  pruneMemoryCache();
  memoryCache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
}

async function readCache(key) {
  const mem = getFromMemoryCache(key);
  if (mem) return mem;

  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) return null;
    const { data, error } = await supabase
      .from('ai_cache')
      .select('payload, expires_at')
      .eq('cache_key', key)
      .maybeSingle();

    if (error || !data) return null;
    if (new Date(data.expires_at).getTime() <= Date.now()) return null;

    setInMemoryCache(key, data.payload, Math.max(60000, new Date(data.expires_at).getTime() - Date.now()));
    return data.payload;
  } catch {
    return null;
  }
}

async function writeCache(key, kind, payload, ttlMs) {
  setInMemoryCache(key, payload, ttlMs);

  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) return;
    await supabase.from('ai_cache').upsert(
      {
        cache_key: key,
        kind,
        model: env.geminiModel,
        payload,
        expires_at: new Date(Date.now() + ttlMs).toISOString(),
      },
      { onConflict: 'cache_key' }
    );
  } catch {
    // Gracefully stay in-memory if optional ai_cache migration hasn't been run yet
  }
}

function consumeQuota(userId) {
  rolloverQuotaIfNeeded();
  const uid = userId || 'anon';
  const userUsed = userUsedToday.get(uid) || 0;

  if (globalUsedToday >= env.geminiDailyLimit) {
    throw new GeminiError(
      `Daily free-tier Gemini limit reached (${env.geminiDailyLimit}/${env.geminiDailyLimit}). Cached summaries remain available; resets at 00:00 UTC.`,
      429,
      'GEMINI_DAILY_LIMIT'
    );
  }
  if (userUsed >= env.geminiPerUserDailyLimit) {
    throw new GeminiError(
      `Your daily AI limit was reached (${env.geminiPerUserDailyLimit}/${env.geminiPerUserDailyLimit}). Try again tomorrow to protect your free-tier quota.`,
      429,
      'GEMINI_USER_LIMIT'
    );
  }
  if (recentRequestTimestamps.length >= env.geminiRpmLimit) {
    throw new GeminiError(
      `Rate limit active (${env.geminiRpmLimit} AI requests/min). Wait a few seconds and try again.`,
      429,
      'GEMINI_RATE_LIMIT'
    );
  }

  globalUsedToday += 1;
  userUsedToday.set(uid, userUsed + 1);
  recentRequestTimestamps.push(Date.now());
}

export function getGeminiStatus(userId = null) {
  rolloverQuotaIfNeeded();
  const configured = Boolean(env.geminiApiKey);
  const uid = userId || 'anon';
  const userUsed = userUsedToday.get(uid) || 0;

  return {
    configured,
    model: configured ? env.geminiModel : null,
    dailyLimit: env.geminiDailyLimit,
    usedToday: globalUsedToday,
    remainingToday: Math.max(0, env.geminiDailyLimit - globalUsedToday),
    userDailyLimit: env.geminiPerUserDailyLimit,
    userUsedToday: userUsed,
    userRemainingToday: Math.max(0, env.geminiPerUserDailyLimit - userUsed),
    rpmLimit: env.geminiRpmLimit,
    resetDateUtc: quotaDay,
  };
}

export function resetGeminiStateForTests() {
  memoryCache.clear();
  quotaDay = '';
  globalUsedToday = 0;
  userUsedToday.clear();
  recentRequestTimestamps = [];
}

async function callGemini({ prompt, maxOutputTokens = 320, temperature = 0.2, jsonMode = false, userId = null }) {
  if (!env.geminiApiKey) {
    throw new GeminiError(
      'GEMINI_API_KEY is not configured on the backend server. Add it in Render Environment Variables to enable optional AI features.',
      503,
      'GEMINI_NOT_CONFIGURED'
    );
  }

  consumeQuota(userId);

  const model = (env.geminiModel || 'gemini-flash-lite-latest')
    .trim()
    .toLowerCase()
    .replace(/^models\//, '')
    .replace(/\s+/g, '-');
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14000);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.geminiApiKey,
      },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          maxOutputTokens,
          temperature,
          ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
        },
      }),
    });

    if (response.status === 429) {
      throw new GeminiError(
        'Gemini API free-tier quota or rate limit was hit on Google’s side. Please wait a minute before trying again.',
        429,
        'GEMINI_UPSTREAM_RATE_LIMIT'
      );
    }

    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const msg = body?.error?.message || `Gemini API returned HTTP ${response.status}`;
      throw new GeminiError(msg, response.status >= 400 && response.status < 500 ? response.status : 502, 'GEMINI_UPSTREAM_ERROR');
    }

    const text = (body?.candidates?.[0]?.content?.parts || [])
      .map((p) => p?.text || '')
      .join('')
      .trim();

    if (!text) {
      throw new GeminiError('Gemini returned an empty response. Try again shortly.', 502, 'GEMINI_EMPTY_RESPONSE');
    }

    return { text, model };
  } catch (err) {
    if (err instanceof GeminiError) throw err;
    if (err?.name === 'AbortError') {
      throw new GeminiError('Gemini request timed out. Please try again.', 504, 'GEMINI_TIMEOUT');
    }
    throw new GeminiError(err?.message || 'Failed to reach Gemini API.', 502, 'GEMINI_NETWORK_ERROR');
  } finally {
    clearTimeout(timeout);
  }
}

export async function summarizeArticleWithGemini({ article, userId }) {
  const safeTitle = String(article?.title || '').trim().slice(0, 280);
  const safeSource = String(article?.source?.name || article?.source_name || 'News').trim().slice(0, 100);
  const safeBody = String(article?.content_excerpt || article?.description || '').trim().slice(0, 1800);
  const cacheKey = `art_${sha256(article?.id || `${safeTitle}|${safeSource}`)}`;

  const cached = await readCache(cacheKey);
  if (cached) {
    return { ...cached, cached: true, quota: getGeminiStatus(userId) };
  }

  const prompt = [
    'Summarize this news article concisely using ONLY the provided headline and excerpt.',
    'Do not invent facts. Output strictly valid JSON with shape:',
    '{"bullets":["short point 1","short point 2","short point 3"],"whyItMatters":"one concise sentence"}',
    '',
    `Source: ${safeSource}`,
    `Title: ${safeTitle}`,
    `Excerpt: ${safeBody || '(No excerpt provided — summarize cautiously from title only and note limited detail.)'}`,
  ].join('\n');

  const { text, model } = await callGemini({
    prompt,
    maxOutputTokens: 240,
    temperature: 0.2,
    jsonMode: true,
    userId,
  });

  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = {
      bullets: [text.slice(0, 280)],
      whyItMatters: '',
    };
  }

  const payload = {
    bullets: Array.isArray(parsed?.bullets)
      ? parsed.bullets.map((b) => String(b).trim()).filter(Boolean).slice(0, 4)
      : [],
    whyItMatters: String(parsed?.whyItMatters || '').trim().slice(0, 260),
    model,
    generatedAt: new Date().toISOString(),
    disclaimer: `Generated by Gemini (${model}) from headline/excerpt — verify with the original article.`,
  };

  await writeCache(cacheKey, 'article_summary', payload, ARTICLE_CACHE_TTL_MS);
  return { ...payload, cached: false, quota: getGeminiStatus(userId) };
}

export async function generateBriefingWithGemini({ articles = [], scope = 'all', userId }) {
  const top = articles.slice(0, 12).map((a, idx) => ({
    i: idx + 1,
    t: String(a.title || '').trim().slice(0, 140),
    s: String(a.source?.name || 'News').trim().slice(0, 40),
    l: a.importance_label || 'General',
  }));

  if (top.length === 0) {
    throw new GeminiError('No headlines available to generate a briefing.', 400, 'NO_ARTICLES');
  }

  const dayBucket = `${getTodayKey()}-${Math.floor(new Date().getUTCHours() / 2)}`;
  const headlineSig = sha256(top.map((h) => h.t).join('|')).slice(0, 16);
  const cacheKey = `brief_${scope}_${dayBucket}_${headlineSig}`;

  const cached = await readCache(cacheKey);
  if (cached) {
    return { ...cached, cached: true, quota: getGeminiStatus(userId) };
  }

  const scopeLabel = scope === 'tech' ? 'Technology' : scope === 'general' ? 'General & World' : 'Tech & World';
  const prompt = [
    `Create a concise executive ${scopeLabel} news briefing from these ${top.length} headlines ONLY.`,
    'Do not fabricate details beyond the headlines. Output strictly valid JSON:',
    '{"headline":"one short title","bullets":["key takeaway 1","key takeaway 2","key takeaway 3","key takeaway 4"],"watchNext":"one short sentence"}',
    '',
    ...top.map((h) => `${h.i}. [${h.l}] (${h.s}) ${h.t}`),
  ].join('\n');

  const { text, model } = await callGemini({
    prompt,
    maxOutputTokens: 320,
    temperature: 0.25,
    jsonMode: true,
    userId,
  });

  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = {
      headline: `${scopeLabel} Briefing`,
      bullets: [text.slice(0, 320)],
      watchNext: '',
    };
  }

  const payload = {
    scope,
    headline: String(parsed?.headline || `${scopeLabel} Briefing`).trim().slice(0, 120),
    bullets: Array.isArray(parsed?.bullets)
      ? parsed.bullets.map((b) => String(b).trim()).filter(Boolean).slice(0, 6)
      : [],
    watchNext: String(parsed?.watchNext || '').trim().slice(0, 220),
    headlinesCount: top.length,
    model,
    generatedAt: new Date().toISOString(),
    disclaimer: `Generated by Gemini (${model}) from ${top.length} headlines — cached for 2h to conserve free-tier quota.`,
  };

  await writeCache(cacheKey, 'briefing', payload, BRIEFING_CACHE_TTL_MS);
  return { ...payload, cached: false, quota: getGeminiStatus(userId) };
}

export async function parseReminderWithGemini({ text, timezone = 'Asia/Kolkata', userId }) {
  const raw = String(text || '').trim().slice(0, 300);
  if (!raw) return null;

  const fallback = parseNaturalLanguageReminder(raw, { timezone });

  // Skip calling Gemini if not configured — transparently return rule-based parse
  if (!env.geminiApiKey) {
    return { parsed: fallback, engine: 'rule_based', cached: false, quota: getGeminiStatus(userId) };
  }

  const cacheKey = `rem_${sha256(`${timezone}|${raw.toLowerCase()}`)}`;
  const cached = await readCache(cacheKey);
  if (cached) {
    return { parsed: cached, engine: 'gemini', cached: true, quota: getGeminiStatus(userId) };
  }

  try {
    const nowIso = new Date().toISOString();
    const prompt = [
      `Current UTC time: ${nowIso}. User timezone: ${timezone}.`,
      'Parse this reminder request into strict JSON:',
      '{"title":"clean short title","remindAt":"ISO-8601 UTC timestamp","recurrenceRule":"once|every_minute|hourly|daily|weekly|monthly|custom:N:minutes|custom:N:hours|custom:N:days@HH:MM|custom:weekdays:0,1@HH:MM"}',
      'Rules: weekday 0=Sunday..6=Saturday. Use Asia/Kolkata offset +05:30 if that is the timezone and convert to UTC ISO ending in Z.',
      `Input: ${raw}`,
    ].join('\n');

    const { text: out, model } = await callGemini({
      prompt,
      maxOutputTokens: 160,
      temperature: 0,
      jsonMode: true,
      userId,
    });

    const data = JSON.parse(out);
    const remindAtDate = new Date(data?.remindAt || '');
    const parsed = {
      title: String(data?.title || fallback?.title || raw).trim().slice(0, 200),
      remindAt: Number.isNaN(remindAtDate.getTime()) ? fallback?.remindAt : remindAtDate.toISOString(),
      timezone,
      recurrenceRule: String(data?.recurrenceRule || fallback?.recurrenceRule || 'once').trim(),
      parser: `gemini:${model}`,
    };

    await writeCache(cacheKey, 'reminder_parse', parsed, PARSE_CACHE_TTL_MS);
    return { parsed, engine: 'gemini', cached: false, quota: getGeminiStatus(userId) };
  } catch (err) {
    // Gracefully fall back to local deterministic parser so reminders never fail
    return {
      parsed: fallback,
      engine: 'rule_based_fallback',
      fallbackReason: err?.message || 'Gemini unavailable',
      cached: false,
      quota: getGeminiStatus(userId),
    };
  }
}
