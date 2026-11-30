import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  MapPin,
  MessageSquare,
  Phone,
  Scale,
  ShieldCheck,
  Star,
  Utensils,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AMENITY_LABELS, UI_COPY } from '../i18n/translations';
import { apiRequest, formatPkr, formatShortDate } from '../lib/api';
import { getHotelGallery } from '../lib/hotelMedia';
import { HotelCard } from '../components/HotelCard';
import type {
  AvailabilityQuoteDto,
  BookingDto,
  DestinationDto,
  HotelDto,
  ReviewDto,
  RoomTypeDto,
} from '../types/api';

function getTomorrow(daysAhead: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysAhead);
  return dt.toISOString().slice(0, 10);
}

export function HotelDetailPage({ slug }: { slug: string }) {
  const { navigate, locale, token, user, toggleCompare, compareList } = useApp();
  const copy = UI_COPY[locale];

  const [hotel, setHotel] = useState<HotelDto | null>(null);
  const [destination, setDestination] = useState<DestinationDto | null>(null);
  const [rooms, setRooms] = useState<RoomTypeDto[]>([]);
  const [reviews, setReviews] = useState<ReviewDto[]>([]);
  const [similar, setSimilar] = useState<HotelDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Room & Quote State
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [checkInDate, setCheckInDate] = useState(() => getTomorrow(2));
  const [checkOutDate, setCheckOutDate] = useState(() => getTomorrow(4));
  const [guestsCount, setGuestsCount] = useState(2);
  const [roomsCount, setRoomsCount] = useState(1);
  const [quote, setQuote] = useState<AvailabilityQuoteDto | null>(null);
  const [quoteErr, setQuoteErr] = useState('');

  // Direct Hotel Contact Inquiry Form State
  const [inqName, setInqName] = useState(user?.fullName ?? '');
  const [inqEmail, setInqEmail] = useState(user?.email ?? '');
  const [inqPhone, setInqPhone] = useState(user?.phone ?? '');
  const [inqMessage, setInqMessage] = useState('');
  const [inqSending, setInqSending] = useState(false);
  const [inqSuccess, setInqSuccess] = useState('');
  const [inqError, setInqError] = useState('');

  // Reservation Booking Form State
  const [paymentMethod, setPaymentMethod] = useState<'pay_at_hotel' | 'online'>('pay_at_hotel');
  const [paymentProvider, setPaymentProvider] = useState<'safepay' | 'payfast'>('safepay');
  const [safepayMode, setSafepayMode] = useState<'sandbox' | 'live' | 'unconfigured'>('sandbox');
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingResult, setBookingResult] = useState<{
    booking: BookingDto;
    message: string;
    checkoutUrl?: string;
  } | null>(null);
  const [bookingError, setBookingError] = useState('');

  // Review Form State
  const [revTitle, setRevTitle] = useState('');
  const [revComment, setRevComment] = useState('');
  const [revOverall, setRevOverall] = useState(5);
  const [revFood, setRevFood] = useState(5);
  const [revStatus, setRevStatus] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiRequest<{
      hotel: HotelDto;
      destination: DestinationDto | null;
      rooms: RoomTypeDto[];
      reviews: ReviewDto[];
      similarHotels: HotelDto[];
    }>(`/api/hotels/${encodeURIComponent(slug)}`)
      .then((res) => {
        if (!active) return;
        setHotel(res.hotel);
        setDestination(res.destination);
        setRooms(res.rooms);
        setReviews(res.reviews);
        setSimilar(res.similarHotels);
        if (res.rooms[0]) {
          setSelectedRoomId(res.rooms[0].id);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load hotel.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    apiRequest<{
      providers: { provider: string; mode: 'live' | 'sandbox' | 'offline' | 'unconfigured' }[];
    }>('/api/bookings/providers/status')
      .then((res) => {
        const sp = res.providers.find((p) => p.provider === 'safepay');
        if (sp && sp.mode !== 'offline') {
          setSafepayMode(sp.mode);
        }
      })
      .catch(() => {
        // Ignore provider status probe failure
      });
  }, []);

  useEffect(() => {
    if (user) {
      if (!inqName) setInqName(user.fullName);
      if (!inqEmail) setInqEmail(user.email);
      if (!inqPhone && user.phone) setInqPhone(user.phone);
    }
  }, [user]);

  useEffect(() => {
    if (!hotel || !selectedRoomId || !checkInDate || !checkOutDate) return;
    let active = true;
    setQuoteErr('');
    apiRequest<{ quote: AvailabilityQuoteDto }>('/api/bookings/quote', {
      method: 'POST',
      body: {
        hotelId: hotel.id,
        roomTypeId: selectedRoomId,
        checkInDate,
        checkOutDate,
        roomsCount,
        guestsCount,
      },
    })
      .then((res) => {
        if (active) setQuote(res.quote);
      })
      .catch((err) => {
        if (active) {
          setQuote(null);
          setQuoteErr(err instanceof Error ? err.message : 'Unavailable for selected dates.');
        }
      });
    return () => {
      active = false;
    };
  }, [hotel, selectedRoomId, checkInDate, checkOutDate, roomsCount, guestsCount]);

  const handleInquiry = async (e: FormEvent) => {
    e.preventDefault();
    if (!hotel) return;
    setInqSending(true);
    setInqError('');
    setInqSuccess('');
    try {
      await apiRequest(`/api/hotels/${encodeURIComponent(hotel.slug)}/inquiry`, {
        method: 'POST',
        token,
        body: {
          guestName: inqName,
          guestEmail: inqEmail,
          guestPhone: inqPhone,
          preferredCheckIn: checkInDate,
          preferredCheckOut: checkOutDate,
          guestsCount,
          roomsCount,
          message: inqMessage,
        },
      });
      setInqSuccess(
        `Your inquiry was sent directly to ${hotel.name}. Expect a call or email response at ${inqPhone}.`
      );
      setInqMessage('');
    } catch (err) {
      setInqError(err instanceof Error ? err.message : 'Unable to send inquiry.');
    } finally {
      setInqSending(false);
    }
  };

  const handleBooking = async () => {
    if (!hotel || !selectedRoomId) return;
    if (!token) {
      navigate('/account');
      return;
    }
    setBookingLoading(true);
    setBookingError('');
    setBookingResult(null);
    try {
      const res = await apiRequest<{
        booking: BookingDto;
        paymentSession: {
          message: string;
          initiated: boolean;
          checkoutUrl?: string;
          missingEnvVars?: string[];
        };
      }>('/api/bookings', {
        method: 'POST',
        token,
        body: {
          hotelId: hotel.id,
          roomTypeId: selectedRoomId,
          checkInDate,
          checkOutDate,
          guestsCount,
          roomsCount,
          paymentMethod,
          paymentProvider: paymentMethod === 'pay_at_hotel' ? 'pay_at_hotel' : paymentProvider,
          guestName: inqName || user?.fullName || '',
          guestEmail: inqEmail || user?.email || '',
          guestPhone: inqPhone || user?.phone || '+923000000000',
        },
      });
      setBookingResult({
        booking: res.booking,
        message: res.paymentSession.message,
        checkoutUrl: res.paymentSession.checkoutUrl,
      });
      if (res.paymentSession.checkoutUrl) {
        window.location.assign(res.paymentSession.checkoutUrl);
      }
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Could not complete reservation.');
    } finally {
      setBookingLoading(false);
    }
  };

  const handleReviewSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!hotel || !token) return;
    setRevStatus('');
    try {
      const res = await apiRequest<{ review: ReviewDto }>('/api/customer/reviews', {
        method: 'POST',
        token,
        body: {
          hotelId: hotel.id,
          overallRating: revOverall,
          foodRating: revFood,
          cleanlinessRating: revOverall,
          serviceRating: revOverall,
          title: revTitle,
          comment: revComment,
        },
      });
      setReviews((prev) => [res.review, ...prev]);
      setRevTitle('');
      setRevComment('');
      setRevStatus('Review published.');
    } catch (err) {
      setRevStatus(err instanceof Error ? err.message : 'Unable to submit review.');
    }
  };

  if (loading) {
    return (
      <section className="pt-28 pb-20 container-serenaire">
        <div className="h-96 surface-card animate-pulse" />
      </section>
    );
  }

  if (error || !hotel) {
    return (
      <section className="pt-28 pb-20 container-serenaire text-center">
        <h1 className="font-display text-3xl font-semibold">Property not found</h1>
        <p className="text-[var(--text-secondary)] mt-2">{error}</p>
        <button
          type="button"
          onClick={() => navigate('/explore')}
          className="btn-serenaire btn-serenaire-primary mt-6"
        >
          Back to Explore
        </button>
      </section>
    );
  }

  const gallery = getHotelGallery(hotel.slug, hotel.images);
  const inCompare = compareList.some((h) => h.id === hotel.id);
  const waDigits = (hotel.whatsappNumber || hotel.phone).replace(/[^0-9]/g, '');

  return (
    <section className="pt-24 pb-20">
      <div className="container-serenaire">
        {/* Header Metadata & Title */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--border)]">
          <div>
            <p className="text-sm text-[var(--text-secondary)] flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[var(--accent)] font-medium">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                {copy.actions.verifiedProperty}
              </span>
              <span aria-hidden="true">·</span>
              <span>{hotel.city}</span>
              <span aria-hidden="true">·</span>
              <span>{hotel.category}</span>
              <span aria-hidden="true">·</span>
              <span>{hotel.starRating}-Star</span>
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight mt-2">
              {locale === 'ur' && hotel.nameUr ? hotel.nameUr : hotel.name}
            </h1>
            <p className="text-sm text-[var(--text-secondary)] mt-2 flex items-center gap-2">
              <MapPin className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{hotel.address}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3">
            <div className="text-start lg:text-end me-2">
              <div className="font-mono-tabular text-2xl font-bold">
                {formatPkr(hotel.startingPricePkr, locale)}
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                Guest {hotel.guestRating.toFixed(1)} · Food {hotel.foodRating.toFixed(1)}
              </div>
            </div>

            <button
              type="button"
              onClick={() => toggleCompare(hotel)}
              className={`btn-serenaire ${
                inCompare ? 'btn-serenaire-primary' : 'btn-serenaire-ghost'
              }`}
            >
              <Scale className="w-4 h-4" aria-hidden="true" />
              <span>{inCompare ? copy.actions.compareAdded : copy.actions.compareAdd}</span>
            </button>
          </div>
        </div>

        {/* Gallery */}
        <div className="mt-8 grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-8 aspect-[16/10] surface-card overflow-hidden">
            <img
              src={gallery[0]}
              alt={hotel.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="md:col-span-4 grid grid-cols-1 gap-4">
            <div className="aspect-[16/10] md:aspect-auto surface-card overflow-hidden">
              <img
                src={gallery[1] ?? gallery[0]}
                alt={`${hotel.name} secondary view`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="surface-sage p-5 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-[var(--accent)]">Direct Hotel Desk</p>
                <p className="font-mono-tabular text-base font-semibold mt-1">{hotel.phone}</p>
                {hotel.email && (
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5 break-all">{hotel.email}</p>
                )}
              </div>
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 mt-4">
                <a
                  href={`tel:${hotel.phone.replace(/\s+/g, '')}`}
                  className="btn-serenaire btn-serenaire-primary !py-2 !px-3.5 text-xs justify-center"
                >
                  <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{copy.actions.callHotel}</span>
                </a>
                <a
                  href={`https://wa.me/${waDigits}?text=${encodeURIComponent(
                    `Assalam-o-Alaikum, I found ${hotel.name} on SERENAIRE and would like room details.`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-serenaire btn-serenaire-ghost !py-2 !px-3.5 text-xs justify-center"
                >
                  <MessageSquare className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{copy.actions.whatsappHotel}</span>
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Main Content + Right Booking & Direct Contact Column */}
        <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-7 space-y-10">
            {/* Overview */}
            <div>
              <h2 className="font-display text-2xl font-semibold">About the Property</h2>
              <p className="mt-3 text-[var(--text-secondary)] leading-relaxed">
                {locale === 'ur' && hotel.descriptionUr ? hotel.descriptionUr : hotel.description}
              </p>
            </div>

            {/* Room Types & Transparent PKR Prices */}
            <div className="border-t border-[var(--border)] pt-8">
              <h2 className="font-display text-2xl font-semibold mb-4">
                Room Types & Nightly Rates
              </h2>
              <div className="space-y-4">
                {rooms.map((room) => {
                  const selected = room.id === selectedRoomId;
                  return (
                    <div
                      key={room.id}
                      onClick={() => setSelectedRoomId(room.id)}
                      className={`surface-card p-5 cursor-pointer transition-colors ${
                        selected ? 'ring-2 ring-[var(--accent)]' : ''
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <h3 className="font-semibold text-lg font-sans">{room.name}</h3>
                          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                            Up to {room.maxGuests} guests · {room.bedConfiguration}
                            {room.sizeSqm ? ` · ${room.sizeSqm} m²` : ''} · {room.totalRooms} rooms
                          </p>
                        </div>
                        <div className="text-start sm:text-end shrink-0">
                          <span className="font-mono-tabular text-xl font-bold">
                            {formatPkr(room.basePricePkr, locale)}
                          </span>
                          <span className="text-xs text-[var(--text-secondary)] ms-1">
                            {copy.actions.perNight}
                          </span>
                        </div>
                      </div>
                      <p className="text-sm text-[var(--text-secondary)] mt-2.5">
                        {room.description}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Facilities, Dining & Policies */}
            <div className="border-t border-[var(--border)] pt-8 grid grid-cols-1 md:grid-cols-2 gap-8">
              <div>
                <h2 className="font-display text-2xl font-semibold mb-3">Facilities</h2>
                <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
                  {hotel.amenities.map((code) => (
                    <li key={code} className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
                      <span>{AMENITY_LABELS[code]?.[locale] ?? code}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h2 className="font-display text-2xl font-semibold mb-3">Dining & Policies</h2>
                <div className="space-y-3 text-sm text-[var(--text-secondary)]">
                  <p className="flex items-start gap-2">
                    <Utensils className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      {hotel.halalFoodAvailable ? `${copy.actions.halalCertified} · ` : ''}
                      {hotel.breakfastIncluded ? `${copy.actions.breakfastIncluded}. ` : ''}
                      {hotel.restaurantInfo}
                    </span>
                  </p>
                  <p className="flex items-center gap-2 font-mono-tabular text-xs">
                    <Clock className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
                    <span>
                      Check-in {hotel.checkInTime} · Check-out {hotel.checkOutTime}
                    </span>
                  </p>
                  <p>{hotel.cancellationPolicy}</p>
                </div>
              </div>
            </div>

            {/* GPS Location Card */}
            <div className="border-t border-[var(--border)] pt-8">
              <h2 className="font-display text-2xl font-semibold mb-3">Location & Coordinates</h2>
              <div className="surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="font-medium">
                    {hotel.city} {destination ? `· ${destination.region}` : ''}
                  </p>
                  <p className="text-sm text-[var(--text-secondary)] mt-0.5">{hotel.address}</p>
                  <p className="font-mono-tabular text-xs text-[var(--text-secondary)] mt-1">
                    GPS: {hotel.latitude.toFixed(4)}, {hotel.longitude.toFixed(4)}
                  </p>
                </div>
                <a
                  href={`https://maps.google.com/?q=${hotel.latitude},${hotel.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-serenaire btn-serenaire-ghost text-xs"
                >
                  Open Coordinates in Maps
                </a>
              </div>
            </div>

            {/* Guest Reviews */}
            <div className="border-t border-[var(--border)] pt-8">
              <div className="flex items-baseline justify-between mb-4">
                <h2 className="font-display text-2xl font-semibold">Guest Reviews</h2>
                <span className="font-mono-tabular text-sm text-[var(--text-secondary)]">
                  {hotel.guestRating.toFixed(1)} / 5.0 · {reviews.length} verified
                </span>
              </div>

              {reviews.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">
                  No guest reviews posted yet. Verified guests can share feedback below after signing in.
                </p>
              ) : (
                <div className="space-y-4">
                  {reviews.map((rev) => (
                    <article key={rev.id} className="surface-card p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {rev.customerName}
                        </span>
                        <span className="font-mono-tabular">
                          ★ {rev.overallRating}.0 · Food {rev.foodRating}.0 · {formatShortDate(rev.createdAt, locale)}
                        </span>
                      </div>
                      <h3 className="font-semibold text-base mt-1 font-sans">{rev.title}</h3>
                      <p className="text-sm text-[var(--text-secondary)] mt-1">{rev.comment}</p>
                    </article>
                  ))}
                </div>
              )}

              {token && (
                <form onSubmit={handleReviewSubmit} className="mt-6 surface-card p-5 space-y-3">
                  <h3 className="font-semibold text-sm font-sans">Write a Guest Review</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="text-xs text-[var(--text-secondary)]">
                      Overall (1-5)
                      <input
                        type="number"
                        min={1}
                        max={5}
                        value={revOverall}
                        onChange={(e) => setRevOverall(Number(e.target.value))}
                        className="mt-1 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-sm font-mono-tabular"
                      />
                    </label>
                    <label className="text-xs text-[var(--text-secondary)]">
                      Food Rating (1-5)
                      <input
                        type="number"
                        min={1}
                        max={5}
                        value={revFood}
                        onChange={(e) => setRevFood(Number(e.target.value))}
                        className="mt-1 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-sm font-mono-tabular"
                      />
                    </label>
                  </div>
                  <input
                    type="text"
                    required
                    value={revTitle}
                    onChange={(e) => setRevTitle(e.target.value)}
                    placeholder="Headline of your stay"
                    className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                  />
                  <textarea
                    required
                    rows={3}
                    value={revComment}
                    onChange={(e) => setRevComment(e.target.value)}
                    placeholder="Share comfort, location, and dining notes..."
                    className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                  />
                  <button type="submit" className="btn-serenaire btn-serenaire-primary text-xs">
                    Publish Review
                  </button>
                  {revStatus && <p className="text-xs text-[var(--accent)]">{revStatus}</p>}
                </form>
              )}
            </div>
          </div>

          {/* Right Column: Direct Contact Hotel Form + Real Availability Reservation */}
          <aside className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
            {/* Direct Contact Hotel Card */}
            <div className="surface-card p-6 shadow-[var(--shadow-tinted)]">
              <h2 className="font-display text-2xl font-semibold">
                {copy.actions.contactHotel}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Send your dates and questions directly to {hotel.name}. Your inquiry reaches their owner dashboard immediately.
              </p>

              <form onSubmit={handleInquiry} className="mt-4 space-y-3">
                <input
                  type="text"
                  required
                  value={inqName}
                  onChange={(e) => setInqName(e.target.value)}
                  placeholder="Your Full Name"
                  className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="email"
                    required
                    value={inqEmail}
                    onChange={(e) => setInqEmail(e.target.value)}
                    placeholder="Email Address"
                    className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="tel"
                    required
                    value={inqPhone}
                    onChange={(e) => setInqPhone(e.target.value)}
                    placeholder="Phone / WhatsApp (+92...)"
                    className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm font-mono-tabular"
                  />
                </div>
                <textarea
                  required
                  rows={3}
                  value={inqMessage}
                  onChange={(e) => setInqMessage(e.target.value)}
                  placeholder={`Ask ${hotel.name} about seasonal rates, transport pickup, or family rooms...`}
                  className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                />

                {inqError && <p className="text-xs text-red-600">{inqError}</p>}
                {inqSuccess && <p className="text-xs text-[var(--accent)] font-medium">{inqSuccess}</p>}

                <button
                  type="submit"
                  disabled={inqSending}
                  className="btn-serenaire btn-serenaire-primary w-full"
                >
                  {inqSending ? 'Sending...' : copy.actions.sendInquiry}
                </button>
              </form>
            </div>

            {/* Real Availability & Reservation Card */}
            <div className="surface-card p-6">
              <div className="flex items-baseline justify-between border-b border-[var(--border)] pb-3">
                <h2 className="font-display text-xl font-semibold">Reserve Room</h2>
                <span className="inline-flex items-center gap-1 text-xs font-mono-tabular">
                  <Star className="w-3.5 h-3.5 fill-[var(--gold)] text-[var(--gold)]" aria-hidden="true" />
                  {hotel.guestRating.toFixed(1)}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="text-xs text-[var(--text-secondary)]">
                  Check-in
                  <input
                    type="date"
                    value={checkInDate}
                    onChange={(e) => setCheckInDate(e.target.value)}
                    className="mt-1 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-2 text-xs font-mono-tabular"
                  />
                </label>
                <label className="text-xs text-[var(--text-secondary)]">
                  Check-out
                  <input
                    type="date"
                    value={checkOutDate}
                    onChange={(e) => setCheckOutDate(e.target.value)}
                    className="mt-1 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-2 text-xs font-mono-tabular"
                  />
                </label>
                <label className="text-xs text-[var(--text-secondary)]">
                  Guests
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={guestsCount}
                    onChange={(e) => setGuestsCount(Number(e.target.value))}
                    className="mt-1 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-2 text-xs font-mono-tabular"
                  />
                </label>
                <label className="text-xs text-[var(--text-secondary)]">
                  Rooms
                  <input
                    type="number"
                    min={1}
                    max={6}
                    value={roomsCount}
                    onChange={(e) => setRoomsCount(Number(e.target.value))}
                    className="mt-1 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-2 text-xs font-mono-tabular"
                  />
                </label>
              </div>

              {quoteErr && <p className="text-xs text-red-600 mt-3">{quoteErr}</p>}

              {quote && (
                <div className="mt-4 pt-4 border-t border-[var(--border)] space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">
                      Availability ({quote.nights} nights)
                    </span>
                    <span className="font-mono-tabular text-[var(--accent)] font-medium">
                      {quote.available
                        ? `${quote.minAvailableRooms} rooms left`
                        : 'Sold out'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">Room subtotal</span>
                    <span className="font-mono-tabular">{formatPkr(quote.subtotalPkr, locale)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">Taxes (16%)</span>
                    <span className="font-mono-tabular">{formatPkr(quote.taxPkr, locale)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-base pt-2 border-t border-[var(--border)]">
                    <span>Total</span>
                    <span className="font-mono-tabular">{formatPkr(quote.totalPkr, locale)}</span>
                  </div>
                </div>
              )}

              <div className="mt-4 space-y-2">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === 'pay_at_hotel'}
                    onChange={() => setPaymentMethod('pay_at_hotel')}
                    className="accent-[var(--accent)]"
                  />
                  <span>Pay at Hotel upon check-in</span>
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === 'online'}
                    onChange={() => setPaymentMethod('online')}
                    className="accent-[var(--accent)]"
                  />
                  <span>Online Payment (Safepay / PayFast)</span>
                </label>
                {paymentMethod === 'online' && (
                  <div className="space-y-2">
                    <select
                      value={paymentProvider}
                      onChange={(e) => setPaymentProvider(e.target.value as 'safepay' | 'payfast')}
                      className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-xs"
                    >
                      <option value="safepay">
                        Safepay Pakistan ({safepayMode === 'live' ? 'Live' : safepayMode === 'sandbox' ? 'Sandbox' : 'Setup Required'})
                      </option>
                      <option value="payfast">PayFast Pakistan</option>
                    </select>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      You will be redirected to Safepay’s secure hosted checkout. Booking confirms only after verified gateway confirmation.
                    </p>
                  </div>
                )}
              </div>

              {bookingError && <p className="text-xs text-red-600 mt-3">{bookingError}</p>}
              {bookingResult && (
                <div className="mt-3 p-3 rounded-[8px] bg-[var(--surface-sage)] text-xs space-y-2">
                  <p className="font-semibold">
                    Ref: <span className="font-mono-tabular">{bookingResult.booking.bookingReference}</span>
                  </p>
                  <p>{bookingResult.message}</p>
                  {bookingResult.checkoutUrl && (
                    <a
                      href={bookingResult.checkoutUrl}
                      className="btn-serenaire btn-serenaire-primary !py-2 !px-3.5 text-xs inline-flex"
                    >
                      Proceed to Safepay Checkout
                    </a>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={bookingLoading || !quote?.available}
                onClick={handleBooking}
                className="btn-serenaire btn-serenaire-ghost w-full mt-4 disabled:opacity-50"
              >
                {!token
                  ? 'Sign In to Reserve Room'
                  : bookingLoading
                  ? 'Confirming...'
                  : copy.actions.bookStay}
              </button>
            </div>
          </aside>
        </div>

        {/* Similar Hotels */}
        {similar.length > 0 && (
          <div className="mt-16 border-t border-[var(--border)] pt-14">
            <h2 className="font-display text-3xl font-semibold mb-8">Similar Stays</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {similar.map((item) => (
                <HotelCard key={item.id} hotel={item} />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
