-- ==============================================================================
-- SERENAIRE — Migration 002: Row Level Security (RLS) & Access Policies
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.has_role(check_uid UUID, target_role TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = check_uid
      AND ur.role = target_role
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin(check_uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.admins a ON a.profile_id = ur.user_id
    WHERE ur.user_id = check_uid
      AND ur.role IN ('admin', 'super_admin')
      AND a.is_active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.owns_hotel(check_uid UUID, target_hotel_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.hotels h
    JOIN public.hotel_owners ho ON ho.id = h.owner_id
    WHERE h.id = target_hotel_id
      AND ho.profile_id = check_uid
  );
$$;

-- Enable RLS across all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hotel_owners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.destinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tourist_attractions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hotels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hotel_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hotel_amenities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_guests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hotel_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_hotels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comparison_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Profiles & Roles (Users cannot self-assign admin roles)
CREATE POLICY "Users read own profile or admin" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.is_admin(auth.uid()));

CREATE POLICY "Users update own safe profile fields" ON public.profiles
  FOR UPDATE USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Read own roles or admin" ON public.user_roles
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

-- Customers (strict isolation)
CREATE POLICY "Customer owns record or admin" ON public.customers
  FOR ALL USING (profile_id = auth.uid() OR public.is_admin(auth.uid()))
  WITH CHECK (profile_id = auth.uid() OR public.is_admin(auth.uid()));

-- Hotel Owners (private verification docs only for owner or admin)
CREATE POLICY "Owner reads/updates own record or admin" ON public.hotel_owners
  FOR SELECT USING (profile_id = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY "Owner creates own application" ON public.hotel_owners
  FOR INSERT WITH CHECK (profile_id = auth.uid());

CREATE POLICY "Admin manages hotel owners" ON public.hotel_owners
  FOR UPDATE USING (public.is_admin(auth.uid()));

-- Public Destinations & Attractions
CREATE POLICY "Public reads active destinations" ON public.destinations
  FOR SELECT USING (is_archived = FALSE OR public.is_admin(auth.uid()));

CREATE POLICY "Admin manages destinations" ON public.destinations
  FOR ALL USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

CREATE POLICY "Public reads attractions" ON public.tourist_attractions
  FOR SELECT USING (TRUE);

CREATE POLICY "Admin manages attractions" ON public.tourist_attractions
  FOR ALL USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- Hotels (Unapproved or suspended hidden from public)
CREATE POLICY "Public reads approved active hotels" ON public.hotels
  FOR SELECT USING (
    (status = 'approved' AND is_suspended = FALSE)
    OR public.owns_hotel(auth.uid(), id)
    OR public.is_admin(auth.uid())
  );

CREATE POLICY "Owner inserts own hotel" ON public.hotels
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.hotel_owners ho WHERE ho.id = owner_id AND ho.profile_id = auth.uid())
  );

CREATE POLICY "Owner or admin updates hotel" ON public.hotels
  FOR UPDATE USING (public.owns_hotel(auth.uid(), id) OR public.is_admin(auth.uid()));

CREATE POLICY "Public reads images of visible hotels" ON public.hotel_images
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.hotels h
      WHERE h.id = hotel_id
        AND ((h.status = 'approved' AND h.is_suspended = FALSE) OR public.owns_hotel(auth.uid(), h.id) OR public.is_admin(auth.uid()))
    )
  );

CREATE POLICY "Owner manages own hotel images" ON public.hotel_images
  FOR ALL USING (public.owns_hotel(auth.uid(), hotel_id) OR public.is_admin(auth.uid()))
  WITH CHECK (public.owns_hotel(auth.uid(), hotel_id) OR public.is_admin(auth.uid()));

CREATE POLICY "Public reads amenities" ON public.amenities FOR SELECT USING (TRUE);
CREATE POLICY "Public reads hotel amenities" ON public.hotel_amenities FOR SELECT USING (TRUE);
CREATE POLICY "Owner manages hotel amenities" ON public.hotel_amenities
  FOR ALL USING (public.owns_hotel(auth.uid(), hotel_id) OR public.is_admin(auth.uid()));

CREATE POLICY "Public reads active rooms of approved hotels" ON public.room_types
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.hotels h
      WHERE h.id = hotel_id
        AND ((h.status = 'approved' AND h.is_suspended = FALSE) OR public.owns_hotel(auth.uid(), h.id) OR public.is_admin(auth.uid()))
    )
  );

