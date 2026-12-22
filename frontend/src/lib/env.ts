function normalizeSupabaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    // Strip accidental /rest/v1 or /auth/v1 suffixes if pasted from Supabase API docs
    if (/^\/(rest|auth)\/v1/i.test(parsed.pathname)) {
      return parsed.origin;
    }
    return trimmed;
  } catch {
    return trimmed;
  }
}

export const frontendEnv = {
  supabaseUrl: normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL || ''),
  supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim(),
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000').replace(/\/$/, ''),
};

export const isSupabaseConfigured = Boolean(
  frontendEnv.supabaseUrl && frontendEnv.supabaseAnonKey
);
