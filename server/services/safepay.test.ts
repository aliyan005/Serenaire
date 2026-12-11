import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../server.js';
import * as supabaseLib from '../lib/supabase.js';
import { getSafepayConfig, getSafepayEnvironment } from './paymentService.js';

function mockSupabaseAuthForTokens(
  usersByToken: Record<
    string,
    { userId: string; email: string; fullName: string; roles: string[]; isAdmin?: boolean }
  >
) {
  vi.spyOn(supabaseLib, 'getSupabaseServerPublicClient').mockReturnValue({
    auth: {
      getUser: async (token: string) => {
        const u = usersByToken[token];
        if (!u) return { data: { user: null }, error: new Error('Invalid') };
        return {
          data: {
            user: {
              id: u.userId,
              email: u.email,
              email_confirmed_at: '2026-12-01T00:00:00Z',
              user_metadata: { full_name: u.fullName },
            },
          },
          error: null,
        };
      },
    },
  } as unknown as ReturnType<typeof supabaseLib.getSupabaseServerPublicClient>);

  vi.spyOn(supabaseLib, 'getSupabaseUserClient').mockImplementation((token: string) => {
    const u = usersByToken[token];
    return {
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => {
              if (table === 'profiles' && u) {
                return { data: { is_suspended: false, full_name: u.fullName } };
              }
              if (table === 'admins' && u?.isAdmin) {
                return { data: { is_active: true } };
              }
              return { data: null };
            },
            then: (resolve: (val: unknown) => void) => {
              if (table === 'user_roles' && u) {
                resolve({ data: u.roles.map((r) => ({ role: r })) });
              } else {
                resolve({ data: [] });
              }
            },
          }),
        }),
      }),
    } as unknown as ReturnType<typeof supabaseLib.getSupabaseUserClient>;
  });
}

let server: http.Server;
let baseUrl = '';

