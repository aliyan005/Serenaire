import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { dbStore } from '../lib/store.js';
import { optionalAuth, rateLimit, type AuthenticatedRequest } from '../lib/auth.js';
import { quoteRoomAvailability } from '../services/bookingEngine.js';
import { getPaymentProvidersStatus } from '../services/paymentService.js';
import {
  syncContactMessageToSupabase,
  syncInquiryToSupabase,
  syncNewsletterToSupabase,
} from '../lib/supabaseSync.js';

export const publicRouter = Router();

publicRouter.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'serenaire-api',
    database: dbStore.getConnectionInfo(),
    paymentProviders: getPaymentProvidersStatus(),
    timestamp: new Date().toISOString(),
  });
});

publicRouter.get('/destinations', (_req, res) => {
  const approvedHotels = dbStore.hotels.filter(
    (h) => h.status === 'approved' && !h.isSuspended
  );

  const items = dbStore.destinations
    .filter((d) => !d.isArchived)
    .map((dest) => {
      const destHotels = approvedHotels.filter((h) => h.destinationId === dest.id);
      const avgPrice =
        destHotels.length > 0
          ? Math.round(
              destHotels.reduce((sum, h) => sum + h.startingPricePkr, 0) /
                destHotels.length
            )
          : null;
      return {
        ...dest,
        hotelCount: destHotels.length,
        averagePricePkr: avgPrice,
        attractionsCount: dbStore.attractions.filter(
          (a) => a.destinationId === dest.id
        ).length,
      };
    });

  res.json({ destinations: items });
});

publicRouter.get('/destinations/:slug', (req, res) => {
  const dest = dbStore.destinations.find(
    (d) => d.slug === req.params.slug && !d.isArchived
  );
  if (!dest) {
    res.status(404).json({ error: 'Destination not found.' });
    return;
  }

  const hotels = dbStore.hotels.filter(
    (h) =>
      h.destinationId === dest.id &&
      h.status === 'approved' &&
      !h.isSuspended
  );
  const attractions = dbStore.attractions.filter(
    (a) => a.destinationId === dest.id
  );
  const avgPrice =
    hotels.length > 0
      ? Math.round(
          hotels.reduce((sum, h) => sum + h.startingPricePkr, 0) / hotels.length
        )
      : null;

  res.json({
    destination: {
      ...dest,
      hotelCount: hotels.length,
      averagePricePkr: avgPrice,
    },
    attractions,
    hotels,
  });
});

