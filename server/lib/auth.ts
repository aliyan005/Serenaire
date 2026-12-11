import type { NextFunction, Request, Response } from 'express';
import {
  getSupabaseAdminClient,
  getSupabaseServerPublicClient,
  getSupabaseUserClient,
} from './supabase.js';
import type { ProfileRecord, UserRole } from '../types/domain.js';

export interface AuthSession {
  userId: string;
  email: string;
  fullName: string;
  phone?: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  roles: UserRole[];
  isAdminActive: boolean;
  accessToken: string;
  tokenSource: 'supabase';
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthSession;
}

const VALID_ROLES = new Set<UserRole>(['customer', 'hotel_owner', 'admin', 'super_admin']);

/**
 * Verifies a Supabase JWT and resolves the user's authoritative roles and suspension
 * status from PostgreSQL (`user_roles`, `admins`, `profiles`), never from user_metadata.
 */
export async function resolveSupabaseToken(token: string): Promise<AuthSession | null> {
  if (!token) return null;

  const supaPublic = getSupabaseServerPublicClient();
  const supaAdmin = getSupabaseAdminClient();
  const verifier = supaPublic ?? supaAdmin;
  if (!verifier) return null;

  const { data, error } = await verifier.auth.getUser(token);
  if (error || !data.user) {
    return null;
  }

  const user = data.user;
  const dbClient = supaAdmin ?? getSupabaseUserClient(token);
  if (!dbClient) {
    return null;
  }

  const [{ data: roleRows }, { data: profileRow }, { data: adminRow }] = await Promise.all([
    dbClient.from('user_roles').select('role').eq('user_id', user.id),
    dbClient
      .from('profiles')
      .select('is_suspended, full_name, phone')
      .eq('id', user.id)
      .maybeSingle(),
    dbClient
      .from('admins')
      .select('is_active')
      .eq('profile_id', user.id)
      .maybeSingle(),
  ]);

  if (profileRow?.is_suspended) {
    return null;
  }

  let roles: UserRole[] = (roleRows ?? [])
    .map((r) => r.role as UserRole)
    .filter((r) => VALID_ROLES.has(r));

  if (roles.length === 0) {
    roles = ['customer'];
  }

  const hasAdminRole = roles.some((r) => r === 'admin' || r === 'super_admin');
  const isAdminActive = hasAdminRole && Boolean(adminRow?.is_active);

  // Admin privileges require an active record in public.admins as well as user_roles
  if (hasAdminRole && !isAdminActive) {
    roles = roles.filter((r) => r !== 'admin' && r !== 'super_admin');
    if (roles.length === 0) {
      roles = ['customer'];
    }
  }

  return {
    userId: user.id,
    email: (user.email ?? '').toLowerCase(),
    fullName:
      (profileRow?.full_name as string | undefined) ||
      (user.user_metadata?.full_name as string | undefined) ||
      user.email ||
      'Guest',
    phone:
      (profileRow?.phone as string | undefined) ??
      user.phone ??
      undefined,
    emailVerified: Boolean(user.email_confirmed_at),
    phoneVerified: Boolean(user.phone_confirmed_at),
    roles,
    isAdminActive,
    accessToken: token,
    tokenSource: 'supabase',
  };
}

/**
 * Persists the hotel_owner role and hotel_owners record in PostgreSQL.
 * Uses the user-scoped register_owner_role RPC (or service-role fallback if configured).
 */
export async function grantOwnerRoleToUser(
  session: AuthSession,
  params: {
    businessName: string;
    city: string;
    businessRegistrationNo?: string;
    verificationDocumentPath?: string;
  }
): Promise<ProfileRecord> {
  const userClient = getSupabaseUserClient(session.accessToken);
  const supaAdmin = getSupabaseAdminClient();

  let rpcSucceeded = false;
  if (userClient) {
    const { error } = await userClient.rpc('register_owner_role', {
      p_business_name: params.businessName,
      p_city: params.city,
      p_business_registration_no: params.businessRegistrationNo ?? null,
      p_verification_document_path: params.verificationDocumentPath ?? null,
    });
    if (!error) {
      rpcSucceeded = true;
    }
  }

  if (!rpcSucceeded && supaAdmin) {
    await supaAdmin.from('profiles').upsert(
      {
        id: session.userId,
        full_name: session.fullName,
        email: session.email,
      },
      { onConflict: 'id' }
    );
    await supaAdmin
      .from('user_roles')
      .upsert(
        { user_id: session.userId, role: 'hotel_owner', assigned_by: session.userId },
        { onConflict: 'user_id,role' }
      );
    await supaAdmin.from('hotel_owners').upsert(
      {
        profile_id: session.userId,
        business_name: params.businessName,
        business_registration_no: params.businessRegistrationNo ?? null,
        city: params.city,
        verification_status: 'pending',
        verification_document_path: params.verificationDocumentPath ?? null,
      },
      { onConflict: 'profile_id' }
    );
    rpcSucceeded = true;
  }

  if (!rpcSucceeded) {
    throw new Error('Unable to persist hotel owner role in the database.');
  }

  if (!session.roles.includes('hotel_owner')) {
    session.roles.push('hotel_owner');
  }

  return getResolvedUserProfile(session);
}

