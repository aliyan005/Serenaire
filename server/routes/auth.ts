import { Router } from 'express';
import { z } from 'zod';
import {
  getResolvedUserProfile,
  rateLimit,
  requireAuth,
  resolveSupabaseToken,
  type AuthenticatedRequest,
} from '../lib/auth.js';
import { getSupabaseServerPublicClient } from '../lib/supabase.js';

export const authRouter = Router();

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  phone: z.string().trim().max(30).optional(),
  role: z.enum(['customer', 'hotel_owner']).default('customer'),
  emailRedirectTo: z.string().url().optional(),
});

authRouter.post('/register', rateLimit(15, 60_000), async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Provide full name, valid email, and password (minimum 8 characters).',
    });
    return;
  }

  const supaPublic = getSupabaseServerPublicClient();
  if (!supaPublic) {
    res.status(503).json({ error: 'Authentication service is not configured.' });
    return;
  }

  const { data, error } = await supaPublic.auth.signUp({
    email: parsed.data.email.toLowerCase(),
    password: parsed.data.password,
    options: {
      emailRedirectTo: parsed.data.emailRedirectTo,
      data: {
        full_name: parsed.data.fullName,
        phone: parsed.data.phone || undefined,
        requested_role: parsed.data.role,
      },
    },
  });

  if (error) {
    const status = error.message.toLowerCase().includes('already') ? 409 : 400;
    res.status(status).json({ error: error.message });
    return;
  }

  if (
    data.user &&
    Array.isArray(data.user.identities) &&
    data.user.identities.length === 0
  ) {
    res.status(409).json({
      error: 'An account with this email already exists. Please sign in instead.',
    });
    return;
  }

  if (!data.session) {
    res.status(201).json({
      token: null,
      user: null,
      requiresEmailVerification: true,
      notice:
        'Verification email sent via Supabase. Confirm your email address, then sign in.',
    });
    return;
  }

  const session = await resolveSupabaseToken(data.session.access_token);
  if (!session) {
    res.status(500).json({ error: 'Unable to resolve newly created account session.' });
    return;
  }

  const user = await getResolvedUserProfile(session);
  res.status(201).json({
    token: data.session.access_token,
    user,
    requiresEmailVerification: false,
  });
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

authRouter.post('/login', rateLimit(20, 60_000), async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }

  const supaPublic = getSupabaseServerPublicClient();
  if (!supaPublic) {
    res.status(503).json({ error: 'Authentication service is not configured.' });
    return;
  }

  const { data, error } = await supaPublic.auth.signInWithPassword({
    email: parsed.data.email.toLowerCase(),
    password: parsed.data.password,
  });

  if (error || !data.session) {
    const msg = error?.message ?? 'Invalid email or password.';
    const isUnconfirmed = msg.toLowerCase().includes('email not confirmed');
    res.status(isUnconfirmed ? 403 : 401).json({
      error: isUnconfirmed
        ? 'Please confirm your email address before signing in.'
        : 'Invalid email or password.',
      code: isUnconfirmed ? 'email_not_confirmed' : 'invalid_credentials',
    });
    return;
  }

  const session = await resolveSupabaseToken(data.session.access_token);
  if (!session) {
    res.status(403).json({ error: 'This account is suspended or unavailable.' });
    return;
  }

  const user = await getResolvedUserProfile(session);
  res.json({ token: data.session.access_token, user });
});

authRouter.post('/admin-login', rateLimit(10, 60_000), async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Administrator email and password are required.' });
    return;
  }

  const supaPublic = getSupabaseServerPublicClient();
  if (!supaPublic) {
    res.status(503).json({ error: 'Authentication service is not configured.' });
    return;
  }

  const { data, error } = await supaPublic.auth.signInWithPassword({
    email: parsed.data.email.toLowerCase(),
    password: parsed.data.password,
  });

  if (error || !data.session) {
    res.status(401).json({ error: 'Invalid administrator credentials.' });
    return;
  }

  const session = await resolveSupabaseToken(data.session.access_token);
  if (
    !session ||
    !session.isAdminActive ||
    !session.roles.some((r) => r === 'admin' || r === 'super_admin')
  ) {
    res.status(403).json({
      error: 'Administrator privileges are not active for this account.',
    });
    return;
  }

  const user = await getResolvedUserProfile(session);
  res.json({ token: data.session.access_token, user });
});

const emailActionSchema = z.object({
  email: z.string().trim().email(),
  redirectTo: z.string().url().optional(),
});

authRouter.post('/forgot-password', rateLimit(5, 60_000), async (req, res) => {
  const parsed = emailActionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid email address.' });
    return;
  }

  const supaPublic = getSupabaseServerPublicClient();
  if (!supaPublic) {
    res.status(503).json({ error: 'Authentication service is not configured.' });
    return;
  }

  await supaPublic.auth.resetPasswordForEmail(parsed.data.email.toLowerCase(), {
    redirectTo: parsed.data.redirectTo,
  });

  // Always return 200 to avoid leaking whether an email is registered
  res.json({
    ok: true,
    message:
      'If an account exists for that email, a password reset link has been sent.',
  });
});

authRouter.post('/resend-verification', rateLimit(5, 60_000), async (req, res) => {
  const parsed = emailActionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid email address.' });
    return;
  }

  const supaPublic = getSupabaseServerPublicClient();
  if (!supaPublic) {
    res.status(503).json({ error: 'Authentication service is not configured.' });
    return;
  }

  const { error } = await supaPublic.auth.resend({
    type: 'signup',
    email: parsed.data.email.toLowerCase(),
    options: {
      emailRedirectTo: parsed.data.redirectTo,
    },
  });

  if (error) {
    res.status(400).json({ error: error.message });
    return;
  }

  res.json({
    ok: true,
    message: 'Verification email sent. Please check your inbox and spam folder.',
  });
});

authRouter.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = await getResolvedUserProfile(req.auth!);
  res.json({ user });
});
