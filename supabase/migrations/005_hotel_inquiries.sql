-- ==============================================================================
-- SERENAIRE — Migration 005: Direct Guest-to-Hotel Inquiries
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.hotel_inquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID NOT NULL REFERENCES public.hotels(id) ON DELETE CASCADE,
  customer_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  guest_name TEXT NOT NULL,
  guest_email TEXT NOT NULL,
  guest_phone TEXT NOT NULL,
  preferred_check_in DATE,
  preferred_check_out DATE,
  guests_count INTEGER NOT NULL DEFAULT 2 CHECK (guests_count >= 1),
  rooms_count INTEGER NOT NULL DEFAULT 1 CHECK (rooms_count >= 1),
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'replied', 'archived')),
  owner_reply TEXT,
  replied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hotel_inquiries_hotel ON public.hotel_inquiries(hotel_id, created_at DESC);

ALTER TABLE public.hotel_inquiries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can send inquiry to approved hotel" ON public.hotel_inquiries
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.hotels h
      WHERE h.id = hotel_id AND h.status = 'approved' AND h.is_suspended = FALSE
    )
  );

CREATE POLICY "Hotel owner or admin reads inquiries" ON public.hotel_inquiries
  FOR SELECT USING (
    public.owns_hotel(auth.uid(), hotel_id)
    OR customer_profile_id = auth.uid()
    OR public.is_admin(auth.uid())
  );

CREATE POLICY "Hotel owner updates inquiry reply" ON public.hotel_inquiries
  FOR UPDATE USING (public.owns_hotel(auth.uid(), hotel_id) OR public.is_admin(auth.uid()));
