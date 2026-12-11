import crypto from 'node:crypto';
import { dbStore } from '../lib/store.js';
import {
  isWebhookEventAlreadyProcessedInSupabase,
  syncBookingPaymentBundleToSupabase,
  syncPaymentAuditLogToSupabase,
  syncPaymentTransactionToSupabase,
  syncPaymentUpdateToSupabase,
  syncRefundToSupabase,
} from '../lib/supabaseSync.js';
import { calculateBookingCommission } from './bookingEngine.js';
import {
  getSafepayEnvironment,
  initiateGatewayPayment,
  sanitizeGatewayPayload,
  type ParsedSafepayWebhook,
  type PaymentInitiationResult,
} from './paymentService.js';
import type {
  BookingRecord,
  CommissionRecord,
  PaymentAuditLogRecord,
  PaymentEnvironment,
  PaymentRecord,
  PaymentTransactionRecord,
  RefundRecord,
} from '../types/domain.js';

function recordPaymentAudit(
  entry: Omit<PaymentAuditLogRecord, 'id' | 'createdAt'>
): PaymentAuditLogRecord {
  const log = dbStore.appendPaymentAuditLog(entry);
  void syncPaymentAuditLogToSupabase(log);
  return log;
}

/**
 * Creates or reuses an idempotent Safepay (or offline) payment session for a booking.
 * Strictly computes the amount from trusted server-side booking records.
 */
export async function createOrReusePaymentSession(params: {
  booking: BookingRecord;
  payment: PaymentRecord;
  commission?: CommissionRecord;
  actorType: 'customer' | 'admin' | 'system';
  actorId?: string;
  ipAddress?: string;
  appBaseUrl?: string;
  hotelSlug?: string;
  forceNewSession?: boolean;
}): Promise<{
  payment: PaymentRecord;
  paymentSession: PaymentInitiationResult;
  transaction?: PaymentTransactionRecord;
}> {
  const { booking, payment, commission } = params;

  if (payment.status === 'paid') {
    throw new Error('This booking has already been paid.');
  }
  if (payment.status === 'refunded') {
    throw new Error('This booking has already been refunded.');
  }
  if (booking.bookingStatus === 'cancelled') {
    throw new Error('Cannot initiate payment for a cancelled booking.');
  }

  // Reuse active initiated Safepay checkout URL if still pending & not forced
  if (
    !params.forceNewSession &&
    payment.provider === 'safepay' &&
    payment.status === 'pending' &&
    payment.checkoutUrl &&
    payment.providerReference
  ) {
    recordPaymentAudit({
      bookingId: booking.id,
      paymentId: payment.id,
      actorType: params.actorType,
      actorId: params.actorId,
      action: 'payment.session_reused',
      provider: payment.provider,
      environment: payment.environment,
      previousStatus: payment.status,
      newStatus: payment.status,
      amountPkr: booking.totalPkr,
      ipAddress: params.ipAddress,
      metadata: {
        bookingReference: booking.bookingReference,
        providerReference: payment.providerReference,
      },
    });

    return {
      payment,
      paymentSession: {
        initiated: true,
        provider: payment.provider,
        environment: payment.environment ?? getSafepayEnvironment(),
        checkoutUrl: payment.checkoutUrl,
        providerReference: payment.providerReference,
        message: 'Existing Safepay checkout session ready.',
      },
    };
  }

  // Ensure trusted server-side amount from booking record
  const trustedAmountPkr = booking.totalPkr;
  const attemptSeq = dbStore.paymentTransactions.filter((t) => t.paymentId === payment.id).length + 1;
  const idempotencyKey = `${booking.id}:${payment.provider}:attempt-${attemptSeq}`;

  const paymentInit = await initiateGatewayPayment({
    provider: payment.provider,
    bookingReference: booking.bookingReference,
    amountPkr: trustedAmountPkr,
    idempotencyKey,
    appBaseUrl: params.appBaseUrl,
  });

  const now = new Date().toISOString();
  payment.environment = paymentInit.environment;
  payment.updatedAt = now;
  if (paymentInit.providerReference) {
    payment.providerReference = paymentInit.providerReference;
  }
  if (paymentInit.checkoutUrl) {
    payment.checkoutUrl = paymentInit.checkoutUrl;
  }
  if (paymentInit.gatewayResponse) {
    payment.gatewayResponse = paymentInit.gatewayResponse;
  }

  let tx: PaymentTransactionRecord | undefined;
  if (paymentInit.initiated && paymentInit.providerReference) {
    tx = {
      id: crypto.randomUUID(),
      paymentId: payment.id,
      bookingId: booking.id,
      bookingReference: booking.bookingReference,
      provider: payment.provider,
      providerReference: paymentInit.providerReference,
      idempotencyKey,
      amountPkr: trustedAmountPkr,
      status: payment.provider === 'pay_at_hotel' ? 'pending' : 'initiated',
      environment: paymentInit.environment,
      eventType: 'checkout.session_created',
      signatureVerified: false,
      gatewayResponse: paymentInit.gatewayResponse ?? {},
      createdAt: now,
      updatedAt: now,
    };
    dbStore.paymentTransactions.unshift(tx);
    void syncPaymentTransactionToSupabase(tx);
  }

  recordPaymentAudit({
    bookingId: booking.id,
    paymentId: payment.id,
    actorType: params.actorType,
    actorId: params.actorId,
    action: paymentInit.initiated ? 'payment.session_created' : 'payment.session_failed',
    provider: payment.provider,
    environment: paymentInit.environment,
    previousStatus: payment.status,
    newStatus: payment.status,
    amountPkr: trustedAmountPkr,
    idempotencyKey,
    ipAddress: params.ipAddress,
    metadata: {
      bookingReference: booking.bookingReference,
      providerReference: paymentInit.providerReference ?? null,
      initiated: paymentInit.initiated,
      message: paymentInit.message,
    },
  });

  if (commission) {
    void syncBookingPaymentBundleToSupabase({
      booking,
      payment,
      commission,
      hotelSlug: params.hotelSlug,
    });
  } else {
    void syncPaymentUpdateToSupabase({ booking, payment });
  }

  return { payment, paymentSession: paymentInit, transaction: tx };
}

