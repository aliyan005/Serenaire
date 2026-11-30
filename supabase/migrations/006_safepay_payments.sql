-- ==============================================================================
-- SERENAIRE — Migration 006: Production Safepay Gateway, Idempotency & Ledger
-- ==============================================================================

-- 1. Extend bookings with payment provider & room snapshot helpers
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS payment_provider TEXT NOT NULL DEFAULT 'pay_at_hotel'
    CHECK (payment_provider IN ('safepay', 'payfast', 'pay_at_hotel')),
  ADD COLUMN IF NOT EXISTS room_type_id UUID REFERENCES public.room_types(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS room_type_name TEXT;

-- 2. Extend payments with Safepay tracker, environment, commission & refund tracking
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS booking_reference TEXT,
  ADD COLUMN IF NOT EXISTS customer_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS hotel_id UUID REFERENCES public.hotels(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS provider_reference TEXT,
  ADD COLUMN IF NOT EXISTS checkout_url TEXT,
  ADD COLUMN IF NOT EXISTS environment TEXT NOT NULL DEFAULT 'sandbox'
    CHECK (environment IN ('sandbox', 'production', 'offline')),
  ADD COLUMN IF NOT EXISTS subtotal_pkr INTEGER NOT NULL DEFAULT 0 CHECK (subtotal_pkr >= 0),
  ADD COLUMN IF NOT EXISTS tax_pkr INTEGER NOT NULL DEFAULT 0 CHECK (tax_pkr >= 0),
  ADD COLUMN IF NOT EXISTS commission_rate_pct NUMERIC(5, 2) NOT NULL DEFAULT 12.00 CHECK (commission_rate_pct BETWEEN 0 AND 50),
  ADD COLUMN IF NOT EXISTS commission_amount_pkr INTEGER NOT NULL DEFAULT 0 CHECK (commission_amount_pkr >= 0),
  ADD COLUMN IF NOT EXISTS hotel_earnings_pkr INTEGER NOT NULL DEFAULT 0 CHECK (hotel_earnings_pkr >= 0),
  ADD COLUMN IF NOT EXISTS refunded_amount_pkr INTEGER NOT NULL DEFAULT 0 CHECK (refunded_amount_pkr >= 0),
  ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS failure_reason TEXT,
  ADD COLUMN IF NOT EXISTS gateway_response JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_provider_reference
  ON public.payments(provider, provider_reference)
  WHERE provider_reference IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_customer_created
  ON public.payments(customer_profile_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payments_status_created
  ON public.payments(status, created_at DESC);

-- 3. Extend payment_transactions with webhook idempotency & signature verification metadata
ALTER TABLE public.payment_transactions
  DROP CONSTRAINT IF EXISTS payment_transactions_status_check;

ALTER TABLE public.payment_transactions
  ADD CONSTRAINT payment_transactions_status_check
    CHECK (status IN ('initiated', 'pending', 'succeeded', 'failed', 'cancelled', 'refunded'));

ALTER TABLE public.payment_transactions
  ADD COLUMN IF NOT EXISTS booking_id UUID REFERENCES public.bookings(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS environment TEXT NOT NULL DEFAULT 'sandbox'
    CHECK (environment IN ('sandbox', 'production', 'offline')),
  ADD COLUMN IF NOT EXISTS event_type TEXT,
  ADD COLUMN IF NOT EXISTS webhook_event_id TEXT,
  ADD COLUMN IF NOT EXISTS signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS gateway_response JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_transactions_webhook_event
  ON public.payment_transactions(provider, webhook_event_id)
  WHERE webhook_event_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_transactions_payment_created
  ON public.payment_transactions(payment_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_booking_created
  ON public.payment_transactions(booking_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_payment_transactions_updated_at ON public.payment_transactions;
CREATE TRIGGER trg_payment_transactions_updated_at
  BEFORE UPDATE ON public.payment_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Extend refunds with provider reference & gateway payload
ALTER TABLE public.refunds
  ADD COLUMN IF NOT EXISTS provider_refund_reference TEXT,
  ADD COLUMN IF NOT EXISTS gateway_response JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 5. Immutable payment audit logs (supports webhook, customer, system & admin actors)
CREATE TABLE IF NOT EXISTS public.payment_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
  payment_id UUID REFERENCES public.payments(id) ON DELETE SET NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('customer', 'admin', 'webhook', 'system')),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  provider TEXT,
  environment TEXT,
  previous_status TEXT,
  new_status TEXT,
  amount_pkr INTEGER,
  idempotency_key TEXT,
  ip_address TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_audit_logs_payment
  ON public.payment_audit_logs(payment_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_audit_logs_booking
  ON public.payment_audit_logs(booking_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_audit_logs_created
  ON public.payment_audit_logs(created_at DESC);

DROP TRIGGER IF EXISTS trg_payment_audit_logs_immutable ON public.payment_audit_logs;
CREATE TRIGGER trg_payment_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.payment_audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

ALTER TABLE public.payment_audit_logs ENABLE ROW LEVEL SECURITY;

-- 6. RLS policies for payment_transactions, refunds & payment_audit_logs
DROP POLICY IF EXISTS "Authorized reads payment transactions" ON public.payment_transactions;
CREATE POLICY "Authorized reads payment transactions" ON public.payment_transactions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.payments p
      JOIN public.bookings b ON b.id = p.booking_id
      LEFT JOIN public.customers c ON c.id = b.customer_id
      WHERE p.id = payment_id
        AND (
          c.profile_id = (SELECT auth.uid())
          OR public.owns_hotel((SELECT auth.uid()), b.hotel_id)
          OR public.is_admin((SELECT auth.uid()))
        )
    )
  );

DROP POLICY IF EXISTS "Authorized reads refunds" ON public.refunds;
CREATE POLICY "Authorized reads refunds" ON public.refunds
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      LEFT JOIN public.customers c ON c.id = b.customer_id
      WHERE b.id = booking_id
        AND (
          c.profile_id = (SELECT auth.uid())
          OR public.owns_hotel((SELECT auth.uid()), b.hotel_id)
          OR public.is_admin((SELECT auth.uid()))
        )
    )
  );

DROP POLICY IF EXISTS "Authorized reads payment audit logs" ON public.payment_audit_logs;
CREATE POLICY "Authorized reads payment audit logs" ON public.payment_audit_logs
  FOR SELECT TO authenticated
  USING (
    public.is_admin((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1 FROM public.bookings b
      JOIN public.customers c ON c.id = b.customer_id
      WHERE b.id = booking_id
        AND c.profile_id = (SELECT auth.uid())
    )
  );

-- 7. Update create_atomic_booking to also persist payment_provider & room snapshot safely
--    (Preserves backward compatibility with existing 12-argument callers)
CREATE OR REPLACE FUNCTION public.create_atomic_booking(
  p_customer_id UUID,
  p_hotel_id UUID,
  p_room_type_id UUID,
  p_check_in DATE,
  p_check_out DATE,
  p_guests_count INTEGER,
  p_rooms_count INTEGER,
  p_payment_method TEXT,
  p_guest_name TEXT,
  p_guest_email TEXT,
  p_guest_phone TEXT,
  p_special_requests TEXT DEFAULT NULL,
  p_payment_provider TEXT DEFAULT 'pay_at_hotel'
)
RETURNS TABLE (
  booking_id UUID,
  booking_reference TEXT,
  total_pkr INTEGER,
  nights INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hotel RECORD;
  v_room RECORD;
  v_settings RECORD;
  v_customer RECORD;
  v_nights INTEGER;
  v_stay_date DATE;
  v_avail RECORD;
  v_day_price INTEGER;
  v_subtotal INTEGER := 0;
  v_tax INTEGER := 0;
  v_total INTEGER := 0;
  v_booking_id UUID;
  v_ref TEXT;
  v_provider TEXT;
  v_comm_rate NUMERIC(5, 2);
  v_comm_amount INTEGER;
  v_owner_net INTEGER;
BEGIN
  IF p_check_out <= p_check_in THEN
    RAISE EXCEPTION 'Check-out date must be after check-in date';
  END IF;

  v_nights := p_check_out - p_check_in;
  v_provider := CASE WHEN p_payment_method = 'pay_at_hotel' THEN 'pay_at_hotel' ELSE COALESCE(p_payment_provider, 'safepay') END;

  SELECT * INTO v_settings FROM public.platform_settings WHERE id = 1;
  IF v_nights < v_settings.min_nights OR v_nights > v_settings.max_nights THEN
    RAISE EXCEPTION 'Stay length exceeds platform booking limits';
  END IF;
  IF p_rooms_count < 1 OR p_rooms_count > v_settings.max_rooms_per_booking THEN
    RAISE EXCEPTION 'Room count exceeds platform booking limits';
  END IF;

  SELECT * INTO v_customer FROM public.customers WHERE id = p_customer_id;

  SELECT * INTO v_hotel FROM public.hotels WHERE id = p_hotel_id;
  IF NOT FOUND OR v_hotel.status <> 'approved' OR v_hotel.is_suspended THEN
    RAISE EXCEPTION 'Hotel is unavailable for booking';
  END IF;

  SELECT * INTO v_room FROM public.room_types WHERE id = p_room_type_id AND hotel_id = p_hotel_id FOR UPDATE;
  IF NOT FOUND OR NOT v_room.is_active THEN
    RAISE EXCEPTION 'Selected room type is unavailable';
  END IF;

  IF p_guests_count > (v_room.max_guests * p_rooms_count) THEN
    RAISE EXCEPTION 'Guest count exceeds room capacity';
  END IF;

  v_stay_date := p_check_in;
  WHILE v_stay_date < p_check_out LOOP
    INSERT INTO public.room_availability (room_type_id, stay_date, total_allotment, booked_count)
    VALUES (p_room_type_id, v_stay_date, v_room.total_rooms, 0)
    ON CONFLICT (room_type_id, stay_date) DO NOTHING;

    SELECT * INTO v_avail
    FROM public.room_availability
    WHERE room_type_id = p_room_type_id AND stay_date = v_stay_date
    FOR UPDATE;

    IF v_avail.is_blocked OR (v_avail.total_allotment - v_avail.booked_count) < p_rooms_count THEN
      RAISE EXCEPTION 'Insufficient room inventory on %', v_stay_date;
    END IF;

    UPDATE public.room_availability
    SET booked_count = booked_count + p_rooms_count
    WHERE id = v_avail.id;

    v_day_price := COALESCE(v_avail.override_price_pkr, v_room.base_price_pkr);
    v_subtotal := v_subtotal + (v_day_price * p_rooms_count);
    v_stay_date := v_stay_date + 1;
  END LOOP;

  v_tax := ROUND(v_subtotal * (v_settings.tax_percentage / 100.0));
  v_total := v_subtotal + v_tax;
  v_comm_rate := v_settings.commission_percentage;
  v_comm_amount := ROUND(v_subtotal * (v_comm_rate / 100.0));
  v_owner_net := GREATEST(0, v_subtotal - v_comm_amount);
  v_ref := 'SRN-' || TO_CHAR(NOW(), 'YYMMDD') || '-' || UPPER(SUBSTR(REPLACE(gen_random_uuid()::TEXT, '-', ''), 1, 6));

  INSERT INTO public.bookings (
    booking_reference, customer_id, hotel_id, room_type_id, room_type_name,
    check_in_date, check_out_date, nights, guests_count, rooms_count,
    subtotal_pkr, tax_pkr, total_pkr,
    booking_status, payment_status, payment_method, payment_provider, special_requests
  )
  VALUES (
    v_ref, p_customer_id, p_hotel_id, p_room_type_id, v_room.name,
    p_check_in, p_check_out, v_nights, p_guests_count, p_rooms_count,
    v_subtotal, v_tax, v_total,
    CASE WHEN p_payment_method = 'pay_at_hotel' THEN 'confirmed' ELSE 'pending' END,
    CASE WHEN p_payment_method = 'pay_at_hotel' THEN 'pay_at_hotel' ELSE 'pending' END,
    p_payment_method, v_provider, p_special_requests
  )
  RETURNING id INTO v_booking_id;

  INSERT INTO public.booking_rooms (booking_id, room_type_id, quantity, nightly_price_snapshot_pkr, line_total_pkr)
  VALUES (v_booking_id, p_room_type_id, p_rooms_count, v_room.base_price_pkr, v_subtotal);

  INSERT INTO public.booking_guests (booking_id, full_name, email, phone, is_primary)
  VALUES (v_booking_id, p_guest_name, p_guest_email, p_guest_phone, TRUE);

  INSERT INTO public.booking_status_history (booking_id, previous_status, new_status, note)
  VALUES (v_booking_id, NULL, CASE WHEN p_payment_method = 'pay_at_hotel' THEN 'confirmed' ELSE 'pending' END, 'Booking created');

  INSERT INTO public.payments (
    booking_id, booking_reference, customer_profile_id, hotel_id,
    provider, amount_pkr, currency, status, environment,
    subtotal_pkr, tax_pkr, commission_rate_pct, commission_amount_pkr, hotel_earnings_pkr
  )
  VALUES (
    v_booking_id, v_ref, v_customer.profile_id, p_hotel_id,
    v_provider, v_total, 'PKR',
    CASE WHEN p_payment_method = 'pay_at_hotel' THEN 'pay_at_hotel' ELSE 'pending' END,
    CASE WHEN p_payment_method = 'pay_at_hotel' THEN 'offline' ELSE 'sandbox' END,
    v_subtotal, v_tax, v_comm_rate, v_comm_amount, v_owner_net
  );

  INSERT INTO public.commissions (
    booking_id, hotel_id, eligible_amount_pkr, commission_rate_pct,
    commission_amount_pkr, owner_net_pkr, status
  )
  VALUES (
    v_booking_id, p_hotel_id, v_subtotal, v_comm_rate,
    v_comm_amount, v_owner_net, 'pending'
  );

  RETURN QUERY SELECT v_booking_id, v_ref, v_total, v_nights;
END;
$$;
