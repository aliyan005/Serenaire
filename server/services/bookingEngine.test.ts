import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  calculateBookingCommission,
  calculateNights,
  quoteRoomAvailability,
} from './bookingEngine';
import { verifyWebhookSignature } from './paymentService';
import { dbStore } from '../lib/store';
import {
  createLocalAccount,
  signSessionToken,
  verifyLocalSessionToken,
  verifyPassword,
} from '../lib/auth';
import { DEFAULT_PLATFORM_SETTINGS, INITIAL_ROOMS } from '../data/seedCatalog';

describe('Phase 2 Booking Engine, Financials & Security', () => {
  it('calculates exact nights and rejects inverted dates', () => {
    expect(calculateNights('2026-12-01', '2026-12-04')).toBe(3);
    expect(() => calculateNights('2026-12-04', '2026-12-01')).toThrow();
  });

  it('computes server-side room pricing and taxes accurately', () => {
    const room = INITIAL_ROOMS[0];
    const quote = quoteRoomAvailability({
      roomType: room,
      availabilityRecords: [],
      checkInDate: '2026-12-10',
      checkOutDate: '2026-12-12',
      roomsCount: 2,
      guestsCount: 4,
      settings: DEFAULT_PLATFORM_SETTINGS,
    });

    expect(quote.available).toBe(true);
    expect(quote.nights).toBe(2);
    expect(quote.subtotalPkr).toBe(room.basePricePkr * 2 * 2);
    expect(quote.taxPkr).toBe(Math.round(quote.subtotalPkr * 0.16));
    expect(quote.totalPkr).toBe(quote.subtotalPkr + quote.taxPkr);
  });

  it('prevents overbooking and double-booking atomically across overlapping dates', () => {
    const first = dbStore.createAtomicBooking({
      customerProfileId: 'cust-test-1',
      hotelId: 'hotel-kachura-atelier',
      roomTypeId: 'room-kachura-lakefront',
      checkInDate: '2026-12-20',
      checkOutDate: '2026-12-22',
      guestsCount: 4,
      roomsCount: 4,
      paymentMethod: 'pay_at_hotel',
      paymentProvider: 'pay_at_hotel',
      guestName: 'Amina Khan',
      guestEmail: 'amina@example.pk',
      guestPhone: '+923001234567',
    });

    expect(first.booking.bookingReference).toMatch(/^SRN-/);

    // Only 2 of 6 rooms remain on 2026-12-20..22; requesting 3 must fail
    expect(() =>
      dbStore.createAtomicBooking({
        customerProfileId: 'cust-test-2',
        hotelId: 'hotel-kachura-atelier',
        roomTypeId: 'room-kachura-lakefront',
        checkInDate: '2026-12-21',
        checkOutDate: '2026-12-23',
        guestsCount: 3,
        roomsCount: 3,
        paymentMethod: 'pay_at_hotel',
        paymentProvider: 'pay_at_hotel',
        guestName: 'Bilal Ahmed',
        guestEmail: 'bilal@example.pk',
        guestPhone: '+923007654321',
      })
    ).toThrow(/Insufficient room inventory/);

    // Release inventory on cancellation
    dbStore.releaseBookingInventory(first.booking);
  });

  it('voids commissions on cancelled or failed bookings', () => {
    const paid = calculateBookingCommission({
      subtotalPkr: 50000,
      commissionRatePct: 12,
      bookingStatus: 'confirmed',
      paymentStatus: 'paid',
    });
    expect(paid.commissionAmountPkr).toBe(6000);
    expect(paid.ownerNetPkr).toBe(44000);
    expect(paid.status).toBe('payable');

    const cancelled = calculateBookingCommission({
      subtotalPkr: 50000,
      commissionRatePct: 12,
      bookingStatus: 'cancelled',
      paymentStatus: 'refunded',
    });
    expect(cancelled.commissionAmountPkr).toBe(0);
    expect(cancelled.ownerNetPkr).toBe(0);
    expect(cancelled.status).toBe('voided');
  });

  it('hashes passwords with scrypt and verifies HMAC session tokens', () => {
    const profile = createLocalAccount({
      fullName: 'Zainab Tariq',
      email: `zainab.${crypto.randomBytes(4).toString('hex')}@example.pk`,
      password: 'SecurePassword#2026',
      roles: ['customer'],
    });
    expect(profile.roles).toEqual(['customer']);

    const token = signSessionToken({
      userId: profile.id,
      email: profile.email,
      fullName: profile.fullName,
      roles: profile.roles,
    });
    const decoded = verifyLocalSessionToken(token);
    expect(decoded?.userId).toBe(profile.id);
    expect(verifyPassword('SecurePassword#2026', 'invalid')).toBe(false);
  });

  it('verifies Safepay webhook HMAC signatures strictly', () => {
    process.env.SAFEPAY_WEBHOOK_SECRET = 'test_webhook_secret_123';
    const rawBody = JSON.stringify({ bookingReference: 'SRN-123', status: 'paid' });
    const sig = crypto
      .createHmac('sha256', 'test_webhook_secret_123')
      .update(rawBody, 'utf8')
      .digest('hex');

    expect(
      verifyWebhookSignature({ provider: 'safepay', rawBody, signatureHeader: sig })
    ).toBe(true);
    expect(
      verifyWebhookSignature({ provider: 'safepay', rawBody, signatureHeader: 'tampered' })
    ).toBe(false);
    delete process.env.SAFEPAY_WEBHOOK_SECRET;
  });
});
