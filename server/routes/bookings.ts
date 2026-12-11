import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { rateLimit, requireAuth, type AuthenticatedRequest } from '../lib/auth.js';
import { dbStore } from '../lib/store.js';
import {
  syncPaymentUpdateToSupabase,
  syncRefundToSupabase,
} from '../lib/supabaseSync.js';
import { calculateBookingCommission, quoteRoomAvailability } from '../services/bookingEngine.js';
import {
  getPaymentProvidersStatus,
  parseSafepayWebhookEvent,
  resolveAppBaseUrl,
  verifySafepayWebhookRequest,
  verifyWebhookSignature,
} from '../services/paymentService.js';
import {
  createOrReusePaymentSession,
  logRejectedWebhookSignature,
  processVerifiedSafepayWebhook,
} from '../services/paymentOrchestrator.js';
import type { RefundRecord } from '../types/domain.js';

export const bookingsRouter = Router();

const quoteSchema = z.object({
  hotelId: z.string().min(1),
  roomTypeId: z.string().min(1),
  checkInDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOutDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  roomsCount: z.coerce.number().int().min(1).max(10),
  guestsCount: z.coerce.number().int().min(1).max(40),
});

bookingsRouter.post('/quote', (req, res) => {
  const parsed = quoteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid stay parameters provided.' });
    return;
  }

  const hotel = dbStore.hotels.find(
    (h) => h.id === parsed.data.hotelId && h.status === 'approved' && !h.isSuspended
  );
  if (!hotel) {
    res.status(404).json({ error: 'Hotel not found or unavailable.' });
    return;
  }

  const room = dbStore.rooms.find(
    (r) => r.id === parsed.data.roomTypeId && r.hotelId === hotel.id
  );
  if (!room) {
    res.status(404).json({ error: 'Room type not found.' });
    return;
  }

  try {
    const quote = quoteRoomAvailability({
      roomType: room,
      availabilityRecords: dbStore.availability,
      checkInDate: parsed.data.checkInDate,
      checkOutDate: parsed.data.checkOutDate,
      roomsCount: parsed.data.roomsCount,
      guestsCount: parsed.data.guestsCount,
      settings: dbStore.settings,
    });
    res.json({ quote });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to quote availability.';
    res.status(400).json({ error: message });
  }
});

const createBookingSchema = z.object({
  hotelId: z.string().min(1),
  roomTypeId: z.string().min(1),
  checkInDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOutDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  guestsCount: z.coerce.number().int().min(1).max(40),
  roomsCount: z.coerce.number().int().min(1).max(10),
  paymentMethod: z.enum(['online', 'pay_at_hotel']),
  paymentProvider: z.enum(['safepay', 'payfast', 'pay_at_hotel']).default('pay_at_hotel'),
  guestName: z.string().trim().min(2).max(100),
  guestEmail: z.string().trim().email(),
  guestPhone: z.string().trim().min(7).max(30),
  specialRequests: z.string().trim().max(500).optional(),
});

