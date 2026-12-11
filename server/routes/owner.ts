import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  grantOwnerRoleToUser,
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from '../lib/auth.js';
import { dbStore } from '../lib/store.js';

export const ownerRouter = Router();

const onboardingSchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80),
  businessRegistrationNo: z.string().trim().max(80).optional(),
  propertyName: z.string().trim().min(3).max(120),
  destinationId: z.string().min(1),
  category: z.enum([
    'Luxury Resort',
    'Boutique Heritage',
    'Mountain Lodge',
    'City Hotel',
    'Eco Retreat',
  ]),
  starRating: z.coerce.number().int().min(1).max(5),
  address: z.string().trim().min(5).max(200),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  phone: z.string().trim().min(7).max(30),
  whatsappNumber: z.string().trim().max(30).optional(),
  description: z.string().trim().min(20).max(2000),
  amenities: z.array(z.string()).default([]),
  breakfastIncluded: z.boolean().default(true),
  halalFoodAvailable: z.boolean().default(true),
  verificationDocumentRef: z.string().trim().min(3).max(240),
  initialRoomName: z.string().trim().min(3).max(100),
  initialRoomPricePkr: z.coerce.number().int().min(1000).max(1000000),
  initialRoomCount: z.coerce.number().int().min(1).max(200),
  initialRoomMaxGuests: z.coerce.number().int().min(1).max(10),
});

ownerRouter.post('/register-property', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = onboardingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required property and verification fields.' });
    return;
  }

  const data = parsed.data;
  const userId = req.auth!.userId;
  let owner = dbStore.owners.find((o) => o.profileId === userId);
  if (!owner) {
    owner = {
      id: `own-${crypto.randomUUID()}`,
      profileId: userId,
      businessName: data.businessName,
      businessRegistrationNo: data.businessRegistrationNo,
      city: data.city,
      verificationStatus: 'pending',
      verificationDocumentPath: data.verificationDocumentRef,
      createdAt: new Date().toISOString(),
    };
    dbStore.owners.unshift(owner);
  }

  let updatedUser;
  try {
    updatedUser = await grantOwnerRoleToUser(req.auth!, {
      businessName: data.businessName,
      city: data.city,
      businessRegistrationNo: data.businessRegistrationNo,
      verificationDocumentPath: data.verificationDocumentRef,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to persist hotel owner role.';
    res.status(500).json({ error: message });
    return;
  }

  const now = new Date().toISOString();
  const slugBase = data.propertyName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

  const hotel = {
    id: `htl-${crypto.randomUUID()}`,
    ownerId: owner.id,
    destinationId: data.destinationId,
    slug: `${slugBase}-${crypto.randomBytes(2).toString('hex')}`,
    name: data.propertyName,
    category: data.category,
    starRating: data.starRating,
    description: data.description,
    address: data.address,
    city: data.city,
    latitude: data.latitude,
    longitude: data.longitude,
    phone: data.phone,
    whatsappNumber: data.whatsappNumber,
    checkInTime: '14:00',
    checkOutTime: '12:00',
    cancellationPolicy: 'Free cancellation up to 48 hours before check-in.',
    breakfastIncluded: data.breakfastIncluded,
    halalFoodAvailable: data.halalFoodAvailable,
    amenities: data.amenities,
    images: [],
    foodRating: 0,
    guestRating: 0,
    reviewCount: 0,
    startingPricePkr: data.initialRoomPricePkr,
    status: 'pending' as const,
    isFeatured: false,
    isSuspended: false,
    createdAt: now,
    updatedAt: now,
  };
  dbStore.hotels.unshift(hotel);

  const room = {
    id: `rm-${crypto.randomUUID()}`,
    hotelId: hotel.id,
    name: data.initialRoomName,
    description: `${data.initialRoomName} accommodation at ${data.propertyName}.`,
    maxGuests: data.initialRoomMaxGuests,
    bedConfiguration: '1 King Bed',
    basePricePkr: data.initialRoomPricePkr,
    totalRooms: data.initialRoomCount,
    breakfastIncluded: data.breakfastIncluded,
    isActive: true,
  };
  dbStore.rooms.unshift(room);

  res.status(201).json({ owner, hotel, room, user: updatedUser });
});

ownerRouter.use(requireRole('hotel_owner', 'admin', 'super_admin'));

