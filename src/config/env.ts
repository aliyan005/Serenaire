function cleanEnvValue(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/^['"]|['"]$/g, '');
  if (/^<[^>]+>$/.test(cleaned)) return '';
  return cleaned;
}

function normalizeSupabaseUrl(raw: unknown): string {
  const cleaned = cleanEnvValue(raw);
  if (!cleaned) return '';
  if (/^[a-z0-9-]+\.supabase\.co$/i.test(cleaned)) {
    return `https://${cleaned}`;
  }
  return cleaned;
}

export function isValidHttpUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const publicEnv = {
  appUrl: cleanEnvValue(import.meta.env.VITE_APP_URL) || 'http://localhost:3000',
  supabaseUrl: normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL),
  supabasePublishableKey:
    cleanEnvValue(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnvValue(import.meta.env.VITE_SUPABASE_ANON_KEY),
  mapTilesUrl: cleanEnvValue(import.meta.env.VITE_MAP_TILES_URL),
  defaultCurrency: cleanEnvValue(import.meta.env.VITE_DEFAULT_CURRENCY) || 'PKR',
} as const;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    isValidHttpUrl(publicEnv.supabaseUrl) && publicEnv.supabasePublishableKey
  );
}