export async function getResolvedUserProfile(session: AuthSession): Promise<ProfileRecord> {
  const now = new Date().toISOString();
  const dbClient = getSupabaseAdminClient() ?? getSupabaseUserClient(session.accessToken);

  if (dbClient) {
    const { data: row } = await dbClient
      .from('profiles')
      .select(
        'id, full_name, email, phone, avatar_url, preferred_language, is_suspended, created_at, updated_at'
      )
      .eq('id', session.userId)
      .maybeSingle();

    if (row) {
      return {
        id: row.id as string,
        fullName: (row.full_name as string) || session.fullName,
        email: (row.email as string) || session.email,
        phone: (row.phone as string | null) ?? session.phone,
        emailVerified: session.emailVerified,
        phoneVerified: session.phoneVerified,
        avatarUrl: (row.avatar_url as string | null) ?? undefined,
        preferredLanguage: (row.preferred_language as 'en' | 'ur') || 'en',
        roles: session.roles,
        isSuspended: Boolean(row.is_suspended),
        createdAt: (row.created_at as string) || now,
        updatedAt: (row.updated_at as string) || now,
      };
    }
  }

  return {
    id: session.userId,
    email: session.email,
    fullName: session.fullName,
    phone: session.phone,
    emailVerified: session.emailVerified,
    phoneVerified: session.phoneVerified,
    roles: session.roles,
    preferredLanguage: 'en',
    isSuspended: false,
    createdAt: now,
    updatedAt: now,
  };
}

export async function updateResolvedProfile(
  session: AuthSession,
  updates: Partial<Pick<ProfileRecord, 'fullName' | 'phone' | 'preferredLanguage'>>
): Promise<ProfileRecord> {
  const dbClient = getSupabaseAdminClient() ?? getSupabaseUserClient(session.accessToken);
  if (!dbClient) {
    throw new Error('Database client unavailable.');
  }

  const payload: Record<string, unknown> = {
    full_name: updates.fullName ?? session.fullName,
  };
  if (updates.phone !== undefined) {
    payload.phone = updates.phone || null;
  }
  if (updates.preferredLanguage !== undefined) {
    payload.preferred_language = updates.preferredLanguage;
  }

  const { error } = await dbClient
    .from('profiles')
    .update(payload)
    .eq('id', session.userId);

  if (error) {
    throw new Error(error.message);
  }

  return getResolvedUserProfile(session);
}

export async function listSupabaseProfiles(session: AuthSession): Promise<ProfileRecord[]> {
  const dbClient = getSupabaseAdminClient() ?? getSupabaseUserClient(session.accessToken);
  if (!dbClient) return [];

  const [{ data: profiles }, { data: rolesRows }] = await Promise.all([
    dbClient
      .from('profiles')
      .select('id, full_name, email, phone, avatar_url, preferred_language, is_suspended, created_at, updated_at')
      .order('created_at', { ascending: false }),
    dbClient.from('user_roles').select('user_id, role'),
  ]);

  const rolesByUser = new Map<string, UserRole[]>();
  for (const row of rolesRows ?? []) {
    const uid = row.user_id as string;
    const role = row.role as UserRole;
    const existing = rolesByUser.get(uid) ?? [];
    if (!existing.includes(role)) {
      existing.push(role);
      rolesByUser.set(uid, existing);
    }
  }

  return (profiles ?? []).map((row) => ({
    id: row.id as string,
    fullName: row.full_name as string,
    email: row.email as string,
    phone: (row.phone as string | null) ?? undefined,
    avatarUrl: (row.avatar_url as string | null) ?? undefined,
    preferredLanguage: (row.preferred_language as 'en' | 'ur') || 'en',
    roles: rolesByUser.get(row.id as string) ?? ['customer'],
    isSuspended: Boolean(row.is_suspended),
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  }));
}

export async function toggleUserSuspension(
  session: AuthSession,
  targetUserId: string
): Promise<ProfileRecord | null> {
  const dbClient = getSupabaseAdminClient() ?? getSupabaseUserClient(session.accessToken);
  if (!dbClient) return null;

  const { data: existing } = await dbClient
    .from('profiles')
    .select('id, is_suspended')
    .eq('id', targetUserId)
    .maybeSingle();

  if (!existing) return null;

  const nextSuspended = !Boolean(existing.is_suspended);
  const { error } = await dbClient
    .from('profiles')
    .update({ is_suspended: nextSuspended })
    .eq('id', targetUserId);

  if (error) {
    throw new Error(error.message);
  }

  const all = await listSupabaseProfiles(session);
  return all.find((p) => p.id === targetUserId) ?? null;
}

async function resolveBearerAuth(req: Request): Promise<AuthSession | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  return resolveSupabaseToken(token);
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
  const requiresAdmin = allowedRoles.every(
    (r) => r === 'admin' || r === 'super_admin'
  );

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
    if (!authorized || (requiresAdmin && !session.isAdminActive)) {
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
