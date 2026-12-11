export type UserRole = 'customer' | 'hotel_owner' | 'admin' | 'super_admin';

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  preferredLanguage: 'en' | 'ur';
  roles: UserRole[];
  isSuspended: boolean;
}

export interface DestinationDto {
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
  isFeatured: boolean;
  hotelCount: number;
  averagePricePkr: number | null;
  attractionsCount?: number;
}

export interface AttractionDto {
  id: string;
  destinationId: string;
  name: string;
  nameUr?: string;
  category: string;
  description: string;
  distanceKm?: number;
}

export interface HotelDto {
  id: string;
  ownerId: string;
  destinationId: string;
  destinationName?: string;
  destinationSlug?: string;
  slug: string;
  name: string;
  nameUr?: string;
  category: string;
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
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  rejectionReason?: string;
  isFeatured: boolean;
  isSuspended: boolean;
  roomTypesCount?: number;
}

export interface RoomTypeDto {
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
}

export interface AvailabilityQuoteDto {
  available: boolean;
  nights: number;
  minAvailableRooms: number;
  subtotalPkr: number;
  taxPkr: number;
  totalPkr: number;
  averageNightlyPkr: number;
  unavailableDates: string[];
}

export interface BookingDto {
  id: string;
  bookingReference: string;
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
  bookingStatus: 'pending' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled';
  paymentStatus: 'pending' | 'paid' | 'failed' | 'refunded' | 'pay_at_hotel';
  paymentMethod: 'online' | 'pay_at_hotel';
  paymentProvider?: 'safepay' | 'payfast' | 'pay_at_hotel';
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  createdAt: string;
}

export interface PaymentTransactionDto {
  id: string;
  paymentId: string;
  bookingId: string;
  bookingReference: string;
  provider: 'safepay' | 'payfast' | 'pay_at_hotel';
  providerReference: string;
  idempotencyKey: string;
  amountPkr: number;
  status: 'initiated' | 'pending' | 'succeeded' | 'failed' | 'cancelled' | 'refunded';
  environment: 'sandbox' | 'production' | 'offline';
  eventType?: string;
  webhookEventId?: string;
  signatureVerified: boolean;
  createdAt: string;
}

export interface PaymentDto {
  id: string;
  bookingId: string;
  bookingReference: string;
  hotelId?: string;
  hotelName?: string;
  roomTypeName?: string;
  checkInDate?: string;
  checkOutDate?: string;
  bookingStatus?: string;
  guestName?: string;
  guestEmail?: string;
  provider: 'safepay' | 'payfast' | 'pay_at_hotel';
  providerReference?: string;
  checkoutUrl?: string;
  environment?: 'sandbox' | 'production' | 'offline';
  amountPkr: number;
  subtotalPkr?: number;
  taxPkr?: number;
  commissionRatePct?: number;
  commissionAmountPkr?: number;
  hotelEarningsPkr?: number;
  refundedAmountPkr?: number;
  refundedAt?: string;
  failureReason?: string;
  currency: 'PKR';
  status: 'pending' | 'paid' | 'failed' | 'refunded' | 'pay_at_hotel';
  paidAt?: string;
  createdAt: string;
  transactions?: PaymentTransactionDto[];
}

export interface RefundDto {
  id: string;
  paymentId: string;
  bookingId: string;
  amountPkr: number;
  reason: string;
  status: 'requested' | 'approved' | 'processed' | 'rejected';
  providerRefundReference?: string;
  processedAt?: string;
  createdAt: string;
}

export interface PaymentAuditLogDto {
  id: string;
  bookingId?: string;
  paymentId?: string;
  actorType: 'customer' | 'admin' | 'webhook' | 'system';
  action: string;
  provider?: string;
  environment?: string;
  previousStatus?: string;
  newStatus?: string;
  amountPkr?: number;
  createdAt: string;
}

export interface ReviewDto {
  id: string;
  hotelId: string;
  customerName: string;
  overallRating: number;
  foodRating: number;
  cleanlinessRating: number;
  serviceRating: number;
  title: string;
  comment: string;
  moderationStatus: 'pending' | 'approved' | 'hidden' | 'removed';
  createdAt: string;
}

export interface HotelInquiryDto {
  id: string;
  hotelId: string;
  hotelName: string;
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
