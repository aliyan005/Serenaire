import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getLocalAccountById, requireAuth, updateLocalProfile, type AuthenticatedRequest } from '../lib/auth';
import { dbStore } from '../lib/store';

export const customerRouter = Router();
customerRouter.use(requireAuth);

customerRouter.get('/overview', (req: AuthenticatedRequest, res) => {
  const userId = req.auth!.userId;
  const bookings = dbStore.bookings.filter((b) => b.customerProfileId === userId);
  const bookingIds = new Set(bookings.map((b) => b.id));
  const payments = dbStore.payments
    .filter((p) => bookingIds.has(p.bookingId))
    .map((p) => {
      const booking = bookings.find((b) => b.id === p.bookingId);
      const hotel = booking
        ? dbStore.hotels.find((h) => h.id === booking.hotelId)
        : undefined;
      return {
        ...p,
        hotelName: hotel?.name ?? 'SERENAIRE Property',
        roomTypeName: booking?.roomTypeName ?? '',
        checkInDate: booking?.checkInDate ?? '',
        checkOutDate: booking?.checkOutDate ?? '',
        bookingStatus: booking?.bookingStatus ?? 'pending',
        transactions: dbStore.paymentTransactions.filter((t) => t.paymentId === p.id),
      };
    });
  const savedIds = Array.from(dbStore.savedHotelsByCustomer.get(userId) ?? []);
  const savedHotels = dbStore.hotels.filter(
    (h) => savedIds.includes(h.id) && h.status === 'approved' && !h.isSuspended
  );
  const reviews = dbStore.reviews.filter((r) => r.customerProfileId === userId);
  const notifications = dbStore.notifications.filter(
    (n) => n.recipientProfileId === userId
  );
  const inquiries = dbStore.hotelInquiries.filter(
    (inq) =>
      inq.customerProfileId === userId ||
      inq.guestEmail.toLowerCase() === req.auth!.email.toLowerCase()
  );

  res.json({
    bookings,
    payments,
    savedHotels,
    reviews,
    notifications,
    inquiries,
    comparisonHistory: dbStore.comparisonHistoryByCustomer.get(userId) ?? [],
  });
});

customerRouter.get('/payments', (req: AuthenticatedRequest, res) => {
  const userId = req.auth!.userId;
  const bookings = dbStore.bookings.filter((b) => b.customerProfileId === userId);
  const bookingIds = new Set(bookings.map((b) => b.id));
  const payments = dbStore.payments
    .filter((p) => bookingIds.has(p.bookingId))
    .map((p) => {
      const booking = bookings.find((b) => b.id === p.bookingId);
      const hotel = booking
        ? dbStore.hotels.find((h) => h.id === booking.hotelId)
        : undefined;
      return {
        ...p,
        hotelName: hotel?.name ?? 'SERENAIRE Property',
        roomTypeName: booking?.roomTypeName ?? '',
        checkInDate: booking?.checkInDate ?? '',
        checkOutDate: booking?.checkOutDate ?? '',
        bookingStatus: booking?.bookingStatus ?? 'pending',
        transactions: dbStore.paymentTransactions.filter((t) => t.paymentId === p.id),
      };
    });
  const refunds = dbStore.refunds.filter((r) => bookingIds.has(r.bookingId));

  res.json({ payments, refunds });
});

customerRouter.post('/saved-hotels/:hotelId', (req: AuthenticatedRequest, res) => {
  const userId = req.auth!.userId;
  const hotelId = String(req.params.hotelId);
  const hotel = dbStore.hotels.find(
    (h) => h.id === hotelId && h.status === 'approved' && !h.isSuspended
  );
  if (!hotel) {
    res.status(404).json({ error: 'Hotel not found.' });
    return;
  }

  let set = dbStore.savedHotelsByCustomer.get(userId);
  if (!set) {
    set = new Set<string>();
    dbStore.savedHotelsByCustomer.set(userId, set);
  }
  let saved = false;
  if (set.has(hotelId)) {
    set.delete(hotelId);
    saved = false;
  } else {
    set.add(hotelId);
    saved = true;
  }
  res.json({ saved, savedHotelIds: Array.from(set) });
});

const reviewSchema = z.object({
  hotelId: z.string().min(1),
  bookingId: z.string().optional(),
  overallRating: z.coerce.number().int().min(1).max(5),
  foodRating: z.coerce.number().int().min(1).max(5),
  cleanlinessRating: z.coerce.number().int().min(1).max(5),
  serviceRating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().min(3).max(120),
  comment: z.string().trim().min(10).max(1500),
});

customerRouter.post('/reviews', (req: AuthenticatedRequest, res) => {
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all rating fields and a review comment.' });
    return;
  }

  const hotel = dbStore.hotels.find(
    (h) => h.id === parsed.data.hotelId && h.status === 'approved'
  );
  if (!hotel) {
    res.status(404).json({ error: 'Hotel not found.' });
    return;
  }

  const review = {
    id: `rev-${crypto.randomUUID()}`,
    hotelId: hotel.id,
    customerProfileId: req.auth!.userId,
    customerName: req.auth!.fullName,
    bookingId: parsed.data.bookingId,
    overallRating: parsed.data.overallRating,
    foodRating: parsed.data.foodRating,
    cleanlinessRating: parsed.data.cleanlinessRating,
    serviceRating: parsed.data.serviceRating,
    title: parsed.data.title,
    comment: parsed.data.comment,
    moderationStatus: 'approved' as const,
    createdAt: new Date().toISOString(),
  };

  dbStore.reviews.unshift(review);
  dbStore.recalculateHotelRatings(hotel.id);

  res.status(201).json({ review });
});

const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().max(30).optional(),
  preferredLanguage: z.enum(['en', 'ur']).optional(),
});

customerRouter.patch('/profile', (req: AuthenticatedRequest, res) => {
  const parsed = profileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile fields.' });
    return;
  }

  const updated = updateLocalProfile(req.auth!.userId, parsed.data);
  if (!updated) {
    const existing = getLocalAccountById(req.auth!.userId);
    res.json({ profile: existing?.profile ?? null });
    return;
  }
  res.json({ profile: updated });
});
