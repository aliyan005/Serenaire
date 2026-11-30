# SERENAIRE — Supabase Integration & Production Deployment Guide

## 1. Environment Variables Setup

Never commit secrets to version control. Configure the following environment variables in `.env.local` (for local/dev) or your hosting provider's secret manager (Vercel / Node.js):

### Browser-Safe Public Variables (`VITE_*`)
```bash
VITE_APP_URL=https://your-domain.example
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
VITE_DEFAULT_CURRENCY=PKR
```

### Server-Only Variables (Express Backend — NEVER prefix with `VITE_`)
```bash
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
APP_SIGNING_SECRET=generate-a-long-random-hex-string
```

### Pakistan Payment Gateway Variables (Optional until live checkout)
```bash
PAYMENT_DEFAULT_PROVIDER=safepay
SAFEPAY_ENV=sandbox
SAFEPAY_API_KEY=
SAFEPAY_SECRET_KEY=
SAFEPAY_WEBHOOK_SECRET=

PAYFAST_MERCHANT_ID=
PAYFAST_SECURED_KEY=
PAYFAST_WEBHOOK_SECRET=
```

---

## 2. Applying Supabase SQL Migrations

Open your **Supabase Dashboard → SQL Editor** and execute the files in `supabase/migrations/` in exact numerical order:

1. `supabase/migrations/001_initial_schema.sql` — Normalized tables, PKR financial ledger, indexes, and triggers.
2. `supabase/migrations/002_rls_policies.sql` — Row Level Security policies and role helper functions (`has_role`, `is_admin`, `owns_hotel`).
3. `supabase/migrations/003_booking_functions.sql` — Atomic `create_atomic_booking` PL/pgSQL function and immutable `audit_logs` guard trigger.
4. `supabase/migrations/004_seed_pakistan_destinations.sql` — Platform defaults, amenities, and 12 Pakistan destinations (Hunza, Skardu, Gilgit, Islamabad, Lahore, Murree, Swat, Naran, Kaghan, Chitral, Fairy Meadows, Neelum Valley).
5. `supabase/migrations/005_hotel_inquiries.sql` — Direct guest-to-hotel inquiry inbox table and RLS policies.

Once applied, restart the SERENAIRE server and check `GET /api/health` — `database.mode` will report `"supabase_connected"` and `supabaseSchemaReady: true`.

---

## 3. Supabase Storage Buckets

Create the following Storage buckets in **Supabase Dashboard → Storage**:

| Bucket | Visibility | Purpose |
|---|---|---|
| `hotel-covers` | Public | Primary property hero/cover photography |
| `hotel-galleries` | Public | Additional hotel gallery photos |
| `room-images` | Public | Room category photos |
| `destinations` | Public | Regional valley photography |
| `avatars` | Public | User profile avatars |
| `owner-documents` | **Private** | Business/DTS licenses & owner CNIC verification (served only via short-lived signed URLs to admins) |

---

## 4. Initial Administrator Bootstrap

1. Deploy or start the app (`npm run build && npm start`).
2. Navigate to `/admin` (linked quietly in the footer under *Governance*).
3. If `ADMIN_PASSCODE` is not set in server env, the screen prompts you once to **Claim Initial Administrator Access** with a minimum 10-character passcode.
4. Once claimed (or if `ADMIN_PASSCODE` is set in server environment variables), initial bootstrap permanently locks and `/admin` requires the verified administrator credential.

---

## 5. Production Build Verification

```bash
npm install
npm run lint
npm test
npm run build
npm start
```