CREATE POLICY "Owner manages room types" ON public.room_types
  FOR ALL USING (public.owns_hotel(auth.uid(), hotel_id) OR public.is_admin(auth.uid()))
  WITH CHECK (public.owns_hotel(auth.uid(), hotel_id) OR public.is_admin(auth.uid()));

CREATE POLICY "Public reads room availability" ON public.room_availability
  FOR SELECT USING (TRUE);

CREATE POLICY "Owner manages room availability" ON public.room_availability
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.room_types rt WHERE rt.id = room_type_id AND public.owns_hotel(auth.uid(), rt.hotel_id))
    OR public.is_admin(auth.uid())
  );

-- Bookings (strict customer, property owner, and admin access)
CREATE POLICY "Customer, hotel owner, or admin reads booking" ON public.bookings
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.customers c WHERE c.id = customer_id AND c.profile_id = auth.uid())
    OR public.owns_hotel(auth.uid(), hotel_id)
    OR public.is_admin(auth.uid())
  );

CREATE POLICY "Customer reads own booking rooms" ON public.booking_rooms
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      LEFT JOIN public.customers c ON c.id = b.customer_id
      WHERE b.id = booking_id
        AND (c.profile_id = auth.uid() OR public.owns_hotel(auth.uid(), b.hotel_id) OR public.is_admin(auth.uid()))
    )
  );

CREATE POLICY "Customer reads own booking guests" ON public.booking_guests
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      LEFT JOIN public.customers c ON c.id = b.customer_id
      WHERE b.id = booking_id
        AND (c.profile_id = auth.uid() OR public.owns_hotel(auth.uid(), b.hotel_id) OR public.is_admin(auth.uid()))
    )
  );

-- Financials (admin & authorized property owner/customer reads only; mutations server-only)
CREATE POLICY "Authorized reads payments" ON public.payments
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      LEFT JOIN public.customers c ON c.id = b.customer_id
      WHERE b.id = booking_id
        AND (c.profile_id = auth.uid() OR public.owns_hotel(auth.uid(), b.hotel_id) OR public.is_admin(auth.uid()))
    )
  );

CREATE POLICY "Owner or admin reads commissions" ON public.commissions
  FOR SELECT USING (public.owns_hotel(auth.uid(), hotel_id) OR public.is_admin(auth.uid()));

CREATE POLICY "Owner or admin reads settlements" ON public.settlements
  FOR SELECT USING (public.owns_hotel(auth.uid(), hotel_id) OR public.is_admin(auth.uid()));

-- Reviews & Saved Hotels
CREATE POLICY "Public reads approved reviews" ON public.hotel_reviews
  FOR SELECT USING (
    moderation_status = 'approved'
    OR EXISTS (SELECT 1 FROM public.customers c WHERE c.id = customer_id AND c.profile_id = auth.uid())
    OR public.is_admin(auth.uid())
  );

CREATE POLICY "Customer manages own reviews" ON public.hotel_reviews
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.customers c WHERE c.id = customer_id AND c.profile_id = auth.uid())
  );

CREATE POLICY "Customer manages saved hotels" ON public.saved_hotels
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.customers c WHERE c.id = customer_id AND c.profile_id = auth.uid())
  );

CREATE POLICY "Customer manages comparison history" ON public.comparison_history
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.customers c WHERE c.id = customer_id AND c.profile_id = auth.uid())
  );

-- Contact & Newsletter
CREATE POLICY "Anyone can submit contact message" ON public.contact_messages
  FOR INSERT WITH CHECK (TRUE);

CREATE POLICY "Only admin reads/updates contact messages" ON public.contact_messages
  FOR SELECT USING (public.is_admin(auth.uid()));

CREATE POLICY "Anyone can subscribe newsletter" ON public.newsletter_subscribers
  FOR INSERT WITH CHECK (TRUE);

-- Platform Settings, Notifications, Audit Logs
CREATE POLICY "Public reads platform settings" ON public.platform_settings FOR SELECT USING (TRUE);
CREATE POLICY "Admin updates platform settings" ON public.platform_settings
  FOR UPDATE USING (public.is_admin(auth.uid()));

CREATE POLICY "Users read own notifications" ON public.notifications
  FOR SELECT USING (recipient_profile_id = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY "Users mark own notifications read" ON public.notifications
  FOR UPDATE USING (recipient_profile_id = auth.uid());

CREATE POLICY "Only admins read audit logs" ON public.audit_logs
  FOR SELECT USING (public.is_admin(auth.uid()));

CREATE POLICY "Only admins insert audit logs" ON public.audit_logs
  FOR INSERT WITH CHECK (public.is_admin(auth.uid()) AND admin_id = auth.uid());