ownerRouter.get('/dashboard', (req: AuthenticatedRequest, res) => {
  const owner = dbStore.owners.find((o) => o.profileId === req.auth!.userId);
  if (!owner) {
    res.json({
      owner: null,
      properties: [],
      rooms: [],
      availability: [],
      bookings: [],
      commissions: [],
      settlements: [],
      notifications: [],
      inquiries: [],
    });
    return;
  }

  const properties = dbStore.hotels.filter((h) => h.ownerId === owner.id);
  const hotelIds = new Set(properties.map((h) => h.id));
  const rooms = dbStore.rooms.filter((r) => hotelIds.has(r.hotelId));
  const roomIds = new Set(rooms.map((r) => r.id));
  const availability = dbStore.availability.filter((a) => roomIds.has(a.roomTypeId));
  const bookings = dbStore.bookings.filter((b) => hotelIds.has(b.hotelId));
  const commissions = dbStore.commissions.filter((c) => hotelIds.has(c.hotelId));
  const settlements = dbStore.settlements.filter((s) => s.ownerId === owner.id);
  const notifications = dbStore.notifications.filter(
    (n) => n.recipientProfileId === req.auth!.userId
  );
  const inquiries = dbStore.hotelInquiries.filter((inq) => hotelIds.has(inq.hotelId));

  res.json({
    owner,
    properties,
    rooms,
    availability,
    bookings,
    commissions,
    settlements,
    notifications,
    inquiries,
  });
});

const roomCreateSchema = z.object({
  hotelId: z.string().min(1),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().min(5).max(800),
  maxGuests: z.coerce.number().int().min(1).max(12),
  bedConfiguration: z.string().trim().min(2).max(80).default('1 King Bed'),
  sizeSqm: z.coerce.number().int().min(10).max(500).optional(),
  basePricePkr: z.coerce.number().int().min(1000).max(1000000),
  totalRooms: z.coerce.number().int().min(1).max(200),
  breakfastIncluded: z.boolean().default(true),
});

ownerRouter.post('/rooms', (req: AuthenticatedRequest, res) => {
  const owner = dbStore.owners.find((o) => o.profileId === req.auth!.userId);
  if (!owner) {
    res.status(403).json({ error: 'Owner profile required.' });
    return;
  }
  const parsed = roomCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide valid room name, capacity, and PKR price.' });
    return;
  }

  const hotel = dbStore.hotels.find(
    (h) => h.id === parsed.data.hotelId && h.ownerId === owner.id
  );
  if (!hotel) {
    res.status(403).json({ error: 'Property not found for your owner account.' });
    return;
  }

  const room = {
    id: `rm-${crypto.randomUUID()}`,
    hotelId: hotel.id,
    name: parsed.data.name,
    description: parsed.data.description,
    maxGuests: parsed.data.maxGuests,
    bedConfiguration: parsed.data.bedConfiguration,
    sizeSqm: parsed.data.sizeSqm,
    basePricePkr: parsed.data.basePricePkr,
    totalRooms: parsed.data.totalRooms,
    breakfastIncluded: parsed.data.breakfastIncluded,
    isActive: true,
  };
  dbStore.rooms.push(room);
  dbStore.recalculateHotelStartingPrice(hotel.id);

  res.status(201).json({ room });
});

const roomUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().min(5).max(800).optional(),
  maxGuests: z.coerce.number().int().min(1).max(12).optional(),
  basePricePkr: z.coerce.number().int().min(1000).max(1000000).optional(),
  totalRooms: z.coerce.number().int().min(1).max(200).optional(),
  breakfastIncluded: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

ownerRouter.patch('/rooms/:roomId', (req: AuthenticatedRequest, res) => {
  const owner = dbStore.owners.find((o) => o.profileId === req.auth!.userId);
  if (!owner) {
    res.status(403).json({ error: 'Owner profile required.' });
    return;
  }

  const room = dbStore.rooms.find((r) => r.id === req.params.roomId);
  if (!room) {
    res.status(404).json({ error: 'Room type not found.' });
    return;
  }

  const hotel = dbStore.hotels.find(
    (h) => h.id === room.hotelId && h.ownerId === owner.id
  );
  if (!hotel) {
    res.status(403).json({ error: 'You do not own the property for this room type.' });
    return;
  }

  const parsed = roomUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid room update values.' });
    return;
  }

  Object.assign(room, parsed.data);
  dbStore.recalculateHotelStartingPrice(hotel.id);

  res.json({ room });
});

