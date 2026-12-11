export type UserRole = 'customer' | 'hotel_owner' | 'admin' | 'super_admin';

export type HotelStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type OwnerVerificationStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type BookingStatus = 'pending' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded' | 'pay_at_hotel';
export type PaymentMethod = 'online' | 'pay_at_hotel';
export type PaymentProvider = 'safepay' | 'payfast' | 'pay_at_hotel';
export type PaymentEnvironment = 'sandbox' | 'production' | 'offline';
export type PaymentTransactionStatus =
  | 'initiated'
  | 'pending'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'refunded';
export type HotelCategory =
  | 'Luxury Resort'
  | 'Boutique Heritage'
  | 'Mountain Lodge'
  | 'City Hotel'
  | 'Eco Retreat';

export interface ProfileRecord {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  avatarUrl?: string;
  preferredLanguage: 'en' | 'ur';
  roles: UserRole[];
  isSuspended: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DestinationRecord {
  id: string;
  slug: string;
  name: string;
  nameUr: string;
  region: string;
  description: string;
  descriptionUr: string;
  bestSeason: string;
  travelInfo: string;
  latitude: number;
  longitude: number;
  elevationMeters?: number;
  coverImageUrl?: string;
  isFeatured: boolean;
  isArchived: boolean;
}

export interface AttractionRecord {
  id: string;
  destinationId: string;
  name: string;
  nameUr?: string;
  category: string;
  description: string;
  latitude?: number;
  longitude?: number;
  distanceKm?: number;
}

export interface RoomTypeRecord {
  id: string;
  hotelId: string;
  name: string;
  nameUr?: string;
  description: string;
  maxGuests: number;
  bedConfiguration: string;
  sizeSqm?: number;
  basePricePkr: number;
  totalRooms: number;
  breakfastIncluded: boolean;
  isActive: boolean;
  imageUrl?: string;
}

export interface RoomAvailabilityRecord {
  roomTypeId: string;
  stayDate: string; // YYYY-MM-DD
  totalAllotment: number;
  bookedCount: number;
  overridePricePkr?: number;
  isBlocked: boolean;
}

export interface HotelOwnerRecord {
  id: string;
  profileId: string;
  businessName: string;
  businessRegistrationNo?: string;
  ntnNumber?: string;
  city: string;
  verificationStatus: OwnerVerificationStatus;
  rejectionReason?: string;
  verificationDocumentPath?: string;
  payoutBankName?: string;
  payoutIban?: string;
  createdAt: string;
}

export interface HotelRecord {
  id: string;
  ownerId: string;
  destinationId: string;
  slug: string;
  name: string;
  nameUr?: string;
  category: HotelCategory;
  starRating: number;
  description: string;
  descriptionUr?: string;
  address: string;
  city: string;
  latitude: number;
  longitude: number;
  phone: string;
  whatsappNumber?: string;
  email?: string;
  checkInTime: string;
  checkOutTime: string;
  cancellationPolicy: string;
  breakfastIncluded: boolean;
  halalFoodAvailable: boolean;
  restaurantInfo?: string;
  amenities: string[];
  images: string[];
  foodRating: number;
  guestRating: number;
  reviewCount: number;
  startingPricePkr: number;
  status: HotelStatus;
  rejectionReason?: string;
  isFeatured: boolean;
  isSuspended: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BookingRecord {
  id: string;
  bookingReference: string;
  customerProfileId: string;
  hotelId: string;
  roomTypeId: string;
  roomTypeName: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  guestsCount: number;
  roomsCount: number;
  nightlyPriceSnapshotPkr: number;
  subtotalPkr: number;
  taxPkr: number;
  totalPkr: number;
  currency: 'PKR';
  bookingStatus: BookingStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  paymentProvider?: PaymentProvider;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  specialRequests?: string;
  cancellationReason?: string;
  cancelledAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  bookingId: string;
  bookingReference: string;
  customerProfileId?: string;
  hotelId?: string;
  provider: PaymentProvider;
  providerReference?: string;
  checkoutUrl?: string;
  environment?: PaymentEnvironment;
  amountPkr: number;
  subtotalPkr?: number;
  taxPkr?: number;
  commissionRatePct?: number;
  commissionAmountPkr?: number;
  hotelEarningsPkr?: number;
  refundedAmountPkr?: number;
  refundedAt?: string;
  failureReason?: string;
  gatewayResponse?: Record<string, unknown>;
  currency: 'PKR';
  status: PaymentStatus;
  paidAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PaymentTransactionRecord {
  id: string;
  paymentId: string;
  bookingId: string;
  bookingReference: string;
  provider: PaymentProvider;
  providerReference: string;
  idempotencyKey: string;
  amountPkr: number;
  status: PaymentTransactionStatus;
  environment: PaymentEnvironment;
  eventType?: string;
  webhookEventId?: string;
  signatureVerified: boolean;
  gatewayResponse: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface RefundRecord {
  id: string;
  paymentId: string;
  bookingId: string;
  amountPkr: number;
  reason: string;
  status: 'requested' | 'approved' | 'processed' | 'rejected';
  providerRefundReference?: string;
  processedBy?: string;
  processedAt?: string;
  gatewayResponse?: Record<string, unknown>;
  createdAt: string;
}

export interface PaymentAuditLogRecord {
  id: string;
  bookingId?: string;
  paymentId?: string;
  actorType: 'customer' | 'admin' | 'webhook' | 'system';
  actorId?: string;
  action: string;
  provider?: PaymentProvider;
  environment?: PaymentEnvironment;
  previousStatus?: string;
  newStatus?: string;
  amountPkr?: number;
  idempotencyKey?: string;
  ipAddress?: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface CommissionRecord {
  id: string;
  bookingId: string;
  hotelId: string;
  eligibleAmountPkr: number;
  commissionRatePct: number;
  commissionAmountPkr: number;
  ownerNetPkr: number;
  status: 'pending' | 'payable' | 'settled' | 'voided';
  createdAt: string;
}

export interface SettlementRecord {
  id: string;
  hotelId: string;
  ownerId: string;
  periodStart: string;
  periodEnd: string;
  grossAmountPkr: number;
  commissionDeductedPkr: number;
  netPayoutPkr: number;
  status: 'pending' | 'processing' | 'paid' | 'disputed';
  transferReference?: string;
  paidAt?: string;
  createdAt: string;
}

export interface ReviewRecord {
  id: string;
  hotelId: string;
  customerProfileId: string;
  customerName: string;
  bookingId?: string;
  overallRating: number;
  foodRating: number;
  cleanlinessRating: number;
  serviceRating: number;
  title: string;
  comment: string;
  moderationStatus: 'pending' | 'approved' | 'hidden' | 'removed';
  createdAt: string;
}

export interface ContactMessageRecord {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'unread' | 'in_progress' | 'resolved';
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  recipientProfileId: string;
  eventType: string;
  title: string;
  body: string;
  linkPath?: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  adminId: string;
  action: string;
  targetTable: string;
  targetId: string;
  previousValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  reason?: string;
  createdAt: string;
}

export interface PlatformSettingsRecord {
  commissionPercentage: number;
  taxPercentage: number;
  defaultCancellationHours: number;
  minNights: number;
  maxNights: number;
  maxRoomsPerBooking: number;
  supportedLanguages: ('en' | 'ur')[];
  defaultCurrency: 'PKR';
  supportEmail: string;
  supportPhone: string;
}

export interface HotelInquiryRecord {
  id: string;
  hotelId: string;
  hotelName: string;
  customerProfileId?: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  preferredCheckIn?: string;
  preferredCheckOut?: string;
  guestsCount: number;
  roomsCount: number;
  message: string;
  status: 'new' | 'replied' | 'archived';
  ownerReply?: string;
  repliedAt?: string;
  createdAt: string;
}
