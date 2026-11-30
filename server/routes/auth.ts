import { Router } from 'express';
import { z } from 'zod';
import {
  claimInitialAdmin,
  createLocalAccount,
  getLocalAccountByEmail,
  getLocalAccountById,
  isAdminBootstrapped,
  rateLimit,
  requireAuth,
  signSessionToken,
  verifyAdminPasscode,
  verifyPassword,
  type AuthenticatedRequest,
} from '../lib/auth';
import { dbStore } from '../lib/store';

export const authRouter = Router();

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  phone: z.string().trim().max(30).optional(),
  role: z.enum(['customer', 'hotel_owner']).default('customer'),
});

authRouter.post('/register', rateLimit(15, 60_000), (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Provide full name, valid email, and password (minimum 8 characters).',
    });
    return;
  }

  try {
    const profile = createLocalAccount({
      fullName: parsed.data.fullName,
      email: parsed.data.email,
      password: parsed.data.password,
      phone: parsed.data.phone,
      roles: [parsed.data.role],
    });

    dbStore.addNotification({
      recipientProfileId: profile.id,
      eventType: 'registration',
      title: 'Welcome to SERENAIRE',
      body: 'Your account is active. You can now manage stays and reservations across Pakistan.',
    });

    const token = signSessionToken({
      userId: profile.id,
      email: profile.email,
      fullName: profile.fullName,
      roles: profile.roles,
    });

    res.status(201).json({ token, user: profile });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to register account.';
    res.status(409).json({ error: message });
  }
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

authRouter.post('/login', rateLimit(20, 60_000), (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }

  const acct = getLocalAccountByEmail(parsed.data.email);
  if (!acct || !verifyPassword(parsed.data.password, acct.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (acct.profile.isSuspended) {
    res.status(403).json({ error: 'This account has been suspended.' });
    return;
  }

  const token = signSessionToken({
    userId: acct.profile.id,
    email: acct.profile.email,
    fullName: acct.profile.fullName,
    roles: acct.profile.roles,
  });

  res.json({ token, user: acct.profile });
});

authRouter.get('/admin-status', (_req, res) => {
  res.json({
    adminConfigured: isAdminBootstrapped(),
    envPasscodeActive: Boolean(process.env.ADMIN_PASSCODE),
  });
});

const bootstrapAdminSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  passcode: z.string().min(10).max(128),
});

authRouter.post('/bootstrap-admin', rateLimit(5, 60_000), (req, res) => {
  const parsed = bootstrapAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Provide full name, valid email, and an administrator passcode (at least 10 characters).',
    });
    return;
  }

  try {
    const profile = claimInitialAdmin(
      parsed.data.email,
      parsed.data.passcode,
      parsed.data.fullName
    );
    const token = signSessionToken({
      userId: profile.id,
      email: profile.email,
      fullName: profile.fullName,
      roles: profile.roles,
    });
    res.status(201).json({ token, user: profile });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to claim admin access.';
    res.status(403).json({ error: message });
  }
});

const adminLoginSchema = z.object({
  email: z.string().trim().email(),
  passcode: z.string().min(1),
});

authRouter.post('/admin-login', rateLimit(10, 60_000), (req, res) => {
  const parsed = adminLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Email and administrator passcode are required.' });
    return;
  }

  if (!isAdminBootstrapped()) {
    res.status(409).json({ error: 'Administrator access has not been claimed yet.' });
    return;
  }

  if (!verifyAdminPasscode(parsed.data.passcode)) {
    res.status(401).json({ error: 'Invalid administrator credentials.' });
    return;
  }

  const acct = getLocalAccountByEmail(parsed.data.email);
  const userId = acct?.profile.id ?? `adm-${parsed.data.email.toLowerCase()}`;
  const fullName = acct?.profile.fullName ?? 'SERENAIRE Administrator';
  const roles = acct?.profile.roles.includes('super_admin')
    ? acct.profile.roles
    : (['admin', 'super_admin'] as const);

  const token = signSessionToken({
    userId,
    email: parsed.data.email.toLowerCase(),
    fullName,
    roles: [...roles],
  });

  res.json({
    token,
    user: {
      id: userId,
      email: parsed.data.email.toLowerCase(),
      fullName,
      roles: [...roles],
    },
  });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const auth = req.auth!;
  const local = getLocalAccountById(auth.userId);
  res.json({
    user: local?.profile ?? {
      id: auth.userId,
      email: auth.email,
      fullName: auth.fullName,
      roles: auth.roles,
      preferredLanguage: 'en',
      isSuspended: false,
    },
  });
});