const availabilityUpdateSchema = z.object({
  stayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isBlocked: z.boolean().default(false),
  overridePricePkr: z.coerce.number().int().min(1000).max(1000000).optional(),
  totalAllotment: z.coerce.number().int().min(0).max(200).optional(),
});

ownerRouter.post('/rooms/:roomId/availability', (req: AuthenticatedRequest, res) => {
  const owner = dbStore.owners.find((o) => o.profileId === req.auth!.userId);
  if (!owner) {
    res.status(403).json({ error: 'Owner profile required.' });
    return;
  }

  const room = dbStore.rooms.find((r) => r.id === req.params.roomId);
  if (!room) {
    res.status(404).json({ error: 'Room type not found.' });
    return;
  }

  const hotel = dbStore.hotels.find(
    (h) => h.id === room.hotelId && h.ownerId === owner.id
  );
  if (!hotel) {
    res.status(403).json({ error: 'Not authorized for this room type.' });
    return;
  }

  const parsed = availabilityUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid YYYY-MM-DD date and inventory settings required.' });
    return;
  }

  let avail = dbStore.availability.find(
    (a) => a.roomTypeId === room.id && a.stayDate === parsed.data.stayDate
  );
  if (!avail) {
    avail = {
      roomTypeId: room.id,
      stayDate: parsed.data.stayDate,
      totalAllotment: parsed.data.totalAllotment ?? room.totalRooms,
      bookedCount: 0,
      overridePricePkr: parsed.data.overridePricePkr,
      isBlocked: parsed.data.isBlocked,
    };
    dbStore.availability.push(avail);
  } else {
    avail.isBlocked = parsed.data.isBlocked;
    if (parsed.data.overridePricePkr !== undefined) {
      avail.overridePricePkr = parsed.data.overridePricePkr;
    }
    if (parsed.data.totalAllotment !== undefined) {
      avail.totalAllotment = Math.max(avail.bookedCount, parsed.data.totalAllotment);
    }
  }

  res.json({ availability: avail });
});

const inquiryReplySchema = z.object({
  ownerReply: z.string().trim().min(3).max(1500),
});

ownerRouter.patch('/inquiries/:inquiryId', (req: AuthenticatedRequest, res) => {
  const owner = dbStore.owners.find((o) => o.profileId === req.auth!.userId);
  if (!owner) {
    res.status(403).json({ error: 'Owner profile required.' });
    return;
  }

  const inquiry = dbStore.hotelInquiries.find((i) => i.id === req.params.inquiryId);
  if (!inquiry) {
    res.status(404).json({ error: 'Inquiry not found.' });
    return;
  }

  const hotel = dbStore.hotels.find(
    (h) => h.id === inquiry.hotelId && h.ownerId === owner.id
  );
  if (!hotel) {
    res.status(403).json({ error: 'Not authorized for this property inquiry.' });
    return;
  }

  const parsed = inquiryReplySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please write a valid reply message.' });
    return;
  }

  inquiry.ownerReply = parsed.data.ownerReply;
  inquiry.status = 'replied';
  inquiry.repliedAt = new Date().toISOString();
  res.json({ inquiry });
});

const bookingStatusSchema = z.object({
  status: z.enum(['confirmed', 'checked_in', 'checked_out', 'cancelled']),
});

ownerRouter.patch('/bookings/:bookingId/status', (req: AuthenticatedRequest, res) => {
  const owner = dbStore.owners.find((o) => o.profileId === req.auth!.userId);
  if (!owner) {
    res.status(403).json({ error: 'Owner profile required.' });
    return;
  }

  const booking = dbStore.bookings.find((b) => b.id === req.params.bookingId);
  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }

  const hotel = dbStore.hotels.find(
    (h) => h.id === booking.hotelId && h.ownerId === owner.id
  );
  if (!hotel) {
    res.status(403).json({ error: 'You do not own the property for this reservation.' });
    return;
  }

  const parsed = bookingStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid booking status.' });
    return;
  }

  booking.bookingStatus = parsed.data.status;
  booking.updatedAt = new Date().toISOString();
  if (parsed.data.status === 'cancelled') {
    dbStore.releaseBookingInventory(booking);
  }
  res.json({ booking });
});
