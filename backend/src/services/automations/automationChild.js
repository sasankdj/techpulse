/**
 * Isolated Child Process Runner for Playwright Browser Automations.
 *
 * Security guarantees:
 * - Spawned with a stripped environment (NO Supabase keys, NO Telegram tokens, NO VAPID keys, NO Redis URL).
 * - User JavaScript runs inside a restricted `node:vm` context (no `process`, no `require`, no `fs`, no `child_process`).
 * - Every Chromium network request passes through `attachNetworkGuard` (SSRF protection).
 * - Headless browser & context are guaranteed to close in `finally`.
 * - Communicates back to the worker exclusively over IPC messages.
 */
import vm from 'node:vm';
import { chromium } from 'playwright';
import { attachNetworkGuard } from './networkGuard.js';
import { normalizeExecutionResult } from './resultNormalizer.js';

const MAX_LOGS = 200;
const MAX_LOG_LENGTH = 1000;
const MAX_RESULT_JSON_LENGTH = 32_000;

function send(msg) {
  if (typeof process.send === 'function') {
    process.send(msg);
  }
}

function safeSerialize(value) {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'string') return value.slice(0, MAX_LOG_LENGTH);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value).slice(0, MAX_LOG_LENGTH);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

function clampResult(value) {
  if (value === undefined || value === null) return null;
  try {
    const serialized = JSON.stringify(value);
    if (serialized.length <= MAX_RESULT_JSON_LENGTH) {
      return JSON.parse(serialized);
    }
    return {
      truncated: true,
      preview: serialized.slice(0, 4000),
    };
  } catch {
    return { raw: String(value).slice(0, 1000) };
  }
}

async function executeJob(payload) {
  const {
    scriptCode,
    params = {},
    previousResult = null,
    timeoutMs = 60_000,
    screenshotMode = 'on_failure',
    headless = true,
  } = payload;

  const startedAt = Date.now();
  const consoleLogs = [];
  let browser = null;
  let context = null;
  let page = null;
  let screenshotData = null;

  const pushLog = (message, level = 'info') => {
    if (consoleLogs.length >= MAX_LOGS) return;
    const entry = {
      ts: new Date().toISOString(),
      level,
      message: safeSerialize(message),
    };
    consoleLogs.push(entry);
    send({ type: 'log', entry });
  };

  try {
    pushLog('Launching headless Chromium browser...');
    browser = await chromium.launch({
      headless,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--no-zygote',
        '--disable-extensions',
      ],
    });

    context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      userAgent:
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 TechPulseAutomation/1.0',
      ignoreHTTPSErrors: false,
    });
    context.setDefaultTimeout(Math.min(timeoutMs, 30_000));
    context.setDefaultNavigationTimeout(Math.min(timeoutMs, 30_000));

    // Attach SSRF protection before creating the page
    await attachNetworkGuard(context, pushLog);

    page = await context.newPage();

    page.on('console', (msg) => {
      pushLog(`[browser:${msg.type()}] ${msg.text()}`, msg.type() === 'error' ? 'error' : 'browser');
    });
    page.on('pageerror', (err) => {
      pushLog(`[pageerror] ${err?.message || String(err)}`, 'error');
    });

    // Build restricted VM sandbox
    const mod = { exports: {} };
    const sandboxConsole = {
      log: (...args) => pushLog(args.map(safeSerialize).join(' '), 'info'),
      info: (...args) => pushLog(args.map(safeSerialize).join(' '), 'info'),
      warn: (...args) => pushLog(args.map(safeSerialize).join(' '), 'warn'),
      error: (...args) => pushLog(args.map(safeSerialize).join(' '), 'error'),
    };

    const sandbox = vm.createContext({
      module: mod,
      exports: mod.exports,
      console: sandboxConsole,
      URL,
      URLSearchParams,
      JSON,
      Math,
      Date,
      RegExp,
      Error,
      TypeError,
      RangeError,
      Promise,
      Array,
      Object,
      String,
      Number,
      Boolean,
      Map,
      Set,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      encodeURIComponent,
      decodeURIComponent,
    });

    const compiled = new vm.Script(
      `(function(module, exports) { ${scriptCode}\n})(module, exports);`,
      { filename: 'user-automation.js' }
    );
    compiled.runInContext(sandbox, { timeout: 5000 });

    const fn =
      typeof mod.exports === 'function'
        ? mod.exports
        : typeof mod.exports?.run === 'function'
        ? mod.exports.run
        : typeof mod.exports?.default === 'function'
        ? mod.exports.default
        : null;

    if (!fn) {
      throw new Error(
        'Automation script must export an async function: module.exports = async function run({ page, browser, params, log }) { ... }'
      );
    }

    pushLog('Executing automation script...');
    const userResult = await fn({
      page,
      browser,
      context,
      params: params && typeof params === 'object' ? params : {},
      previousResult: previousResult ?? null,
      log: (msg) => pushLog(msg, 'info'),
    });

    // Safely capture the final Playwright page URL & title before closing the browser
    // (never exposes cookies, auth tokens, or session storage)
    let finalPageUrl = null;
    let finalPageTitle = null;
    if (page && !page.isClosed()) {
      try {
        finalPageUrl = page.url();
      } catch {
        // ignore URL read failure
      }
      try {
        finalPageTitle = await page.title();
      } catch {
        // ignore title read failure
      }
    }

    const normalizedResult = normalizeExecutionResult(userResult, {
      pageUrl: finalPageUrl,
      pageTitle: finalPageTitle,
    });

    if (screenshotMode === 'always' && page && !page.isClosed()) {
      try {
        const buf = await page.screenshot({ type: 'jpeg', quality: 55, fullPage: false, timeout: 8000 });
        if (buf.length <= 450_000) {
          screenshotData = `data:image/jpeg;base64,${buf.toString('base64')}`;
        }
      } catch (ssErr) {
        pushLog(`Screenshot capture skipped: ${ssErr?.message}`, 'warn');
      }
    }

    const durationMs = Date.now() - startedAt;
    pushLog(`Completed in ${durationMs}ms.`);

    send({
      type: 'done',
      outcome: {
        status: 'SUCCESS',
        durationMs,
        result: clampResult(normalizedResult),
        consoleLogs,
        errorMessage: null,
        errorStack: null,
        screenshotData,
      },
    });
  } catch (err) {
    if ((screenshotMode === 'on_failure' || screenshotMode === 'always') && page && !page.isClosed()) {
      try {
        const buf = await page.screenshot({ type: 'jpeg', quality: 55, fullPage: false, timeout: 8000 });
        if (buf.length <= 450_000) {
          screenshotData = `data:image/jpeg;base64,${buf.toString('base64')}`;
        }
      } catch {
        // ignore screenshot failure during error handling
      }
    }

    const durationMs = Date.now() - startedAt;
    const errorMessage = (err?.message || String(err)).slice(0, 1000);
    const errorStack = (err?.stack || '').slice(0, 4000);
    pushLog(`Error: ${errorMessage}`, 'error');

    send({
      type: 'done',
      outcome: {
        status: 'FAILED',
        durationMs,
        result: null,
        consoleLogs,
        errorMessage,
        errorStack,
        screenshotData,
      },
    });
  } finally {
    try {
      if (context) await context.close();
    } catch {
      // ignore cleanup error
    }
    try {
      if (browser) await browser.close();
    } catch {
      // ignore cleanup error
    }
  }
}

process.once('message', async (payload) => {
  await executeJob(payload);
  process.exit(0);
});
