import { useEffect, useState, type FormEvent } from 'react';
import { BedDouble, Building2, CalendarX2, CheckCircle2, Mail, PlusCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest, formatPkr, formatShortDate } from '../lib/api';
import {
  authenticateAccount,
  resendVerificationEmail,
  sendPasswordResetEmail,
} from '../lib/authClient';
import type {
  BookingDto,
  DestinationDto,
  HotelDto,
  HotelInquiryDto,
  RoomTypeDto,
  UserProfile,
} from '../types/api';

interface CommissionDto {
  id: string;
  bookingId: string;
  eligibleAmountPkr: number;
  commissionAmountPkr: number;
  ownerNetPkr: number;
  status: string;
}

interface AvailabilityDto {
  roomTypeId: string;
  stayDate: string;
  totalAllotment: number;
  bookedCount: number;
  overridePricePkr?: number;
  isBlocked: boolean;
}

export function OwnerPortalPage() {
  const { token, user, setSession, locale, navigate } = useApp();

  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot'>('register');
  const [needsEmailVerification, setNeedsEmailVerification] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [owner, setOwner] = useState<{ businessName: string; verificationStatus: string } | null>(null);
  const [properties, setProperties] = useState<HotelDto[]>([]);
  const [rooms, setRooms] = useState<RoomTypeDto[]>([]);
  const [availability, setAvailability] = useState<AvailabilityDto[]>([]);
  const [bookings, setBookings] = useState<BookingDto[]>([]);
  const [commissions, setCommissions] = useState<CommissionDto[]>([]);
  const [inquiries, setInquiries] = useState<HotelInquiryDto[]>([]);
  const [destinations, setDestinations] = useState<DestinationDto[]>([]);
  const [tab, setTab] = useState<
    'overview' | 'inquiries' | 'properties' | 'rooms' | 'bookings' | 'onboard'
  >('overview');

  const [replyTextById, setReplyTextById] = useState<Record<string, string>>({});

  // Room creation state
  const [newRoomHotelId, setNewRoomHotelId] = useState('');
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomDesc, setNewRoomDesc] = useState('');
  const [newRoomPrice, setNewRoomPrice] = useState(24000);
  const [newRoomCount, setNewRoomCount] = useState(4);
  const [newRoomGuests, setNewRoomGuests] = useState(2);
  const [roomMsg, setRoomMsg] = useState('');

  // Date block / rate override state
  const [availRoomId, setAvailRoomId] = useState('');
  const [availDate, setAvailDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [availBlocked, setAvailBlocked] = useState(false);
  const [availPrice, setAvailPrice] = useState('');
  const [availMsg, setAvailMsg] = useState('');

  // Multi-step property onboarding form
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [businessName, setBusinessName] = useState('');
  const [city, setCity] = useState('Hunza');
  const [propertyName, setPropertyName] = useState('');
  const [destinationId, setDestinationId] = useState('dest-hunza');
  const [category, setCategory] = useState('Mountain Lodge');
  const [starRating, setStarRating] = useState(4);
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [description, setDescription] = useState('');
  const [verificationDocumentRef, setVerificationDocumentRef] = useState('DTS-License-PK-2026');
  const [initialRoomName, setInitialRoomName] = useState('Deluxe Valley Suite');
  const [initialRoomPricePkr, setInitialRoomPricePkr] = useState(26000);
  const [initialRoomCount, setInitialRoomCount] = useState(6);
  const [initialRoomMaxGuests, setInitialRoomMaxGuests] = useState(2);
  const [onboardStatus, setOnboardStatus] = useState('');

  useEffect(() => {
    apiRequest<{ destinations: DestinationDto[] }>('/api/destinations')
      .then((res) => setDestinations(res.destinations))
      .catch(() => {
        // Ignore initial destination preload failure
      });
  }, []);

  const loadOwnerDashboard = async (authToken: string) => {
    try {
      const res = await apiRequest<{
        owner: { businessName: string; verificationStatus: string } | null;
        properties: HotelDto[];
        rooms: RoomTypeDto[];
        availability?: AvailabilityDto[];
        bookings: BookingDto[];
        commissions: CommissionDto[];
        inquiries: HotelInquiryDto[];
      }>('/api/owner/dashboard', { token: authToken });
      setOwner(res.owner);
      setProperties(res.properties);
      setRooms(res.rooms);
      setAvailability(res.availability ?? []);
      setBookings(res.bookings);
      setCommissions(res.commissions);
      setInquiries(res.inquiries ?? []);
      if (res.properties[0] && !newRoomHotelId) {
        setNewRoomHotelId(res.properties[0].id);
      }
      if (res.rooms[0] && !availRoomId) {
        setAvailRoomId(res.rooms[0].id);
      }
      if (!res.owner) {
        setTab('onboard');
      }
    } catch {
      setTab('onboard');
    }
  };

  useEffect(() => {
    if (token) {
      void loadOwnerDashboard(token);
    }
  }, [token]);

  const handleAuth = async (e: FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError('');
    setAuthNotice('');
    setNeedsEmailVerification(false);
    try {
      if (authMode === 'forgot') {
        await sendPasswordResetEmail(authEmail);
        setAuthNotice('If an account exists for that email, a password reset link has been sent.');
        return;
      }
      const result = await authenticateAccount({
        mode: authMode,
        email: authEmail,
        password: authPassword,
        fullName: authName,
        role: 'hotel_owner',
      });
      if (result.notice) {
        setAuthNotice(result.notice);
        setNeedsEmailVerification(Boolean(result.requiresEmailVerification));
        setAuthMode('login');
      } else if (result.token && result.user) {
        setSession(result.token, result.user);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to authenticate owner.';
      setAuthError(msg);
      if (msg.toLowerCase().includes('email not confirmed')) {
        setNeedsEmailVerification(true);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!authEmail.trim()) {
      setAuthError('Enter your business email address first.');
      return;
    }
    setAuthLoading(true);
    setAuthError('');
    try {
      await resendVerificationEmail(authEmail);
      setAuthNotice('Verification email resent. Please check your inbox and spam folder.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to resend verification email.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleOnboardSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setOnboardStatus('');
    try {
      const res = await apiRequest<{ user?: UserProfile }>(
        '/api/owner/register-property',
        {
          method: 'POST',
          token,
          body: {
            businessName,
            city,
            propertyName,
            destinationId,
            category,
            starRating,
            address,
            latitude: 36.3167,
            longitude: 74.65,
            phone,
            whatsappNumber,
            description,
            amenities: ['wifi', 'parking', 'restaurant', 'mountain_view'],
            breakfastIncluded: true,
            halalFoodAvailable: true,
            verificationDocumentRef,
            initialRoomName,
            initialRoomPricePkr,
            initialRoomCount,
            initialRoomMaxGuests,
          },
        }
      );
      if (res.user) {
        setSession(token, res.user);
      }
      setOnboardStatus('Property submitted for administrator approval.');
      await loadOwnerDashboard(token);
      setTab('properties');
    } catch (err) {
      setOnboardStatus(err instanceof Error ? err.message : 'Submission error.');
    }
  };

  const handleCreateRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !newRoomHotelId) return;
    setRoomMsg('');
    try {
      await apiRequest('/api/owner/rooms', {
        method: 'POST',
        token,
        body: {
          hotelId: newRoomHotelId,
          name: newRoomName,
          description: newRoomDesc,
          basePricePkr: newRoomPrice,
          totalRooms: newRoomCount,
          maxGuests: newRoomGuests,
          breakfastIncluded: true,
        },
      });
      setNewRoomName('');
      setNewRoomDesc('');
      setRoomMsg('Room type added and property starting rate updated.');
      await loadOwnerDashboard(token);
    } catch (err) {
      setRoomMsg(err instanceof Error ? err.message : 'Unable to add room type.');
    }
  };

  const handleUpdateRoom = async (
    roomId: string,
    updates: Partial<Pick<RoomTypeDto, 'basePricePkr' | 'totalRooms' | 'isActive'>>
  ) => {
    if (!token) return;
    await apiRequest(`/api/owner/rooms/${encodeURIComponent(roomId)}`, {
      method: 'PATCH',
      token,
      body: updates,
    });
    await loadOwnerDashboard(token);
  };

  const handleAvailabilitySave = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !availRoomId) return;
    setAvailMsg('');
    try {
      await apiRequest(`/api/owner/rooms/${encodeURIComponent(availRoomId)}/availability`, {
        method: 'POST',
        token,
        body: {
          stayDate: availDate,
          isBlocked: availBlocked,
          overridePricePkr: availPrice ? Number(availPrice) : undefined,
        },
      });
      setAvailMsg(`Saved availability rule for ${availDate}.`);
      await loadOwnerDashboard(token);
    } catch (err) {
      setAvailMsg(err instanceof Error ? err.message : 'Could not update availability.');
    }
  };

  const handleReplyInquiry = async (inquiryId: string) => {
    if (!token || !replyTextById[inquiryId]?.trim()) return;
    await apiRequest(`/api/owner/inquiries/${encodeURIComponent(inquiryId)}`, {
      method: 'PATCH',
      token,
      body: { ownerReply: replyTextById[inquiryId] },
    });
    await loadOwnerDashboard(token);
  };

  const handleBookingStatus = async (bookingId: string, status: string) => {
    if (!token) return;
    await apiRequest(`/api/owner/bookings/${encodeURIComponent(bookingId)}/status`, {
      method: 'PATCH',
      token,
      body: { status },
    });
    await loadOwnerDashboard(token);
  };

  if (!token || !user) {
    return (
      <section className="pt-28 pb-20 container-serenaire max-w-lg">
        <div className="surface-card p-6 sm:p-8 shadow-[var(--shadow-tinted)]">
          <div className="flex items-center gap-2 text-xs text-[var(--accent)] font-medium mb-2">
            <Building2 className="w-4 h-4" aria-hidden="true" />
            <span>Hotel Owner Portal</span>
          </div>
          <h1 className="font-display text-3xl font-semibold">Partner with SERENAIRE</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            List your hotel, manage PKR room pricing & availability, and respond to direct guest inquiries.
          </p>

          <div className="mt-5 inline-flex p-1 rounded-full bg-[var(--surface-elevated)] border border-[var(--border)]">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
              }}
              className={`px-4 py-1.5 text-xs font-medium rounded-full cursor-pointer ${
                authMode === 'login'
                  ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setAuthError('');
              }}
              className={`px-4 py-1.5 text-xs font-medium rounded-full cursor-pointer ${
                authMode === 'register'
                  ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Sign Up
            </button>
          </div>

          <form onSubmit={handleAuth} className="mt-5 space-y-3.5">
            {authMode === 'register' && (
              <input
                type="text"
                required
                value={authName}
                onChange={(e) => setAuthName(e.target.value)}
                placeholder="Owner Full Name"
                className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
              />
            )}
            <input
              type="email"
              required
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
              placeholder="Business Email"
              className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
            />
            {authMode !== 'forgot' && (
              <input
                type="password"
                required
                minLength={8}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="Password (min. 8 characters)"
                className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
              />
            )}
            {authMode === 'login' && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('forgot');
                    setAuthError('');
                    setAuthNotice('');
                  }}
                  className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
            )}
            {authError && <p className="text-xs text-red-600">{authError}</p>}
            {authNotice && <p className="text-xs text-[var(--accent)]">{authNotice}</p>}
            {needsEmailVerification && (
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={authLoading}
                className="btn-serenaire btn-serenaire-ghost w-full !py-2 text-xs"
              >
                Resend Verification Email
              </button>
            )}
            <button
              type="submit"
              disabled={authLoading}
              className="btn-serenaire btn-serenaire-primary w-full"
            >
              {authLoading
                ? 'Please wait...'
                : authMode === 'register'
                ? 'Sign Up as Owner'
                : authMode === 'forgot'
                ? 'Send Reset Link'
                : 'Sign In to Owner Portal'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  const totalNetPkr = commissions
    .filter((c) => c.status !== 'voided')
    .reduce((sum, c) => sum + c.ownerNetPkr, 0);

  return (
    <section className="pt-24 pb-20">
      <div className="container-serenaire">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[var(--border)]">
          <div>
            <p className="text-xs text-[var(--text-secondary)]">
              Hotel Owner Portal · {owner ? `${owner.businessName} (${owner.verificationStatus})` : 'Property Onboarding'}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold mt-1">
              Property & Inquiry Workspace
            </h1>
          </div>
          <button
            type="button"
            onClick={() => setTab('onboard')}
            className="btn-serenaire btn-serenaire-primary text-xs"
          >
            <PlusCircle className="w-4 h-4" aria-hidden="true" />
            <span>Submit New Property</span>
          </button>
        </div>

        <div className="mt-6 flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap gap-2 pb-1">
          {(
            [
              ['overview', 'Overview'],
              ['inquiries', `Guest Inquiries (${inquiries.length})`],
              ['properties', `Properties (${properties.length})`],
              ['rooms', `Rooms & Availability (${rooms.length})`],
              ['bookings', `Reservations (${bookings.length})`],
              ['onboard', 'Register Property'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`btn-serenaire !py-2 !px-4 text-xs shrink-0 ${
                tab === key ? 'btn-serenaire-primary' : 'btn-serenaire-ghost'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-8">
          {tab === 'overview' && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
              <div className="surface-card p-4 sm:p-6 min-w-0">
                <p className="text-xs text-[var(--text-secondary)]">Properties</p>
                <p className="font-mono-tabular text-2xl sm:text-3xl font-bold mt-2">{properties.length}</p>
              </div>
              <div className="surface-card p-4 sm:p-6 min-w-0">
                <p className="text-xs text-[var(--text-secondary)]">Room Types</p>
                <p className="font-mono-tabular text-2xl sm:text-3xl font-bold mt-2">{rooms.length}</p>
              </div>
              <div className="surface-card p-4 sm:p-6 min-w-0">
                <p className="text-xs text-[var(--text-secondary)]">Guest Inquiries</p>
                <p className="font-mono-tabular text-2xl sm:text-3xl font-bold mt-2">{inquiries.length}</p>
              </div>
              <div className="surface-card p-4 sm:p-6 min-w-0">
                <p className="text-xs text-[var(--text-secondary)]">Net Owner Earnings</p>
                <p className="font-mono-tabular text-lg sm:text-2xl font-bold mt-2 break-words">
                  {formatPkr(totalNetPkr, locale)}
                </p>
              </div>
            </div>
          )}

          {tab === 'inquiries' && (
            <div className="space-y-4">
              {inquiries.length === 0 ? (
                <div className="surface-card p-10 text-center text-sm text-[var(--text-secondary)]">
                  No direct guest inquiries yet. Once your property is approved, guest messages appear here.
                </div>
              ) : (
                inquiries.map((inq) => (
                  <div key={inq.id} className="surface-card p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                      <span className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 break-all">
                        <Mail className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" aria-hidden="true" />
                        <span>{inq.guestName} · {inq.guestPhone} · {inq.guestEmail}</span>
                      </span>
                      <span className="font-mono-tabular">
                        {inq.hotelName} · {inq.status.toUpperCase()} · {formatShortDate(inq.createdAt, locale)}
                      </span>
                    </div>
                    <p className="text-sm">{inq.message}</p>
                    {inq.ownerReply ? (
                      <div className="p-3 rounded-[8px] bg-[var(--surface-sage)] text-xs">
                        <strong>Your reply:</strong> {inq.ownerReply}
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={replyTextById[inq.id] ?? ''}
                          onChange={(e) =>
                            setReplyTextById((prev) => ({
                              ...prev,
                              [inq.id]: e.target.value,
                            }))
                          }
                          placeholder="Write reply to guest..."
                          className="flex-1 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleReplyInquiry(inq.id)}
                          className="btn-serenaire btn-serenaire-primary !py-2 !px-4 text-xs"
                        >
                          Send Reply
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'properties' && (
            <div className="space-y-4">
              {properties.length === 0 ? (
                <div className="surface-card p-10 text-center text-sm text-[var(--text-secondary)]">
                  No properties registered yet. Switch to Register Property to submit your hotel.
                </div>
              ) : (
                properties.map((p) => (
                  <div
                    key={p.id}
                    className="surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-xs text-[var(--accent)] font-medium">
                        Status: {p.status.toUpperCase()} · {p.city} · {p.category}
                      </p>
                      <h3 className="font-display text-xl font-semibold mt-1">{p.name}</h3>
                      <p className="text-xs text-[var(--text-secondary)] mt-1">{p.address}</p>
                    </div>
                    <div className="text-start sm:text-end shrink-0">
                      <p className="font-mono-tabular font-bold">
                        From {formatPkr(p.startingPricePkr, locale)}
                      </p>
                      {p.status === 'approved' && (
                        <button
                          type="button"
                          onClick={() => navigate(`/hotels/${p.slug}`)}
                          className="text-xs text-[var(--accent)] underline mt-1 cursor-pointer"
                        >
                          View public listing
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'rooms' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-7 space-y-4">
                <h2 className="font-display text-2xl font-semibold flex items-center gap-2">
                  <BedDouble className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
                  <span>Room Inventory & Rates</span>
                </h2>
                {rooms.length === 0 ? (
                  <div className="surface-card p-8 text-sm text-[var(--text-secondary)]">
                    Register a property first to manage rooms.
                  </div>
                ) : (
                  rooms.map((rm) => (
                    <div key={rm.id} className="surface-card p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-semibold text-base font-sans">{rm.name}</h3>
                          <p className="text-xs text-[var(--text-secondary)]">
                            Max {rm.maxGuests} guests · {rm.totalRooms} rooms ·{' '}
                            {rm.isActive ? 'Active' : 'Paused'}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular font-bold">
                            {formatPkr(rm.basePricePkr, locale)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateRoom(rm.id, { isActive: !rm.isActive })
                            }
                            className="btn-serenaire btn-serenaire-ghost !py-1.5 !px-3 text-xs"
                          >
                            {rm.isActive ? 'Pause' : 'Activate'}
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border)]">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateRoom(rm.id, {
                              basePricePkr: rm.basePricePkr + 1500,
                            })
                          }
                          className="btn-serenaire btn-serenaire-ghost !py-1 !px-3 text-xs font-mono-tabular"
                        >
                          +1,500 PKR
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateRoom(rm.id, {
                              basePricePkr: Math.max(2000, rm.basePricePkr - 1500),
                            })
                          }
                          className="btn-serenaire btn-serenaire-ghost !py-1 !px-3 text-xs font-mono-tabular"
                        >
                          -1,500 PKR
                        </button>
                      </div>
                    </div>
                  ))
                )}

                {availability.length > 0 && (
                  <div className="surface-card p-5 space-y-2">
                    <h3 className="font-semibold text-sm">Active Date Blocks & Rate Overrides</h3>
                    {availability.map((av) => (
                      <div
                        key={`${av.roomTypeId}-${av.stayDate}`}
                        className="text-xs font-mono-tabular flex flex-wrap justify-between gap-2 py-1 border-b border-[var(--border)] last:border-0"
                      >
                        <span>
                          {av.stayDate} · {av.isBlocked ? 'BLOCKED' : 'OPEN'} · Booked {av.bookedCount}/{av.totalAllotment}
                        </span>
                        <span>
                          {av.overridePricePkr
                            ? `Override ${formatPkr(av.overridePricePkr, locale)}`
                            : 'Base rate'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 space-y-6">
                {properties.length > 0 && (
                  <form onSubmit={handleCreateRoom} className="surface-card p-6 space-y-3">
                    <h3 className="font-display text-xl font-semibold">Add Room Type</h3>
                    <select
                      value={newRoomHotelId}
                      onChange={(e) => setNewRoomHotelId(e.target.value)}
                      className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                    >
                      {properties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      required
                      value={newRoomName}
                      onChange={(e) => setNewRoomName(e.target.value)}
                      placeholder="Room Type Name (e.g. Executive Terrace Suite)"
                      className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                    />
                    <textarea
                      required
                      rows={2}
                      value={newRoomDesc}
                      onChange={(e) => setNewRoomDesc(e.target.value)}
                      placeholder="Room highlights and bed layout..."
                      className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <label className="text-xs text-[var(--text-secondary)]">
                        PKR / Night
                        <input
                          type="number"
                          min={1000}
                          value={newRoomPrice}
                          onChange={(e) => setNewRoomPrice(Number(e.target.value))}
                          className="mt-1 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-mono-tabular"
                        />
                      </label>
                      <label className="text-xs text-[var(--text-secondary)]">
                        Rooms
                        <input
                          type="number"
                          min={1}
                          value={newRoomCount}
                          onChange={(e) => setNewRoomCount(Number(e.target.value))}
                          className="mt-1 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-mono-tabular"
                        />
                      </label>
                      <label className="text-xs text-[var(--text-secondary)]">
                        Guests
                        <input
                          type="number"
                          min={1}
                          value={newRoomGuests}
                          onChange={(e) => setNewRoomGuests(Number(e.target.value))}
                          className="mt-1 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-mono-tabular"
                        />
                      </label>
                    </div>
                    {roomMsg && <p className="text-xs text-[var(--accent)]">{roomMsg}</p>}
                    <button type="submit" className="btn-serenaire btn-serenaire-primary text-xs w-full">
                      Add Room Type
                    </button>
                  </form>
                )}

                {rooms.length > 0 && (
                  <form onSubmit={handleAvailabilitySave} className="surface-card p-6 space-y-3">
                    <h3 className="font-display text-xl font-semibold flex items-center gap-2">
                      <CalendarX2 className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                      <span>Date Block / Seasonal Rate</span>
                    </h3>
                    <select
                      value={availRoomId}
                      onChange={(e) => setAvailRoomId(e.target.value)}
                      className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                    >
                      {rooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={availDate}
                      onChange={(e) => setAvailDate(e.target.value)}
                      className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm font-mono-tabular"
                    />
                    <input
                      type="number"
                      min={1000}
                      value={availPrice}
                      onChange={(e) => setAvailPrice(e.target.value)}
                      placeholder="Seasonal override PKR (optional)"
                      className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm font-mono-tabular"
                    />
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={availBlocked}
                        onChange={(e) => setAvailBlocked(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      <span>Block this date from reservations</span>
                    </label>
                    {availMsg && <p className="text-xs text-[var(--accent)]">{availMsg}</p>}
                    <button type="submit" className="btn-serenaire btn-serenaire-ghost text-xs w-full">
                      Save Date Rule
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}

          {tab === 'bookings' && (
            <div className="space-y-4">
              {bookings.length === 0 ? (
                <div className="surface-card p-10 text-center text-sm text-[var(--text-secondary)]">
                  No reservations received yet.
                </div>
              ) : (
                bookings.map((b) => (
                  <div
                    key={b.id}
                    className="surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <p className="font-mono-tabular text-xs text-[var(--accent)]">
                        {b.bookingReference} · {b.bookingStatus.toUpperCase()}
                      </p>
                      <h3 className="font-semibold text-base font-sans mt-0.5">
                        {b.guestName} ({b.guestPhone})
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] font-mono-tabular">
                        {b.roomTypeName} · {b.checkInDate} → {b.checkOutDate} · {formatPkr(b.totalPkr, locale)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {b.bookingStatus === 'pending' && (
                        <button
                          type="button"
                          onClick={() => handleBookingStatus(b.id, 'confirmed')}
                          className="btn-serenaire btn-serenaire-primary !py-1.5 !px-3 text-xs"
                        >
                          Confirm
                        </button>
                      )}
                      {b.bookingStatus === 'confirmed' && (
                        <button
                          type="button"
                          onClick={() => handleBookingStatus(b.id, 'checked_in')}
                          className="btn-serenaire btn-serenaire-primary !py-1.5 !px-3 text-xs"
                        >
                          Mark Check-In
                        </button>
                      )}
                      {b.bookingStatus === 'checked_in' && (
                        <button
                          type="button"
                          onClick={() => handleBookingStatus(b.id, 'checked_out')}
                          className="btn-serenaire btn-serenaire-ghost !py-1.5 !px-3 text-xs"
                        >
                          Mark Check-Out
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'onboard' && (
            <form onSubmit={handleOnboardSubmit} className="surface-card p-6 sm:p-8 max-w-2xl space-y-5">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-4">
                <h2 className="font-display text-2xl font-semibold">
                  Multi-Step Property Registration
                </h2>
                <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                  Step {step} of 3
                </span>
              </div>

              {step === 1 && (
                <div className="space-y-3.5">
                  <input
                    type="text"
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="Legal Business / Hospitality Group Name"
                    className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="City"
                      className="rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                    />
                    <select
                      value={destinationId}
                      onChange={(e) => setDestinationId(e.target.value)}
                      className="rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                    >
                      {destinations.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Front Desk Phone (+92...)"
                    className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm font-mono-tabular"
                  />
                  <input
                    type="tel"
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value)}
                    placeholder="WhatsApp Number (optional)"
                    className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm font-mono-tabular"
                  />
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="btn-serenaire btn-serenaire-primary text-xs"
                  >
                    Continue to Property Details
                  </button>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-3.5">
                  <input
                    type="text"
                    required
                    value={propertyName}
                    onChange={(e) => setPropertyName(e.target.value)}
                    placeholder="Property Name"
                    className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                    >
                      <option value="Mountain Lodge">Mountain Lodge</option>
                      <option value="Luxury Resort">Luxury Resort</option>
                      <option value="Boutique Heritage">Boutique Heritage</option>
                      <option value="City Hotel">City Hotel</option>
                      <option value="Eco Retreat">Eco Retreat</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={starRating}
                      onChange={(e) => setStarRating(Number(e.target.value))}
                      className="rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm font-mono-tabular"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Full Street / Valley Address"
                    className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                  />
                  <textarea
                    required
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe rooms, dining, views, and guest hospitality (min 20 chars)..."
                    className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="btn-serenaire btn-serenaire-ghost text-xs"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="btn-serenaire btn-serenaire-primary text-xs"
                    >
                      Continue to Rooms & Verification
                    </button>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-3.5">
                  <input
                    type="text"
                    required
                    value={verificationDocumentRef}
                    onChange={(e) => setVerificationDocumentRef(e.target.value)}
                    placeholder="Business / DTS License Reference"
                    className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="text"
                    required
                    value={initialRoomName}
                    onChange={(e) => setInitialRoomName(e.target.value)}
                    placeholder="Primary Room Type Name"
                    className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <label className="text-xs text-[var(--text-secondary)]">
                      Nightly PKR
                      <input
                        type="number"
                        min={1000}
                        value={initialRoomPricePkr}
                        onChange={(e) => setInitialRoomPricePkr(Number(e.target.value))}
                        className="mt-1 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-2 text-sm font-mono-tabular"
                      />
                    </label>
                    <label className="text-xs text-[var(--text-secondary)]">
                      Total Rooms
                      <input
                        type="number"
                        min={1}
                        value={initialRoomCount}
                        onChange={(e) => setInitialRoomCount(Number(e.target.value))}
                        className="mt-1 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-2 text-sm font-mono-tabular"
                      />
                    </label>
                    <label className="text-xs text-[var(--text-secondary)]">
                      Max Guests
                      <input
                        type="number"
                        min={1}
                        value={initialRoomMaxGuests}
                        onChange={(e) => setInitialRoomMaxGuests(Number(e.target.value))}
                        className="mt-1 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-2 text-sm font-mono-tabular"
                      />
                    </label>
                  </div>

                  {onboardStatus && (
                    <p className="text-xs text-[var(--accent)] flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      <span>{onboardStatus}</span>
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="btn-serenaire btn-serenaire-ghost text-xs"
                    >
                      Back
                    </button>
                    <button type="submit" className="btn-serenaire btn-serenaire-primary text-xs">
                      Submit Property for Review
                    </button>
                  </div>
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