async function requestJson<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string;
    headers?: Record<string, string>;
  } = {}
): Promise<{ status: number; data: T }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers ?? {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

function signSafepayWebhook(data: Record<string, unknown>, secret: string): string {
  return crypto
    .createHmac('sha512', secret)
    .update(Buffer.from(JSON.stringify(data), 'utf8'))
    .digest('hex');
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

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.SAFEPAY_ENV;
  delete process.env.SAFEPAY_SANDBOX_API_KEY;
  delete process.env.SAFEPAY_SANDBOX_SECRET_KEY;
  delete process.env.SAFEPAY_SANDBOX_WEBHOOK_SECRET;
  delete process.env.SAFEPAY_PRODUCTION_API_KEY;
  delete process.env.SAFEPAY_PRODUCTION_SECRET_KEY;
  delete process.env.SAFEPAY_PRODUCTION_WEBHOOK_SECRET;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('Safepay Payment Integration & Security', () => {
  it('isolates sandbox and production Safepay credentials strictly', () => {
    process.env.SAFEPAY_ENV = 'sandbox';
    process.env.SAFEPAY_SANDBOX_API_KEY = 'sec_sbx_key';
    process.env.SAFEPAY_SANDBOX_SECRET_KEY = 'v1_sbx_secret';
    process.env.SAFEPAY_SANDBOX_WEBHOOK_SECRET = 'wh_sbx_secret';
    process.env.SAFEPAY_PRODUCTION_API_KEY = 'sec_prod_key';
    process.env.SAFEPAY_PRODUCTION_SECRET_KEY = 'v1_prod_secret';
    process.env.SAFEPAY_PRODUCTION_WEBHOOK_SECRET = 'wh_prod_secret';

    expect(getSafepayEnvironment()).toBe('sandbox');
    expect(getSafepayConfig().config?.apiKey).toBe('sec_sbx_key');

    process.env.SAFEPAY_ENV = 'production';
    expect(getSafepayEnvironment()).toBe('production');
    expect(getSafepayConfig().config?.apiKey).toBe('sec_prod_key');
  });

  it('creates Safepay checkout session with server-trusted amount, verifies webhook, prevents duplicates, and splits commission', async () => {
    process.env.SAFEPAY_ENV = 'sandbox';
    process.env.SAFEPAY_SANDBOX_API_KEY = 'sec_sbx_test_123';
    process.env.SAFEPAY_SANDBOX_SECRET_KEY = 'v1_sbx_test_123';
    process.env.SAFEPAY_SANDBOX_WEBHOOK_SECRET = 'wh_sbx_test_secret';

    // Mock only the external HTTP tracker creation call inside @sfpy/node-sdk
    const trackerToken = `track_${crypto.randomUUID()}`;
    const { Payments } = await import('@sfpy/node-sdk/dist/resources/payments.js');
    const createSpy = vi
      .spyOn(Payments.prototype, 'create')
      .mockResolvedValue({ token: trackerToken });

    // 1. Authenticate customer via mocked Supabase JWT
    const customerToken = 'sb-jwt-safepay-cust';
    const adminToken = 'sb-jwt-safepay-admin';
    const cust = {
      status: 201,
      data: {
        token: customerToken,
        user: { id: '55555555-5555-4555-8555-555555555555' },
      },
    };
    mockSupabaseAuthForTokens({
      [customerToken]: {
        userId: cust.data.user.id,
        email: 'saad@example.pk',
        fullName: 'Saad Mansoor',
        roles: ['customer'],
      },
      [adminToken]: {
        userId: '66666666-6666-4666-8666-666666666666',
        email: 'admin@serenaire.pk',
        fullName: 'Serenaire Admin',
        roles: ['admin', 'super_admin'],
        isAdmin: true,
      },
    });

    // 2. Create online Safepay booking (attempting to spoof totalPkr in body must be ignored)
    const bookingRes = await requestJson<{
      booking: {
        id: string;
        bookingReference: string;
        bookingStatus: string;
        paymentStatus: string;
        subtotalPkr: number;
        taxPkr: number;
        totalPkr: number;
      };
      payment: {
        id: string;
        status: string;
        providerReference: string;
        commissionAmountPkr: number;
        hotelEarningsPkr: number;
      };
      paymentSession: {
        initiated: boolean;
        checkoutUrl: string;
        providerReference: string;
      };
    }>('/api/bookings', {
      method: 'POST',
      token: cust.data.token,
      body: {
        hotelId: 'hotel-kachura-atelier',
        roomTypeId: 'room-kachura-lakefront',
        checkInDate: '2027-01-10',
        checkOutDate: '2027-01-12',
        guestsCount: 2,
        roomsCount: 1,
        paymentMethod: 'online',
        paymentProvider: 'safepay',
        guestName: 'Saad Mansoor',
        guestEmail: 'saad@example.pk',
        guestPhone: '+923001119988',
        totalPkr: 1, // spoofed amount must be ignored
      },
    });

    expect(bookingRes.status).toBe(201);
    expect(bookingRes.data.booking.bookingStatus).toBe('pending');
    expect(bookingRes.data.booking.paymentStatus).toBe('pending');
    expect(bookingRes.data.booking.totalPkr).toBeGreaterThan(1000);
    expect(createSpy).toHaveBeenCalledWith({
      amount: bookingRes.data.booking.totalPkr,
      currency: 'PKR',
    });
    expect(bookingRes.data.paymentSession.initiated).toBe(true);
    expect(bookingRes.data.paymentSession.checkoutUrl).toContain(
      'https://sandbox.api.getsafepay.com/checkout/pay'
    );
    expect(bookingRes.data.paymentSession.checkoutUrl).toContain(trackerToken);

    // 3. Reject invalid webhook signature
    const badWebhook = await requestJson<{ error: string }>(
      '/api/payments/webhooks/safepay',
      {
        method: 'POST',
        headers: { 'x-sfpy-signature': 'invalid_sig' },
        body: {
          event: 'payment.succeeded',
          data: {
            tracker: trackerToken,
            reference: bookingRes.data.booking.bookingReference,
            amount: bookingRes.data.booking.totalPkr,
            currency: 'PKR',
            state: 'TRACKER_ENDED',
            success: true,
          },
        },
      }
    );
    expect(badWebhook.status).toBe(401);

    // 4. Reject amount mismatch even with valid signature
    const tamperedData = {
      tracker: trackerToken,
      reference: bookingRes.data.booking.bookingReference,
      amount: 100,
      currency: 'PKR',
      state: 'TRACKER_ENDED',
      success: true,
    };
    const tamperedSig = signSafepayWebhook(
      tamperedData,
      process.env.SAFEPAY_SANDBOX_WEBHOOK_SECRET!
    );
    const tamperedRes = await requestJson<{ error: string }>(
      '/api/payments/webhooks/safepay',
      {
        method: 'POST',
        headers: {
          'x-sfpy-signature': tamperedSig,
          'x-sfpy-event-id': 'evt_tampered_1',
        },
        body: { event: 'payment.succeeded', data: tamperedData },
      }
    );
    expect(tamperedRes.status).toBe(400);

    // 5. Verified Safepay webhook confirms booking & updates payment + commission
    const validData = {
      tracker: trackerToken,
      reference: bookingRes.data.booking.bookingReference,
      amount: bookingRes.data.booking.totalPkr,
      currency: 'PKR',
      state: 'TRACKER_ENDED',
      success: true,
    };
    const validSig = signSafepayWebhook(
      validData,
      process.env.SAFEPAY_SANDBOX_WEBHOOK_SECRET!
    );
    const validRes = await requestJson<{
      received: boolean;
      duplicate: boolean;
      status: string;
    }>('/api/payments/webhooks/safepay', {
      method: 'POST',
      headers: {
        'x-sfpy-signature': validSig,
        'x-sfpy-event-id': 'evt_paid_1001',
      },
      body: { event: 'payment.succeeded', data: validData },
    });
    expect(validRes.status).toBe(200);
    expect(validRes.data.received).toBe(true);
    expect(validRes.data.duplicate).toBe(false);
    expect(validRes.data.status).toBe('paid');

    // 6. Duplicate webhook must be ignored idempotently
    const dupRes = await requestJson<{
      received: boolean;
      duplicate: boolean;
    }>('/api/payments/webhooks/safepay', {
      method: 'POST',
      headers: {
        'x-sfpy-signature': validSig,
        'x-sfpy-event-id': 'evt_paid_1001',
      },
      body: { event: 'payment.succeeded', data: validData },
    });
    expect(dupRes.status).toBe(200);
    expect(dupRes.data.duplicate).toBe(true);

    // 7. Customer status & payment history reflect confirmed booking and single paid transaction
    const statusRes = await requestJson<{
      booking: { bookingStatus: string; paymentStatus: string };
      payment: { status: string; commissionAmountPkr: number; hotelEarningsPkr: number };
      transactions: { status: string }[];
    }>(`/api/payments/status/${bookingRes.data.booking.bookingReference}`, {
      token: cust.data.token,
    });
    expect(statusRes.status).toBe(200);
    expect(statusRes.data.booking.bookingStatus).toBe('confirmed');
    expect(statusRes.data.payment.status).toBe('paid');
    expect(
      statusRes.data.payment.commissionAmountPkr + statusRes.data.payment.hotelEarningsPkr
    ).toBe(bookingRes.data.booking.subtotalPkr);
    expect(
      statusRes.data.transactions.filter((t) => t.status === 'succeeded')
    ).toHaveLength(1);
  });

  it('supports failed payments, Safepay retry sessions, and admin refunds', async () => {
    process.env.SAFEPAY_ENV = 'sandbox';
    process.env.SAFEPAY_SANDBOX_API_KEY = 'sec_sbx_test_456';
    process.env.SAFEPAY_SANDBOX_SECRET_KEY = 'v1_sbx_test_456';
    process.env.SAFEPAY_SANDBOX_WEBHOOK_SECRET = 'wh_sbx_test_secret_2';

    const { Payments } = await import('@sfpy/node-sdk/dist/resources/payments.js');
    const tracker1 = `track_fail_${crypto.randomUUID()}`;
    const tracker2 = `track_retry_${crypto.randomUUID()}`;
    vi.spyOn(Payments.prototype, 'create')
      .mockResolvedValueOnce({ token: tracker1 })
      .mockResolvedValueOnce({ token: tracker2 });

    const custToken2 = 'sb-jwt-safepay-cust-2';
    const adminToken2 = 'sb-jwt-safepay-admin-2';
    mockSupabaseAuthForTokens({
      [custToken2]: {
        userId: '77777777-7777-4777-8777-777777777777',
        email: 'hina@example.pk',
        fullName: 'Hina Raza',
        roles: ['customer'],
      },
      [adminToken2]: {
        userId: '66666666-6666-4666-8666-666666666666',
        email: 'admin@serenaire.pk',
        fullName: 'Serenaire Admin',
        roles: ['admin', 'super_admin'],
        isAdmin: true,
      },
    });
    const cust = { data: { token: custToken2 } };

    const bookingRes = await requestJson<{
      booking: { id: string; bookingReference: string; totalPkr: number };
      payment: { id: string };
    }>('/api/bookings', {
      method: 'POST',
      token: cust.data.token,
      body: {
        hotelId: 'hotel-kachura-atelier',
        roomTypeId: 'room-kachura-lakefront',
        checkInDate: '2027-02-05',
        checkOutDate: '2027-02-07',
        guestsCount: 2,
        roomsCount: 1,
        paymentMethod: 'online',
        paymentProvider: 'safepay',
        guestName: 'Hina Raza',
        guestEmail: 'hina@example.pk',
        guestPhone: '+923009998877',
      },
    });
    expect(bookingRes.status).toBe(201);

    // 1. Failed payment webhook
    const failData = {
      tracker: tracker1,
      reference: bookingRes.data.booking.bookingReference,
      amount: bookingRes.data.booking.totalPkr,
      currency: 'PKR',
      state: 'FAILED',
      success: false,
      failure_reason: '3DS authentication failed',
    };
    const failSig = signSafepayWebhook(
      failData,
      process.env.SAFEPAY_SANDBOX_WEBHOOK_SECRET!
    );
    const failRes = await requestJson<{ status: string }>(
      '/api/payments/webhooks/safepay',
      {
        method: 'POST',
        headers: { 'x-sfpy-signature': failSig, 'x-sfpy-event-id': 'evt_fail_1' },
        body: { event: 'payment.failed', data: failData },
      }
    );
    expect(failRes.status).toBe(200);
    expect(failRes.data.status).toBe('failed');

    // 2. Retry via secure backend session endpoint
    const retryRes = await requestJson<{
      paymentSession: { initiated: boolean; providerReference: string; checkoutUrl: string };
    }>('/api/payments/safepay/session', {
      method: 'POST',
      token: cust.data.token,
      body: { bookingId: bookingRes.data.booking.id },
    });
    expect(retryRes.status).toBe(200);
    expect(retryRes.data.paymentSession.providerReference).toBe(tracker2);

    // 3. Succeed on retry
    const okData = {
      tracker: tracker2,
      reference: bookingRes.data.booking.bookingReference,
      amount: bookingRes.data.booking.totalPkr,
      currency: 'PKR',
      state: 'TRACKER_ENDED',
      success: true,
    };
    const okSig = signSafepayWebhook(
      okData,
      process.env.SAFEPAY_SANDBOX_WEBHOOK_SECRET!
    );
    const okRes = await requestJson<{ status: string }>(
      '/api/payments/webhooks/safepay',
      {
        method: 'POST',
        headers: { 'x-sfpy-signature': okSig, 'x-sfpy-event-id': 'evt_ok_2' },
        body: { event: 'payment.succeeded', data: okData },
      }
    );
    expect(okRes.status).toBe(200);
    expect(okRes.data.status).toBe('paid');

    // 4. Admin tracks payment & issues refund
    const adminLogin = { status: 200, data: { token: adminToken2 } };

    const adminPayments = await requestJson<{
      payments: { id: string; status: string }[];
      paymentAuditLogs: { action: string }[];
    }>('/api/admin/payments', { token: adminLogin.data.token });
    expect(adminPayments.status).toBe(200);
    expect(adminPayments.data.payments.some((p) => p.id === bookingRes.data.payment.id && p.status === 'paid')).toBe(true);
    expect(adminPayments.data.paymentAuditLogs.length).toBeGreaterThan(0);

    const refundRes = await requestJson<{
      payment: { status: string; refundedAmountPkr: number };
      booking: { bookingStatus: string; paymentStatus: string };
    }>(`/api/admin/payments/${bookingRes.data.payment.id}/refund`, {
      method: 'POST',
      token: adminLogin.data.token,
      body: { reason: 'Customer requested cancellation within policy' },
    });
    expect(refundRes.status).toBe(200);
    expect(refundRes.data.payment.status).toBe('refunded');
    expect(refundRes.data.booking.bookingStatus).toBe('cancelled');
  });
});
