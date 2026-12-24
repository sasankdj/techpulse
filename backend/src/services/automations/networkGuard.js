import dns from 'node:dns/promises';
import net from 'node:net';

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'data:', 'blob:', 'about:']);

/**
 * Checks whether an IPv4 or IPv6 address belongs to a private, loopback,
 * link-local, or cloud-metadata range (SSRF protection).
 */
export function isPrivateIp(ip) {
  if (!ip) return true;
  const clean = ip.replace(/^::ffff:/i, '');

  if (net.isIPv4(clean)) {
    const [a, b] = clean.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // AWS/GCP/Render metadata & link-local
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // Carrier-grade NAT
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }

  if (net.isIPv6(clean)) {
    const lower = clean.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA
    if (lower.startsWith('fe80')) return true; // Link-local
    return false;
  }

  return true;
}

const dnsCache = new Map();

/**
 * Verifies a request URL is safe for headless Chromium to access (blocks SSRF).
 */
export async function isUrlAllowedForBrowser(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { allowed: false, reason: 'Malformed URL' };
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    return { allowed: false, reason: `Blocked protocol: ${parsed.protocol}` };
  }

  if (parsed.protocol === 'data:' || parsed.protocol === 'blob:' || parsed.protocol === 'about:') {
    return { allowed: true };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost') ||
    hostname === 'metadata.google.internal'
  ) {
    return { allowed: false, reason: `Blocked internal hostname: ${hostname}` };
  }

  // Direct IP literal check
  if (net.isIP(hostname.replace(/^\[|\]$/g, ''))) {
    const literal = hostname.replace(/^\[|\]$/g, '');
    if (isPrivateIp(literal)) {
      return { allowed: false, reason: `Blocked private IP address: ${literal}` };
    }
    return { allowed: true };
  }

  // DNS lookup check with short TTL cache (60s)
  const cached = dnsCache.get(hostname);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    for (const rec of records) {
      if (isPrivateIp(rec.address)) {
        const result = { allowed: false, reason: `Blocked private resolved IP for ${hostname}` };
        dnsCache.set(hostname, { result, expiresAt: Date.now() + 60_000 });
        return result;
      }
    }
    const result = { allowed: true };
    dnsCache.set(hostname, { result, expiresAt: Date.now() + 60_000 });
    return result;
  } catch {
    // Allow browser to report normal DNS NXDOMAIN failure rather than swallowing
    return { allowed: true };
  }
}

/**
 * Installs SSRF network request interception on a Playwright BrowserContext.
 */
export async function attachNetworkGuard(context, logFn = () => {}) {
  await context.route('**/*', async (route) => {
    const url = route.request().url();
    const check = await isUrlAllowedForBrowser(url);
    if (!check.allowed) {
      logFn(`[Security] Blocked request to ${url} (${check.reason})`, 'warn');
      await route.abort('blockedbyclient');
      return;
    }
    await route.continue();
  });
}
