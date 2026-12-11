import { getSupabaseAdminClient, hasSupabaseServiceRole } from './supabase.js';
import type {
  AuditLogRecord,
  BookingRecord,
  CommissionRecord,
  ContactMessageRecord,
  HotelInquiryRecord,
  PaymentAuditLogRecord,
  PaymentRecord,
  PaymentTransactionRecord,
  PlatformSettingsRecord,
  RefundRecord,
} from '../types/domain.js';

export interface SupabaseSyncStatus {
  configured: boolean;
  schemaReady: boolean;
  paymentSchemaReady: boolean;
  lastCheckedAt: string | null;
  lastError: string | null;
}

const syncStatus: SupabaseSyncStatus = {
  configured: hasSupabaseServiceRole(),
  schemaReady: false,
  paymentSchemaReady: false,
  lastCheckedAt: null,
  lastError: null,
};

export function getSupabaseSyncStatus(): SupabaseSyncStatus {
  return {
    ...syncStatus,
    configured: hasSupabaseServiceRole(),
  };
}

/**
 * Checks whether Supabase PostgreSQL migrations (001-006) have been applied.
 * Never throws; updates status so /api/health reports honestly.
 */
export async function probeSupabaseSchema(): Promise<boolean> {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    syncStatus.configured = false;
    syncStatus.schemaReady = false;
    syncStatus.paymentSchemaReady = false;
    syncStatus.lastCheckedAt = new Date().toISOString();
    return false;
  }

  syncStatus.configured = true;
  try {
    const { error } = await admin.from('destinations').select('id').limit(1);
    if (error) {
      syncStatus.schemaReady = false;
      syncStatus.paymentSchemaReady = false;
      syncStatus.lastError = error.message;
    } else {
      syncStatus.schemaReady = true;
      syncStatus.lastError = null;
      const { error: payErr } = await admin
        .from('payment_audit_logs')
        .select('id')
        .limit(1);
      syncStatus.paymentSchemaReady = !payErr;
    }
  } catch (err) {
    syncStatus.schemaReady = false;
    syncStatus.paymentSchemaReady = false;
    syncStatus.lastError = err instanceof Error ? err.message : 'Connection error';
  }
  syncStatus.lastCheckedAt = new Date().toISOString();
  return syncStatus.schemaReady;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(val: string | undefined | null): val is string {
  return Boolean(val && UUID_REGEX.test(val));
}

async function resolveSupabaseHotelId(
  hotelId: string,
  hotelSlug?: string
): Promise<string | null> {
  if (isUuid(hotelId)) return hotelId;
  const admin = getSupabaseAdminClient();
  if (!admin || !hotelSlug) return null;
  const { data } = await admin
    .from('hotels')
    .select('id')
    .eq('slug', hotelSlug)
    .maybeSingle();
  return data?.id ?? null;
}

async function ensureSupabaseCustomerId(params: {
  profileId: string;
  fullName: string;
  email: string;
  phone?: string;
}): Promise<string | null> {
  if (!isUuid(params.profileId)) return null;
  const admin = getSupabaseAdminClient();
  if (!admin) return null;

  await admin.from('profiles').upsert(
    {
      id: params.profileId,
      full_name: params.fullName,
      email: params.email,
      phone: params.phone ?? null,
    },
    { onConflict: 'id' }
  );

  const { data: existing } = await admin
    .from('customers')
    .select('id')
    .eq('profile_id', params.profileId)
    .maybeSingle();

  if (existing?.id) return existing.id as string;

  const { data: inserted } = await admin
    .from('customers')
    .insert({ profile_id: params.profileId })
    .select('id')
    .maybeSingle();

  return (inserted?.id as string | undefined) ?? null;
}

export async function syncContactMessageToSupabase(
  msg: ContactMessageRecord
): Promise<void> {
  if (!syncStatus.schemaReady) return;
  const admin = getSupabaseAdminClient();
  if (!admin) return;
  try {
    await admin.from('contact_messages').insert({
      name: msg.name,
      email: msg.email,
      subject: msg.subject,
      message: msg.message,
      status: msg.status,
    });
  } catch {
    // Non-blocking background persistence
  }
}

