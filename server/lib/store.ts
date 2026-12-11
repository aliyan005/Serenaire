import crypto from 'node:crypto';
import {
  DEFAULT_PLATFORM_SETTINGS,
  INITIAL_ATTRACTIONS,
  INITIAL_DESTINATIONS,
  INITIAL_HOTELS,
  INITIAL_OWNERS,
  INITIAL_ROOMS,
} from '../data/seedCatalog.js';
import { hasSupabaseServiceRole } from './supabase.js';
import { getSupabaseSyncStatus, syncAuditLogToSupabase } from './supabaseSync.js';
import {
  calculateBookingCommission,
  enumerateStayDates,
  quoteRoomAvailability,
} from '../services/bookingEngine.js';
import type {
  AttractionRecord,
  AuditLogRecord,
  BookingRecord,
  CommissionRecord,
  ContactMessageRecord,
  DestinationRecord,
  HotelOwnerRecord,
  HotelInquiryRecord,
  HotelRecord,
  NotificationRecord,
  PaymentAuditLogRecord,
  PaymentMethod,
  PaymentProvider,
  PaymentRecord,
  PaymentTransactionRecord,
  PlatformSettingsRecord,
  RefundRecord,
  ReviewRecord,
  RoomAvailabilityRecord,
  RoomTypeRecord,
  SettlementRecord,
} from '../types/domain.js';

class SerenaireDataStore {
  destinations: DestinationRecord[] = structuredClone(INITIAL_DESTINATIONS);
  attractions: AttractionRecord[] = structuredClone(INITIAL_ATTRACTIONS);
  owners: HotelOwnerRecord[] = structuredClone(INITIAL_OWNERS);
  hotels: HotelRecord[] = structuredClone(INITIAL_HOTELS);
  rooms: RoomTypeRecord[] = structuredClone(INITIAL_ROOMS);
  availability: RoomAvailabilityRecord[] = [];
  bookings: BookingRecord[] = [];
  payments: PaymentRecord[] = [];
  paymentTransactions: PaymentTransactionRecord[] = [];
  refunds: RefundRecord[] = [];
  commissions: CommissionRecord[] = [];
  settlements: SettlementRecord[] = [];
  reviews: ReviewRecord[] = [];
  savedHotelsByCustomer = new Map<string, Set<string>>();
  comparisonHistoryByCustomer = new Map<string, string[][]>();
  contactMessages: ContactMessageRecord[] = [];
  hotelInquiries: HotelInquiryRecord[] = [];
  newsletterEmails = new Set<string>();
  notifications: NotificationRecord[] = [];
  private auditLogs: AuditLogRecord[] = [];
  private paymentAuditLogs: PaymentAuditLogRecord[] = [];
  settings: PlatformSettingsRecord = structuredClone(DEFAULT_PLATFORM_SETTINGS);

  getConnectionInfo() {
    const sync = getSupabaseSyncStatus();
    return {
      mode: sync.schemaReady
        ? 'supabase_connected'
        : hasSupabaseServiceRole()
        ? 'supabase_ready'
        : 'local_repository',
      supabaseConfigured: hasSupabaseServiceRole(),
      supabaseSchemaReady: sync.schemaReady,
    };
  }

  getAuditLogs(): readonly AuditLogRecord[] {
    return this.auditLogs.map((entry) => Object.freeze({ ...entry }));
  }

  getPaymentAuditLogs(): readonly PaymentAuditLogRecord[] {
    return this.paymentAuditLogs.map((entry) => Object.freeze({ ...entry }));
  }

