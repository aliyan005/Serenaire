import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest, formatPkr, formatShortDate } from '../lib/api';
import type { BookingDto, PaymentDto, PaymentTransactionDto } from '../types/api';

interface PaymentResultPageProps {
  mode: 'success' | 'cancel';
}

export function PaymentResultPage({ mode }: PaymentResultPageProps) {
  const { token, navigate, locale, searchQuery } = useApp();
  const params = new URLSearchParams(searchQuery || window.location.search);
  const orderId = params.get('order_id') ?? params.get('bookingReference') ?? '';
  const trackerParam = params.get('tracker') ?? '';

  const [loading, setLoading] = useState(Boolean(orderId && token));
  const [booking, setBooking] = useState<(BookingDto & { hotelName?: string }) | null>(null);
  const [payment, setPayment] = useState<PaymentDto | null>(null);
  const [transactions, setTransactions] = useState<PaymentTransactionDto[]>([]);
  const [error, setError] = useState('');
  const [retrying, setRetrying] = useState(false);

  const fetchStatus = async (authToken: string, ref: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{
        booking: BookingDto & { hotelName?: string };
        payment: PaymentDto | null;
        transactions: PaymentTransactionDto[];
      }>(`/api/payments/status/${encodeURIComponent(ref)}`, { token: authToken });
      setBooking(res.booking);
      setPayment(res.payment);
      setTransactions(res.transactions ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify payment status.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!orderId || !token) {
      setLoading(false);
      return;
    }
    void fetchStatus(token, orderId);
  }, [orderId, token]);

  // Poll briefly on /payments/success while awaiting verified webhook delivery
  useEffect(() => {
    if (mode !== 'success' || !orderId || !token || !payment || payment.status !== 'pending') {
      return;
    }
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (attempts > 6) {
        window.clearInterval(timer);
        return;
      }
      void fetchStatus(token, orderId);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [mode, orderId, token, payment?.status]);

  const handleRetryCheckout = async () => {
    if (!token || !orderId) {
      navigate('/account');
      return;
    }
    setRetrying(true);
    setError('');
    try {
      const res = await apiRequest<{
        paymentSession: { checkoutUrl?: string; message: string };
      }>('/api/payments/safepay/session', {
        method: 'POST',
        token,
        body: { bookingReference: orderId, forceNew: true },
      });
      if (res.paymentSession.checkoutUrl) {
        window.location.assign(res.paymentSession.checkoutUrl);
      } else {
        setError(res.paymentSession.message || 'Unable to start Safepay checkout.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to restart payment session.');
    } finally {
      setRetrying(false);
    }
  };

  const isConfirmed = payment?.status === 'paid' && booking?.bookingStatus === 'confirmed';
  const isFailed = payment?.status === 'failed';
  const isPending = payment?.status === 'pending';

  return (
    <section className="pt-28 pb-20 container-serenaire max-w-2xl">
      <div className="surface-card p-6 sm:p-10 shadow-[var(--shadow-tinted)] space-y-6">
        {mode === 'cancel' ? (
          <div className="flex items-start gap-3">
            <XCircle className="w-7 h-7 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-xs font-mono-tabular uppercase tracking-wide text-amber-700">
                Safepay Checkout Cancelled
              </p>
              <h1 className="font-display text-3xl font-semibold mt-1">
                Payment was not completed
              </h1>
              <p className="text-sm text-[var(--text-secondary)] mt-2">
                Your reservation has not been charged. You can safely retry Safepay checkout or manage your reservation from your traveler portal.
              </p>
            </div>
          </div>
        ) : isConfirmed ? (
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-7 h-7 text-[var(--accent)] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-xs font-mono-tabular uppercase tracking-wide text-[var(--accent)]">
                Verified Payment Confirmed
              </p>
              <h1 className="font-display text-3xl font-semibold mt-1">
                Reservation Confirmed
              </h1>
              <p className="text-sm text-[var(--text-secondary)] mt-2">
                Safepay confirmed your payment via verified server webhook and your stay is locked in.
              </p>
            </div>
          </div>
        ) : isFailed ? (
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-7 h-7 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-xs font-mono-tabular uppercase tracking-wide text-red-600">
                Payment Failed
              </p>
              <h1 className="font-display text-3xl font-semibold mt-1">
                We could not confirm your payment
              </h1>
              <p className="text-sm text-[var(--text-secondary)] mt-2">
                {payment?.failureReason || 'The transaction was declined or cancelled at the gateway.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3">
            <Clock className="w-7 h-7 text-[var(--accent)] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-xs font-mono-tabular uppercase tracking-wide text-[var(--accent)]">
                Verification in Progress
              </p>
              <h1 className="font-display text-3xl font-semibold mt-1">
                Awaiting Safepay Webhook Confirmation
              </h1>
              <p className="text-sm text-[var(--text-secondary)] mt-2">
                For your security, SERENAIRE confirms bookings only after Safepay’s signed server webhook arrives and passes signature verification.
              </p>
            </div>
          </div>
        )}

        {orderId && (
          <div className="surface-sage p-4 rounded-[10px] space-y-1 text-xs font-mono-tabular">
            <div className="flex justify-between gap-2">
              <span className="text-[var(--text-secondary)]">Booking Reference</span>
              <span className="font-semibold">{orderId}</span>
            </div>
            {(payment?.providerReference || trackerParam) && (
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Safepay Tracker</span>
                <span>{payment?.providerReference || trackerParam}</span>
              </div>
            )}
            {payment && (
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Payment Status</span>
                <span className="uppercase font-semibold">{payment.status}</span>
              </div>
            )}
          </div>
        )}

        {loading && (
          <p className="text-xs text-[var(--text-secondary)]">
            Checking authoritative payment status...
          </p>
        )}

        {error && <p className="text-xs text-red-600">{error}</p>}

        {booking && (
          <div className="border-t border-[var(--border)] pt-5 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Property</span>
              <span className="font-medium">{booking.hotelName || booking.roomTypeName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Stay Dates</span>
              <span className="font-mono-tabular">
                {formatShortDate(booking.checkInDate, locale)} → {formatShortDate(booking.checkOutDate, locale)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Booking Status</span>
              <span className="font-mono-tabular uppercase font-semibold">{booking.bookingStatus}</span>
            </div>
            <div className="flex justify-between font-bold text-base pt-2 border-t border-[var(--border)]">
              <span>Total Amount</span>
              <span className="font-mono-tabular">{formatPkr(booking.totalPkr, locale)}</span>
            </div>
            {transactions.length > 0 && (
              <p className="text-xs text-[var(--text-secondary)] font-mono-tabular pt-1">
                Recorded gateway events: {transactions.length}
              </p>
            )}
          </div>
        )}

        {!token && (
          <div className="p-4 rounded-[8px] border border-[var(--border)] text-xs text-[var(--text-secondary)] space-y-2">
            <p>
              Sign in to view full payment verification status and transaction history for reference{' '}
              <strong className="font-mono-tabular">{orderId || 'your booking'}</strong>.
            </p>
          </div>
        )}

        <div className="flex flex-wrap gap-3 pt-2">
          {token && orderId && isPending && mode === 'success' && (
            <button
              type="button"
              onClick={() => void fetchStatus(token, orderId)}
              className="btn-serenaire btn-serenaire-ghost text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Refresh Verification Status</span>
            </button>
          )}

          {token && orderId && (mode === 'cancel' || isFailed || isPending) && !isConfirmed && (
            <button
              type="button"
              disabled={retrying}
              onClick={() => void handleRetryCheckout()}
              className="btn-serenaire btn-serenaire-primary text-xs"
            >
              <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{retrying ? 'Creating Safepay Session...' : 'Pay with Safepay'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => navigate('/account')}
            className="btn-serenaire btn-serenaire-ghost text-xs"
          >
            Go to Traveler Account
          </button>
          <button
            type="button"
            onClick={() => navigate('/explore')}
            className="btn-serenaire btn-serenaire-ghost text-xs"
          >
            Explore Hotels
          </button>
        </div>
      </div>
    </section>
  );
}