export async function syncNewsletterToSupabase(
  email: string,
  locale: 'en' | 'ur' = 'en'
): Promise<void> {
  if (!syncStatus.schemaReady) return;
  const admin = getSupabaseAdminClient();
  if (!admin) return;
  try {
    await admin
      .from('newsletter_subscribers')
      .upsert({ email, locale }, { onConflict: 'email' });
  } catch {
    // Non-blocking
  }
}

export async function syncInquiryToSupabase(
  inquiry: HotelInquiryRecord,
  hotelSlug: string
): Promise<void> {
  if (!syncStatus.schemaReady) return;
  const admin = getSupabaseAdminClient();
  if (!admin) return;
  try {
    const targetHotelId = await resolveSupabaseHotelId(inquiry.hotelId, hotelSlug);
    if (!targetHotelId) return;

    await admin.from('hotel_inquiries').insert({
      hotel_id: targetHotelId,
      customer_profile_id: isUuid(inquiry.customerProfileId)
        ? inquiry.customerProfileId
        : null,
      guest_name: inquiry.guestName,
      guest_email: inquiry.guestEmail,
      guest_phone: inquiry.guestPhone,
      preferred_check_in: inquiry.preferredCheckIn || null,
      preferred_check_out: inquiry.preferredCheckOut || null,
      guests_count: inquiry.guestsCount,
      rooms_count: inquiry.roomsCount,
      message: inquiry.message,
      status: inquiry.status,
    });
  } catch {
    // Non-blocking
  }
}

export async function syncSettingsToSupabase(
  settings: PlatformSettingsRecord
): Promise<void> {
  if (!syncStatus.schemaReady) return;
  const admin = getSupabaseAdminClient();
  if (!admin) return;
  try {
    await admin.from('platform_settings').upsert(
      {
        id: 1,
        commission_percentage: settings.commissionPercentage,
        tax_percentage: settings.taxPercentage,
        default_cancellation_hours: settings.defaultCancellationHours,
        min_nights: settings.minNights,
        max_nights: settings.maxNights,
        max_rooms_per_booking: settings.maxRoomsPerBooking,
        support_email: settings.supportEmail,
        support_phone: settings.supportPhone,
      },
      { onConflict: 'id' }
    );
  } catch {
    // Non-blocking
  }
}

export async function syncAuditLogToSupabase(
  entry: AuditLogRecord
): Promise<void> {
  if (!syncStatus.schemaReady) return;
  if (!isUuid(entry.adminId)) return;
  const admin = getSupabaseAdminClient();
  if (!admin) return;
  try {
    await admin.from('audit_logs').insert({
      admin_id: entry.adminId,
      action: entry.action,
      target_table: entry.targetTable,
      target_id: entry.targetId,
      previous_values: entry.previousValues ?? null,
      new_values: entry.newValues ?? null,
      reason: entry.reason ?? null,
    });
  } catch {
    // Non-blocking
  }
}

/**
 * Persists a booking, payment, and commission row to Supabase PostgreSQL when configured.
 */
