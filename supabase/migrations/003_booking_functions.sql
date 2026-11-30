-- ==============================================================================
-- SERENAIRE — Migration 003: Atomic Booking Engine & Immutable Audit Protection
-- ==============================================================================

-- Prevent any modification or deletion of audit_logs rows at database level
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs records are immutable and cannot be modified or deleted';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- Concurrency-safe atomic booking function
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
BEGIN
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
