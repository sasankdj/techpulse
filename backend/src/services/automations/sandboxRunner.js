import { fork } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../../config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHILD_SCRIPT = path.resolve(__dirname, './automationChild.js');

/**
 * Executes a Playwright automation script inside a completely isolated child process
 * with stripped environment variables, V8 memory cap, and hard execution timeout.
 */
export function runPlaywrightInSandbox({
  scriptCode,
  params = {},
  previousResult = null,
  timeoutMs = 60_000,
  screenshotMode = 'on_failure',
  onLog = null,
  signal = null,
}) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const collectedLogs = [];
    let settled = false;
    let timer = null;

    // Minimal stripped environment — NEVER pass SUPABASE_*, TELEGRAM_*, VAPID_*, REDIS_URL, etc.
    const safeEnv = {
      NODE_ENV: 'production',
      PATH: process.env.PATH || '',
      HOME: process.env.HOME || '/tmp',
      TMPDIR: process.env.TMPDIR || '/tmp',
      LANG: 'C.UTF-8',
      ...(process.env.PLAYWRIGHT_BROWSERS_PATH
        ? { PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH }
        : {}),
      ...(process.env.LOCALAPPDATA ? { LOCALAPPDATA: process.env.LOCALAPPDATA } : {}),
      ...(process.env.USERPROFILE ? { USERPROFILE: process.env.USERPROFILE } : {}),
    };

    const child = fork(CHILD_SCRIPT, [], {
      env: safeEnv,
      execArgv: ['--max-old-space-size=512'],
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });

    const finish = (outcome) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (signal && onAbort) signal.removeEventListener('abort', onAbort);
      try {
        if (!child.killed) child.kill('SIGKILL');
      } catch {
        // ignore kill error
      }
      resolve(outcome);
    };

    const onAbort = () => {
      collectedLogs.push({
        ts: new Date().toISOString(),
        level: 'warn',
        message: 'Execution was cancelled by user.',
      });
      finish({
        status: 'CANCELLED',
        durationMs: Date.now() - startedAt,
        result: null,
        consoleLogs: collectedLogs,
        errorMessage: 'Execution cancelled by user.',
        errorStack: null,
        screenshotData: null,
      });
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    timer = setTimeout(() => {
      collectedLogs.push({
        ts: new Date().toISOString(),
        level: 'error',
        message: `Execution timed out after ${Math.round(timeoutMs / 1000)}s.`,
      });
      finish({
        status: 'FAILED',
        durationMs: Date.now() - startedAt,
        result: null,
        consoleLogs: collectedLogs,
        errorMessage: `Automation timed out after ${Math.round(timeoutMs / 1000)} seconds.`,
        errorStack: null,
        screenshotData: null,
      });
    }, timeoutMs + 5000);

    let stderrText = '';
    child.stderr?.on('data', (chunk) => {
      stderrText = (stderrText + chunk.toString()).slice(-2000);
    });

    child.on('message', (msg) => {
      if (msg?.type === 'log' && msg.entry) {
        if (collectedLogs.length < 200) collectedLogs.push(msg.entry);
        if (typeof onLog === 'function') onLog(msg.entry);
      } else if (msg?.type === 'done' && msg.outcome) {
        finish(msg.outcome);
      }
    });

    child.on('error', (err) => {
      finish({
        status: 'FAILED',
        durationMs: Date.now() - startedAt,
        result: null,
        consoleLogs: collectedLogs,
        errorMessage: `Worker subprocess failed to launch: ${err?.message || String(err)}`,
        errorStack: err?.stack || null,
        screenshotData: null,
      });
    });

    child.on('exit', (code, sig) => {
      if (!settled) {
        finish({
          status: 'FAILED',
          durationMs: Date.now() - startedAt,
          result: null,
          consoleLogs: collectedLogs,
          errorMessage: `Automation subprocess exited unexpectedly (code=${code}, signal=${sig})${
            stderrText ? `: ${stderrText.trim()}` : ''
          }`,
          errorStack: stderrText || null,
          screenshotData: null,
        });
      }
    });

    child.send({
      scriptCode,
      params,
      previousResult,
      timeoutMs,
      screenshotMode,
      headless: env.playwrightHeadless,
    });
  });
}