bookingsRouter.post('/', requireAuth, rateLimit(20, 60_000), async (req: AuthenticatedRequest, res) => {
  const parsed = createBookingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required guest and reservation fields.' });
    return;
  }

  const data = parsed.data;
  try {
    const hotel = dbStore.hotels.find((h) => h.id === data.hotelId);
    const result = dbStore.createAtomicBooking({
      customerProfileId: req.auth!.userId,
      hotelId: data.hotelId,
      roomTypeId: data.roomTypeId,
      checkInDate: data.checkInDate,
      checkOutDate: data.checkOutDate,
      guestsCount: data.guestsCount,
      roomsCount: data.roomsCount,
      paymentMethod: data.paymentMethod,
      paymentProvider:
        data.paymentMethod === 'pay_at_hotel' ? 'pay_at_hotel' : data.paymentProvider,
      guestName: data.guestName,
      guestEmail: data.guestEmail,
      guestPhone: data.guestPhone,
      specialRequests: data.specialRequests,
    });

    const sessionResult = await createOrReusePaymentSession({
      booking: result.booking,
      payment: result.payment,
      commission: result.commission,
      actorType: 'customer',
      actorId: req.auth!.userId,
      ipAddress: req.ip,
      appBaseUrl: resolveAppBaseUrl(req),
      hotelSlug: hotel?.slug,
    });

    dbStore.addNotification({
      recipientProfileId: req.auth!.userId,
      eventType: 'booking_created',
      title: `Reservation ${result.booking.bookingReference}`,
      body:
        result.booking.bookingStatus === 'confirmed'
          ? 'Your pay-at-hotel reservation is confirmed.'
          : 'Reservation created. Complete Safepay payment to confirm your stay.',
      linkPath: '/account',
    });

    res.status(201).json({
      booking: result.booking,
      payment: sessionResult.payment,
      paymentSession: sessionResult.paymentSession,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to create booking.';
    res.status(409).json({ error: message });
  }
});

const safepaySessionSchema = z.object({
  bookingId: z.string().min(1).optional(),
  bookingReference: z.string().min(1).optional(),
  forceNew: z.boolean().optional(),
});

/**
 * Secure backend Safepay checkout session endpoint.
 * Never accepts or trusts any amount sent by the browser; always reads
 * the server-computed booking total from trusted records.
 */
bookingsRouter.post(
  '/safepay/session',
  requireAuth,
  rateLimit(20, 60_000),
  async (req: AuthenticatedRequest, res) => {
    const parsed = safepaySessionSchema.safeParse(req.body);
    if (!parsed.success || (!parsed.data.bookingId && !parsed.data.bookingReference)) {
      res.status(400).json({ error: 'Provide a valid bookingId or bookingReference.' });
      return;
    }

    const booking = dbStore.bookings.find(
      (b) =>
        (parsed.data.bookingId && b.id === parsed.data.bookingId) ||
        (parsed.data.bookingReference && b.bookingReference === parsed.data.bookingReference)
    );
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const isAdmin = req.auth!.roles.some((r) => r === 'admin' || r === 'super_admin');
    if (booking.customerProfileId !== req.auth!.userId && !isAdmin) {
      res.status(403).json({ error: 'Not authorized to pay for this booking.' });
      return;
    }

    const payment = dbStore.payments.find((p) => p.bookingId === booking.id);
    if (!payment) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }

    if (payment.status === 'paid') {
      res.status(409).json({ error: 'Booking is already paid.' });
      return;
    }
    if (booking.bookingStatus === 'cancelled') {
      res.status(409).json({ error: 'Cancelled bookings cannot be paid.' });
      return;
    }

    // Allow retrying failed or switching pay_at_hotel -> safepay safely
    const forceNew =
      Boolean(parsed.data.forceNew) ||
      payment.status === 'failed' ||
      payment.provider !== 'safepay';

    if (payment.status === 'failed') {
      payment.status = 'pending';
      booking.paymentStatus = 'pending';
    }
    if (payment.provider !== 'safepay') {
      payment.provider = 'safepay';
      booking.paymentMethod = 'online';
      booking.paymentProvider = 'safepay';
    }

    const hotel = dbStore.hotels.find((h) => h.id === booking.hotelId);
    const commission = dbStore.commissions.find((c) => c.bookingId === booking.id);

    try {
      const sessionResult = await createOrReusePaymentSession({
        booking,
        payment,
        commission,
        actorType: isAdmin ? 'admin' : 'customer',
        actorId: req.auth!.userId,
        ipAddress: req.ip,
        appBaseUrl: resolveAppBaseUrl(req),
        hotelSlug: hotel?.slug,
        forceNewSession: forceNew,
      });

      if (!sessionResult.paymentSession.initiated) {
        res.status(503).json({
          error: sessionResult.paymentSession.message,
          missingEnvVars: sessionResult.paymentSession.missingEnvVars,
        });
        return;
      }

      res.json({
        booking,
        payment: sessionResult.payment,
        paymentSession: sessionResult.paymentSession,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to create Safepay session.';
      res.status(400).json({ error: msg });
    }
  }
);

/**
 * Authoritative payment status endpoint for success/cancel pages.
 * Never mutates booking/payment status from URL redirect parameters.
 */
bookingsRouter.get(
  '/status/:bookingReference',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const booking = dbStore.bookings.find(
      (b) => b.bookingReference === req.params.bookingReference
    );
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const isAdmin = req.auth!.roles.some((r) => r === 'admin' || r === 'super_admin');
    if (booking.customerProfileId !== req.auth!.userId && !isAdmin) {
      res.status(403).json({ error: 'Not authorized to inspect this payment.' });
      return;
    }

    const payment = dbStore.payments.find((p) => p.bookingId === booking.id) ?? null;
    const hotel = dbStore.hotels.find((h) => h.id === booking.hotelId);
    const transactions = dbStore.paymentTransactions.filter(
      (t) => t.bookingId === booking.id
    );

    res.json({
      booking: {
        ...booking,
        hotelName: hotel?.name ?? 'SERENAIRE Property',
      },
      payment,
      transactions,
    });
  }
);

bookingsRouter.get('/providers/status', (_req, res) => {
  res.json({ providers: getPaymentProvidersStatus() });
});

const cancelSchema = z.object({
  reason: z.string().trim().min(3).max(300).default('Cancelled by guest'),
});

bookingsRouter.post('/:id/cancel', requireAuth, (req: AuthenticatedRequest, res) => {
  const booking = dbStore.bookings.find((b) => b.id === req.params.id);
  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }

  const isAdmin = req.auth!.roles.some((r) => r === 'admin' || r === 'super_admin');
  const hotel = dbStore.hotels.find((h) => h.id === booking.hotelId);
  const owner = hotel ? dbStore.owners.find((o) => o.id === hotel.ownerId) : undefined;
  const isOwner = owner?.profileId === req.auth!.userId;
  const isCustomer = booking.customerProfileId === req.auth!.userId;

  if (!isAdmin && !isOwner && !isCustomer) {
    res.status(403).json({ error: 'Not authorized to cancel this reservation.' });
    return;
  }

  if (booking.bookingStatus === 'cancelled' || booking.bookingStatus === 'checked_out') {
    res.status(400).json({ error: 'This reservation can no longer be cancelled.' });
    return;
  }

  const parsed = cancelSchema.safeParse(req.body);
  const reason = parsed.success ? parsed.data.reason : 'Cancelled';

  booking.bookingStatus = 'cancelled';
  booking.cancellationReason = reason;
  booking.cancelledAt = new Date().toISOString();
  booking.updatedAt = booking.cancelledAt;

  dbStore.releaseBookingInventory(booking);

  const payment = dbStore.payments.find((p) => p.bookingId === booking.id);
  if (payment && payment.status === 'paid') {
    const prevStatus = payment.status;
    payment.status = 'refunded';
    payment.refundedAmountPkr = payment.amountPkr;
    payment.refundedAt = booking.cancelledAt;
    payment.updatedAt = booking.cancelledAt;
    booking.paymentStatus = 'refunded';

    const refund: RefundRecord = {
      id: crypto.randomUUID(),
      paymentId: payment.id,
      bookingId: booking.id,
      amountPkr: payment.amountPkr,
      reason,
      status: 'processed',
      providerRefundReference: `CXL-${booking.bookingReference}`,
      processedBy: req.auth!.userId,
      processedAt: booking.cancelledAt,
      createdAt: booking.cancelledAt,
    };
    dbStore.refunds.unshift(refund);
    void syncRefundToSupabase(refund);

    dbStore.appendPaymentAuditLog({
      bookingId: booking.id,
      paymentId: payment.id,
      actorType: isAdmin ? 'admin' : 'customer',
      actorId: req.auth!.userId,
      action: 'booking.cancelled_with_refund',
      provider: payment.provider,
      environment: payment.environment,
      previousStatus: prevStatus,
      newStatus: 'refunded',
      amountPkr: payment.amountPkr,
      ipAddress: req.ip,
      metadata: { reason },
    });
  }

  const commission = dbStore.commissions.find((c) => c.bookingId === booking.id);
  if (commission) {
    const voided = calculateBookingCommission({
      subtotalPkr: booking.subtotalPkr,
      commissionRatePct: commission.commissionRatePct,
      bookingStatus: 'cancelled',
      paymentStatus: booking.paymentStatus,
    });
    commission.eligibleAmountPkr = voided.eligibleAmountPkr;
    commission.commissionAmountPkr = voided.commissionAmountPkr;
    commission.ownerNetPkr = voided.ownerNetPkr;
    commission.status = 'voided';
    if (payment) {
      payment.commissionAmountPkr = 0;
      payment.hotelEarningsPkr = 0;
    }
  }

  if (payment) {
    void syncPaymentUpdateToSupabase({ booking, payment, commission });
  }

  res.json({ booking });
});

