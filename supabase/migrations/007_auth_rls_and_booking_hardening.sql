-- ==============================================================================
-- SERENAIRE — Migration 007: Auth, RLS, Owner Role Persistence & Booking Hardening
-- ==============================================================================

-- 1. Fix mutable search_path on trigger helper functions
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs records are immutable and cannot be modified or deleted';
END;
$$;

-- 2. Harden create_atomic_booking: validate authenticated customer identity & restrict EXECUTE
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
  p_special_requests TEXT DEFAULT NULL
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
  v_nights INTEGER;
  v_stay_date DATE;
  v_avail RECORD;
  v_day_price INTEGER;
  v_subtotal INTEGER := 0;
  v_tax INTEGER := 0;
  v_total INTEGER := 0;
  v_booking_id UUID;
  v_ref TEXT;
  v_caller_uid UUID;
BEGIN
  v_caller_uid := auth.uid();

  -- Enforce caller identity: end-users must be authenticated and own p_customer_id
  IF v_caller_uid IS NULL THEN
    IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
       AND session_user NOT IN ('postgres', 'supabase_admin') THEN
      RAISE EXCEPTION 'Authentication required to create a booking';
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = v_caller_uid AND p.is_suspended = TRUE
    ) THEN
      RAISE EXCEPTION 'Account is suspended';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = p_customer_id
        AND c.profile_id = v_caller_uid
    ) THEN
      RAISE EXCEPTION 'Unauthorized: customer_id does not match authenticated user';
    END IF;
  END IF;

  IF p_payment_method NOT IN ('online', 'pay_at_hotel') THEN
    RAISE EXCEPTION 'Invalid payment method';
  END IF;

  IF p_check_out <= p_check_in THEN
    RAISE EXCEPTION 'Check-out date must be after check-in date';
  END IF;

  v_nights := p_check_out - p_check_in;

  SELECT * INTO v_settings FROM public.platform_settings WHERE id = 1;
  IF v_nights < v_settings.min_nights OR v_nights > v_settings.max_nights THEN
    RAISE EXCEPTION 'Stay length exceeds platform booking limits';
  END IF;
  IF p_rooms_count < 1 OR p_rooms_count > v_settings.max_rooms_per_booking THEN
    RAISE EXCEPTION 'Room count exceeds platform booking limits';
  END IF;

  -- Lock hotel & room type check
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

  -- Check & lock daily availability for every night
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
  v_ref := 'SRN-' || TO_CHAR(NOW(), 'YYMMDD') || '-' || UPPER(SUBSTR(REPLACE(gen_random_uuid()::TEXT, '-', ''), 1, 6));

  INSERT INTO public.bookings (
    booking_reference, customer_id, hotel_id, check_in_date, check_out_date,
    nights, guests_count, rooms_count, subtotal_pkr, tax_pkr, total_pkr,
    booking_status, payment_status, payment_method, special_requests
  )
  VALUES (
    v_ref, p_customer_id, p_hotel_id, p_check_in, p_check_out,
    v_nights, p_guests_count, p_rooms_count, v_subtotal, v_tax, v_total,
    CASE WHEN p_payment_method = 'pay_at_hotel' THEN 'confirmed' ELSE 'pending' END,
    CASE WHEN p_payment_method = 'pay_at_hotel' THEN 'pay_at_hotel' ELSE 'pending' END,
    p_payment_method,
    p_special_requests
  )
  RETURNING id INTO v_booking_id;

  INSERT INTO public.booking_rooms (booking_id, room_type_id, quantity, nightly_price_snapshot_pkr, line_total_pkr)
  VALUES (v_booking_id, p_room_type_id, p_rooms_count, v_room.base_price_pkr, v_subtotal);

  INSERT INTO public.booking_guests (booking_id, full_name, email, phone, is_primary)
  VALUES (v_booking_id, p_guest_name, p_guest_email, p_guest_phone, TRUE);

  INSERT INTO public.booking_status_history (booking_id, previous_status, new_status, note)
  VALUES (v_booking_id, NULL, CASE WHEN p_payment_method = 'pay_at_hotel' THEN 'confirmed' ELSE 'pending' END, 'Booking created');

  RETURN QUERY SELECT v_booking_id, v_ref, v_total, v_nights;
END;
$$;

