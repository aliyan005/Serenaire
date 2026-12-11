import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  listSupabaseProfiles,
  requireRole,
  toggleUserSuspension,
  type AuthenticatedRequest,
} from '../lib/auth.js';
import { dbStore } from '../lib/store.js';
import { syncSettingsToSupabase } from '../lib/supabaseSync.js';
import { processAdminPaymentRefund } from '../services/paymentOrchestrator.js';

export const adminRouter = Router();

// Strictly enforced server-side admin role verification on all routes
adminRouter.use(requireRole('admin', 'super_admin'));

adminRouter.get('/overview', async (req: AuthenticatedRequest, res) => {
  const profiles = await listSupabaseProfiles(req.auth!);
  const customersCount = profiles.filter((p) => p.roles.includes('customer')).length;
  const approvedHotels = dbStore.hotels.filter(
    (h) => h.status === 'approved' && !h.isSuspended
  ).length;
  const pendingHotels = dbStore.hotels.filter((h) => h.status === 'pending').length;
  const suspendedHotels = dbStore.hotels.filter((h) => h.isSuspended).length;

  const successfulBookings = dbStore.bookings.filter(
    (b) => b.bookingStatus !== 'cancelled' && b.paymentStatus !== 'failed'
  );
  const cancelledBookings = dbStore.bookings.filter(
    (b) => b.bookingStatus === 'cancelled'
  );
  const grossBookingValuePkr = successfulBookings.reduce(
    (sum, b) => sum + b.totalPkr,
    0
  );
  const totalCommissionRevenuePkr = dbStore.commissions
    .filter((c) => c.status !== 'voided')
    .reduce((sum, c) => sum + c.commissionAmountPkr, 0);
  const totalHotelNetEarningsPkr = dbStore.commissions
    .filter((c) => c.status !== 'voided')
    .reduce((sum, c) => sum + c.ownerNetPkr, 0);
  const pendingSettlementsPkr = dbStore.settlements
    .filter((s) => s.status === 'pending' || s.status === 'processing')
    .reduce((sum, s) => sum + s.netPayoutPkr, 0);
  const successfulPaymentsCount = dbStore.payments.filter((p) => p.status === 'paid').length;
  const pendingPaymentsCount = dbStore.payments.filter((p) => p.status === 'pending').length;
  const failedPaymentsCount = dbStore.payments.filter((p) => p.status === 'failed').length;
  const refundedPaymentsCount = dbStore.payments.filter((p) => p.status === 'refunded').length;
  const totalPaidVolumePkr = dbStore.payments
    .filter((p) => p.status === 'paid')
    .reduce((sum, p) => sum + p.amountPkr, 0);

  const destinationPopularity = dbStore.destinations
    .filter((d) => !d.isArchived)
    .map((dest) => {
      const hotelIds = new Set(
        dbStore.hotels
          .filter((h) => h.destinationId === dest.id)
          .map((h) => h.id)
      );
      return {
        destinationId: dest.id,
        name: dest.name,
        hotelsCount: hotelIds.size,
        bookingsCount: dbStore.bookings.filter((b) => hotelIds.has(b.hotelId)).length,
      };
    });

  res.json({
    metrics: {
      totalCustomers: customersCount,
      totalOwners: dbStore.owners.length,
      totalProperties: dbStore.hotels.length,
      approvedProperties: approvedHotels,
      pendingApprovals: pendingHotels,
      suspendedProperties: suspendedHotels,
      totalBookings: dbStore.bookings.length,
      successfulBookings: successfulBookings.length,
      cancelledBookings: cancelledBookings.length,
      grossBookingValuePkr,
      totalCommissionRevenuePkr,
      totalHotelNetEarningsPkr,
      pendingSettlementsPkr,
      successfulPaymentsCount,
      pendingPaymentsCount,
      failedPaymentsCount,
      refundedPaymentsCount,
      totalPaidVolumePkr,
    },
    destinationPopularity,
  });
});

adminRouter.get('/hotels', (_req, res) => {
  res.json({ hotels: dbStore.hotels });
});

const hotelDecisionSchema = z.object({
  action: z.enum(['approve', 'reject', 'suspend', 'reactivate']),
  reason: z.string().trim().max(400).optional(),
});

adminRouter.post('/hotels/:hotelId/decision', (req: AuthenticatedRequest, res) => {
  const hotel = dbStore.hotels.find((h) => h.id === req.params.hotelId);
  if (!hotel) {
    res.status(404).json({ error: 'Property not found.' });
    return;
  }

  const parsed = hotelDecisionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid governance action.' });
    return;
  }

  const previousValues = {
    status: hotel.status,
    isSuspended: hotel.isSuspended,
    rejectionReason: hotel.rejectionReason,
  };

  switch (parsed.data.action) {
    case 'approve':
      hotel.status = 'approved';
      hotel.isSuspended = false;
      hotel.rejectionReason = undefined;
      break;
    case 'reject':
      hotel.status = 'rejected';
      hotel.rejectionReason = parsed.data.reason || 'Does not meet verification criteria.';
      break;
    case 'suspend':
      hotel.isSuspended = true;
      hotel.status = 'suspended';
      break;
    case 'reactivate':
      hotel.isSuspended = false;
      hotel.status = 'approved';
      break;
  }
  hotel.updatedAt = new Date().toISOString();

  dbStore.appendAuditLog({
    adminId: req.auth!.userId,
    action: `hotel.${parsed.data.action}`,
    targetTable: 'hotels',
    targetId: hotel.id,
    previousValues,
    newValues: { status: hotel.status, isSuspended: hotel.isSuspended },
    reason: parsed.data.reason,
  });

  res.json({ hotel });
});

