import { useEffect, useState, type FormEvent } from 'react';
import { CreditCard, LogOut, Mail, Shield, User } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest, formatPkr, formatShortDate } from '../lib/api';
import { authenticateAccount } from '../lib/authClient';
import { HotelCard } from '../components/HotelCard';
import type {
  BookingDto,
  HotelDto,
  HotelInquiryDto,
  PaymentDto,
  ReviewDto,
  UserProfile,
} from '../types/api';

type CustomerTab =
  | 'overview'
  | 'bookings'
  | 'payments'
  | 'inquiries'
  | 'saved'
  | 'reviews'
  | 'profile';

export function CustomerPortalPage() {
  const { token, user, setSession, logout, locale, navigate } = useApp();
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [tab, setTab] = useState<CustomerTab>('overview');
  const [bookings, setBookings] = useState<BookingDto[]>([]);
  const [payments, setPayments] = useState<PaymentDto[]>([]);
  const [paymentActionError, setPaymentActionError] = useState('');
  const [payingBookingId, setPayingBookingId] = useState<string | null>(null);
  const [savedHotels, setSavedHotels] = useState<HotelDto[]>([]);
  const [reviews, setReviews] = useState<ReviewDto[]>([]);
  const [inquiries, setInquiries] = useState<HotelInquiryDto[]>([]);
  const [profileName, setProfileName] = useState(user?.fullName ?? '');
  const [profilePhone, setProfilePhone] = useState(user?.phone ?? '');
  const [profileSavedMsg, setProfileSavedMsg] = useState('');

  const loadOverview = async (authToken: string) => {
    const res = await apiRequest<{
      bookings: BookingDto[];
      payments?: PaymentDto[];
      savedHotels: HotelDto[];
      reviews: ReviewDto[];
      inquiries?: HotelInquiryDto[];
    }>('/api/customer/overview', { token: authToken });
    setBookings(res.bookings);
    setPayments(res.payments ?? []);
    setSavedHotels(res.savedHotels);
    setReviews(res.reviews);
    setInquiries(res.inquiries ?? []);
  };

  useEffect(() => {
    if (token) {
      void loadOverview(token);
    }
  }, [token]);

  useEffect(() => {
    if (user) {
      setProfileName(user.fullName);
      setProfilePhone(user.phone ?? '');
    }
  }, [user]);

  const handleAuth = async (e: FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError('');
    setAuthNotice('');
    try {
      const result = await authenticateAccount({
        mode: authMode,
        email,
        password,
        fullName,
        phone,
        role: 'customer',
      });
      if (result.notice) {
        setAuthNotice(result.notice);
        setAuthMode('login');
      } else if (result.token && result.user) {
        setSession(result.token, result.user);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    if (!token) return;
    await apiRequest(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, {
      method: 'POST',
      token,
      body: { reason: 'Cancelled by traveler from account portal' },
    });
    await loadOverview(token);
  };

  const handleSafepayCheckout = async (bookingId: string) => {
    if (!token) return;
    setPayingBookingId(bookingId);
    setPaymentActionError('');
    try {
      const res = await apiRequest<{
        paymentSession: { checkoutUrl?: string; message: string };
      }>('/api/payments/safepay/session', {
        method: 'POST',
        token,
        body: { bookingId, forceNew: true },
      });
      if (res.paymentSession.checkoutUrl) {
        window.location.assign(res.paymentSession.checkoutUrl);
      } else {
        setPaymentActionError(res.paymentSession.message);
      }
    } catch (err) {
      setPaymentActionError(
        err instanceof Error ? err.message : 'Unable to start Safepay checkout.'
      );
    } finally {
      setPayingBookingId(null);
    }
  };

  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setProfileSavedMsg('');
    const res = await apiRequest<{ profile: UserProfile }>('/api/customer/profile', {
      method: 'PATCH',
      token,
      body: { fullName: profileName, phone: profilePhone },
    });
    if (res.profile) {
      setSession(token, res.profile);
    }
    setProfileSavedMsg('Profile preferences updated.');
  };

  if (!token || !user) {
    return (
      <section className="pt-28 pb-20 container-serenaire max-w-lg">
        <div className="surface-card p-6 sm:p-8 shadow-[var(--shadow-tinted)]">
          <div className="flex items-center gap-2 text-xs text-[var(--accent)] font-medium mb-2">
            <User className="w-4 h-4" aria-hidden="true" />
            <span>Traveler Account</span>
          </div>
          <h1 className="font-display text-3xl font-semibold">
            {authMode === 'login' ? 'Sign in to SERENAIRE' : 'Create traveler account'}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Manage reservations, hotel replies, saved Pakistani properties, and verified guest reviews.
          </p>

          <div className="mt-5 inline-flex p-1 rounded-full bg-[var(--surface-elevated)] border border-[var(--border)]">
            <button
              type="button"
              onClick={() => setAuthMode('login')}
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
              onClick={() => setAuthMode('register')}
              className={`px-4 py-1.5 text-xs font-medium rounded-full cursor-pointer ${
                authMode === 'register'
                  ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Register
            </button>
          </div>

          <form onSubmit={handleAuth} className="mt-5 space-y-3.5">
            {authMode === 'register' && (
              <>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Phone (+92 300 ...)"
                  className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm font-mono-tabular"
                />
              </>
            )}
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email Address"
              className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min. 8 characters)"
              className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
            />

            {authError && <p className="text-xs text-red-600">{authError}</p>}
            {authNotice && <p className="text-xs text-[var(--accent)]">{authNotice}</p>}

            <button
              type="submit"
              disabled={authLoading}
              className="btn-serenaire btn-serenaire-primary w-full"
            >
              {authLoading
                ? 'Please wait...'
                : authMode === 'login'
                ? 'Sign In'
                : 'Create Account'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  return (
    <section className="pt-24 pb-20">
      <div className="container-serenaire">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[var(--border)]">
          <div>
            <p className="text-xs text-[var(--text-secondary)]">
              Traveler Dashboard · {user.email}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold mt-1">
              Welcome, {user.fullName}
            </h1>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate('/explore')}
              className="btn-serenaire btn-serenaire-ghost text-xs"
            >
              Discover Hotels
            </button>
            <button
              type="button"
              onClick={logout}
              className="btn-serenaire btn-serenaire-ghost text-xs"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-6 flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap gap-2 pb-1">
          {(
            [
              ['overview', 'Overview'],
              ['bookings', `My Bookings (${bookings.length})`],
              ['payments', `Payment History (${payments.length})`],
              ['inquiries', `Hotel Inquiries (${inquiries.length})`],
              ['saved', `Saved Hotels (${savedHotels.length})`],
              ['reviews', `My Reviews (${reviews.length})`],
              ['profile', 'Profile & Security'],
            ] as [CustomerTab, string][]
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
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
              <div className="surface-card p-6">
                <p className="text-xs text-[var(--text-secondary)]">Total Reservations</p>
                <p className="font-mono-tabular text-3xl font-bold mt-2">{bookings.length}</p>
              </div>
              <div className="surface-card p-6">
                <p className="text-xs text-[var(--text-secondary)]">Hotel Inquiries</p>
                <p className="font-mono-tabular text-3xl font-bold mt-2">{inquiries.length}</p>
              </div>
              <div className="surface-card p-6">
                <p className="text-xs text-[var(--text-secondary)]">Saved Stays</p>
                <p className="font-mono-tabular text-3xl font-bold mt-2">{savedHotels.length}</p>
              </div>
              <div className="surface-card p-6">
                <p className="text-xs text-[var(--text-secondary)]">Published Reviews</p>
                <p className="font-mono-tabular text-3xl font-bold mt-2">{reviews.length}</p>
              </div>
            </div>
          )}

          {tab === 'bookings' && (
            <div className="space-y-4">
              {bookings.length === 0 ? (
                <div className="surface-card p-10 text-center">
                  <p className="text-sm text-[var(--text-secondary)]">
                    You have no reservations yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('/explore')}
                    className="btn-serenaire btn-serenaire-primary mt-4 text-xs"
                  >
                    Explore Hotels
                  </button>
                </div>
              ) : (
                bookings.map((b) => (
                  <div
                    key={b.id}
                    className="surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <p className="font-mono-tabular text-xs text-[var(--accent)] font-semibold">
                        {b.bookingReference} · {b.bookingStatus.toUpperCase()}
                      </p>
                      <h3 className="font-semibold text-lg font-sans mt-0.5">{b.roomTypeName}</h3>
                      <p className="text-xs text-[var(--text-secondary)] mt-1 font-mono-tabular">
                        {formatShortDate(b.checkInDate, locale)} → {formatShortDate(b.checkOutDate, locale)} · {b.nights} nights · {b.roomsCount} room(s)
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="text-end">
                        <p className="font-mono-tabular text-base font-bold">
                          {formatPkr(b.totalPkr, locale)}
                        </p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Payment: {b.paymentStatus}
                        </p>
                      </div>
                      {b.bookingStatus !== 'cancelled' &&
                        (b.paymentStatus === 'pending' || b.paymentStatus === 'failed') && (
                          <button
                            type="button"
                            disabled={payingBookingId === b.id}
                            onClick={() => void handleSafepayCheckout(b.id)}
                            className="btn-serenaire btn-serenaire-primary !py-2 !px-3.5 text-xs"
                          >
                            <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {payingBookingId === b.id
                                ? 'Redirecting...'
                                : b.paymentStatus === 'failed'
                                ? 'Retry Safepay'
                                : 'Pay with Safepay'}
                            </span>
                          </button>
                        )}
                      {b.bookingStatus !== 'cancelled' && b.bookingStatus !== 'checked_out' && (
                        <button
                          type="button"
                          onClick={() => handleCancelBooking(b.id)}
                          className="btn-serenaire btn-serenaire-ghost !py-2 !px-3.5 text-xs"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
              {paymentActionError && (
                <p className="text-xs text-red-600">{paymentActionError}</p>
              )}
            </div>
          )}

          {tab === 'payments' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="surface-card p-5">
                  <p className="text-xs text-[var(--text-secondary)]">Total Paid</p>
                  <p className="font-mono-tabular text-2xl font-bold mt-1">
                    {formatPkr(
                      payments
                        .filter((p) => p.status === 'paid')
                        .reduce((sum, p) => sum + p.amountPkr, 0),
                      locale
                    )}
                  </p>
                </div>
                <div className="surface-card p-5">
                  <p className="text-xs text-[var(--text-secondary)]">Pending / Unpaid</p>
                  <p className="font-mono-tabular text-2xl font-bold mt-1">
                    {payments.filter((p) => p.status === 'pending' || p.status === 'failed').length}
                  </p>
                </div>
                <div className="surface-card p-5">
                  <p className="text-xs text-[var(--text-secondary)]">Refunded</p>
                  <p className="font-mono-tabular text-2xl font-bold mt-1">
                    {formatPkr(
                      payments
                        .filter((p) => p.status === 'refunded')
                        .reduce((sum, p) => sum + (p.refundedAmountPkr ?? p.amountPkr), 0),
                      locale
                    )}
                  </p>
                </div>
              </div>

              {paymentActionError && (
                <p className="text-xs text-red-600">{paymentActionError}</p>
              )}

              {payments.length === 0 ? (
                <div className="surface-card p-10 text-center text-sm text-[var(--text-secondary)]">
                  No payment records yet. Reservations paid via Safepay or Pay-at-Hotel appear here.
                </div>
              ) : (
                <div className="space-y-4">
                  {payments.map((p) => (
                    <div key={p.id} className="surface-card p-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <p className="font-mono-tabular text-xs text-[var(--accent)] font-semibold">
                            {p.bookingReference} · {p.provider.toUpperCase()} ({p.environment ?? 'sandbox'}) ·{' '}
                            {p.status.toUpperCase()}
                          </p>
                          <h3 className="font-semibold text-base font-sans mt-0.5">
                            {p.hotelName || 'SERENAIRE Property'}
                            {p.roomTypeName ? ` · ${p.roomTypeName}` : ''}
                          </h3>
                          <p className="text-xs text-[var(--text-secondary)] font-mono-tabular mt-1">
                            {p.providerReference ? `Transaction ID: ${p.providerReference} · ` : ''}
                            Created {formatShortDate(p.createdAt, locale)}
                            {p.paidAt ? ` · Paid ${formatShortDate(p.paidAt, locale)}` : ''}
                            {p.refundedAt ? ` · Refunded ${formatShortDate(p.refundedAt, locale)}` : ''}
                          </p>
                          {p.failureReason && (
                            <p className="text-xs text-red-600 mt-1">{p.failureReason}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-end">
                            <p className="font-mono-tabular text-lg font-bold">
                              {formatPkr(p.amountPkr, locale)}
                            </p>
                            {p.subtotalPkr !== undefined && p.taxPkr !== undefined && (
                              <p className="text-[11px] text-[var(--text-secondary)] font-mono-tabular">
                                Room {formatPkr(p.subtotalPkr, locale)} + Tax {formatPkr(p.taxPkr, locale)}
                              </p>
                            )}
                          </div>
                          {p.bookingStatus !== 'cancelled' &&
                            (p.status === 'pending' || p.status === 'failed') && (
                              <button
                                type="button"
                                disabled={payingBookingId === p.bookingId}
                                onClick={() => void handleSafepayCheckout(p.bookingId)}
                                className="btn-serenaire btn-serenaire-primary !py-2 !px-3.5 text-xs"
                              >
                                <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>
                                  {payingBookingId === p.bookingId
                                    ? 'Redirecting...'
                                    : p.status === 'failed'
                                    ? 'Retry Safepay'
                                    : 'Complete Payment'}
                                </span>
                              </button>
                            )}
                        </div>
                      </div>

                      {p.transactions && p.transactions.length > 0 && (
                        <div className="pt-3 border-t border-[var(--border)] space-y-1.5">
                          <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                            Gateway Attempts & Events
                          </p>
                          {p.transactions.map((tx) => (
                            <div
                              key={tx.id}
                              className="text-xs font-mono-tabular flex flex-wrap justify-between gap-2 text-[var(--text-secondary)]"
                            >
                              <span>
                                {tx.status.toUpperCase()} · {tx.eventType ?? 'session'} · Ref:{' '}
                                {tx.providerReference}
                              </span>
                              <span>
                                {formatPkr(tx.amountPkr, locale)} · {formatShortDate(tx.createdAt, locale)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'inquiries' && (
            <div className="space-y-4">
              {inquiries.length === 0 ? (
                <div className="surface-card p-10 text-center text-sm text-[var(--text-secondary)]">
                  You have not sent any direct hotel inquiries yet. Open any hotel listing to message their front desk directly.
                </div>
              ) : (
                inquiries.map((inq) => (
                  <div key={inq.id} className="surface-card p-5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                      <span className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                        {inq.hotelName}
                      </span>
                      <span className="font-mono-tabular">
                        {inq.status.toUpperCase()} · {formatShortDate(inq.createdAt, locale)}
                      </span>
                    </div>
                    <p className="text-sm">{inq.message}</p>
                    {inq.ownerReply ? (
                      <div className="p-3 rounded-[8px] bg-[var(--surface-sage)] text-xs">
                        <strong>Hotel Desk Reply:</strong> {inq.ownerReply}
                      </div>
                    ) : (
                      <p className="text-xs text-[var(--text-secondary)]">
                        Awaiting hotel front desk response.
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'saved' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {savedHotels.length === 0 ? (
                <div className="md:col-span-3 surface-card p-10 text-center text-sm text-[var(--text-secondary)]">
                  Bookmark any hotel while browsing to save it here.
                </div>
              ) : (
                savedHotels.map((h) => <HotelCard key={h.id} hotel={h} />)
              )}
            </div>
          )}

          {tab === 'reviews' && (
            <div className="space-y-4">
              {reviews.length === 0 ? (
                <div className="surface-card p-10 text-center text-sm text-[var(--text-secondary)]">
                  You have not submitted any hotel reviews yet.
                </div>
              ) : (
                reviews.map((r) => (
                  <div key={r.id} className="surface-card p-5">
                    <p className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                      Overall ★ {r.overallRating}.0 · Food {r.foodRating}.0 · Status: {r.moderationStatus}
                    </p>
                    <h3 className="font-semibold text-base mt-1 font-sans">{r.title}</h3>
                    <p className="text-sm text-[var(--text-secondary)] mt-1">{r.comment}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'profile' && (
            <div className="surface-card p-6 max-w-lg">
              <div className="flex items-center gap-2 text-xs text-[var(--accent)] mb-3">
                <Shield className="w-4 h-4" aria-hidden="true" />
                <span>Personal Information & Contact Details</span>
              </div>
              <form onSubmit={handleProfileSave} className="space-y-3.5">
                <label className="block text-xs text-[var(--text-secondary)]">
                  Full Name
                  <input
                    type="text"
                    required
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="mt-1 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                  />
                </label>
                <label className="block text-xs text-[var(--text-secondary)]">
                  Phone Number
                  <input
                    type="tel"
                    value={profilePhone}
                    onChange={(e) => setProfilePhone(e.target.value)}
                    className="mt-1 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm font-mono-tabular"
                  />
                </label>
                {profileSavedMsg && (
                  <p className="text-xs text-[var(--accent)]">{profileSavedMsg}</p>
                )}
                <button type="submit" className="btn-serenaire btn-serenaire-primary text-xs">
                  Save Changes
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