export interface WebhookProcessResult {
  processed: boolean;
  duplicate: boolean;
  status: string;
  bookingReference?: string;
  message: string;
}

/**
 * Processes a signature-verified Safepay webhook event idempotently.
 */
export async function processVerifiedSafepayWebhook(params: {
  event: ParsedSafepayWebhook;
  ipAddress?: string;
}): Promise<WebhookProcessResult> {
  const { event, ipAddress } = params;
  const environment: PaymentEnvironment = getSafepayEnvironment();

  // 1. Check duplicate webhook event ID across memory & PostgreSQL
  const seenLocally = dbStore.paymentTransactions.some(
    (tx) =>
      tx.provider === 'safepay' &&
      tx.webhookEventId &&
      tx.webhookEventId === event.eventId
  );
  const seenInDb = await isWebhookEventAlreadyProcessedInSupabase(
    'safepay',
    event.eventId
  );
  if (seenLocally || seenInDb) {
    return {
      processed: false,
      duplicate: true,
      status: 'duplicate_ignored',
      bookingReference: event.bookingReference,
      message: 'Duplicate webhook event ignored idempotently.',
    };
  }

  // 2. Locate payment & booking by providerReference (tracker) or bookingReference
  const payment =
    dbStore.payments.find(
      (p) => p.provider === 'safepay' && p.providerReference === event.trackerToken
    ) ||
    (event.bookingReference
      ? dbStore.payments.find((p) => p.bookingReference === event.bookingReference)
      : undefined);

  const booking = payment
    ? dbStore.bookings.find((b) => b.id === payment.bookingId)
    : event.bookingReference
    ? dbStore.bookings.find((b) => b.bookingReference === event.bookingReference)
    : undefined;

  if (!booking || !payment) {
    recordPaymentAudit({
      actorType: 'webhook',
      action: 'webhook.booking_not_found',
      provider: 'safepay',
      environment,
      amountPkr: event.amountPkr,
      ipAddress,
      metadata: {
        eventId: event.eventId,
        eventType: event.eventType,
        trackerToken: event.trackerToken,
        bookingReference: event.bookingReference ?? null,
      },
    });
    throw new Error('Booking payment record not found.');
  }

  // 3. Verify currency & amount against trusted server booking total (when present in payload)
  if (event.currency && event.currency !== 'PKR') {
    recordPaymentAudit({
      bookingId: booking.id,
      paymentId: payment.id,
      actorType: 'webhook',
      action: 'webhook.currency_mismatch',
      provider: 'safepay',
      environment,
      previousStatus: payment.status,
      newStatus: payment.status,
      amountPkr: event.amountPkr,
      ipAddress,
      metadata: { expected: 'PKR', received: event.currency, eventId: event.eventId },
    });
    throw new Error('Webhook currency mismatch.');
  }

  if (
    event.amountPkr !== undefined &&
    Math.round(event.amountPkr) !== booking.totalPkr
  ) {
    recordPaymentAudit({
      bookingId: booking.id,
      paymentId: payment.id,
      actorType: 'webhook',
      action: 'webhook.amount_mismatch',
      provider: 'safepay',
      environment,
      previousStatus: payment.status,
      newStatus: payment.status,
      amountPkr: event.amountPkr,
      ipAddress,
      metadata: {
        expectedPkr: booking.totalPkr,
        receivedPkr: event.amountPkr,
        eventId: event.eventId,
      },
    });
    throw new Error('Webhook amount mismatch against trusted booking total.');
  }

  const now = new Date().toISOString();
  const prevPaymentStatus = payment.status;
  const commission = dbStore.commissions.find((c) => c.bookingId === booking.id);

  // 4. Idempotent state transitions
  if (event.status === 'paid') {
    if (payment.status === 'paid' || payment.status === 'refunded') {
      return {
        processed: false,
        duplicate: true,
        status: payment.status,
        bookingReference: booking.bookingReference,
        message: 'Payment already confirmed or refunded; duplicate webhook ignored.',
      };
    }

    payment.status = 'paid';
    payment.paidAt = now;
    payment.updatedAt = now;
    payment.providerReference = event.trackerToken || payment.providerReference;
    payment.failureReason = undefined;
    payment.gatewayResponse = event.rawPayload;

    booking.paymentStatus = 'paid';
    booking.bookingStatus = 'confirmed';
    booking.updatedAt = now;

    if (commission) {
      const calc = calculateBookingCommission({
        subtotalPkr: booking.subtotalPkr,
        commissionRatePct: commission.commissionRatePct,
        bookingStatus: booking.bookingStatus,
        paymentStatus: booking.paymentStatus,
      });
      commission.eligibleAmountPkr = calc.eligibleAmountPkr;
      commission.commissionAmountPkr = calc.commissionAmountPkr;
      commission.ownerNetPkr = calc.ownerNetPkr;
      commission.status = calc.status;
      payment.commissionRatePct = calc.commissionRatePct;
      payment.commissionAmountPkr = calc.commissionAmountPkr;
      payment.hotelEarningsPkr = calc.ownerNetPkr;
    }

    const tx: PaymentTransactionRecord = {
      id: crypto.randomUUID(),
      paymentId: payment.id,
      bookingId: booking.id,
      bookingReference: booking.bookingReference,
      provider: 'safepay',
      providerReference: event.trackerToken,
      idempotencyKey: `wh:${event.eventId}`,
      amountPkr: booking.totalPkr,
      status: 'succeeded',
      environment,
      eventType: event.eventType,
      webhookEventId: event.eventId,
      signatureVerified: true,
      gatewayResponse: event.rawPayload,
      createdAt: now,
      updatedAt: now,
    };
    dbStore.paymentTransactions.unshift(tx);
    void syncPaymentTransactionToSupabase(tx);
    void syncPaymentUpdateToSupabase({ booking, payment, commission });

    recordPaymentAudit({
      bookingId: booking.id,
      paymentId: payment.id,
      actorType: 'webhook',
      action: 'webhook.payment_succeeded',
      provider: 'safepay',
      environment,
      previousStatus: prevPaymentStatus,
      newStatus: 'paid',
      amountPkr: booking.totalPkr,
      idempotencyKey: tx.idempotencyKey,
      ipAddress,
      metadata: {
        eventId: event.eventId,
        eventType: event.eventType,
        trackerToken: event.trackerToken,
        commissionAmountPkr: payment.commissionAmountPkr,
        hotelEarningsPkr: payment.hotelEarningsPkr,
      },
    });

    dbStore.addNotification({
      recipientProfileId: booking.customerProfileId,
      eventType: 'payment_succeeded',
      title: `Payment Confirmed · ${booking.bookingReference}`,
      body: `Your Safepay payment of PKR ${booking.totalPkr.toLocaleString()} succeeded and your booking is confirmed.`,
      linkPath: '/account',
    });

    return {
      processed: true,
      duplicate: false,
      status: 'paid',
      bookingReference: booking.bookingReference,
      message: 'Payment confirmed and booking updated.',
    };
  }

  if (event.status === 'failed') {
    if (payment.status === 'paid' || payment.status === 'refunded') {
      return {
        processed: false,
        duplicate: true,
        status: payment.status,
        bookingReference: booking.bookingReference,
        message: 'Terminal payment status cannot be downgraded to failed.',
      };
    }

    payment.status = 'failed';
    payment.failureReason = event.failureReason ?? 'Payment failed at gateway.';
    payment.updatedAt = now;
    payment.gatewayResponse = event.rawPayload;

    booking.paymentStatus = 'failed';
    booking.updatedAt = now;

    if (commission) {
      const calc = calculateBookingCommission({
        subtotalPkr: booking.subtotalPkr,
        commissionRatePct: commission.commissionRatePct,
        bookingStatus: booking.bookingStatus,
        paymentStatus: 'failed',
      });
      commission.eligibleAmountPkr = calc.eligibleAmountPkr;
      commission.commissionAmountPkr = calc.commissionAmountPkr;
      commission.ownerNetPkr = calc.ownerNetPkr;
      commission.status = calc.status;
      payment.commissionAmountPkr = 0;
      payment.hotelEarningsPkr = 0;
    }

    const tx: PaymentTransactionRecord = {
      id: crypto.randomUUID(),
      paymentId: payment.id,
      bookingId: booking.id,
      bookingReference: booking.bookingReference,
      provider: 'safepay',
      providerReference: `${event.trackerToken}:failed:${event.eventId.slice(0, 8)}`,
      idempotencyKey: `wh:${event.eventId}`,
      amountPkr: booking.totalPkr,
      status: 'failed',
      environment,
      eventType: event.eventType,
      webhookEventId: event.eventId,
      signatureVerified: true,
      gatewayResponse: event.rawPayload,
      createdAt: now,
      updatedAt: now,
    };
    dbStore.paymentTransactions.unshift(tx);
    void syncPaymentTransactionToSupabase(tx);
    void syncPaymentUpdateToSupabase({ booking, payment, commission });

    recordPaymentAudit({
      bookingId: booking.id,
      paymentId: payment.id,
      actorType: 'webhook',
      action: 'webhook.payment_failed',
      provider: 'safepay',
      environment,
      previousStatus: prevPaymentStatus,
      newStatus: 'failed',
      amountPkr: booking.totalPkr,
      idempotencyKey: tx.idempotencyKey,
      ipAddress,
      metadata: {
        eventId: event.eventId,
        eventType: event.eventType,
        failureReason: payment.failureReason,
      },
    });

    return {
      processed: true,
      duplicate: false,
      status: 'failed',
      bookingReference: booking.bookingReference,
      message: 'Failed payment recorded.',
    };
  }

  if (event.status === 'refunded') {
    if (payment.status === 'refunded') {
      return {
        processed: false,
        duplicate: true,
        status: 'refunded',
        bookingReference: booking.bookingReference,
        message: 'Refund already processed.',
      };
    }

    const refundAmount = event.amountPkr ?? payment.amountPkr;
    payment.status = 'refunded';
    payment.refundedAmountPkr = refundAmount;
    payment.refundedAt = now;
    payment.updatedAt = now;
    payment.gatewayResponse = event.rawPayload;

    booking.paymentStatus = 'refunded';
    if (booking.bookingStatus !== 'cancelled') {
      booking.bookingStatus = 'cancelled';
      booking.cancelledAt = now;
      booking.cancellationReason = 'Refunded via Safepay webhook';
      dbStore.releaseBookingInventory(booking);
    }
    booking.updatedAt = now;

    if (commission) {
      commission.eligibleAmountPkr = 0;
      commission.commissionAmountPkr = 0;
      commission.ownerNetPkr = 0;
      commission.status = 'voided';
      payment.commissionAmountPkr = 0;
      payment.hotelEarningsPkr = 0;
    }

    const refund: RefundRecord = {
      id: crypto.randomUUID(),
      paymentId: payment.id,
      bookingId: booking.id,
      amountPkr: refundAmount,
      reason: 'Safepay gateway refund webhook',
      status: 'processed',
      providerRefundReference: event.trackerToken,
      processedAt: now,
      gatewayResponse: event.rawPayload,
      createdAt: now,
    };
    dbStore.refunds.unshift(refund);
    void syncRefundToSupabase(refund);

    const tx: PaymentTransactionRecord = {
      id: crypto.randomUUID(),
      paymentId: payment.id,
      bookingId: booking.id,
      bookingReference: booking.bookingReference,
      provider: 'safepay',
      providerReference: `${event.trackerToken}:refund:${event.eventId.slice(0, 8)}`,
      idempotencyKey: `wh:${event.eventId}`,
      amountPkr: refundAmount,
      status: 'refunded',
      environment,
      eventType: event.eventType,
      webhookEventId: event.eventId,
      signatureVerified: true,
      gatewayResponse: event.rawPayload,
      createdAt: now,
      updatedAt: now,
    };
    dbStore.paymentTransactions.unshift(tx);
    void syncPaymentTransactionToSupabase(tx);
    void syncPaymentUpdateToSupabase({ booking, payment, commission });

    recordPaymentAudit({
      bookingId: booking.id,
      paymentId: payment.id,
      actorType: 'webhook',
      action: 'webhook.payment_refunded',
      provider: 'safepay',
      environment,
      previousStatus: prevPaymentStatus,
      newStatus: 'refunded',
      amountPkr: refundAmount,
      idempotencyKey: tx.idempotencyKey,
      ipAddress,
      metadata: { eventId: event.eventId, eventType: event.eventType },
    });

    return {
      processed: true,
      duplicate: false,
      status: 'refunded',
      bookingReference: booking.bookingReference,
      message: 'Refund processed via verified webhook.',
    };
  }

  return {
    processed: false,
    duplicate: false,
    status: payment.status,
    bookingReference: booking.bookingReference,
    message: 'Non-terminal webhook event acknowledged.',
  };
}

