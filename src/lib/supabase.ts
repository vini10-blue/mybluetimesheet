import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = Boolean(url && anonKey);

// With missing env vars we still construct a client (against a dummy URL) so
// the app renders a clear "not configured" screen instead of crashing at import.
export const supabase = createClient(url ?? 'http://localhost:54321', anonKey ?? 'missing', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
  },
});

/** Turns a Supabase/Postgres error into something a person can read. */
export function errorMessage(err: unknown): string {
  if (!err) return 'Something went wrong';
  if (typeof err === 'string') return err;
  if (typeof err === 'object' && err && 'message' in err) {
    const m = String((err as { message: unknown }).message);
    // Postgres RAISE messages arrive verbatim; strip the function prefix if any.
    return m.replace(/^.*?: /, (s) => (s.length > 60 ? '' : s));
  }
  return 'Something went wrong';
}
