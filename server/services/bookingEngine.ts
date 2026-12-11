import type {
  BookingStatus,
  PaymentStatus,
  PlatformSettingsRecord,
  RoomAvailabilityRecord,
  RoomTypeRecord,
} from '../types/domain.js';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function enumerateStayDates(checkInDate: string, checkOutDate: string): string[] {
  if (!ISO_DATE_RE.test(checkInDate) || !ISO_DATE_RE.test(checkOutDate)) {
    throw new Error('Dates must follow YYYY-MM-DD format.');
  }

  const start = new Date(`${checkInDate}T00:00:00Z`);
  const end = new Date(`${checkOutDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new Error('Invalid calendar date provided.');
  }
  if (end <= start) {
    throw new Error('Check-out date must be after check-in date.');
  }

  const dates: string[] = [];
  const cursor = new Date(start);
  while (cursor < end) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

export function calculateNights(checkInDate: string, checkOutDate: string): number {
  return enumerateStayDates(checkInDate, checkOutDate).length;
}

export interface AvailabilityQuote {
  available: boolean;
  nights: number;
  minAvailableRooms: number;
  subtotalPkr: number;
  taxPkr: number;
  totalPkr: number;
  averageNightlyPkr: number;
  unavailableDates: string[];
}

export function quoteRoomAvailability(params: {
  roomType: RoomTypeRecord;
  availabilityRecords: RoomAvailabilityRecord[];
  checkInDate: string;
  checkOutDate: string;
  roomsCount: number;
  guestsCount: number;
  settings: PlatformSettingsRecord;
}): AvailabilityQuote {
  const {
    roomType,
    availabilityRecords,
    checkInDate,
    checkOutDate,
    roomsCount,
    guestsCount,
    settings,
  } = params;

  const stayDates = enumerateStayDates(checkInDate, checkOutDate);
  const nights = stayDates.length;

  if (nights < settings.minNights || nights > settings.maxNights) {
    throw new Error(
      `Stay duration must be between ${settings.minNights} and ${settings.maxNights} nights.`
    );
  }

  if (roomsCount < 1 || roomsCount > settings.maxRoomsPerBooking) {
    throw new Error(
      `Room count must be between 1 and ${settings.maxRoomsPerBooking}.`
    );
  }

  if (!roomType.isActive) {
    throw new Error('Selected room type is not active.');
  }

  if (guestsCount < 1 || guestsCount > roomType.maxGuests * roomsCount) {
    throw new Error(
      `Selected room configuration accommodates up to ${roomType.maxGuests * roomsCount} guests.`
    );
  }

  const availByDate = new Map(
    availabilityRecords
      .filter((r) => r.roomTypeId === roomType.id)
      .map((r) => [r.stayDate, r])
  );

  let minAvailableRooms = roomType.totalRooms;
  let subtotalPkr = 0;
  const unavailableDates: string[] = [];

  for (const date of stayDates) {
    const rec = availByDate.get(date);
    const totalAllotment = rec ? rec.totalAllotment : roomType.totalRooms;
    const bookedCount = rec ? rec.bookedCount : 0;
    const isBlocked = rec ? rec.isBlocked : false;
    const remaining = isBlocked ? 0 : Math.max(0, totalAllotment - bookedCount);

    if (remaining < minAvailableRooms) {
      minAvailableRooms = remaining;
    }

    if (remaining < roomsCount) {
      unavailableDates.push(date);
    }

    const nightlyRate = rec?.overridePricePkr ?? roomType.basePricePkr;
    subtotalPkr += nightlyRate * roomsCount;
  }

  const taxPkr = Math.round(subtotalPkr * (settings.taxPercentage / 100));
  const totalPkr = subtotalPkr + taxPkr;

  return {
    available: unavailableDates.length === 0,
    nights,
    minAvailableRooms,
    subtotalPkr,
    taxPkr,
    totalPkr,
    averageNightlyPkr: Math.round(subtotalPkr / (nights * roomsCount)),
    unavailableDates,
  };
}

export interface CommissionCalculation {
  eligibleAmountPkr: number;
  commissionRatePct: number;
  commissionAmountPkr: number;
  ownerNetPkr: number;
  status: 'pending' | 'payable' | 'voided';
}

/**
 * Server-side commission rule:
 * - Zero commission on cancelled or failed/refunded bookings.
 * - Commission applies strictly to room subtotal (before tax) once confirmed/paid or checked out.
 */
export function calculateBookingCommission(params: {
  subtotalPkr: number;
  commissionRatePct: number;
  bookingStatus: BookingStatus;
  paymentStatus: PaymentStatus;
}): CommissionCalculation {
  const { subtotalPkr, commissionRatePct, bookingStatus, paymentStatus } = params;

  if (
    bookingStatus === 'cancelled' ||
    paymentStatus === 'failed' ||
    paymentStatus === 'refunded'
  ) {
    return {
      eligibleAmountPkr: 0,
      commissionRatePct,
      commissionAmountPkr: 0,
      ownerNetPkr: 0,
      status: 'voided',
    };
  }

  const commissionAmountPkr = Math.round(subtotalPkr * (commissionRatePct / 100));
  const ownerNetPkr = Math.max(0, subtotalPkr - commissionAmountPkr);

  const isPayable =
    paymentStatus === 'paid' ||
    bookingStatus === 'checked_out' ||
    bookingStatus === 'checked_in';

  return {
    eligibleAmountPkr: subtotalPkr,
    commissionRatePct,
    commissionAmountPkr,
    ownerNetPkr,
    status: isPayable ? 'payable' : 'pending',
  };
}