adminRouter.get('/owners', (_req, res) => {
  res.json({ owners: dbStore.owners });
});

const ownerDecisionSchema = z.object({
  action: z.enum(['approve', 'reject', 'suspend']),
  reason: z.string().trim().max(400).optional(),
});

adminRouter.post('/owners/:ownerId/decision', (req: AuthenticatedRequest, res) => {
  const owner = dbStore.owners.find((o) => o.id === req.params.ownerId);
  if (!owner) {
    res.status(404).json({ error: 'Hotel owner not found.' });
    return;
  }
  const parsed = ownerDecisionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid owner verification decision.' });
    return;
  }

  const previousStatus = owner.verificationStatus;
  owner.verificationStatus =
    parsed.data.action === 'approve'
      ? 'approved'
      : parsed.data.action === 'reject'
      ? 'rejected'
      : 'suspended';

  dbStore.appendAuditLog({
    adminId: req.auth!.userId,
    action: `owner.${parsed.data.action}`,
    targetTable: 'hotel_owners',
    targetId: owner.id,
    previousValues: { verificationStatus: previousStatus },
    newValues: { verificationStatus: owner.verificationStatus },
    reason: parsed.data.reason,
  });

  res.json({ owner });
});

adminRouter.get('/customers', async (req: AuthenticatedRequest, res) => {
  // Never expose password hashes or auth secrets
  const profiles = await listSupabaseProfiles(req.auth!);
  const customers = profiles.map((p) => ({
    id: p.id,
    fullName: p.fullName,
    email: p.email,
    phone: p.phone,
    roles: p.roles,
    isSuspended: p.isSuspended,
    createdAt: p.createdAt,
    bookingsCount: dbStore.bookings.filter((b) => b.customerProfileId === p.id).length,
  }));
  res.json({ customers });
});

adminRouter.post('/customers/:id/toggle-suspension', async (req: AuthenticatedRequest, res) => {
  const targetId = String(req.params.id);
  const profiles = await listSupabaseProfiles(req.auth!);
  const existing = profiles.find((p) => p.id === targetId);
  if (!existing) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }
  const updated = await toggleUserSuspension(req.auth!, existing.id);
  dbStore.appendAuditLog({
    adminId: req.auth!.userId,
    action: updated?.isSuspended ? 'customer.suspend' : 'customer.reactivate',
    targetTable: 'profiles',
    targetId: existing.id,
    previousValues: { isSuspended: existing.isSuspended },
    newValues: { isSuspended: updated?.isSuspended },
  });
  res.json({ customer: updated });
});

adminRouter.get('/bookings', (_req, res) => {
  res.json({ bookings: dbStore.bookings });
});

adminRouter.get('/payments', (_req, res) => {
  const payments = dbStore.payments.map((p) => {
    const booking = dbStore.bookings.find((b) => b.id === p.bookingId);
    const hotel = booking
      ? dbStore.hotels.find((h) => h.id === booking.hotelId)
      : undefined;
    const commission = dbStore.commissions.find((c) => c.bookingId === p.bookingId);
    return {
      ...p,
      hotelName: hotel?.name ?? 'SERENAIRE Property',
      guestName: booking?.guestName ?? '',
      guestEmail: booking?.guestEmail ?? '',
      bookingStatus: booking?.bookingStatus ?? 'pending',
      commissionAmountPkr: p.commissionAmountPkr ?? commission?.commissionAmountPkr ?? 0,
      hotelEarningsPkr: p.hotelEarningsPkr ?? commission?.ownerNetPkr ?? 0,
    };
  });

  const summary = {
    totalPaidVolumePkr: payments
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + p.amountPkr, 0),
    totalCommissionPkr: payments
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + (p.commissionAmountPkr ?? 0), 0),
    totalHotelEarningsPkr: payments
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + (p.hotelEarningsPkr ?? 0), 0),
    totalRefundedPkr: payments
      .filter((p) => p.status === 'refunded')
      .reduce((sum, p) => sum + (p.refundedAmountPkr ?? p.amountPkr), 0),
    counts: {
      paid: payments.filter((p) => p.status === 'paid').length,
      pending: payments.filter((p) => p.status === 'pending').length,
      failed: payments.filter((p) => p.status === 'failed').length,
      refunded: payments.filter((p) => p.status === 'refunded').length,
      payAtHotel: payments.filter((p) => p.status === 'pay_at_hotel').length,
    },
  };

  res.json({
    payments,
    transactions: dbStore.paymentTransactions,
    refunds: dbStore.refunds,
    paymentAuditLogs: dbStore.getPaymentAuditLogs(),
    summary,
  });
});

