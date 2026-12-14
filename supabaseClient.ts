import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const runtimeCfg =
  typeof window !== 'undefined'
    ? ((window as any).__OLHO_SUPABASE__ as { url?: string; anonKey?: string } | undefined)
    : undefined;
const env = (typeof import.meta !== 'undefined' ? (import.meta as any).env : undefined) || {};
const supabaseUrl = String(runtimeCfg?.url || env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = String(runtimeCfg?.anonKey || env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : createClient('https://unconfigured.invalid', 'unconfigured-anon-key');
