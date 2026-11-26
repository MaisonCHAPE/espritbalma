import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_URL = __SUPABASE_URL__;
export const SUPABASE_KEY = __SUPABASE_KEY__;
export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

let browserClient: SupabaseClient | null = null;

/** Client navigateur (session conservée dans l'app / le navigateur). */
export function sb(): SupabaseClient {
  if (!supabaseConfigured) throw new Error('Supabase non configuré');
  if (!browserClient) {
    browserClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'espritbalma-auth' },
    });
  }
  return browserClient;
}

/** Client serveur, sans session : ne lit que les vues publiques. */
export function sbServer(): SupabaseClient | null {
  if (!supabaseConfigured) return null;
  return createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function photoUrl(path: string): string {
  if (!path) return '';
  if (path.startsWith('/') || path.startsWith('http')) return path;
  return `${SUPABASE_URL}/storage/v1/object/public/photos/${path}`;
}
