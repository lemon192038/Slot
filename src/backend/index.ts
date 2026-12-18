import type { Backend } from './types.ts';
import { LocalBackend } from './local.ts';
import { SupabaseBackend } from './supabase.ts';

let inst: Backend | null = null;

/** VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY があれば Supabase、無ければローカルデモ（?backend=local で強制） */
export function getBackend(): Backend {
  if (inst) return inst;
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  const forceLocal = new URLSearchParams(location.search).get('backend') === 'local';
  inst = url && key && !forceLocal ? new SupabaseBackend(url, key) : new LocalBackend();
  return inst;
}
export * from './types.ts';