export async function syncBookingPaymentBundleToSupabase(params: {
  booking: BookingRecord;
  payment: PaymentRecord;
  commission: CommissionRecord;
  hotelSlug?: string;
}): Promise<void> {
  if (!syncStatus.schemaReady) return;
  const admin = getSupabaseAdminClient();
  if (!admin) return;

  try {
    const { booking, payment, commission, hotelSlug } = params;
    const targetHotelId = await resolveSupabaseHotelId(booking.hotelId, hotelSlug);
    const customerId = await ensureSupabaseCustomerId({
      profileId: booking.customerProfileId,
      fullName: booking.guestName,
      email: booking.guestEmail,
      phone: booking.guestPhone,
    });

    if (!targetHotelId || !customerId) return;

    await admin.from('bookings').upsert(
      {
        id: booking.id,
        booking_reference: booking.bookingReference,
        customer_id: customerId,
        hotel_id: targetHotelId,
        check_in_date: booking.checkInDate,
        check_out_date: booking.checkOutDate,
        nights: booking.nights,
        guests_count: booking.guestsCount,
        rooms_count: booking.roomsCount,
        subtotal_pkr: booking.subtotalPkr,
        tax_pkr: booking.taxPkr,
        total_pkr: booking.totalPkr,
        currency: booking.currency,
        booking_status: booking.bookingStatus,
        payment_status: booking.paymentStatus,
        payment_method: booking.paymentMethod,
        special_requests: booking.specialRequests ?? null,
        ...(syncStatus.paymentSchemaReady
          ? {
              payment_provider: booking.paymentProvider ?? payment.provider,
              room_type_name: booking.roomTypeName,
            }
          : {}),
      },
      { onConflict: 'id' }
    );

    await admin.from('payments').upsert(
      {
        id: payment.id,
        booking_id: booking.id,
        provider: payment.provider,
        amount_pkr: payment.amountPkr,
        currency: payment.currency,
        status: payment.status,
        paid_at: payment.paidAt ?? null,
        ...(syncStatus.paymentSchemaReady
          ? {
              booking_reference: payment.bookingReference,
              customer_profile_id: isUuid(payment.customerProfileId)
                ? payment.customerProfileId
                : null,
              hotel_id: targetHotelId,
              provider_reference: payment.providerReference ?? null,
              checkout_url: payment.checkoutUrl ?? null,
              environment: payment.environment ?? 'sandbox',
              subtotal_pkr: payment.subtotalPkr ?? booking.subtotalPkr,
              tax_pkr: payment.taxPkr ?? booking.taxPkr,
              commission_rate_pct: payment.commissionRatePct ?? commission.commissionRatePct,
              commission_amount_pkr: payment.commissionAmountPkr ?? commission.commissionAmountPkr,
              hotel_earnings_pkr: payment.hotelEarningsPkr ?? commission.ownerNetPkr,
              refunded_amount_pkr: payment.refundedAmountPkr ?? 0,
              refunded_at: payment.refundedAt ?? null,
              failure_reason: payment.failureReason ?? null,
              gateway_response: payment.gatewayResponse ?? {},
            }
          : {}),
      },
      { onConflict: 'booking_id' }
    );

    await admin.from('commissions').upsert(
      {
        id: commission.id,
        booking_id: booking.id,
        hotel_id: targetHotelId,
        eligible_amount_pkr: commission.eligibleAmountPkr,
        commission_rate_pct: commission.commissionRatePct,
        commission_amount_pkr: commission.commissionAmountPkr,
        owner_net_pkr: commission.ownerNetPkr,
        status: commission.status,
      },
      { onConflict: 'booking_id' }
    );
  } catch {
    // Non-blocking fallback when running with local catalog IDs or offline DB
  }
}

export async function syncPaymentUpdateToSupabase(params: {
  booking: BookingRecord;
  payment: PaymentRecord;
  commission?: CommissionRecord;
}): Promise<void> {
  if (!syncStatus.schemaReady) return;
  const admin = getSupabaseAdminClient();
  if (!admin) return;

  try {
    const { booking, payment, commission } = params;
    await admin
      .from('bookings')
      .update({
        booking_status: booking.bookingStatus,
        payment_status: booking.paymentStatus,
        cancellation_reason: booking.cancellationReason ?? null,
        cancelled_at: booking.cancelledAt ?? null,
      })
      .eq('id', booking.id);

    await admin
      .from('payments')
      .update({
        status: payment.status,
        paid_at: payment.paidAt ?? null,
        ...(syncStatus.paymentSchemaReady
          ? {
              provider_reference: payment.providerReference ?? null,
              checkout_url: payment.checkoutUrl ?? null,
              environment: payment.environment ?? 'sandbox',
              commission_rate_pct: payment.commissionRatePct ?? commission?.commissionRatePct ?? 12,
              commission_amount_pkr: payment.commissionAmountPkr ?? commission?.commissionAmountPkr ?? 0,
              hotel_earnings_pkr: payment.hotelEarningsPkr ?? commission?.ownerNetPkr ?? 0,
              refunded_amount_pkr: payment.refundedAmountPkr ?? 0,
              refunded_at: payment.refundedAt ?? null,
              failure_reason: payment.failureReason ?? null,
              gateway_response: payment.gatewayResponse ?? {},
            }
          : {}),
      })
      .eq('booking_id', booking.id);

    if (commission) {
      await admin
        .from('commissions')
        .update({
          eligible_amount_pkr: commission.eligibleAmountPkr,
          commission_amount_pkr: commission.commissionAmountPkr,
          owner_net_pkr: commission.ownerNetPkr,
          status: commission.status,
        })
        .eq('booking_id', booking.id);
    }
  } catch {
    // Non-blocking
  }
}