publicRouter.get('/hotels', (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  const destination = String(req.query.destination ?? '').trim().toLowerCase();
  const city = String(req.query.city ?? '').trim().toLowerCase();
  const category = String(req.query.category ?? '').trim();
  const minPrice = Number(req.query.minPrice ?? 0);
  const maxPrice = Number(req.query.maxPrice ?? 0);
  const minStars = Number(req.query.minStars ?? 0);
  const minRating = Number(req.query.minRating ?? 0);
  const minFoodRating = Number(req.query.minFoodRating ?? 0);
  const breakfast = req.query.breakfast === 'true';
  const halal = req.query.halal === 'true';
  const amenitiesParam = String(req.query.amenities ?? '').trim();
  const requiredAmenities = amenitiesParam
    ? amenitiesParam.split(',').map((s) => s.trim()).filter(Boolean)
    : [];
  const checkIn = String(req.query.checkIn ?? '').trim();
  const checkOut = String(req.query.checkOut ?? '').trim();
  const guests = Number(req.query.guests ?? 0);
  const roomsNeeded = Number(req.query.rooms ?? 1);
  const sort = String(req.query.sort ?? 'recommended');
  const page = Math.max(1, Number(req.query.page ?? 1));
  const pageSize = Math.min(24, Math.max(1, Number(req.query.pageSize ?? 12)));

  let results = dbStore.hotels.filter(
    (h) => h.status === 'approved' && !h.isSuspended
  );

  if (q) {
    results = results.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        h.city.toLowerCase().includes(q) ||
        h.description.toLowerCase().includes(q)
    );
  }

  if (destination) {
    const matchedDest = dbStore.destinations.find(
      (d) =>
        d.slug.toLowerCase() === destination ||
        d.name.toLowerCase().includes(destination)
    );
    if (matchedDest) {
      results = results.filter((h) => h.destinationId === matchedDest.id);
    } else {
      results = results.filter((h) =>
        h.city.toLowerCase().includes(destination)
      );
    }
  }

  if (city) {
    results = results.filter((h) => h.city.toLowerCase().includes(city));
  }
  if (category && category !== 'all') {
    results = results.filter((h) => h.category === category);
  }
  if (minPrice > 0) {
    results = results.filter((h) => h.startingPricePkr >= minPrice);
  }
  if (maxPrice > 0) {
    results = results.filter((h) => h.startingPricePkr <= maxPrice);
  }
  if (minStars > 0) {
    results = results.filter((h) => h.starRating >= minStars);
  }
  if (minRating > 0) {
    results = results.filter((h) => h.guestRating >= minRating);
  }
  if (minFoodRating > 0) {
    results = results.filter((h) => h.foodRating >= minFoodRating);
  }
  if (breakfast) {
    results = results.filter((h) => h.breakfastIncluded);
  }
  if (halal) {
    results = results.filter((h) => h.halalFoodAvailable);
  }
  if (requiredAmenities.length > 0) {
    results = results.filter((h) =>
      requiredAmenities.every((code) => h.amenities.includes(code))
    );
  }

  // Real room-inventory availability filtering when dates/guests provided
  if (checkIn && checkOut) {
    results = results.filter((h) => {
      const hotelRooms = dbStore.rooms.filter(
        (r) => r.hotelId === h.id && r.isActive
      );
      return hotelRooms.some((room) => {
        try {
          const quote = quoteRoomAvailability({
            roomType: room,
            availabilityRecords: dbStore.availability,
            checkInDate: checkIn,
            checkOutDate: checkOut,
            roomsCount: Math.max(1, roomsNeeded),
            guestsCount: Math.max(1, guests || 1),
            settings: dbStore.settings,
          });
          return quote.available;
        } catch {
          return false;
        }
      });
    });
  } else if (guests > 0) {
    results = results.filter((h) => {
      const hotelRooms = dbStore.rooms.filter(
        (r) => r.hotelId === h.id && r.isActive
      );
      return hotelRooms.some(
        (room) => room.maxGuests * Math.max(1, roomsNeeded) >= guests
      );
    });
  }

  results = [...results].sort((a, b) => {
    switch (sort) {
      case 'price_asc':
        return a.startingPricePkr - b.startingPricePkr;
      case 'price_desc':
        return b.startingPricePkr - a.startingPricePkr;
      case 'rating_desc':
        return b.guestRating - a.guestRating;
      case 'most_reviewed':
        return b.reviewCount - a.reviewCount;
      case 'best_value': {
        const valA = a.guestRating / Math.max(1, a.startingPricePkr / 10000);
        const valB = b.guestRating / Math.max(1, b.startingPricePkr / 10000);
        return valB - valA;
      }
      default:
        return Number(b.isFeatured) - Number(a.isFeatured) || b.guestRating - a.guestRating;
    }
  });

  const total = results.length;
  const start = (page - 1) * pageSize;
  const paged = results.slice(start, start + pageSize).map((hotel) => {
    const dest = dbStore.destinations.find((d) => d.id === hotel.destinationId);
    const rooms = dbStore.rooms.filter((r) => r.hotelId === hotel.id && r.isActive);
    return {
      ...hotel,
      destinationName: dest?.name ?? hotel.city,
      destinationSlug: dest?.slug ?? '',
      roomTypesCount: rooms.length,
    };
  });

  res.json({
    hotels: paged,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  });
});

publicRouter.get('/hotels/:slug', (req, res) => {
  const hotel = dbStore.hotels.find(
    (h) =>
      (h.slug === req.params.slug || h.id === req.params.slug) &&
      h.status === 'approved' &&
      !h.isSuspended
  );
  if (!hotel) {
    res.status(404).json({ error: 'Hotel not found.' });
    return;
  }

  const destination = dbStore.destinations.find((d) => d.id === hotel.destinationId);
  const rooms = dbStore.rooms.filter((r) => r.hotelId === hotel.id && r.isActive);
  const reviews = dbStore.reviews.filter(
    (r) => r.hotelId === hotel.id && r.moderationStatus === 'approved'
  );
  const similarHotels = dbStore.hotels
    .filter(
      (h) =>
        h.id !== hotel.id &&
        h.status === 'approved' &&
        !h.isSuspended &&
        (h.destinationId === hotel.destinationId || h.category === hotel.category)
    )
    .slice(0, 3);

  res.json({
    hotel,
    destination,
    rooms,
    reviews,
    similarHotels,
  });
});