REVOKE ALL ON FUNCTION public.create_atomic_booking(
  UUID, UUID, UUID, DATE, DATE, INTEGER, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_atomic_booking(
  UUID, UUID, UUID, DATE, DATE, INTEGER, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT
) TO authenticated, service_role;

-- 3. Securely persist hotel_owner role & owner onboarding record in PostgreSQL
CREATE OR REPLACE FUNCTION public.register_owner_role(
  p_business_name TEXT,
  p_city TEXT,
  p_business_registration_no TEXT DEFAULT NULL,
  p_verification_document_path TEXT DEFAULT NULL
)
RETURNS public.hotel_owners
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
  v_owner public.hotel_owners;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to register as a hotel owner';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = v_uid AND p.is_suspended = TRUE
  ) THEN
    RAISE EXCEPTION 'Suspended accounts cannot register as hotel owners';
  END IF;

  -- Only ever grant 'hotel_owner' (never admin/super_admin)
  INSERT INTO public.user_roles (user_id, role, assigned_by)
  VALUES (v_uid, 'hotel_owner', v_uid)
  ON CONFLICT (user_id, role) DO NOTHING;

  INSERT INTO public.hotel_owners (
    profile_id,
    business_name,
    business_registration_no,
    city,
    verification_status,
    verification_document_path
  )
  VALUES (
    v_uid,
    btrim(p_business_name),
    NULLIF(btrim(COALESCE(p_business_registration_no, '')), ''),
    btrim(p_city),
    'pending',
    NULLIF(btrim(COALESCE(p_verification_document_path, '')), '')
  )
  ON CONFLICT (profile_id) DO UPDATE
    SET business_name = EXCLUDED.business_name,
        business_registration_no = COALESCE(EXCLUDED.business_registration_no, public.hotel_owners.business_registration_no),
        city = EXCLUDED.city,
        verification_document_path = COALESCE(EXCLUDED.verification_document_path, public.hotel_owners.verification_document_path),
        updated_at = NOW()
  RETURNING * INTO v_owner;

  RETURN v_owner;
END;
$$;

REVOKE ALL ON FUNCTION public.register_owner_role(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_owner_role(TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- 4. Complete missing RLS policies on protected tables
DROP POLICY IF EXISTS "Admins read own or all if admin" ON public.admins;
CREATE POLICY "Admins read own or all if admin" ON public.admins
  FOR SELECT TO authenticated
  USING (profile_id = (SELECT auth.uid()) OR public.is_admin((SELECT auth.uid())));

DROP POLICY IF EXISTS "Admins update profiles" ON public.profiles;
CREATE POLICY "Admins update profiles" ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.is_admin((SELECT auth.uid())))
  WITH CHECK (public.is_admin((SELECT auth.uid())));

DROP POLICY IF EXISTS "Customer, owner, or admin reads booking status history" ON public.booking_status_history;
CREATE POLICY "Customer, owner, or admin reads booking status history" ON public.booking_status_history
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.bookings b
      LEFT JOIN public.customers c ON c.id = b.customer_id
      WHERE b.id = booking_id
        AND (
          c.profile_id = (SELECT auth.uid())
          OR public.owns_hotel((SELECT auth.uid()), b.hotel_id)
          OR public.is_admin((SELECT auth.uid()))
        )
    )
  );

DROP POLICY IF EXISTS "Authorized reads payment transactions" ON public.payment_transactions;
CREATE POLICY "Authorized reads payment transactions" ON public.payment_transactions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.payments p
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
      SELECT 1
      FROM public.bookings b
      LEFT JOIN public.customers c ON c.id = b.customer_id
      WHERE b.id = booking_id
        AND (
          c.profile_id = (SELECT auth.uid())
          OR public.owns_hotel((SELECT auth.uid()), b.hotel_id)
          OR public.is_admin((SELECT auth.uid()))
        )
    )
  );

DROP POLICY IF EXISTS "Reporter or admin reads review reports" ON public.review_reports;
CREATE POLICY "Reporter or admin reads review reports" ON public.review_reports
  FOR SELECT TO authenticated
  USING (reported_by = (SELECT auth.uid()) OR public.is_admin((SELECT auth.uid())));

DROP POLICY IF EXISTS "Authenticated users report reviews" ON public.review_reports;
CREATE POLICY "Authenticated users report reviews" ON public.review_reports
  FOR INSERT TO authenticated
  WITH CHECK (reported_by = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Owner or admin manages room inventory" ON public.room_inventory;
CREATE POLICY "Owner or admin manages room inventory" ON public.room_inventory
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.room_types rt
      WHERE rt.id = room_type_id
        AND public.owns_hotel((SELECT auth.uid()), rt.hotel_id)
    )
    OR public.is_admin((SELECT auth.uid()))
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.room_types rt
      WHERE rt.id = room_type_id
        AND public.owns_hotel((SELECT auth.uid()), rt.hotel_id)
    )
    OR public.is_admin((SELECT auth.uid()))
  );
