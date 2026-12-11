import { getSupabaseBrowserClient } from './supabase/client';
import { apiRequest } from './api';
import type { UserProfile } from '../types/api';

export interface AuthResult {
  token: string | null;
  user: UserProfile | null;
  requiresEmailVerification?: boolean;
  notice?: string;
}

function requireSupabase() {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    throw new Error(
      'Supabase Auth is not configured. Please check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.'
    );
  }
  return supabase;
}

export function normalizePakistanPhone(raw: string): string {
  const cleaned = raw.replace(/[\s()-]/g, '').trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned;
  if (cleaned.startsWith('00')) return `+${cleaned.slice(2)}`;
  if (cleaned.startsWith('0') && cleaned.length === 11) {
    return `+92${cleaned.slice(1)}`;
  }
  if (cleaned.startsWith('92') && cleaned.length === 12) {
    return `+${cleaned}`;
  }
  return cleaned;
}

async function fetchServerProfile(accessToken: string): Promise<UserProfile> {
  const me = await apiRequest<{ user: UserProfile }>('/api/auth/me', {
    token: accessToken,
  });
  if (!me?.user) {
    throw new Error('Unable to load your account profile from the server.');
  }
  return me.user;
}

/**
 * Primary and consistent Supabase Auth sign-in / sign-up.
 * No local fallback authentication is used.
 */
export async function authenticateAccount(params: {
  mode: 'login' | 'register';
  email: string;
  password: string;
  fullName?: string;
  phone?: string;
  role?: 'customer' | 'hotel_owner';
}): Promise<AuthResult> {
  const supabase = requireSupabase();
  const normalizedEmail = params.email.trim().toLowerCase();

  if (params.mode === 'register') {
    const normalizedPhone = params.phone ? normalizePakistanPhone(params.phone) : undefined;
    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password: params.password,
      options: {
        emailRedirectTo: `${window.location.origin}/account`,
        data: {
          full_name: params.fullName?.trim() || normalizedEmail,
          phone: normalizedPhone || undefined,
          requested_role: params.role ?? 'customer',
        },
      },
    });
    if (error) {
      throw new Error(error.message);
    }
    if (
      data.user &&
      Array.isArray(data.user.identities) &&
      data.user.identities.length === 0
    ) {
      throw new Error('An account with this email already exists. Please sign in instead.');
    }
    if (!data.session) {
      return {
        token: null,
        user: null,
        requiresEmailVerification: true,
        notice:
          'Verification email sent via Supabase. Confirm your email address, then sign in.',
      };
    }
    const user = await fetchServerProfile(data.session.access_token);
    return { token: data.session.access_token, user };
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password: params.password,
  });
  if (error || !data.session) {
    throw new Error(error?.message || 'Invalid email or password.');
  }
  const user = await fetchServerProfile(data.session.access_token);
  return { token: data.session.access_token, user };
}

/**
 * Authenticates an administrator via Supabase Auth and verifies active admin role
 * against PostgreSQL (`user_roles` + `admins.is_active`).
 */
export async function authenticateAdmin(
  email: string,
  password: string
): Promise<{ token: string; user: UserProfile }> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error || !data.session) {
    throw new Error(error?.message || 'Invalid administrator credentials.');
  }

  const user = await fetchServerProfile(data.session.access_token);
  const isAdmin = user.roles.some((r) => r === 'admin' || r === 'super_admin');
  if (!isAdmin) {
    await supabase.auth.signOut();
    throw new Error('Administrator privileges are not active for this account.');
  }

  return { token: data.session.access_token, user };
}

export async function resendVerificationEmail(email: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim().toLowerCase(),
    options: {
      emailRedirectTo: `${window.location.origin}/account`,
    },
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function sendPasswordResetEmail(email: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.resetPasswordForEmail(
    email.trim().toLowerCase(),
    {
      redirectTo: `${window.location.origin}/reset-password`,
    }
  );
  if (error) {
    throw new Error(error.message);
  }
}

export async function updateAccountPassword(newPassword: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.updateUser({
    password: newPassword,
  });
  if (error) {
    throw new Error(error.message);
  }
}

/**
 * Separate Phone OTP verification flow for an authenticated user.
 */
export async function requestPhoneVerificationOtp(phone: string): Promise<string> {
  const supabase = requireSupabase();
  const normalized = normalizePakistanPhone(phone);
  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
    throw new Error('Enter a valid phone number in international format (e.g. +923001234567).');
  }
  const { error } = await supabase.auth.updateUser({
    phone: normalized,
  });
  if (error) {
    throw new Error(error.message);
  }
  return normalized;
}

export async function verifyPhoneVerificationOtp(
  phone: string,
  otpCode: string
): Promise<{ token: string; user: UserProfile }> {
  const supabase = requireSupabase();
  const normalized = normalizePakistanPhone(phone);
  const { data, error } = await supabase.auth.verifyOtp({
    phone: normalized,
    token: otpCode.trim(),
    type: 'phone_change',
  });
  if (error || !data.session) {
    throw new Error(error?.message || 'Invalid or expired OTP code.');
  }

  // Persist verified phone number to public.profiles
  await apiRequest('/api/customer/profile', {
    method: 'PATCH',
    token: data.session.access_token,
    body: { phone: normalized },
  });

  const user = await fetchServerProfile(data.session.access_token);
  return { token: data.session.access_token, user };
}

/**
 * Separate Phone OTP sign-in flow.
 */
export async function requestPhoneSignInOtp(phone: string): Promise<string> {
  const supabase = requireSupabase();
  const normalized = normalizePakistanPhone(phone);
  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
    throw new Error('Enter a valid phone number in international format (e.g. +923001234567).');
  }
  const { error } = await supabase.auth.signInWithOtp({
    phone: normalized,
  });
  if (error) {
    throw new Error(error.message);
  }
  return normalized;
}

export async function verifyPhoneSignInOtp(
  phone: string,
  otpCode: string
): Promise<{ token: string; user: UserProfile }> {
  const supabase = requireSupabase();
  const normalized = normalizePakistanPhone(phone);
  const { data, error } = await supabase.auth.verifyOtp({
    phone: normalized,
    token: otpCode.trim(),
    type: 'sms',
  });
  if (error || !data.session) {
    throw new Error(error?.message || 'Invalid or expired OTP code.');
  }
  const user = await fetchServerProfile(data.session.access_token);
  return { token: data.session.access_token, user };
}