/**
 * Processes an administrator-initiated refund safely with ledger updates & audit logs.
 */
export function processAdminPaymentRefund(params: {
  paymentId: string;
  adminId: string;
  amountPkr?: number;
  reason: string;
  ipAddress?: string;
}): { payment: PaymentRecord; booking: BookingRecord; refund: RefundRecord } {
  const payment = dbStore.payments.find((p) => p.id === params.paymentId);
  if (!payment) {
    throw new Error('Payment record not found.');
  }
  const booking = dbStore.bookings.find((b) => b.id === payment.bookingId);
  if (!booking) {
    throw new Error('Associated booking not found.');
  }
  if (payment.status !== 'paid') {
    throw new Error('Only paid transactions can be refunded.');
  }

  const refundAmount = params.amountPkr ?? payment.amountPkr;
  if (refundAmount <= 0 || refundAmount > payment.amountPkr) {
    throw new Error('Refund amount exceeds original paid total.');
  }

  const now = new Date().toISOString();
  const prevStatus = payment.status;
  payment.status = 'refunded';
  payment.refundedAmountPkr = refundAmount;
  payment.refundedAt = now;
  payment.updatedAt = now;

  booking.paymentStatus = 'refunded';
  if (booking.bookingStatus !== 'cancelled' && booking.bookingStatus !== 'checked_out') {
    booking.bookingStatus = 'cancelled';
    booking.cancelledAt = now;
    booking.cancellationReason = params.reason;
    dbStore.releaseBookingInventory(booking);
  }
  booking.updatedAt = now;

  const commission = dbStore.commissions.find((c) => c.bookingId === booking.id);
  if (commission) {
    commission.eligibleAmountPkr = 0;
    commission.commissionAmountPkr = 0;
    commission.ownerNetPkr = 0;
    commission.status = 'voided';
    payment.commissionAmountPkr = 0;
    payment.hotelEarningsPkr = 0;
  }

  const refundRef = `RFD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const refund: RefundRecord = {
    id: crypto.randomUUID(),
    paymentId: payment.id,
    bookingId: booking.id,
    amountPkr: refundAmount,
    reason: params.reason,
    status: 'processed',
    providerRefundReference: refundRef,
    processedBy: params.adminId,
    processedAt: now,
    gatewayResponse: sanitizeGatewayPayload({ refundRef, reason: params.reason }),
    createdAt: now,
  };
  dbStore.refunds.unshift(refund);
  void syncRefundToSupabase(refund);

  const tx: PaymentTransactionRecord = {
    id: crypto.randomUUID(),
    paymentId: payment.id,
    bookingId: booking.id,
    bookingReference: booking.bookingReference,
    provider: payment.provider,
    providerReference: refundRef,
    idempotencyKey: `admin-refund:${payment.id}:${refund.id}`,
    amountPkr: refundAmount,
    status: 'refunded',
    environment: payment.environment ?? 'sandbox',
    eventType: 'admin.refund_processed',
    signatureVerified: true,
    gatewayResponse: sanitizeGatewayPayload({ refundRef, reason: params.reason }),
    createdAt: now,
    updatedAt: now,
  };
  dbStore.paymentTransactions.unshift(tx);
  void syncPaymentTransactionToSupabase(tx);
  void syncPaymentUpdateToSupabase({ booking, payment, commission });

  recordPaymentAudit({
    bookingId: booking.id,
    paymentId: payment.id,
    actorType: 'admin',
    actorId: params.adminId,
    action: 'admin.payment_refunded',
    provider: payment.provider,
    environment: payment.environment,
    previousStatus: prevStatus,
    newStatus: 'refunded',
    amountPkr: refundAmount,
    idempotencyKey: tx.idempotencyKey,
    ipAddress: params.ipAddress,
    metadata: { reason: params.reason, refundRef },
  });

  dbStore.appendAuditLog({
    adminId: params.adminId,
    action: 'payment.refund',
    targetTable: 'payments',
    targetId: payment.id,
    previousValues: { status: prevStatus },
    newValues: { status: 'refunded', refundedAmountPkr: refundAmount },
    reason: params.reason,
  });

  dbStore.addNotification({
    recipientProfileId: booking.customerProfileId,
    eventType: 'payment_refunded',
    title: `Refund Processed · ${booking.bookingReference}`,
    body: `A refund of PKR ${refundAmount.toLocaleString()} has been recorded for your booking.`,
    linkPath: '/account',
  });

  return { payment, booking, refund };
}

export function logRejectedWebhookSignature(params: {
  provider: 'safepay' | 'payfast';
  ipAddress?: string;
  body: unknown;
}): void {
  recordPaymentAudit({
    actorType: 'webhook',
    action: 'webhook.signature_rejected',
    provider: params.provider,
    environment: getSafepayEnvironment(),
    ipAddress: params.ipAddress,
    metadata: { payload: sanitizeGatewayPayload(params.body) },
  });
}
