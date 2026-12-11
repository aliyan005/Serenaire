import type { Locale } from '../i18n/translations';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    token?: string | null;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const contentType = res.headers.get('content-type') ?? '';
  const rawText = await res.text();
  let parsed: ({ error?: string } & T) | null = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as { error?: string } & T;
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    throw new ApiError(res.status, parsed?.error || `Request failed (${res.status})`);
  }
  if (rawText && parsed === null) {
    throw new ApiError(
      res.status,
      `Expected JSON from ${path} but received ${contentType || 'non-JSON response'}.`
    );
  }
  return (parsed ?? {}) as T;
}

export function formatPkr(amount: number, locale: Locale = 'en'): string {
  const formatted = new Intl.NumberFormat(locale === 'ur' ? 'ur-PK' : 'en-PK', {
    maximumFractionDigits: 0,
  }).format(amount);
  return locale === 'ur' ? `${formatted} روپے` : `PKR ${formatted}`;
}

export function formatShortDate(isoDate: string, locale: Locale = 'en'): string {
  if (!isoDate) return '';
  const dt = new Date(isoDate.includes('T') ? isoDate : `${isoDate}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return new Intl.DateTimeFormat(locale === 'ur' ? 'ur-PK' : 'en-PK', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(dt);
}
