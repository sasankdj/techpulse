/**
 * Safe normalization & validation helpers for Playwright automation execution results.
 *
 * Security guarantees:
 * - Strictly allows only `http:` and `https:` URLs (blocks javascript:, data:, file:, vbscript:, etc.).
 * - Rejects malformed URLs and URLs containing embedded username/password credentials.
 * - Recursively strips sensitive keys (cookies, tokens, passwords, session secrets, auth headers).
 * - Preserves backward compatibility with legacy automation scripts that do not return `openUrl`.
 */

const SENSITIVE_KEY_PATTERN =
  /(cookie|set[-_]?cookie|password|passwd|secret|api[-_]?key|auth(?:orization)?|access[-_]?token|refresh[-_]?token|id[-_]?token|session(?:[-_]?id|[-_]?token)?|bearer|credential|private[-_]?key|jwt)/i;

/**
 * Validates and normalizes an HTTP/HTTPS URL string.
 * Returns the safe href string, or `null` if invalid/unsafe.
 */
export function sanitizeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  // Block control chars / whitespace injection
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  // Reject embedded credentials in URLs (e.g. https://user:pass@host)
  if (parsed.username || parsed.password) {
    return null;
  }

  if (!parsed.hostname) {
    return null;
  }

  return parsed.href;
}

/**
 * Recursively strips keys that could leak cookies, passwords, auth tokens, or session data.
 */
export function stripSensitiveFields(value, depth = 0) {
  if (depth > 8 || value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;

  if (Array.isArray(value)) {
    return value.map((item) => stripSensitiveFields(item, depth + 1));
  }

  const clean = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      continue;
    }
    clean[key] = stripSensitiveFields(val, depth + 1);
  }
  return clean;
}

/**
 * Derives a clean display label for a website from an HTTP/HTTPS URL (no site-specific hardcoding).
 */
export function deriveWebsiteName(safeUrl) {
  const valid = sanitizeHttpUrl(safeUrl);
  if (!valid) return null;
  try {
    const hostname = new URL(valid).hostname.replace(/^www\./i, '');
    return hostname || null;
  } catch {
    return null;
  }
}

function asCleanString(value, maxLen = 300) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

/**
 * Normalizes a script's returned result with Playwright's final page URL & title.
 * Preserves backward compatibility with existing scripts while ensuring `openUrl`
 * is strictly validated as HTTP/HTTPS and no sensitive fields are stored.
 */