bookingsRouter.post('/webhooks/:provider', async (req, res) => {
  const provider = req.params.provider;
  if (provider !== 'safepay' && provider !== 'payfast') {
    res.status(400).json({ error: 'Unsupported payment webhook provider.' });
    return;
  }

  if (provider === 'safepay') {
    const hasOfficialSig = Boolean(req.headers['x-sfpy-signature']);
    const legacySig = String(req.headers['x-webhook-signature'] ?? '');
    const rawBody =
      (req as typeof req & { rawBody?: string }).rawBody ??
      JSON.stringify(req.body ?? {});

    const officialVerified = hasOfficialSig
      ? verifySafepayWebhookRequest(req)
      : false;
    const legacyVerified =
      !hasOfficialSig && legacySig
        ? verifyWebhookSignature({
            provider: 'safepay',
            rawBody,
            signatureHeader: legacySig,
          })
        : false;

    if (!officialVerified && !legacyVerified) {
      logRejectedWebhookSignature({
        provider: 'safepay',
        ipAddress: req.ip,
        body: req.body,
      });
      res.status(401).json({ error: 'Invalid Safepay webhook signature.' });
      return;
    }

    // Parse official Safepay payload OR legacy flat payload
    const parsedOfficial = parseSafepayWebhookEvent({
      body: (req.body ?? {}) as Record<string, unknown>,
      headers: req.headers,
    });

    const eventToProcess =
      parsedOfficial ??
      (() => {
        const legacyBody = req.body as {
          bookingReference?: string;
          status?: string;
          providerReference?: string;
        };
        if (!legacyBody?.bookingReference || !legacyBody?.status) return null;
        return {
          eventId: crypto
            .createHash('sha256')
            .update(`${legacyBody.bookingReference}:${legacyBody.status}:${legacyBody.providerReference ?? ''}`)
            .digest('hex')
            .slice(0, 32),
          eventType: `legacy.${legacyBody.status}`,
          trackerToken: legacyBody.providerReference || legacyBody.bookingReference,
          bookingReference: legacyBody.bookingReference,
          status:
            legacyBody.status === 'paid'
              ? ('paid' as const)
              : legacyBody.status === 'refunded'
              ? ('refunded' as const)
              : ('failed' as const),
          rawPayload: (req.body ?? {}) as Record<string, unknown>,
        };
      })();

    if (!eventToProcess) {
      res.status(400).json({ error: 'Malformed Safepay webhook payload.' });
      return;
    }

    try {
      const outcome = await processVerifiedSafepayWebhook({
        event: eventToProcess,
        ipAddress: req.ip,
      });
      res.status(200).json({ received: true, ...outcome });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Webhook processing failed.';
      const statusCode = message.includes('not found') ? 404 : 400;
      res.status(statusCode).json({ error: message });
    }
    return;
  }

  // PayFast webhook path
  const sig = String(req.headers['x-webhook-signature'] ?? '');
  const rawBody =
    (req as typeof req & { rawBody?: string }).rawBody ??
    JSON.stringify(req.body ?? {});
  if (!verifyWebhookSignature({ provider: 'payfast', rawBody, signatureHeader: sig })) {
    logRejectedWebhookSignature({
      provider: 'payfast',
      ipAddress: req.ip,
      body: req.body,
    });
    res.status(401).json({ error: 'Invalid webhook signature.' });
    return;
  }

  const payload = req.body as {
    bookingReference?: string;
    status?: string;
    providerReference?: string;
  };
  if (!payload.bookingReference) {
    res.status(400).json({ error: 'Missing booking reference.' });
    return;
  }

  const booking = dbStore.bookings.find(
    (b) => b.bookingReference === payload.bookingReference
  );
  const payment = dbStore.payments.find(
    (p) => p.bookingReference === payload.bookingReference
  );

  if (!booking || !payment) {
    res.status(404).json({ error: 'Booking payment record not found.' });
    return;
  }

  if (payload.status === 'paid' && payment.status !== 'paid') {
    payment.status = 'paid';
    payment.paidAt = new Date().toISOString();
    payment.providerReference = payload.providerReference ?? payment.providerReference;
    booking.paymentStatus = 'paid';
    booking.bookingStatus = 'confirmed';
    booking.updatedAt = payment.paidAt;

    const comm = dbStore.commissions.find((c) => c.bookingId === booking.id);
    if (comm) {
      comm.status = 'payable';
    }
    void syncPaymentUpdateToSupabase({ booking, payment, commission: comm });
  } else if (payload.status === 'failed' && payment.status === 'pending') {
    payment.status = 'failed';
    booking.paymentStatus = 'failed';
    booking.updatedAt = new Date().toISOString();
    void syncPaymentUpdateToSupabase({ booking, payment });
  }

  res.json({ received: true });
});
