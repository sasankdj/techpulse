import vm from 'node:vm';

export const MAX_SCRIPT_BYTES = 256 * 1024; // 256 KB limit

const DISALLOWED_PATTERNS = [
  { regex: /\brequire\s*\(\s*['"](?:child_process|fs|os|net|dgram|tls|cluster|worker_threads)['"]\s*\)/, reason: 'Direct access to Node.js system modules is blocked in the automation sandbox.' },
  { regex: /\bprocess\.env\b/, reason: 'Accessing process.env is blocked; server secrets are never exposed to automations.' },
  { regex: /\bprocess\.exit\b/, reason: 'Calling process.exit() is blocked; return a result object or throw an Error instead.' },
  { regex: /\bimport\s*\(\s*['"](?:child_process|fs|os|net|dgram|tls|cluster|worker_threads)['"]\s*\)/, reason: 'Dynamic import of Node.js system modules is blocked.' },
];

export const DEFAULT_AUTOMATION_TEMPLATE = `module.exports = async function run({ page, browser, params, log }) {
  const targetUrl = params?.url || "https://example.com";

  log(\`Opening \${targetUrl}...\`);
  await page.goto(targetUrl, { waitUntil: "domcontentloaded" });

  const title = await page.title();
  const currentUrl = page.url();
  const hostname = new URL(currentUrl).hostname.replace(/^www\\./i, "");
  log(\`Page loaded with title: \${title} (\${currentUrl})\`);

  return {
    success: true,
    message: \`Opened \${title || hostname} successfully!\`,
    data: {
      website: hostname,
      title,
      currentUrl,
      openUrl: currentUrl,
      pageLoaded: true,
      checkedAt: new Date().toISOString()
    }
  };
};
`;

/**
 * Validates user-supplied JavaScript automation source code for size, safety patterns,
 * and basic syntax correctness (without executing it).
 */
export function validateAutomationScript(code, filename = null) {
  if (filename && !filename.toLowerCase().endsWith('.js')) {
    return { valid: false, error: 'Only .js JavaScript files are allowed.' };
  }

  if (!code || typeof code !== 'string' || !code.trim()) {
    return { valid: false, error: 'Automation JavaScript code cannot be empty.' };
  }

  const byteLength = Buffer.byteLength(code, 'utf8');
  if (byteLength > MAX_SCRIPT_BYTES) {
    return {
      valid: false,
      error: `Script size (${Math.round(byteLength / 1024)} KB) exceeds the ${MAX_SCRIPT_BYTES / 1024} KB limit.`,
    };
  }

  const warnings = [];
  for (const rule of DISALLOWED_PATTERNS) {
    if (rule.regex.test(code)) {
      return { valid: false, error: rule.reason };
    }
  }

  // Warn if missing module.exports = async function
  const hasExport =
    /\bmodule\.exports\s*=/.test(code) ||
    /\bexports\.run\s*=/.test(code) ||
    /\bexport\s+default\b/.test(code);
  if (!hasExport) {
    warnings.push(
      'No `module.exports = async function run({ page, browser, params, log })` detected. Make sure your script exports an async function.'
    );
  }

  // Syntax-only parse check using vm.Script (does NOT execute user code)
  try {
    const wrapped = `(function(module, exports) { ${code}\n})`;
    new vm.Script(wrapped, { filename: filename || 'automation.js' });
  } catch (err) {
    return {
      valid: false,
      error: `JavaScript syntax error: ${err?.message || 'Unable to parse script.'}`,
    };
  }

  return {
    valid: true,
    byteLength,
    warnings,
  };
}
