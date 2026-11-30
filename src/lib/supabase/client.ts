import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isSupabaseConfigured, publicEnv } from '../../config/env';

let browserClient: SupabaseClient | null = null;

/**
 * Single shared Supabase browser client for SERENAIRE.
 * Returns null cleanly when Supabase credentials are missing or invalid.
 */
export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }
  if (!browserClient) {
    try {
      browserClient = createClient(
        publicEnv.supabaseUrl,
        publicEnv.supabasePublishableKey,
        {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        }
      );
    } catch {
      return null;
    }
  }
  return browserClient;
}
