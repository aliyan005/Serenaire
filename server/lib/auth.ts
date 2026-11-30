import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getSupabaseAdminClient, getSupabaseServerPublicClient } from './supabase';
import type { ProfileRecord, UserRole } from '../types/domain';

export interface AuthSession {
  userId: string;
  email: string;
  fullName: string;
  roles: UserRole[];
  tokenSource: 'supabase' | 'local';
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthSession;
}

interface LocalCredentialRecord {
  profile: ProfileRecord;
  passwordHash: string;
}

// Ephemeral fallback secret if APP_SIGNING_SECRET is not set in process.env
const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env.APP_SIGNING_SECRET || RUNTIME_FALLBACK_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function signSessionToken(payload: {
  userId: string;
  email: string;
  fullName: string;
  roles: UserRole[];
}): string {
  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      exp: Date.now() + 1000 * 60 * 60 * 24, // 24h
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(body, 'utf8')
    .digest('base64url');
  return `${body}.${sig}`;
}

export function verifyLocalSessionToken(token: string): AuthSession | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(body, 'utf8')
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
      userId: string;
      email: string;
      fullName: string;
      roles: UserRole[];
      exp: number;
    };
    if (!parsed.userId || Date.now() > parsed.exp) {
      return null;
    }
    return {
      userId: parsed.userId,
      email: parsed.email,
      fullName: parsed.fullName,
      roles: parsed.roles,
      tokenSource: 'local',
    };
  } catch {
    return null;
  }
}

// Local server-side credential store used when Supabase Auth is not yet configured
const localAccountsByEmail = new Map<string, LocalCredentialRecord>();
const localAccountsById = new Map<string, LocalCredentialRecord>();
let claimedAdminHash: string | null = null;

export function getLocalAccountByEmail(email: string): LocalCredentialRecord | undefined {
  return localAccountsByEmail.get(email.trim().toLowerCase());
}

export function getLocalAccountById(userId: string): LocalCredentialRecord | undefined {
  return localAccountsById.get(userId);
}

export function listLocalProfiles(): ProfileRecord[] {
  return Array.from(localAccountsById.values()).map((r) => r.profile);
}

export function createLocalAccount(params: {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  roles: UserRole[];
}): ProfileRecord {
  const normalizedEmail = params.email.trim().toLowerCase();
  if (localAccountsByEmail.has(normalizedEmail)) {
    throw new Error('An account with this email already exists.');
  }
  const now = new Date().toISOString();
  const profile: ProfileRecord = {
    id: `usr-${crypto.randomUUID()}`,
    fullName: params.fullName.trim(),
    email: normalizedEmail,
    phone: params.phone?.trim(),
    preferredLanguage: 'en',
    roles: params.roles,
    isSuspended: false,
    createdAt: now,
    updatedAt: now,
  };
  const record: LocalCredentialRecord = {
    profile,
    passwordHash: hashPassword(params.password),
  };
  localAccountsByEmail.set(normalizedEmail, record);
  localAccountsById.set(profile.id, record);
  return profile;
}

export function updateLocalProfile(
  userId: string,
  updates: Partial<Pick<ProfileRecord, 'fullName' | 'phone' | 'avatarUrl' | 'preferredLanguage' | 'isSuspended' | 'roles'>>
): ProfileRecord | null {
  const rec = localAccountsById.get(userId);
  if (!rec) return null;
  rec.profile = {
    ...rec.profile,
    ...updates,
    updatedAt: new Date().toISOString(),
  };
  return rec.profile;
}

export function isAdminBootstrapped(): boolean {
  return Boolean(process.env.ADMIN_PASSCODE || claimedAdminHash);
}

export function claimInitialAdmin(email: string, passcode: string, fullName: string): ProfileRecord {
  if (isAdminBootstrapped()) {
    throw new Error('Administrator access has already been configured.');
  }
  if (passcode.length < 10) {
    throw new Error('Administrator passcode must be at least 10 characters.');
  }
  claimedAdminHash = hashPassword(passcode);
  const existing = getLocalAccountByEmail(email);
  if (existing) {
    if (!existing.profile.roles.includes('super_admin')) {
      existing.profile.roles = [...existing.profile.roles, 'admin', 'super_admin'];
    }
    return existing.profile;
  }
  return createLocalAccount({
    fullName: fullName || 'SERENAIRE Administrator',
    email,
    password: passcode,
    roles: ['admin', 'super_admin'],
  });
}

export function verifyAdminPasscode(passcode: string): boolean {
  const envPasscode = process.env.ADMIN_PASSCODE;
  if (envPasscode) {
    const a = Buffer.from(envPasscode, 'utf8');
    const b = Buffer.from(passcode, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  if (claimedAdminHash) {
    return verifyPassword(passcode, claimedAdminHash);
  }
  return false;
}

async function resolveBearerAuth(req: Request): Promise<AuthSession | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  // 1. Try local signed session token
  const local = verifyLocalSessionToken(token);
  if (local) {
    const acct = getLocalAccountById(local.userId);
    if (acct?.profile.isSuspended) {
      return null;
    }
    return local;
  }

  // 2. Try Supabase JWT verification when configured
  const supaPublic = getSupabaseServerPublicClient();
  if (supaPublic) {
    const { data, error } = await supaPublic.auth.getUser(token);
    if (!error && data.user) {
      let roles: UserRole[] =
        data.user.user_metadata?.requested_role === 'hotel_owner'
          ? ['hotel_owner']
          : ['customer'];
      const supaAdmin = getSupabaseAdminClient();
      if (supaAdmin) {
        const { data: roleRows } = await supaAdmin
          .from('user_roles')
          .select('role')
          .eq('user_id', data.user.id);
        if (roleRows && roleRows.length > 0) {
          roles = roleRows.map((r) => r.role as UserRole);
        }
      }
      return {
        userId: data.user.id,
        email: data.user.email ?? '',
        fullName: (data.user.user_metadata?.full_name as string) || data.user.email || 'Guest',
        roles,
        tokenSource: 'supabase',
      };
    }
  }

  return null;
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  req.auth = (await resolveBearerAuth(req)) ?? undefined;
  next();
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const session = await resolveBearerAuth(req);
  if (!session) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  req.auth = session;
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const session = await resolveBearerAuth(req);
    if (!session) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const authorized = session.roles.some((r) => allowedRoles.includes(r));
    if (!authorized) {
      res.status(403).json({ error: 'Insufficient permissions for this resource.' });
      return;
    }
    req.auth = session;
    next();
  };
}

// Lightweight sliding-window rate limiter for sensitive endpoints
const rateBuckets = new Map<string, number[]>();

export function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || 'unknown';
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const history = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
    if (history.length >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
      return;
    }
    history.push(now);
    rateBuckets.set(key, history);
    next();
  };
}
