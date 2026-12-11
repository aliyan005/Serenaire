import { useEffect, useState, type FormEvent } from 'react';
import { ShieldAlert, Sidebar } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest, formatPkr, formatShortDate } from '../lib/api';
import { authenticateAdmin, sendPasswordResetEmail } from '../lib/authClient';
import type {
  BookingDto,
  DestinationDto,
  HotelDto,
  PaymentAuditLogDto,
  PaymentDto,
  PaymentTransactionDto,
  ReviewDto,
} from '../types/api';

type AdminSection =
  | 'overview'
  | 'hotels'
  | 'owners'
  | 'customers'
  | 'bookings'
  | 'payments'
  | 'commissions'
  | 'reviews'
  | 'destinations'
  | 'messages'
  | 'settings'
  | 'audit';

interface AdminOverviewResponse {
  metrics: {
    totalCustomers: number;
    totalOwners: number;
    totalProperties: number;
    approvedProperties: number;
    pendingApprovals: number;
    suspendedProperties: number;
    totalBookings: number;
    successfulBookings: number;
    cancelledBookings: number;
    grossBookingValuePkr: number;
    totalCommissionRevenuePkr: number;
    totalHotelNetEarningsPkr?: number;
    pendingSettlementsPkr: number;
    successfulPaymentsCount?: number;
    pendingPaymentsCount?: number;
    failedPaymentsCount?: number;
    refundedPaymentsCount?: number;
    totalPaidVolumePkr?: number;
  };
  destinationPopularity: {
    destinationId: string;
    name: string;
    hotelsCount: number;
    bookingsCount: number;
  }[];
}

interface OwnerDto {
  id: string;
  businessName: string;
  city: string;
  verificationStatus: string;
  verificationDocumentPath?: string;
}

interface CommissionRow {
  id: string;
  bookingId: string;
  eligibleAmountPkr: number;
  commissionRatePct: number;
  commissionAmountPkr: number;
  ownerNetPkr: number;
  status: string;
}

