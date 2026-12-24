# TechPulse Browser Automations (Zero Redis, Zero Docker)

Run recurring or on-demand headless **Playwright Chromium** automations using **only your existing Node.js Render service and Supabase PostgreSQL** — no Redis, no BullMQ, and no Docker required.

---

## Architecture

```text
React Dashboard (/automations)
  ├── REST API  ──► Existing Express Backend (Node.js)
  ├── SSE Live  ◄── In-process EventBus (live PENDING → RUNNING → SUCCESS/FAILED updates)
  │
  ├── Existing node-cron Scheduler (runs every minute)
  │     ├── Reconciles schedules & recovers orphaned runs on boot
  │     ├── Claims due rows atomically in Supabase PostgreSQL
  │     ├── Spawns isolated subprocess (stripped env, 512MB RAM cap, timeout)
  │     ├── Executes user JS inside restricted node:vm sandbox
  │     ├── Passes `previousResult` from last successful run for comparison
  │     ├── SSRF route guard blocks private/internal IPs
  │     ├── Stores ALL results, logs, stack traces & screenshots in Supabase
  │     └── Sends Browser Push + Telegram alerts via existing notifier
  │
  └── Database: Existing Supabase PostgreSQL
        ├── automations
        ├── automation_versions
        └── automation_executions
```

---

## 1. Supabase Migration

Run this migration once in **Supabase Dashboard → SQL Editor**:
- `supabase/migrations/20261224000001_browser_automations.sql`

---

## 2. Writing Automation Scripts (with `previousResult` reuse)

Every script exports an async function receiving `{ page, browser, context, params, previousResult, log }`:

```javascript
module.exports = async function run({ page, browser, params, previousResult, log }) {
  const url = params?.url || "https://example.com";

  log(`Opening ${url}...`);
  await page.goto(url, { waitUntil: "domcontentloaded" });

  const title = await page.title();
  const changed = previousResult?.data?.title
    ? previousResult.data.title !== title
    : false;

  log(`Title: ${title} (changed: ${changed})`);

  return {
    success: true,
    message: changed ? `Title changed to: ${title}` : `Checked: ${title}`,
    data: { title, changed, checkedAt: new Date().toISOString() },
  };
};
```

Because **every execution result is saved permanently in Supabase**:
- Your script receives `previousResult` automatically on every future run.
- You can search, filter, **copy JSON**, **save to Notes**, or **export CSV / JSON** from `/automations`.

---

## 3. Existing Render Web Service Setup (No Extra Services!)

In your existing Render backend service (`techpulse-backend-tjru`):

1. **Build Command:**
   ```bash
   npm ci && PLAYWRIGHT_BROWSERS_PATH=.playwright npx playwright install chromium
   ```
2. **Start Command:** (unchanged)
   ```bash
   npm start
   ```
3. **Environment Variables:**
   ```env
   ENABLE_SCHEDULER=true
   PLAYWRIGHT_BROWSERS_PATH=.playwright
   PLAYWRIGHT_HEADLESS=true
   AUTOMATION_CONCURRENCY=1
   AUTOMATION_DEFAULT_TIMEOUT_MS=60000
   ```
   *(All your existing `SUPABASE_*`, `FRONTEND_URL`, `TELEGRAM_*`, and `VAPID_*` env vars stay as-is.)*

> **Important note on Render plans:** Headless Chromium uses roughly 200–450 MB RAM while running. Keep `AUTOMATION_CONCURRENCY=1` and avoid launching heavy multi-tab scripts on the free 512 MB tier. Also, because Render free web services sleep after inactivity, keep your service awake or trigger `POST /api/cron/run` with `{"job":"automations"}` and `X-Cron-Secret` if you need exact cron wake-ups.

---

## 4. Security Safeguards
- Scripts never run inside Express — every run spawns a separate Node child process with **zero** environment secrets (`SUPABASE_*`, `TELEGRAM_*`, `VAPID_*` are completely stripped).
- Restricted `node:vm` sandbox blocks `require('fs')`, `child_process`, `process.env`, and `process.exit`.
- Chromium request guard blocks `localhost`, `127.0.0.1`, `10.*`, `172.16-31.*`, `192.168.*`, `169.254.169.254`, `::1`, and `file://`.
- `.js` uploads capped at `256 KB`.