publicRouter.get('/compare', (req, res) => {
  const idsParam = String(req.query.ids ?? '').trim();
  const ids = idsParam
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3);

  if (ids.length === 0) {
    res.json({ hotels: [], badges: {} });
    return;
  }

  const hotels = dbStore.hotels
    .filter(
      (h) =>
        (ids.includes(h.id) || ids.includes(h.slug)) &&
        h.status === 'approved' &&
        !h.isSuspended
    )
    .map((hotel) => ({
      ...hotel,
      rooms: dbStore.rooms.filter((r) => r.hotelId === hotel.id && r.isActive),
    }));

  if (hotels.length === 0) {
    res.json({ hotels: [], badges: {} });
    return;
  }

  const bestRated = [...hotels].sort((a, b) => b.guestRating - a.guestRating)[0];
  const lowestPrice = [...hotels].sort(
    (a, b) => a.startingPricePkr - b.startingPricePkr
  )[0];
  const bestValue = [...hotels].sort((a, b) => {
    const scoreA = a.guestRating / Math.max(1, a.startingPricePkr / 10000);
    const scoreB = b.guestRating / Math.max(1, b.startingPricePkr / 10000);
    return scoreB - scoreA;
  })[0];

  res.json({
    hotels,
    badges: {
      bestRatedId: bestRated?.id ?? null,
      lowestPriceId: lowestPrice?.id ?? null,
      bestValueId: bestValue?.id ?? null,
    },
  });
});

const contactSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  subject: z.string().trim().min(3).max(140),
  message: z.string().trim().min(10).max(2000),
});

publicRouter.post('/contact', rateLimit(10, 60_000), (req, res) => {
  const parsed = contactSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid name, email, subject, and message.' });
    return;
  }

  const msg = {
    id: `msg-${crypto.randomUUID()}`,
    name: parsed.data.name,
    email: parsed.data.email.toLowerCase(),
    subject: parsed.data.subject,
    message: parsed.data.message,
    status: 'unread' as const,
    createdAt: new Date().toISOString(),
  };
  dbStore.contactMessages.unshift(msg);
  void syncContactMessageToSupabase(msg);
  res.status(201).json({ ok: true, id: msg.id });
});

const hotelInquirySchema = z.object({
  guestName: z.string().trim().min(2).max(100),
  guestEmail: z.string().trim().email(),
  guestPhone: z.string().trim().min(7).max(30),
  preferredCheckIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  preferredCheckOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  guestsCount: z.coerce.number().int().min(1).max(30).default(2),
  roomsCount: z.coerce.number().int().min(1).max(10).default(1),
  message: z.string().trim().min(5).max(1500),
});

publicRouter.post(
  '/hotels/:slug/inquiry',
  optionalAuth,
  rateLimit(15, 60_000),
  (req: AuthenticatedRequest, res) => {
    const hotel = dbStore.hotels.find(
      (h) =>
        (h.slug === req.params.slug || h.id === req.params.slug) &&
        h.status === 'approved' &&
        !h.isSuspended
    );
    if (!hotel) {
      res.status(404).json({ error: 'Hotel not found.' });
      return;
    }

    const parsed = hotelInquirySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete your name, email, phone, and message.' });
      return;
    }

    const inquiry = {
      id: `inq-${crypto.randomUUID()}`,
      hotelId: hotel.id,
      hotelName: hotel.name,
      customerProfileId: req.auth?.userId,
      guestName: parsed.data.guestName,
      guestEmail: parsed.data.guestEmail.toLowerCase(),
      guestPhone: parsed.data.guestPhone,
      preferredCheckIn: parsed.data.preferredCheckIn || undefined,
      preferredCheckOut: parsed.data.preferredCheckOut || undefined,
      guestsCount: parsed.data.guestsCount,
      roomsCount: parsed.data.roomsCount,
      message: parsed.data.message,
      status: 'new' as const,
      createdAt: new Date().toISOString(),
    };
    dbStore.hotelInquiries.unshift(inquiry);
    void syncInquiryToSupabase(inquiry, hotel.slug);

    const owner = dbStore.owners.find((o) => o.id === hotel.ownerId);
    if (owner) {
      dbStore.addNotification({
        recipientProfileId: owner.profileId,
        eventType: 'hotel_inquiry',
        title: `New guest inquiry for ${hotel.name}`,
        body: `${inquiry.guestName} asked about a stay (${inquiry.roomsCount} room, ${inquiry.guestsCount} guests).`,
        linkPath: '/owner',
      });
    }

    res.status(201).json({
      ok: true,
      inquiry,
      hotelContact: {
        phone: hotel.phone,
        whatsappNumber: hotel.whatsappNumber,
        email: hotel.email,
      },
    });
  }
);

const newsletterSchema = z.object({
  email: z.string().trim().email(),
});

publicRouter.post('/newsletter', rateLimit(10, 60_000), (req, res) => {
  const parsed = newsletterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  dbStore.newsletterEmails.add(email);
  void syncNewsletterToSupabase(email, 'en');
  res.status(201).json({ ok: true });
});