export async function syncPaymentTransactionToSupabase(
  tx: PaymentTransactionRecord
): Promise<void> {
  if (!syncStatus.schemaReady) return;
  const admin = getSupabaseAdminClient();
  if (!admin) return;
  try {
    await admin.from('payment_transactions').upsert(
      {
        id: tx.id,
        payment_id: tx.paymentId,
        provider: tx.provider,
        provider_reference: tx.providerReference,
        idempotency_key: tx.idempotencyKey,
        amount_pkr: tx.amountPkr,
        status: tx.status,
        raw_metadata: tx.gatewayResponse,
        ...(syncStatus.paymentSchemaReady
          ? {
              booking_id: tx.bookingId,
              environment: tx.environment,
              event_type: tx.eventType ?? null,
              webhook_event_id: tx.webhookEventId ?? null,
              signature_verified: tx.signatureVerified,
              gateway_response: tx.gatewayResponse,
            }
          : {}),
      },
      { onConflict: 'idempotency_key' }
    );
  } catch {
    // Non-blocking
  }
}

export async function syncRefundToSupabase(refund: RefundRecord): Promise<void> {
  if (!syncStatus.schemaReady) return;
  const admin = getSupabaseAdminClient();
  if (!admin) return;
  try {
    await admin.from('refunds').upsert(
      {
        id: refund.id,
        payment_id: refund.paymentId,
        booking_id: refund.bookingId,
        amount_pkr: refund.amountPkr,
        reason: refund.reason,
        status: refund.status,
        processed_by: isUuid(refund.processedBy) ? refund.processedBy : null,
        processed_at: refund.processedAt ?? null,
        ...(syncStatus.paymentSchemaReady
          ? {
              provider_refund_reference: refund.providerRefundReference ?? null,
              gateway_response: refund.gatewayResponse ?? {},
            }
          : {}),
      },
      { onConflict: 'id' }
    );
  } catch {
    // Non-blocking
  }
}

export async function syncPaymentAuditLogToSupabase(
  entry: PaymentAuditLogRecord
): Promise<void> {
  if (!syncStatus.schemaReady || !syncStatus.paymentSchemaReady) return;
  const admin = getSupabaseAdminClient();
  if (!admin) return;
  try {
    await admin.from('payment_audit_logs').insert({
      id: entry.id,
      booking_id: isUuid(entry.bookingId) ? entry.bookingId : null,
      payment_id: isUuid(entry.paymentId) ? entry.paymentId : null,
      actor_type: entry.actorType,
      actor_id: isUuid(entry.actorId) ? entry.actorId : null,
      action: entry.action,
      provider: entry.provider ?? null,
      environment: entry.environment ?? null,
      previous_status: entry.previousStatus ?? null,
      new_status: entry.newStatus ?? null,
      amount_pkr: entry.amountPkr ?? null,
      idempotency_key: entry.idempotencyKey ?? null,
      ip_address: entry.ipAddress ?? null,
      metadata: entry.metadata ?? {},
    });
  } catch {
    // Non-blocking
  }
}

/**
 * Checks PostgreSQL for an already-processed webhook event ID to guarantee
 * cross-instance idempotency even after server restarts.
 */
export async function isWebhookEventAlreadyProcessedInSupabase(
  provider: string,
  webhookEventId: string
): Promise<boolean> {
  if (!syncStatus.schemaReady || !syncStatus.paymentSchemaReady) return false;
  const admin = getSupabaseAdminClient();
  if (!admin) return false;
  try {
    const { data } = await admin
      .from('payment_transactions')
      .select('id')
      .eq('provider', provider)
      .eq('webhook_event_id', webhookEventId)
      .maybeSingle();
    return Boolean(data?.id);
  } catch {
    return false;
  }
}