export function normalizeExecutionResult(rawUserResult, { pageUrl = null, pageTitle = null } = {}) {
  const safePageUrl = sanitizeHttpUrl(pageUrl);
  const safePageTitle = asCleanString(pageTitle, 240);

  // Strip sensitive keys from any object returned by user code
  const sanitized = stripSensitiveFields(rawUserResult);

  // If the script returned null/undefined, keep it null unless Playwright navigated to a real page
  if (sanitized === null || sanitized === undefined) {
    if (!safePageUrl) return null;
    return {
      success: true,
      message: safePageTitle ? `Opened ${safePageTitle}` : 'Page opened successfully',
      data: {
        website: deriveWebsiteName(safePageUrl),
        title: safePageTitle,
        currentUrl: safePageUrl,
        openUrl: safePageUrl,
        pageLoaded: true,
      },
    };
  }

  // Preserve primitive return values for backward compatibility
  if (typeof sanitized !== 'object' || Array.isArray(sanitized)) {
    return sanitized;
  }

  const next = { ...sanitized };
  const rawData =
    next.data && typeof next.data === 'object' && !Array.isArray(next.data)
      ? { ...next.data }
      : null;

  const hasExplicitOpenUrl =
    (rawData && Object.prototype.hasOwnProperty.call(rawData, 'openUrl') && rawData.openUrl !== undefined && rawData.openUrl !== null) ||
    (Object.prototype.hasOwnProperty.call(next, 'openUrl') && next.openUrl !== undefined && next.openUrl !== null);

  let validatedOpenUrl = null;
  if (rawData && rawData.openUrl !== undefined && rawData.openUrl !== null) {
    validatedOpenUrl = sanitizeHttpUrl(rawData.openUrl);
  } else if (next.openUrl !== undefined && next.openUrl !== null) {
    validatedOpenUrl = sanitizeHttpUrl(next.openUrl);
  }

  // If script did NOT explicitly specify an invalid openUrl, fall back to currentUrl / url / Playwright pageUrl
  if (!hasExplicitOpenUrl) {
    const candidate =
      sanitizeHttpUrl(rawData?.currentUrl) ||
      sanitizeHttpUrl(rawData?.url) ||
      sanitizeHttpUrl(next.currentUrl) ||
      sanitizeHttpUrl(next.url) ||
      safePageUrl;
    validatedOpenUrl = candidate || null;
  }

  // Always sanitize currentUrl / url fields if present so unsafe schemes never persist
  const validatedCurrentUrl =
    sanitizeHttpUrl(rawData?.currentUrl) ||
    sanitizeHttpUrl(next.currentUrl) ||
    safePageUrl ||
    validatedOpenUrl ||
    null;

  if (rawData && Object.prototype.hasOwnProperty.call(rawData, 'openUrl')) {
    if (validatedOpenUrl) rawData.openUrl = validatedOpenUrl;
    else delete rawData.openUrl;
  }
  if (Object.prototype.hasOwnProperty.call(next, 'openUrl')) {
    if (validatedOpenUrl) next.openUrl = validatedOpenUrl;
    else delete next.openUrl;
  }
  if (rawData && Object.prototype.hasOwnProperty.call(rawData, 'currentUrl')) {
    if (validatedCurrentUrl) rawData.currentUrl = validatedCurrentUrl;
    else delete rawData.currentUrl;
  }
  if (Object.prototype.hasOwnProperty.call(next, 'currentUrl')) {
    if (validatedCurrentUrl) next.currentUrl = validatedCurrentUrl;
    else delete next.currentUrl;
  }
  if (rawData && Object.prototype.hasOwnProperty.call(rawData, 'url')) {
    const safeDataUrl = sanitizeHttpUrl(rawData.url);
    if (safeDataUrl) rawData.url = safeDataUrl;
    else delete rawData.url;
  }

  if (validatedOpenUrl) {
    const mergedData = rawData || {};
    mergedData.website =
      asCleanString(mergedData.website, 120) ||
      asCleanString(next.website, 120) ||
      deriveWebsiteName(validatedOpenUrl);
    mergedData.title =
      asCleanString(mergedData.title, 240) ||
      asCleanString(next.title, 240) ||
      safePageTitle ||
      null;
    mergedData.currentUrl = validatedCurrentUrl || validatedOpenUrl;
    mergedData.openUrl = validatedOpenUrl;
    mergedData.pageLoaded =
      typeof mergedData.pageLoaded === 'boolean' ? mergedData.pageLoaded : Boolean(safePageUrl || validatedOpenUrl);
    next.data = mergedData;
  } else if (rawData) {
    next.data = rawData;
  }

  return next;
}

/**
 * Extracts a safe Website Preview object from a stored execution result (used by API routes).
 * Returns `null` when no valid HTTP/HTTPS `openUrl` exists.
 */
export function extractWebsitePreview(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return null;

  const data = result.data && typeof result.data === 'object' && !Array.isArray(result.data)
    ? result.data
    : null;

  const rawOpenUrl = data?.openUrl ?? result.openUrl ?? null;
  const openUrl = sanitizeHttpUrl(rawOpenUrl);
  if (!openUrl) return null;

  const currentUrl =
    sanitizeHttpUrl(data?.currentUrl) ||
    sanitizeHttpUrl(result.currentUrl) ||
    openUrl;

  return {
    website:
      asCleanString(data?.website, 120) ||
      asCleanString(result.website, 120) ||
      deriveWebsiteName(openUrl) ||
      'Website',
    title:
      asCleanString(data?.title, 240) ||
      asCleanString(result.title, 240) ||
      null,
    currentUrl,
    openUrl,
    pageLoaded: typeof data?.pageLoaded === 'boolean' ? data.pageLoaded : true,
  };
}