export function AdminPortalPage() {
  const { token, user, setSession, logout, locale } = useApp();
  const isAdmin = Boolean(
    user?.roles.some((r) => r === 'admin' || r === 'super_admin')
  );

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [forgotMode, setForgotMode] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [section, setSection] = useState<AdminSection>('overview');
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [hotels, setHotels] = useState<HotelDto[]>([]);
  const [owners, setOwners] = useState<OwnerDto[]>([]);
  const [customers, setCustomers] = useState<
    { id: string; fullName: string; email: string; isSuspended: boolean; bookingsCount: number }[]
  >([]);
  const [bookings, setBookings] = useState<BookingDto[]>([]);
  const [payments, setPayments] = useState<PaymentDto[]>([]);
  const [paymentTransactions, setPaymentTransactions] = useState<PaymentTransactionDto[]>([]);
  const [paymentAuditLogs, setPaymentAuditLogs] = useState<PaymentAuditLogDto[]>([]);
  const [paymentSummary, setPaymentSummary] = useState<{
    totalPaidVolumePkr: number;
    totalCommissionPkr: number;
    totalHotelEarningsPkr: number;
    totalRefundedPkr: number;
    counts: { paid: number; pending: number; failed: number; refunded: number; payAtHotel: number };
  } | null>(null);
  const [paymentFilter, setPaymentFilter] = useState<string>('all');
  const [paymentActionMsg, setPaymentActionMsg] = useState('');
  const [commissions, setCommissions] = useState<CommissionRow[]>([]);
  const [reviews, setReviews] = useState<ReviewDto[]>([]);
  const [destinations, setDestinations] = useState<DestinationDto[]>([]);
  const [messages, setMessages] = useState<
    { id: string; name: string; email: string; subject: string; message: string; createdAt: string }[]
  >([]);
  const [auditLogs, setAuditLogs] = useState<
    { id: string; action: string; targetTable: string; targetId: string; reason?: string; createdAt: string }[]
  >([]);

  // Settings form
  const [commissionPct, setCommissionPct] = useState(12);
  const [taxPct, setTaxPct] = useState(16);
  const [cancellationHours, setCancellationHours] = useState(48);
  const [settingsMsg, setSettingsMsg] = useState('');

  // New Destination form
  const [destName, setDestName] = useState('');
  const [destNameUr, setDestNameUr] = useState('');
  const [destSlug, setDestSlug] = useState('');
  const [destRegion, setDestRegion] = useState('Gilgit-Baltistan');
  const [destDesc, setDestDesc] = useState('');
  const [destMsg, setDestMsg] = useState('');

  const loadAdminData = async (authToken: string) => {
    const [ov, ht, ow, cust, bk, payRes, cm, rv, dt, msgs, logs, st] = await Promise.all([
      apiRequest<AdminOverviewResponse>('/api/admin/overview', { token: authToken }),
      apiRequest<{ hotels: HotelDto[] }>('/api/admin/hotels', { token: authToken }),
      apiRequest<{ owners: OwnerDto[] }>('/api/admin/owners', { token: authToken }),
      apiRequest<{ customers: typeof customers }>('/api/admin/customers', { token: authToken }),
      apiRequest<{ bookings: BookingDto[] }>('/api/admin/bookings', { token: authToken }),
      apiRequest<{
        payments: PaymentDto[];
        transactions?: PaymentTransactionDto[];
        paymentAuditLogs?: PaymentAuditLogDto[];
        summary?: typeof paymentSummary;
      }>('/api/admin/payments', { token: authToken }),
      apiRequest<{ commissions: CommissionRow[] }>('/api/admin/commissions', { token: authToken }),
      apiRequest<{ reviews: ReviewDto[] }>('/api/admin/reviews', { token: authToken }),
      apiRequest<{ destinations: DestinationDto[] }>('/api/admin/destinations', { token: authToken }),
      apiRequest<{ messages: typeof messages }>('/api/admin/contact-messages', { token: authToken }),
      apiRequest<{ auditLogs: typeof auditLogs }>('/api/admin/audit-logs', { token: authToken }),
      apiRequest<{
        settings: {
          commissionPercentage: number;
          taxPercentage: number;
          defaultCancellationHours: number;
        };
      }>('/api/admin/settings', { token: authToken }),
    ]);
    setOverview(ov);
    setHotels(ht.hotels);
    setOwners(ow.owners);
    setCustomers(cust.customers);
    setBookings(bk.bookings);
    setPayments(payRes.payments ?? []);
    setPaymentTransactions(payRes.transactions ?? []);
    setPaymentAuditLogs(payRes.paymentAuditLogs ?? []);
    setPaymentSummary(payRes.summary ?? null);
    setCommissions(cm.commissions);
    setReviews(rv.reviews);
    setDestinations(dt.destinations);
    setMessages(msgs.messages);
    setAuditLogs(logs.auditLogs);
    setCommissionPct(st.settings.commissionPercentage);
    setTaxPct(st.settings.taxPercentage);
    setCancellationHours(st.settings.defaultCancellationHours);
  };

  useEffect(() => {
    if (token && isAdmin) {
      void loadAdminData(token);
    }
  }, [token, isAdmin]);

  const handleAdminAuth = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    setAuthLoading(true);
    try {
      if (forgotMode) {
        await sendPasswordResetEmail(email);
        setAuthNotice('If an administrator account exists for that email, a password reset link has been sent.');
        return;
      }
      const res = await authenticateAdmin(email, password);
      setSession(res.token, res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleHotelDecision = async (
    hotelId: string,
    action: 'approve' | 'reject' | 'suspend' | 'reactivate'
  ) => {
    if (!token) return;
    await apiRequest(`/api/admin/hotels/${encodeURIComponent(hotelId)}/decision`, {
      method: 'POST',
      token,
      body: { action, reason: `Admin action: ${action}` },
    });
    await loadAdminData(token);
  };

  const handleOwnerDecision = async (
    ownerId: string,
    action: 'approve' | 'reject' | 'suspend'
  ) => {
    if (!token) return;
    await apiRequest(`/api/admin/owners/${encodeURIComponent(ownerId)}/decision`, {
      method: 'POST',
      token,
      body: { action, reason: `Owner verification: ${action}` },
    });
    await loadAdminData(token);
  };

  const handleToggleCustomerSuspension = async (customerId: string) => {
    if (!token) return;
    await apiRequest(
      `/api/admin/customers/${encodeURIComponent(customerId)}/toggle-suspension`,
      { method: 'POST', token }
    );
    await loadAdminData(token);
  };

  const handleRefundPayment = async (paymentId: string) => {
    if (!token) return;
    setPaymentActionMsg('');
    try {
      await apiRequest(`/api/admin/payments/${encodeURIComponent(paymentId)}/refund`, {
        method: 'POST',
        token,
        body: { reason: 'Refund processed from Executive Governance Console' },
      });
      setPaymentActionMsg('Refund processed and commission voided.');
      await loadAdminData(token);
    } catch (err) {
      setPaymentActionMsg(
        err instanceof Error ? err.message : 'Unable to process refund.'
      );
    }
  };

  const handleModerateReview = async (
    reviewId: string,
    status: 'approved' | 'hidden' | 'removed'
  ) => {
    if (!token) return;
    await apiRequest(`/api/admin/reviews/${encodeURIComponent(reviewId)}/moderate`, {
      method: 'POST',
      token,
      body: { status },
    });
    await loadAdminData(token);
  };

  const handleCreateDestination = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setDestMsg('');
    try {
      await apiRequest('/api/admin/destinations', {
        method: 'POST',
        token,
        body: {
          name: destName,
          nameUr: destNameUr || destName,
          slug:
            destSlug ||
            destName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''),
          region: destRegion,
          description: destDesc,
          descriptionUr: destDesc,
          bestSeason: 'May – October',
          travelInfo: 'Accessible via Karakoram Highway & regional flights.',
          latitude: 35.88,
          longitude: 74.46,
          isFeatured: false,
        },
      });
      setDestName('');
      setDestNameUr('');
      setDestSlug('');
      setDestDesc('');
      setDestMsg('Destination added to catalog and logged.');
      await loadAdminData(token);
    } catch (err) {
      setDestMsg(err instanceof Error ? err.message : 'Unable to add destination.');
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSettingsMsg('');
    await apiRequest('/api/admin/settings', {
      method: 'PATCH',
      token,
      body: {
        commissionPercentage: commissionPct,
        taxPercentage: taxPct,
        defaultCancellationHours: cancellationHours,
      },
    });
    setSettingsMsg('Platform governance rules updated and logged.');
    await loadAdminData(token);
  };

  if (!token || !isAdmin) {
    return (
      <section className="pt-28 pb-20 container-serenaire max-w-lg">
        <div className="surface-card p-6 sm:p-8 shadow-[var(--shadow-tinted)]">
          <div className="flex items-center gap-2 text-xs text-[var(--accent)] font-medium mb-2">
            <ShieldAlert className="w-4 h-4" aria-hidden="true" />
            <span>Executive Governance Console</span>
          </div>
          <h1 className="font-display text-3xl font-semibold">Administrator Sign In</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Sign in with your Supabase-verified administrator account. Administrator role and active status are enforced server-side.
          </p>

          {token && !isAdmin ? (
            <div className="mt-5 space-y-4">
              <p className="text-xs text-red-600">
                Your current account ({user?.email}) does not have active administrator privileges.
              </p>
              <button
                type="button"
                onClick={logout}
                className="btn-serenaire btn-serenaire-primary w-full"
              >
                Sign Out &amp; Switch Account
              </button>
            </div>
          ) : (
            <form onSubmit={handleAdminAuth} className="mt-5 space-y-3.5">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Administrator Email"
                className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
              />
              {!forgotMode && (
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Administrator Password"
                  className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                />
              )}
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setForgotMode((v) => !v);
                    setAuthError('');
                    setAuthNotice('');
                  }}
                  className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
                >
                  {forgotMode ? 'Back to Sign In' : 'Forgot password?'}
                </button>
              </div>
              {authError && <p className="text-xs text-red-600">{authError}</p>}
              {authNotice && <p className="text-xs text-[var(--accent)]">{authNotice}</p>}
              <button
                type="submit"
                disabled={authLoading}
                className="btn-serenaire btn-serenaire-primary w-full"
              >
                {authLoading
                  ? 'Please wait...'
                  : forgotMode
                  ? 'Send Reset Link'
                  : 'Enter Admin Console'}
              </button>
            </form>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="pt-20 pb-20">
      <div className="container-serenaire">
        <div className="flex items-center justify-between gap-4 py-5 border-b border-[var(--border)]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="icon-btn hidden lg:inline-flex"
              aria-label="Toggle admin sidebar"
            >
              <Sidebar className="w-4 h-4" />
            </button>
            <div>
              <p className="text-xs text-[var(--text-secondary)]">SERENAIRE Governance</p>
              <h1 className="font-display text-2xl font-semibold">Executive Console</h1>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="btn-serenaire btn-serenaire-ghost !py-2 !px-4 text-xs"
          >
            Sign Out
          </button>
        </div>

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Mobile / Tablet horizontal nav strip */}
          <div className="lg:hidden flex flex-nowrap overflow-x-auto no-scrollbar gap-2 pb-1">
            {(
              [
                ['overview', 'Overview'],
                ['hotels', `Hotels (${hotels.length})`],
                ['owners', `Owners (${owners.length})`],
                ['customers', `Customers (${customers.length})`],
                ['bookings', `Bookings (${bookings.length})`],
                ['payments', `Payments (${payments.length})`],
                ['commissions', `Commissions (${commissions.length})`],
                ['reviews', `Reviews (${reviews.length})`],
                ['destinations', `Destinations (${destinations.length})`],
                ['messages', `Inbox (${messages.length})`],
                ['settings', 'Settings'],
                ['audit', `Audit (${auditLogs.length})`],
              ] as [AdminSection, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSection(key)}
                className={`btn-serenaire !py-2 !px-3.5 text-xs shrink-0 ${
                  section === key ? 'btn-serenaire-primary' : 'btn-serenaire-ghost'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {sidebarOpen && (
            <aside className="hidden lg:block lg:col-span-3 surface-card p-3 space-y-1">
              {(
                [
                  ['overview', 'Overview'],
                  ['hotels', `Hotels (${hotels.length})`],
                  ['owners', `Owners (${owners.length})`],
                  ['customers', `Customers (${customers.length})`],
                  ['bookings', `Bookings (${bookings.length})`],
                  ['payments', `Payments (${payments.length})`],
                  ['commissions', `Commissions (${commissions.length})`],
                  ['reviews', `Reviews (${reviews.length})`],
                  ['destinations', `Destinations (${destinations.length})`],
                  ['messages', `Support Inbox (${messages.length})`],
                  ['settings', 'Platform Settings'],
                  ['audit', `Audit Logs (${auditLogs.length})`],
                ] as [AdminSection, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSection(key)}
                  className={`w-full text-start px-3.5 py-2.5 rounded-[8px] text-sm font-medium cursor-pointer transition-colors ${
                    section === key
                      ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </aside>
          )}

          <div className={sidebarOpen ? 'lg:col-span-9' : 'lg:col-span-12'}>
            {section === 'overview' && overview && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
                  <div className="surface-card p-4 sm:p-5 min-w-0">
                    <p className="text-xs text-[var(--text-secondary)]">Approved Hotels</p>
                    <p className="font-mono-tabular text-xl sm:text-2xl font-bold mt-1">
                      {overview.metrics.approvedProperties} / {overview.metrics.totalProperties}
                    </p>
                  </div>
                  <div className="surface-card p-4 sm:p-5 min-w-0">
                    <p className="text-xs text-[var(--text-secondary)]">Pending Approvals</p>
                    <p className="font-mono-tabular text-xl sm:text-2xl font-bold mt-1">
                      {overview.metrics.pendingApprovals}
                    </p>
                  </div>
                  <div className="surface-card p-4 sm:p-5 min-w-0">
                    <p className="text-xs text-[var(--text-secondary)]">Total Bookings</p>
                    <p className="font-mono-tabular text-xl sm:text-2xl font-bold mt-1">
                      {overview.metrics.totalBookings}
                    </p>
                  </div>
                  <div className="surface-card p-4 sm:p-5 min-w-0">
                    <p className="text-xs text-[var(--text-secondary)]">Commission Revenue</p>
                    <p className="font-mono-tabular text-base sm:text-xl font-bold mt-1 break-words">
                      {formatPkr(overview.metrics.totalCommissionRevenuePkr, locale)}
                    </p>
                  </div>
                </div>

                <div className="surface-card p-5 sm:p-6">
                  <h2 className="font-display text-xl font-semibold mb-4">
                    Destination Inventory & Demand
                  </h2>
                  <div className="space-y-3">
                    {overview.destinationPopularity.map((d) => (
                      <div key={d.destinationId} className="grid grid-cols-12 items-center gap-2 sm:gap-3 text-sm">
                        <span className="col-span-4 font-medium truncate">{d.name}</span>
                        <div className="col-span-5 sm:col-span-6 h-2 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                          <div
                            className="h-full bg-[var(--accent)]"
                            style={{
                              width: `${Math.min(100, d.hotelsCount * 25 + d.bookingsCount * 10)}%`,
                            }}
                          />
                        </div>
                        <span className="col-span-3 sm:col-span-2 text-end font-mono-tabular text-xs text-[var(--text-secondary)] whitespace-nowrap">
                          {d.hotelsCount} hotels
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {section === 'hotels' && (
              <div className="space-y-3">
                {hotels.map((h) => (
                  <div
                    key={h.id}
                    className="surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-xs text-[var(--accent)] font-medium">
                        {h.status.toUpperCase()} · {h.city} · {h.category}
                      </p>
                      <h3 className="font-display text-xl font-semibold mt-0.5">{h.name}</h3>
                      <p className="text-xs text-[var(--text-secondary)] font-mono-tabular">
                        Starting {formatPkr(h.startingPricePkr, locale)} · {h.phone}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {h.status !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => handleHotelDecision(h.id, 'approve')}
                          className="btn-serenaire btn-serenaire-primary !py-1.5 !px-3.5 text-xs"
                        >
                          Approve
                        </button>
                      )}
                      {h.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => handleHotelDecision(h.id, 'reject')}
                          className="btn-serenaire btn-serenaire-ghost !py-1.5 !px-3.5 text-xs"
                        >
                          Reject
                        </button>
                      )}
                      {!h.isSuspended ? (
                        <button
                          type="button"
                          onClick={() => handleHotelDecision(h.id, 'suspend')}
                          className="btn-serenaire btn-serenaire-ghost !py-1.5 !px-3.5 text-xs"
                        >
                          Suspend
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleHotelDecision(h.id, 'reactivate')}
                          className="btn-serenaire btn-serenaire-primary !py-1.5 !px-3.5 text-xs"
                        >
                          Reactivate
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {section === 'owners' && (
              <div className="space-y-3">
                {owners.map((ow) => (
                  <div
                    key={ow.id}
                    className="surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-xs text-[var(--accent)] font-medium">
                        {ow.verificationStatus.toUpperCase()} · {ow.city}
                      </p>
                      <h3 className="font-display text-xl font-semibold mt-0.5">
                        {ow.businessName}
                      </h3>
                      {ow.verificationDocumentPath && (
                        <p className="text-xs text-[var(--text-secondary)] font-mono-tabular">
                          Doc Ref: {ow.verificationDocumentPath}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {ow.verificationStatus !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => handleOwnerDecision(ow.id, 'approve')}
                          className="btn-serenaire btn-serenaire-primary !py-1.5 !px-3.5 text-xs"
                        >
                          Verify Owner
                        </button>
                      )}
                      {ow.verificationStatus === 'pending' && (
                        <button
                          type="button"
                          onClick={() => handleOwnerDecision(ow.id, 'reject')}
                          className="btn-serenaire btn-serenaire-ghost !py-1.5 !px-3.5 text-xs"
                        >
                          Reject
                        </button>
                      )}
                      {ow.verificationStatus !== 'suspended' && (
                        <button
                          type="button"
                          onClick={() => handleOwnerDecision(ow.id, 'suspend')}
                          className="btn-serenaire btn-serenaire-ghost !py-1.5 !px-3.5 text-xs"
                        >
                          Suspend
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {section === 'customers' && (
              <div className="surface-card overflow-x-auto">
                <table className="w-full text-sm text-start">
                  <thead className="border-b border-[var(--border)] text-xs text-[var(--text-secondary)]">
                    <tr>
                      <th className="p-4 text-start">Name</th>
                      <th className="p-4 text-start">Email</th>
                      <th className="p-4 text-end">Bookings</th>
                      <th className="p-4 text-end">Status</th>
                      <th className="p-4 text-end">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {customers.map((c) => (
                      <tr key={c.id}>
                        <td className="p-4 font-medium">{c.fullName}</td>
                        <td className="p-4 text-[var(--text-secondary)]">{c.email}</td>
                        <td className="p-4 text-end font-mono-tabular">{c.bookingsCount}</td>
                        <td className="p-4 text-end text-xs">
                          {c.isSuspended ? 'Suspended' : 'Active'}
                        </td>
                        <td className="p-4 text-end">
                          <button
                            type="button"
                            onClick={() => handleToggleCustomerSuspension(c.id)}
                            className="btn-serenaire btn-serenaire-ghost !py-1 !px-3 text-xs"
                          >
                            {c.isSuspended ? 'Reactivate' : 'Suspend'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {section === 'bookings' && (
              <div className="space-y-3">
                {bookings.length === 0 ? (
                  <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
                    No reservations recorded yet.
                  </div>
                ) : (
                  bookings.map((b) => (
                    <div key={b.id} className="surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                      <div className="min-w-0">
                        <p className="font-mono-tabular text-xs text-[var(--accent)]">
                          {b.bookingReference} · {b.bookingStatus.toUpperCase()}
                        </p>
                        <h3 className="font-semibold text-base font-sans">
                          {b.guestName} · {b.roomTypeName}
                        </h3>
                        <p className="text-xs text-[var(--text-secondary)] font-mono-tabular">
                          {b.checkInDate} → {b.checkOutDate} · {b.paymentMethod} ({b.paymentStatus})
                        </p>
                      </div>
                      <p className="font-mono-tabular font-bold shrink-0">
                        {formatPkr(b.totalPkr, locale)}
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}

            {section === 'payments' && (
              <div className="space-y-6">
                {paymentSummary && (
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    <div className="surface-card p-4 sm:p-5">
                      <p className="text-xs text-[var(--text-secondary)]">Paid Volume</p>
                      <p className="font-mono-tabular text-lg sm:text-xl font-bold mt-1">
                        {formatPkr(paymentSummary.totalPaidVolumePkr, locale)}
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)] mt-1 font-mono-tabular">
                        {paymentSummary.counts.paid} paid · {paymentSummary.counts.pending} pending
                      </p>
                    </div>
                    <div className="surface-card p-4 sm:p-5">
                      <p className="text-xs text-[var(--text-secondary)]">SERENAIRE Commission</p>
                      <p className="font-mono-tabular text-lg sm:text-xl font-bold mt-1 text-[var(--accent)]">
                        {formatPkr(paymentSummary.totalCommissionPkr, locale)}
                      </p>
                    </div>
                    <div className="surface-card p-4 sm:p-5">
                      <p className="text-xs text-[var(--text-secondary)]">Hotel Net Earnings</p>
                      <p className="font-mono-tabular text-lg sm:text-xl font-bold mt-1">
                        {formatPkr(paymentSummary.totalHotelEarningsPkr, locale)}
                      </p>
                    </div>
                    <div className="surface-card p-4 sm:p-5">
                      <p className="text-xs text-[var(--text-secondary)]">Refunded / Failed</p>
                      <p className="font-mono-tabular text-lg sm:text-xl font-bold mt-1">
                        {formatPkr(paymentSummary.totalRefundedPkr, locale)}
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)] mt-1 font-mono-tabular">
                        {paymentSummary.counts.refunded} refunded · {paymentSummary.counts.failed} failed
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {(['all', 'paid', 'pending', 'failed', 'refunded', 'pay_at_hotel'] as const).map(
                    (statusOpt) => (
                      <button
                        key={statusOpt}
                        type="button"
                        onClick={() => setPaymentFilter(statusOpt)}
                        className={`btn-serenaire !py-1.5 !px-3.5 text-xs ${
                          paymentFilter === statusOpt
                            ? 'btn-serenaire-primary'
                            : 'btn-serenaire-ghost'
                        }`}
                      >
                        {statusOpt === 'all' ? 'All' : statusOpt.toUpperCase()}
                      </button>
                    )
                  )}
                </div>

                {paymentActionMsg && (
                  <p className="text-xs text-[var(--accent)] font-medium">{paymentActionMsg}</p>
                )}

                <div className="space-y-3">
                  {payments.filter((p) => paymentFilter === 'all' || p.status === paymentFilter).length === 0 ? (
                    <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
                      No payment records match this filter.
                    </div>
                  ) : (
                    payments
                      .filter((p) => paymentFilter === 'all' || p.status === paymentFilter)
                      .map((p) => (
                        <div
                          key={p.id}
                          className="surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="font-mono-tabular text-xs text-[var(--accent)] font-semibold">
                              {p.bookingReference} · {p.provider.toUpperCase()} ({p.environment ?? 'sandbox'}) ·{' '}
                              {p.status.toUpperCase()}
                            </p>
                            <h3 className="font-semibold text-base font-sans">
                              {p.hotelName || 'SERENAIRE Property'}
                              {p.guestName ? ` · ${p.guestName}` : ''}
                            </h3>
                            <p className="text-xs text-[var(--text-secondary)] font-mono-tabular break-all">
                              {p.providerReference ? `Gateway Ref: ${p.providerReference} · ` : ''}
                              Commission: {formatPkr(p.commissionAmountPkr ?? 0, locale)} · Hotel Net:{' '}
                              {formatPkr(p.hotelEarningsPkr ?? 0, locale)}
                            </p>
                            {p.failureReason && (
                              <p className="text-xs text-red-600">{p.failureReason}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <div className="text-end">
                              <p className="font-mono-tabular font-bold text-base">
                                {formatPkr(p.amountPkr, locale)}
                              </p>
                              <p className="text-[11px] text-[var(--text-secondary)] font-mono-tabular">
                                {formatShortDate(p.paidAt || p.createdAt, locale)}
                              </p>
                            </div>
                            {p.status === 'paid' && (
                              <button
                                type="button"
                                onClick={() => void handleRefundPayment(p.id)}
                                className="btn-serenaire btn-serenaire-ghost !py-1.5 !px-3 text-xs"
                              >
                                Refund
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                  )}
                </div>

                {paymentTransactions.length > 0 && (
                  <div className="surface-card p-5 space-y-3">
                    <h2 className="font-display text-xl font-semibold">
                      Gateway Transaction & Webhook Log ({paymentTransactions.length})
                    </h2>
                    <div className="divide-y divide-[var(--border)]">
                      {paymentTransactions.slice(0, 25).map((tx) => (
                        <div
                          key={tx.id}
                          className="py-2.5 text-xs font-mono-tabular flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-[var(--text-primary)]">
                              {tx.bookingReference} · {tx.status.toUpperCase()}
                            </span>
                            <span className="text-[var(--text-secondary)] ms-2 break-all">
                              {tx.eventType ?? 'session'} · Ref: {tx.providerReference} ·{' '}
                              {tx.signatureVerified ? 'Signature Verified' : 'Initiated'}
                            </span>
                          </div>
                          <span className="shrink-0">
                            {formatPkr(tx.amountPkr, locale)} · {formatShortDate(tx.createdAt, locale)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {paymentAuditLogs.length > 0 && (
                  <div className="surface-card p-5 space-y-3">
                    <h2 className="font-display text-xl font-semibold">
                      Immutable Payment Audit Logs ({paymentAuditLogs.length})
                    </h2>
                    <div className="divide-y divide-[var(--border)]">
                      {paymentAuditLogs.slice(0, 25).map((log) => (
                        <div
                          key={log.id}
                          className="py-2 text-xs font-mono-tabular flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <span className="break-all">
                            <strong>{log.action}</strong> ({log.actorType})
                            {log.previousStatus && log.newStatus
                              ? ` · ${log.previousStatus} → ${log.newStatus}`
                              : ''}
                          </span>
                          <span className="text-[var(--text-secondary)] shrink-0">
                            {log.amountPkr ? `${formatPkr(log.amountPkr, locale)} · ` : ''}
                            {formatShortDate(log.createdAt, locale)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {section === 'commissions' && (
              <div className="space-y-3">
                {commissions.length === 0 ? (
                  <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
                    No commission entries recorded yet.
                  </div>
                ) : (
                  commissions.map((c) => (
                    <div key={c.id} className="surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 text-sm">
                      <div>
                        <p className="font-mono-tabular text-xs text-[var(--accent)]">
                          {c.status.toUpperCase()} · {c.commissionRatePct}% fee
                        </p>
                        <p className="font-mono-tabular text-xs text-[var(--text-secondary)] mt-1">
                          Eligible: {formatPkr(c.eligibleAmountPkr, locale)} · Owner Net:{' '}
                          {formatPkr(c.ownerNetPkr, locale)}
                        </p>
                      </div>
                      <p className="font-mono-tabular font-bold shrink-0">
                        {formatPkr(c.commissionAmountPkr, locale)}
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}

            {section === 'reviews' && (
              <div className="space-y-3">
                {reviews.length === 0 ? (
                  <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
                    No guest reviews posted yet.
                  </div>
                ) : (
                  reviews.map((r) => (
                    <div
                      key={r.id}
                      className="surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div>
                        <p className="font-mono-tabular text-xs text-[var(--accent)]">
                          {r.moderationStatus.toUpperCase()} · ★ {r.overallRating}.0 · {r.customerName}
                        </p>
                        <h3 className="font-semibold text-base font-sans mt-0.5">{r.title}</h3>
                        <p className="text-sm text-[var(--text-secondary)]">{r.comment}</p>
                      </div>
                      <div className="flex flex-wrap gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleModerateReview(r.id, 'approved')}
                          className="btn-serenaire btn-serenaire-primary !py-1.5 !px-3 text-xs"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleModerateReview(r.id, 'hidden')}
                          className="btn-serenaire btn-serenaire-ghost !py-1.5 !px-3 text-xs"
                        >
                          Hide
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {section === 'destinations' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-7 space-y-2.5">
                  {destinations.map((d) => (
                    <div key={d.id} className="surface-card p-4 flex justify-between items-center">
                      <div>
                        <p className="text-xs text-[var(--accent)]">{d.region}</p>
                        <h3 className="font-display text-lg font-semibold">{d.name}</h3>
                      </div>
                      <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                        {d.slug}
                      </span>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={handleCreateDestination}
                  className="lg:col-span-5 surface-card p-5 space-y-3"
                >
                  <h2 className="font-display text-xl font-semibold">Add Destination</h2>
                  <input
                    type="text"
                    required
                    value={destName}
                    onChange={(e) => setDestName(e.target.value)}
                    placeholder="Destination Name (e.g. Ziarat)"
                    className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={destNameUr}
                    onChange={(e) => setDestNameUr(e.target.value)}
                    placeholder="Urdu Name (optional)"
                    className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={destSlug}
                    onChange={(e) => setDestSlug(e.target.value)}
                    placeholder="URL slug (e.g. ziarat)"
                    className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm font-mono-tabular"
                  />
                  <input
                    type="text"
                    required
                    value={destRegion}
                    onChange={(e) => setDestRegion(e.target.value)}
                    placeholder="Region / Province"
                    className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                  />
                  <textarea
                    required
                    rows={3}
                    value={destDesc}
                    onChange={(e) => setDestDesc(e.target.value)}
                    placeholder="Editorial description..."
                    className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                  />
                  {destMsg && <p className="text-xs text-[var(--accent)]">{destMsg}</p>}
                  <button type="submit" className="btn-serenaire btn-serenaire-primary text-xs w-full">
                    Create Destination
                  </button>
                </form>
              </div>
            )}

            {section === 'messages' && (
              <div className="space-y-3">
                {messages.length === 0 ? (
                  <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
                    No contact form submissions yet.
                  </div>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className="surface-card p-5">
                      <p className="text-xs text-[var(--text-secondary)]">
                        {m.name} ({m.email}) · {formatShortDate(m.createdAt, locale)}
                      </p>
                      <h3 className="font-semibold text-base font-sans mt-1">{m.subject}</h3>
                      <p className="text-sm text-[var(--text-secondary)] mt-1">{m.message}</p>
                    </div>
                  ))
                )}
              </div>
            )}

            {section === 'settings' && (
              <form onSubmit={handleSaveSettings} className="surface-card p-6 max-w-md space-y-4">
                <h2 className="font-display text-2xl font-semibold">Platform Governance Rules</h2>
                <label className="block text-xs text-[var(--text-secondary)]">
                  Commission Percentage (%)
                  <input
                    type="number"
                    min={0}
                    max={40}
                    step="0.5"
                    value={commissionPct}
                    onChange={(e) => setCommissionPct(Number(e.target.value))}
                    className="mt-1 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm font-mono-tabular"
                  />
                </label>
                <label className="block text-xs text-[var(--text-secondary)]">
                  Hospitality Tax Percentage (%)
                  <input
                    type="number"
                    min={0}
                    max={30}
                    step="0.5"
                    value={taxPct}
                    onChange={(e) => setTaxPct(Number(e.target.value))}
                    className="mt-1 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm font-mono-tabular"
                  />
                </label>
                <label className="block text-xs text-[var(--text-secondary)]">
                  Default Free Cancellation Window (hours)
                  <input
                    type="number"
                    min={0}
                    max={168}
                    value={cancellationHours}
                    onChange={(e) => setCancellationHours(Number(e.target.value))}
                    className="mt-1 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm font-mono-tabular"
                  />
                </label>
                {settingsMsg && <p className="text-xs text-[var(--accent)]">{settingsMsg}</p>}
                <button type="submit" className="btn-serenaire btn-serenaire-primary text-xs">
                  Save Platform Rules
                </button>
              </form>
            )}

            {section === 'audit' && (
              <div className="surface-card p-5 space-y-3">
                <h2 className="font-display text-xl font-semibold">Immutable Audit Trail</h2>
                {auditLogs.length === 0 ? (
                  <p className="text-sm text-[var(--text-secondary)]">
                    No administrative actions recorded in this session yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border)]">
                    {auditLogs.map((log) => (
                      <div key={log.id} className="py-3 text-xs flex flex-col sm:flex-row justify-between gap-1.5 sm:gap-4">
                        <div className="min-w-0">
                          <span className="font-mono-tabular font-semibold">{log.action}</span>
                          <span className="text-[var(--text-secondary)] ms-2 break-all">
                            ({log.targetTable}:{log.targetId})
                          </span>
                          {log.reason && <p className="text-[var(--text-secondary)]">{log.reason}</p>}
                        </div>
                        <span className="font-mono-tabular text-[var(--text-secondary)] shrink-0">
                          {formatShortDate(log.createdAt, locale)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
