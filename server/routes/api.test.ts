import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../server';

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
    // 1. Register customer
    const cust = await requestJson<{ token: string; user: { id: string } }>('/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Ayesha Khan',
        email: `ayesha.${Date.now()}@example.pk`,
        password: 'Password123!',
        phone: '+923001112233',
        role: 'customer',
      },
    });
    expect(cust.status).toBe(201);

    // 2. Customer cannot access admin or owner routes
    const adminAttempt = await requestJson('/api/admin/overview', { token: cust.data.token });
    expect(adminAttempt.status).toBe(403);

    const ownerAttempt = await requestJson('/api/owner/dashboard', { token: cust.data.token });
    expect(ownerAttempt.status).toBe(403);

    // 3. Direct guest inquiry to hotel
    const inquiryRes = await requestJson<{ ok: boolean; inquiry: { id: string; hotelId: string } }>(
      '/api/hotels/rakaposhi-stone-terrace-hunza/inquiry',
      {
        method: 'POST',
        token: cust.data.token,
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

    // 4. Customer sees inquiry in overview
    const overview = await requestJson<{ inquiries: { id: string }[] }>('/api/customer/overview', {
      token: cust.data.token,
    });
    expect(overview.status).toBe(200);
    expect(overview.data.inquiries.some((i) => i.id === inquiryRes.data.inquiry.id)).toBe(true);
  });

  it('supports owner onboarding, room management, availability block, and admin approval + audit log', async () => {
    // 1. Register hotel owner
    const ownerAuth = await requestJson<{ token: string }>('/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Tariq Mahmood',
        email: `tariq.${Date.now()}@example.pk`,
        password: 'OwnerPass123!',
        role: 'hotel_owner',
      },
    });
    expect(ownerAuth.status).toBe(201);

    // 2. Submit property
    const propRes = await requestJson<{
      hotel: { id: string; status: string };
      room: { id: string };
    }>('/api/owner/register-property', {
      method: 'POST',
      token: ownerAuth.data.token,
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

    // 3. Owner adds a second room type and blocks a date
    const roomRes = await requestJson<{ room: { id: string } }>('/api/owner/rooms', {
      method: 'POST',
      token: ownerAuth.data.token,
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
        token: ownerAuth.data.token,
        body: { stayDate: '2026-12-20', isBlocked: true },
      }
    );
    expect(availRes.status).toBe(200);
    expect(availRes.data.availability.isBlocked).toBe(true);

    // 4. Claim initial admin and approve property
    const adminAuth = await requestJson<{ token: string }>('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        fullName: 'Chief Governance Officer',
        email: `admin.${Date.now()}@serenaire.pk`,
        passcode: 'SerenaireAdmin2026!',
      },
    });
    expect(adminAuth.status).toBe(201);

    const decision = await requestJson<{ hotel: { status: string } }>(
      `/api/admin/hotels/${propRes.data.hotel.id}/decision`,
      {
        method: 'POST',
        token: adminAuth.data.token,
        body: { action: 'approve', reason: 'Verified DTS license' },
      }
    );
    expect(decision.status).toBe(200);
    expect(decision.data.hotel.status).toBe('approved');

    const logs = await requestJson<{ auditLogs: { action: string; targetId: string }[] }>(
      '/api/admin/audit-logs',
      { token: adminAuth.data.token }
    );
    expect(logs.status).toBe(200);
    expect(
      logs.data.auditLogs.some(
        (l) => l.action === 'hotel.approve' && l.targetId === propRes.data.hotel.id
      )
    ).toBe(true);
  });
});
