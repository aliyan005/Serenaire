import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let adminClient: SupabaseClient | null = null;
let serverPublicClient: SupabaseClient | null = null;

function cleanEnv(raw: string | undefined): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/^['"]|['"]$/g, '');
  if (/^<[^>]+>$/.test(cleaned)) return '';
  return cleaned;
}

function isValidHttpUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getSupabaseUrl(): string {
  const raw = cleanEnv(process.env.SUPABASE_URL) || cleanEnv(process.env.VITE_SUPABASE_URL);
  const normalized = /^[a-z0-9-]+\.supabase\.co$/i.test(raw) ? `https://${raw}` : raw;
  return isValidHttpUrl(normalized) ? normalized : '';
}

function getServiceRoleKey(): string {
  return cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function getPublishableKey(): string {
  return (
    cleanEnv(process.env.SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnv(process.env.VITE_SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnv(process.env.VITE_SUPABASE_ANON_KEY)
  );
}

export function isServerSupabaseConfigured(): boolean {
  return Boolean(getSupabaseUrl() && (getServiceRoleKey() || getPublishableKey()));
}

export function hasSupabaseServiceRole(): boolean {
  return Boolean(getSupabaseUrl() && getServiceRoleKey());
}

/**
 * Privileged server-only Supabase admin client. Never expose to browser code.
 */
export function getSupabaseAdminClient(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const key = getServiceRoleKey();
  if (!url || !key) return null;

  if (!adminClient) {
    try {
      adminClient = createClient(url, key, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
    } catch {
      return null;
    }
  }
  return adminClient;
}

/**
 * Server-side Supabase client using publishable/anon key for verifying user JWTs.
 */
export function getSupabaseServerPublicClient(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const key = getPublishableKey();
  if (!url || !key) return null;

  if (!serverPublicClient) {
    try {
      serverPublicClient = createClient(url, key, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
    } catch {
      return null;
    }
  }
  return serverPublicClient;
}

/**
 * Per-request Supabase client authenticated with the caller's Bearer JWT.
 * Enforces PostgreSQL RLS policies for that user without requiring service_role.
 */
export function getSupabaseUserClient(accessToken: string): SupabaseClient | null {
  const url = getSupabaseUrl();
  const key = getPublishableKey();
  if (!url || !key || !accessToken) return null;

  try {
    return createClient(url, key, {
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  } catch {
    return null;
  }
}
