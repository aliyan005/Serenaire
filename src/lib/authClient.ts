import { isSupabaseConfigured } from '../config/env';
import { getSupabaseBrowserClient } from './supabase/client';
import { apiRequest } from './api';
import type { UserProfile } from '../types/api';

export interface AuthResult {
  token: string | null;
  user: UserProfile | null;
  notice?: string;
}

/**
 * Authenticates via Supabase Auth when configured, or falls back to SERENAIRE
 * server-side session auth when running in local repository mode.
 */
export async function authenticateAccount(params: {
  mode: 'login' | 'register';
  email: string;
  password: string;
  fullName?: string;
  phone?: string;
  role?: 'customer' | 'hotel_owner';
}): Promise<AuthResult> {
  const supabase = isSupabaseConfigured() ? getSupabaseBrowserClient() : null;

  if (supabase) {
    if (params.mode === 'register') {
      const { data, error } = await supabase.auth.signUp({
        email: params.email.trim(),
        password: params.password,
        options: {
          data: {
            full_name: params.fullName?.trim() || params.email.trim(),
            phone: params.phone?.trim() || undefined,
            requested_role: params.role ?? 'customer',
          },
        },
      });
      if (error) {
        throw new Error(error.message);
      }
      if (!data.session) {
        return {
          token: null,
          user: null,
          notice:
            'Verification email sent via Supabase. Confirm your email address, then sign in.',
        };
      }
      const me = await apiRequest<{ user: UserProfile }>('/api/auth/me', {
        token: data.session.access_token,
      });
      return { token: data.session.access_token, user: me.user };
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: params.email.trim(),
      password: params.password,
    });
    if (!error && data.session) {
      const me = await apiRequest<{ user: UserProfile }>('/api/auth/me', {
        token: data.session.access_token,
      });
      return { token: data.session.access_token, user: me.user };
    }
    if (error && !error.message.toLowerCase().includes('invalid login credentials')) {
      throw new Error(error.message);
    }
    // Fall through to local server auth if the account was registered locally
  }

  const endpoint = params.mode === 'login' ? '/api/auth/login' : '/api/auth/register';
  const body =
    params.mode === 'login'
      ? { email: params.email, password: params.password }
      : {
          fullName: params.fullName,
          email: params.email,
          phone: params.phone,
          password: params.password,
          role: params.role ?? 'customer',
        };

  const res = await apiRequest<{ token: string; user: UserProfile }>(endpoint, {
    method: 'POST',
    body,
  });
  return { token: res.token, user: res.user };
}