  appendPaymentAuditLog(
    entry: Omit<PaymentAuditLogRecord, 'id' | 'createdAt'>
  ): PaymentAuditLogRecord {
    const record: PaymentAuditLogRecord = {
      ...entry,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    this.paymentAuditLogs.unshift(record);
    return record;
  }

  appendAuditLog(entry: Omit<AuditLogRecord, 'id' | 'createdAt'>): AuditLogRecord {
    const record: AuditLogRecord = {
      ...entry,
      id: `aud-${crypto.randomUUID()}`,
      createdAt: new Date().toISOString(),
    };
    this.auditLogs.unshift(record);
    void syncAuditLogToSupabase(record);
    return record;
  }

  addNotification(entry: Omit<NotificationRecord, 'id' | 'createdAt' | 'isRead'>): NotificationRecord {
    const rec: NotificationRecord = {
      ...entry,
      id: `ntf-${crypto.randomUUID()}`,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    this.notifications.unshift(rec);
    return rec;
  }

  getHotelStartingPrice(hotelId: string): number {
    const activeRooms = this.rooms.filter((r) => r.hotelId === hotelId && r.isActive);
    if (activeRooms.length === 0) return 0;
    return Math.min(...activeRooms.map((r) => r.basePricePkr));
  }

  recalculateHotelStartingPrice(hotelId: string): void {
    const hotel = this.hotels.find((h) => h.id === hotelId);
    if (!hotel) return;
    const minPrice = this.getHotelStartingPrice(hotelId);
    if (minPrice > 0) {
      hotel.startingPricePkr = minPrice;
      hotel.updatedAt = new Date().toISOString();
    }
  }

  recalculateHotelRatings(hotelId: string): void {
    const hotel = this.hotels.find((h) => h.id === hotelId);
    if (!hotel) return;
    const approved = this.reviews.filter(
      (r) => r.hotelId === hotelId && r.moderationStatus === 'approved'
    );
    hotel.reviewCount = approved.length;
    if (approved.length > 0) {
      hotel.guestRating = Number(
        (approved.reduce((sum, r) => sum + r.overallRating, 0) / approved.length).toFixed(2)
      );
      hotel.foodRating = Number(
        (approved.reduce((sum, r) => sum + r.foodRating, 0) / approved.length).toFixed(2)
      );
    }
  }

  createAtomicBooking(params: {
    customerProfileId: string;
    hotelId: string;
    roomTypeId: string;
    checkInDate: string;
    checkOutDate: string;
    guestsCount: number;
    roomsCount: number;
    paymentMethod: PaymentMethod;
    paymentProvider: PaymentProvider;
    guestName: string;
    guestEmail: string;
    guestPhone: string;
    specialRequests?: string;
  }): { booking: BookingRecord; payment: PaymentRecord; commission: CommissionRecord } {
    const hotel = this.hotels.find((h) => h.id === params.hotelId);
    if (!hotel || hotel.status !== 'approved' || hotel.isSuspended) {
      throw new Error('Selected hotel is currently unavailable for reservations.');
    }

    const room = this.rooms.find(
      (r) => r.id === params.roomTypeId && r.hotelId === hotel.id
    );
    if (!room || !room.isActive) {
      throw new Error('Selected room type is unavailable.');
    }

    const quote = quoteRoomAvailability({
      roomType: room,
      availabilityRecords: this.availability,
      checkInDate: params.checkInDate,
      checkOutDate: params.checkOutDate,
      roomsCount: params.roomsCount,
      guestsCount: params.guestsCount,
      settings: this.settings,
    });

    if (!quote.available) {
      throw new Error(
        `Insufficient room inventory on: ${quote.unavailableDates.join(', ')}`
      );
    }

    // Reserve inventory atomically for every night
    const stayDates = enumerateStayDates(params.checkInDate, params.checkOutDate);
    for (const date of stayDates) {
      let avail = this.availability.find(
        (a) => a.roomTypeId === room.id && a.stayDate === date
      );
      if (!avail) {
        avail = {
          roomTypeId: room.id,
          stayDate: date,
          totalAllotment: room.totalRooms,
          bookedCount: 0,
          isBlocked: false,
        };
        this.availability.push(avail);
      }
      avail.bookedCount += params.roomsCount;
    }

    const now = new Date().toISOString();
    const ref = `SRN-${now.slice(2, 10).replace(/-/g, '')}-${crypto
      .randomBytes(3)
      .toString('hex')
      .toUpperCase()}`;

    const isPayAtHotel = params.paymentMethod === 'pay_at_hotel';
    const bookingStatus = isPayAtHotel ? 'confirmed' : 'pending';
    const paymentStatus = isPayAtHotel ? 'pay_at_hotel' : 'pending';
    const resolvedProvider: PaymentProvider = isPayAtHotel
      ? 'pay_at_hotel'
      : params.paymentProvider;

    const booking: BookingRecord = {
      id: crypto.randomUUID(),
      bookingReference: ref,
      customerProfileId: params.customerProfileId,
      hotelId: hotel.id,
      roomTypeId: room.id,
      roomTypeName: room.name,
      checkInDate: params.checkInDate,
      checkOutDate: params.checkOutDate,
      nights: quote.nights,
      guestsCount: params.guestsCount,
      roomsCount: params.roomsCount,
      nightlyPriceSnapshotPkr: quote.averageNightlyPkr,
      subtotalPkr: quote.subtotalPkr,
      taxPkr: quote.taxPkr,
      totalPkr: quote.totalPkr,
      currency: 'PKR',
      bookingStatus,
      paymentStatus,
      paymentMethod: params.paymentMethod,
      paymentProvider: resolvedProvider,
      guestName: params.guestName.trim(),
      guestEmail: params.guestEmail.trim().toLowerCase(),
      guestPhone: params.guestPhone.trim(),
      specialRequests: params.specialRequests?.trim(),
      createdAt: now,
      updatedAt: now,
    };
    this.bookings.unshift(booking);

    const commCalc = calculateBookingCommission({
      subtotalPkr: booking.subtotalPkr,
      commissionRatePct: this.settings.commissionPercentage,
      bookingStatus: booking.bookingStatus,
      paymentStatus: booking.paymentStatus,
    });

    const payment: PaymentRecord = {
      id: crypto.randomUUID(),
      bookingId: booking.id,
      bookingReference: booking.bookingReference,
      customerProfileId: params.customerProfileId,
      hotelId: hotel.id,
      provider: resolvedProvider,
      environment: isPayAtHotel
        ? 'offline'
        : process.env.SAFEPAY_ENV?.trim().toLowerCase() === 'production'
        ? 'production'
        : 'sandbox',
      amountPkr: booking.totalPkr,
      subtotalPkr: booking.subtotalPkr,
      taxPkr: booking.taxPkr,
      commissionRatePct: commCalc.commissionRatePct,
      commissionAmountPkr: commCalc.commissionAmountPkr,
      hotelEarningsPkr: commCalc.ownerNetPkr,
      refundedAmountPkr: 0,
      currency: 'PKR',
      status: paymentStatus,
      createdAt: now,
      updatedAt: now,
    };
    this.payments.unshift(payment);

    const commission: CommissionRecord = {
      id: crypto.randomUUID(),
      bookingId: booking.id,
      hotelId: hotel.id,
      eligibleAmountPkr: commCalc.eligibleAmountPkr,
      commissionRatePct: commCalc.commissionRatePct,
      commissionAmountPkr: commCalc.commissionAmountPkr,
      ownerNetPkr: commCalc.ownerNetPkr,
      status: commCalc.status,
      createdAt: now,
    };
    this.commissions.unshift(commission);

    return { booking, payment, commission };
  }

  releaseBookingInventory(booking: BookingRecord): void {
    const stayDates = enumerateStayDates(booking.checkInDate, booking.checkOutDate);
    for (const date of stayDates) {
      const avail = this.availability.find(
        (a) => a.roomTypeId === booking.roomTypeId && a.stayDate === date
      );
      if (avail) {
        avail.bookedCount = Math.max(0, avail.bookedCount - booking.roomsCount);
      }
    }
  }
}

export const dbStore = new SerenaireDataStore();