const adminRefundSchema = z.object({
  amountPkr: z.coerce.number().int().positive().optional(),
  reason: z.string().trim().min(3).max(400).default('Administrator refund issued'),
});

adminRouter.post('/payments/:paymentId/refund', (req: AuthenticatedRequest, res) => {
  const parsed = adminRefundSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid refund amount and reason.' });
    return;
  }

  try {
    const result = processAdminPaymentRefund({
      paymentId: String(req.params.paymentId),
      adminId: req.auth!.userId,
      amountPkr: parsed.data.amountPkr,
      reason: parsed.data.reason,
      ipAddress: req.ip,
    });
    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to process refund.';
    res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
  }
});

adminRouter.get('/commissions', (_req, res) => {
  res.json({ commissions: dbStore.commissions, settlements: dbStore.settlements });
});

adminRouter.get('/contact-messages', (_req, res) => {
  res.json({ messages: dbStore.contactMessages });
});

adminRouter.get('/reviews', (_req, res) => {
  res.json({ reviews: dbStore.reviews });
});

adminRouter.post('/reviews/:id/moderate', (req: AuthenticatedRequest, res) => {
  const review = dbStore.reviews.find((r) => r.id === req.params.id);
  if (!review) {
    res.status(404).json({ error: 'Review not found.' });
    return;
  }
  const status = z
    .enum(['approved', 'hidden', 'removed'])
    .safeParse(req.body?.status);
  if (!status.success) {
    res.status(400).json({ error: 'Invalid moderation status.' });
    return;
  }
  const prev = review.moderationStatus;
  review.moderationStatus = status.data;
  dbStore.recalculateHotelRatings(review.hotelId);
  dbStore.appendAuditLog({
    adminId: req.auth!.userId,
    action: `review.moderate.${status.data}`,
    targetTable: 'hotel_reviews',
    targetId: review.id,
    previousValues: { moderationStatus: prev },
    newValues: { moderationStatus: status.data },
  });
  res.json({ review });
});

const destinationCreateSchema = z.object({
  slug: z.string().trim().min(2).max(80),
  name: z.string().trim().min(2).max(100),
  nameUr: z.string().trim().min(2).max(100),
  region: z.string().trim().min(2).max(100),
  description: z.string().trim().min(10).max(1000),
  descriptionUr: z.string().trim().min(2).max(1000),
  bestSeason: z.string().trim().min(2).max(80),
  travelInfo: z.string().trim().min(5).max(500),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  elevationMeters: z.coerce.number().int().optional(),
  isFeatured: z.boolean().default(false),
});

adminRouter.get('/destinations', (_req, res) => {
  res.json({ destinations: dbStore.destinations });
});

adminRouter.post('/destinations', (req: AuthenticatedRequest, res) => {
  const parsed = destinationCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid destination details.' });
    return;
  }
  const dest = {
    id: `dest-${crypto.randomUUID()}`,
    ...parsed.data,
    isArchived: false,
  };
  dbStore.destinations.push(dest);
  dbStore.appendAuditLog({
    adminId: req.auth!.userId,
    action: 'destination.create',
    targetTable: 'destinations',
    targetId: dest.id,
    newValues: { name: dest.name, slug: dest.slug },
  });
  res.status(201).json({ destination: dest });
});

adminRouter.get('/settings', (_req, res) => {
  res.json({ settings: dbStore.settings });
});

const settingsUpdateSchema = z.object({
  commissionPercentage: z.coerce.number().min(0).max(40).optional(),
  taxPercentage: z.coerce.number().min(0).max(30).optional(),
  defaultCancellationHours: z.coerce.number().int().min(0).max(168).optional(),
  minNights: z.coerce.number().int().min(1).max(14).optional(),
  maxNights: z.coerce.number().int().min(1).max(90).optional(),
  maxRoomsPerBooking: z.coerce.number().int().min(1).max(20).optional(),
  supportEmail: z.string().email().optional(),
  supportPhone: z.string().min(5).max(30).optional(),
});

adminRouter.patch('/settings', (req: AuthenticatedRequest, res) => {
  const parsed = settingsUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid platform settings values.' });
    return;
  }
  const prev = { ...dbStore.settings };
  dbStore.settings = { ...dbStore.settings, ...parsed.data };
  void syncSettingsToSupabase(dbStore.settings);
  dbStore.appendAuditLog({
    adminId: req.auth!.userId,
    action: 'platform_settings.update',
    targetTable: 'platform_settings',
    targetId: '1',
    previousValues: { ...prev },
    newValues: { ...dbStore.settings },
  });
  res.json({ settings: dbStore.settings });
});

// Immutable Audit Logs (Read-only; no update or delete endpoints exist)
adminRouter.get('/audit-logs', (_req, res) => {
  res.json({ auditLogs: dbStore.getAuditLogs() });
});
