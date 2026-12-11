import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../server.js';
import * as authLib from '../lib/auth.js';
import * as supabaseLib from '../lib/supabase.js';

let server: http.Server;
let baseUrl = '';

async function requestJson<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string } = {}
): Promise<{ status: number; data: T }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

beforeAll(async () => {
  const app = createApp();
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('SERENAIRE API Integration Suite', () => {
  it('returns service health and Pakistan destinations', async () => {
    const health = await requestJson<{ ok: boolean; service: string }>('/api/health');
    expect(health.status).toBe(200);
    expect(health.data.ok).toBe(true);
    expect(health.data.service).toBe('serenaire-api');

    const dests = await requestJson<{ destinations: { slug: string }[] }>('/api/destinations');
    expect(dests.status).toBe(200);
    expect(dests.data.destinations.length).toBeGreaterThanOrEqual(10);
  });

  it('filters hotels by destination/price and computes compare badges', async () => {
    const list = await requestJson<{ hotels: { id: string; slug: string; city: string }[] }>(
      '/api/hotels?destination=hunza&sort=price_asc'
    );
    expect(list.status).toBe(200);
    expect(list.data.hotels.length).toBeGreaterThan(0);

    const allHotels = await requestJson<{ hotels: { id: string }[] }>('/api/hotels');
    const compareIds = allHotels.data.hotels.slice(0, 3).map((h) => h.id).join(',');
    const cmp = await requestJson<{
      hotels: { id: string }[];
      badges: { bestRatedId: string; lowestPriceId: string; bestValueId: string };
    }>(`/api/compare?ids=${encodeURIComponent(compareIds)}`);
    expect(cmp.status).toBe(200);
    expect(cmp.data.hotels.length).toBe(3);
    expect(cmp.data.badges.bestRatedId).toBeTruthy();
    expect(cmp.data.badges.lowestPriceId).toBeTruthy();
  });

  it('sends a direct guest inquiry and enforces owner/admin RBAC', async () => {
    const customerToken = 'sb-jwt-customer-1';
    const customerSession: authLib.AuthSession = {
      userId: '11111111-1111-4111-8111-111111111111',
      email: 'ayesha@example.pk',
      fullName: 'Ayesha Khan',
      phone: '+923001112233',
      emailVerified: true,
      phoneVerified: false,
      roles: ['customer'],
      isAdminActive: false,
      accessToken: customerToken,
      tokenSource: 'supabase',
    };

    const resolveSpy = vi
      .spyOn(supabaseLib, 'getSupabaseServerPublicClient')
      .mockReturnValue({
        auth: {
          getUser: async (token: string) =>
            token === customerToken
              ? {
                  data: {
                    user: {
                      id: customerSession.userId,
                      email: customerSession.email,
                      email_confirmed_at: '2026-12-01T00:00:00Z',
                      user_metadata: { full_name: customerSession.fullName },
                    },
                  },
                  error: null,
                }
              : { data: { user: null }, error: new Error('Invalid') },
        },
      } as unknown as ReturnType<typeof supabaseLib.getSupabaseServerPublicClient>);

    const userClientSpy = vi
      .spyOn(supabaseLib, 'getSupabaseUserClient')
      .mockReturnValue({
        from: (table: string) => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => {
                if (table === 'profiles') {
                  return {
                    data: {
                      is_suspended: false,
                      full_name: customerSession.fullName,
                      phone: customerSession.phone,
                    },
                  };
                }
                return { data: null };
              },
              then: (resolve: (val: unknown) => void) => {
                if (table === 'user_roles') {
                  resolve({ data: [{ role: 'customer' }] });
                } else {
                  resolve({ data: [] });
                }
              },
            }),
          }),
        }),
      } as unknown as ReturnType<typeof supabaseLib.getSupabaseUserClient>);

    try {
      // 1. Customer cannot access admin or owner routes
      const adminAttempt = await requestJson('/api/admin/overview', { token: customerToken });
      expect(adminAttempt.status).toBe(403);

      const ownerAttempt = await requestJson('/api/owner/dashboard', { token: customerToken });
      expect(ownerAttempt.status).toBe(403);

      // 2. Direct guest inquiry to hotel
      const inquiryRes = await requestJson<{ ok: boolean; inquiry: { id: string; hotelId: string } }>(
        '/api/hotels/rakaposhi-stone-terrace-hunza/inquiry',
        {
          method: 'POST',
          token: customerToken,
          body: {
            guestName: 'Ayesha Khan',
            guestEmail: 'ayesha@example.pk',
            guestPhone: '+923001112233',
            guestsCount: 2,
            roomsCount: 1,
            message: 'Do you offer airport pickup from Gilgit and heated mountain rooms?',
          },
        }
      );
      expect(inquiryRes.status).toBe(201);
      expect(inquiryRes.data.ok).toBe(true);

      // 3. Customer sees inquiry in overview
      const overview = await requestJson<{ inquiries: { id: string }[] }>('/api/customer/overview', {
        token: customerToken,
      });
      expect(overview.status).toBe(200);
      expect(overview.data.inquiries.some((i) => i.id === inquiryRes.data.inquiry.id)).toBe(true);
    } finally {
      resolveSpy.mockRestore();
      userClientSpy.mockRestore();
    }
  });

  it('supports owner onboarding, room management, availability block, and admin approval + audit log', async () => {
    const ownerToken = 'sb-jwt-owner-1';
    const adminToken = 'sb-jwt-admin-1';

    const ownerSession: authLib.AuthSession = {
      userId: '22222222-2222-4222-8222-222222222222',
      email: 'tariq@example.pk',
      fullName: 'Tariq Mahmood',
      emailVerified: true,
      phoneVerified: false,
      roles: ['customer'],
      isAdminActive: false,
      accessToken: ownerToken,
      tokenSource: 'supabase',
    };

    const adminSession: authLib.AuthSession = {
      userId: '33333333-3333-4333-8333-333333333333',
      email: 'admin@serenaire.pk',
      fullName: 'Chief Governance Officer',
      emailVerified: true,
      phoneVerified: false,
      roles: ['admin', 'super_admin'],
      isAdminActive: true,
      accessToken: adminToken,
      tokenSource: 'supabase',
    };

    const resolveSpy = vi
      .spyOn(supabaseLib, 'getSupabaseServerPublicClient')
      .mockReturnValue({
        auth: {
          getUser: async (token: string) => {
            const match = token === ownerToken ? ownerSession : token === adminToken ? adminSession : null;
            if (!match) return { data: { user: null }, error: new Error('Invalid') };
            return {
              data: {
                user: {
                  id: match.userId,
                  email: match.email,
                  email_confirmed_at: '2026-12-01T00:00:00Z',
                  user_metadata: { full_name: match.fullName },
                },
              },
              error: null,
            };
          },
        },
      } as unknown as ReturnType<typeof supabaseLib.getSupabaseServerPublicClient>);

    const userClientSpy = vi
      .spyOn(supabaseLib, 'getSupabaseUserClient')
      .mockImplementation((token: string) => {
        const match = token === ownerToken ? ownerSession : token === adminToken ? adminSession : null;
        return {
          rpc: async () => {
            if (match && !match.roles.includes('hotel_owner')) {
              match.roles.push('hotel_owner');
            }
            return { data: { id: 'own-db-1' }, error: null };
          },
          from: (table: string) => ({
            select: () => ({
              eq: () => ({
                maybeSingle: async () => {
                  if (table === 'profiles' && match) {
                    return { data: { is_suspended: false, full_name: match.fullName } };
                  }
                  if (table === 'admins' && match === adminSession) {
                    return { data: { is_active: true } };
                  }
                  return { data: null };
                },
                then: (resolve: (val: unknown) => void) => {
                  if (table === 'user_roles' && match) {
                    resolve({ data: match.roles.map((r) => ({ role: r })) });
                  } else {
                    resolve({ data: [] });
                  }
                },
              }),
            }),
          }),
        } as unknown as ReturnType<typeof supabaseLib.getSupabaseUserClient>;
      });

    try {
      // 1. Submit property (persists hotel_owner role)
      const propRes = await requestJson<{
        hotel: { id: string; status: string };
        room: { id: string };
        user: { roles: string[] };
      }>('/api/owner/register-property', {
        method: 'POST',
        token: ownerToken,
        body: {
          businessName: 'Karakoram Stone Hospitality',
          city: 'Skardu',
          propertyName: 'Baltoro Ridge Lodge',
          destinationId: 'dest-skardu',
          category: 'Mountain Lodge',
          starRating: 4,
          address: 'Upper Kachura Road, Skardu',
          latitude: 35.442,
          longitude: 75.448,
          phone: '+92 5815 450111',
          description: 'Stone chalet resort overlooking Upper Kachura Lake with halal dining.',
          verificationDocumentRef: 'DTS-GB-2026-88',
          initialRoomName: 'Lakefront Pine Room',
          initialRoomPricePkr: 28000,
          initialRoomCount: 4,
          initialRoomMaxGuests: 2,
        },
      });
      expect(propRes.status).toBe(201);
      expect(propRes.data.hotel.status).toBe('pending');
      expect(propRes.data.user.roles).toContain('hotel_owner');

      // 2. Owner adds a second room type and blocks a date
      const roomRes = await requestJson<{ room: { id: string } }>('/api/owner/rooms', {
        method: 'POST',
        token: ownerToken,
        body: {
          hotelId: propRes.data.hotel.id,
          name: 'Family Stone Chalet',
          description: 'Two-bedroom heated chalet for families.',
          maxGuests: 5,
          basePricePkr: 42000,
          totalRooms: 2,
        },
      });
      expect(roomRes.status).toBe(201);

      const availRes = await requestJson<{ availability: { isBlocked: boolean } }>(
        `/api/owner/rooms/${roomRes.data.room.id}/availability`,
        {
          method: 'POST',
          token: ownerToken,
          body: { stayDate: '2026-12-20', isBlocked: true },
        }
      );
      expect(availRes.status).toBe(200);
      expect(availRes.data.availability.isBlocked).toBe(true);

      // 3. Admin approves property and writes audit log
      const decision = await requestJson<{ hotel: { status: string } }>(
        `/api/admin/hotels/${propRes.data.hotel.id}/decision`,
        {
          method: 'POST',
          token: adminToken,
          body: { action: 'approve', reason: 'Verified DTS license' },
        }
      );
      expect(decision.status).toBe(200);
      expect(decision.data.hotel.status).toBe('approved');

      const logs = await requestJson<{ auditLogs: { action: string; targetId: string }[] }>(
        '/api/admin/audit-logs',
        { token: adminToken }
      );
      expect(logs.status).toBe(200);
      expect(
        logs.data.auditLogs.some(
          (l) => l.action === 'hotel.approve' && l.targetId === propRes.data.hotel.id
        )
      ).toBe(true);
    } finally {
      resolveSpy.mockRestore();
      userClientSpy.mockRestore();
    }
  });

  it('blocks insecure legacy admin bootstrap and passcode-only admin login', async () => {
    const bootstrapAttempt = await requestJson('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        fullName: 'Attacker',
        email: 'attacker@example.pk',
        passcode: 'AttackerPass2026!',
      },
    });
    expect(bootstrapAttempt.status).toBe(404);

    // Passcode-only admin login without password must fail validation (400)
    const passcodeOnly = await requestJson('/api/auth/admin-login', {
      method: 'POST',
      body: {
        email: 'attacker@example.pk',
        passcode: 'AnyPasscode',
      },
    });
    expect(passcodeOnly.status).toBe(400);

    // Non-admin Supabase user attempting /api/auth/admin-login must be rejected (403)
    const mockPublicClient = {
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: { session: { access_token: 'non-admin-jwt' } },
          error: null,
        }),
        getUser: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: '44444444-4444-4444-8444-444444444444',
              email: 'customer@example.pk',
              email_confirmed_at: '2026-12-01T00:00:00Z',
              user_metadata: { full_name: 'Regular Customer' },
            },
          },
          error: null,
        }),
      },
    } as unknown as ReturnType<typeof supabaseLib.getSupabaseServerPublicClient>;

    const pubSpy = vi
      .spyOn(supabaseLib, 'getSupabaseServerPublicClient')
      .mockReturnValue(mockPublicClient);
    const userClientSpy = vi
      .spyOn(supabaseLib, 'getSupabaseUserClient')
      .mockReturnValue({
        from: (table: string) => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => {
                if (table === 'profiles') {
                  return { data: { is_suspended: false, full_name: 'Regular Customer' } };
                }
                return { data: null };
              },
              then: (resolve: (val: unknown) => void) => {
                if (table === 'user_roles') {
                  resolve({ data: [{ role: 'customer' }] });
                } else {
                  resolve({ data: [] });
                }
              },
            }),
          }),
        }),
      } as unknown as ReturnType<typeof supabaseLib.getSupabaseUserClient>);

    try {
      const res = await requestJson('/api/auth/admin-login', {
        method: 'POST',
        body: { email: 'customer@example.pk', password: 'Password123!' },
      });
      expect(res.status).toBe(403);
    } finally {
      pubSpy.mockRestore();
      userClientSpy.mockRestore();
    }
  });
});
