# SERENAIRE — Architecture & Implementation Plan

## 1. Existing Repository Inspection

### Current Runtime & Build Stack
- **Frontend Framework**: React 19 (`react: ^19.0.1`, `react-dom: ^19.0.1`) with Vite 8 (`vite: ^8.3.0`, `@vitejs/plugin-react: ^6.1.1`).
- **Language**: Strict TypeScript (`typescript: ^7.0.2`).
- **Motion & Graphics**: GSAP (`gsap: ^3.12.7`) with `ScrollTrigger`, Lenis (`lenis: ^1.1.20`), and custom procedural WebGL2/Canvas modules (`src/webgl/heroCanvas.ts`, `src/webgl/specsCanvas.ts`).
- **Fonts & Assets**: Local bundled `DM Sans` (400, 500, 700) and `DM Mono` (400–700) in `public/assets/fonts/`.
- **Styling Baseline**: Custom CSS design system in `src/styles/main.css` featuring:
  - Light/dark theme tokens via `:root` and `:root[data-theme='dark']`
  - Shape tokens (`--radius-card: 12px`, `--radius-pill: 999px`)
  - Easing curves (`--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)`)
  - Single-line 64px glassmorphic header (`backdrop-filter: blur(18px)`)
  - Subtle fixed `.grain-overlay` and procedural alpine contour WebGL background

### Architectural Decision: Preserving the Working Vite + React Runtime
Per project instructions (*"Use the following technology unless an existing project has a working equivalent. Inspect the existing codebase before making architectural changes"*), SERENAIRE retains the working **React 19 + Vite 8 + TypeScript** frontend and pairs it with a dedicated **Express (`server.ts`)** backend mounted with `vite.middlewares` in development and serving the compiled static bundle + `/api/*` endpoints in production. This preserves the existing WebGL alpine shaders, easing tokens, and Vite build pipeline while delivering full server-side APIs, validation, RBAC, webhooks, and Supabase integration.

---

## 2. Gap Analysis (Missing Requirements Identified)

| Capability | Current Starter State | Required for SERENAIRE |
|---|---|---|
| **Routing & Portals** | Single-page landing view (`src/App.tsx`) | Client router + dedicated portals: Public Discovery, Customer Account (`/account`), Hotel Owner Portal (`/owner`), Executive Admin Console (`/admin`) |
| **Database & Persistence** | Client-only React state (`bag`) | Supabase PostgreSQL with normalized schema, indexes, constraints, DB-level inventory locking, and Row Level Security (RLS) |
| **Authentication & RBAC** | None | Supabase Auth + server-verified `user_roles` (`customer`, `hotel_owner`, `admin`, `super_admin`) |
| **Backend APIs** | None (`vite` dev only) | Express `server.ts` exposing `/api/hotels`, `/api/bookings`, `/api/payments`, `/api/owner/*`, `/api/admin/*`, `/api/contact` |
| **Booking Engine** | Static add-to-bag state | Real date-range inventory checks (`room_availability`), server-side pricing snapshots, atomic booking creation, cancellation & refund rules |
| **Payments & Commissions** | None | Provider-abstracted payment gateway (Safepay, PayFast, Pay-at-Hotel), verified webhooks, server-side commission & settlement ledger |
| **Storage & Media** | External static starter URLs | Supabase Storage buckets (`hotel-covers`, `hotel-galleries`, `room-images`, `owner-documents`, `avatars`, `destinations`) with signed private doc URLs |
| **Multilingual (EN / UR)** | English only (`ltr`) | Full English + Urdu (`dir="rtl"`, `Noto Nastaliq Urdu`, localized PKR currency & dates) |
| **Testing & QA** | No test runner configured | Vitest unit/integration tests covering auth, RLS rules, booking inventory, commissions, and UI states |

---

## 3. Unified Design System (Alpine Editorial × SERENAIRE Hospitality)

SERENAIRE blends the existing editorial alpine styling architecture (glassmorphic 64px top bar, WebGL topographic contour hero, 12px cards / 999px pill actions, tabular mono numbers, and `cubic-bezier(0.23, 1, 0.32, 1)` motion) with SERENAIRE's luxury hospitality brand identity:

- **Color Palette**:
  - **Warm Ivory Canvas (`--bg`)**: `#F7F5EF`
  - **Soft Sage Surface (`--surface`)**: `#DCE8DF` / `#EEF3EF` elevated
  - **Pure White Cards (`--surface-card`)**: `#FFFFFF`
  - **Deep Emerald Accent (`--accent`)**: `#123B32`
  - **Champagne Gold Highlight (`--gold`)**: `#D4AF6A`
  - **Charcoal Ink (`--text-primary`)**: `#252925`
  - **Dark Basalt Theme (`[data-theme='dark']`)**: `#0C100E` canvas, `#141A17` surface, `#EFF3F1` text, `#1F5E50` emerald, `#D4AF6A` gold
- **Typography**:
  - **Display / Editorial Headings**: `Playfair Display` (serif)
  - **Body & UI Controls**: `DM Sans` (clean geometric sans, preserved from starter)
  - **Prices, Metrics & Booking Refs**: `DM Mono` with `font-variant-numeric: tabular-nums`
  - **Urdu RTL Mode (`[lang='ur']`)**: `Noto Nastaliq Urdu` with automatic RTL mirroring

---

## 4. Phased Implementation Roadmap

1. **Phase 1 — Project Inspection & Setup (Current)**: Dependencies, `.env.example`, unified Tailwind v4 + CSS token design system, WebGL shader theme integration, architecture docs.
2. **Phase 2 — Database & Backend**: Complete PostgreSQL SQL migrations (`supabase/migrations/`), RLS policies, Supabase client/server factories, Express `server.ts` foundation, auth & role middleware.
3. **Phase 3 — Public Website**: Homepage, Explore Hotels (real DB filters/sorting/counts), Hotel Details (real availability checks, map coordinates, WhatsApp, reviews), 3-Hotel Comparison, Pakistan Destinations & Detail Pages, About/FAQ/Contact.
4. **Phase 4 — Customer Portal**: Auth flows (sign up, login, password reset), profile & avatar upload, bookings (upcoming/past/cancelled), saved hotels, comparison history, verified review submission.
5. **Phase 5 — Hotel Owner Portal**: Multi-step onboarding & verification docs upload, property & room type CRUD, pricing & availability calendar, reservation management, revenue & commission statements.
6. **Phase 6 — Executive Admin Console**: Server-verified admin access, real-time overview KPIs & charts, property/owner approval & suspension workflows, customer/booking/payment monitoring, destinations/attractions CRUD, review moderation, platform settings, immutable `audit_logs`.
7. **Phase 7 — Booking Engine & Payments**: Transactional room locking, Safepay/PayFast adapter + webhook HMAC verification, Pay-at-Hotel support, cancellation policies, refunds, server-calculated commissions & settlements.
8. **Phase 8 — Testing & Optimization**: Vitest suite for auth, RBAC, booking concurrency, commission math, and responsive EN/UR layout audit.
9. **Phase 9 — Production Readiness**: Vercel + Supabase deployment guide, storage bucket policies, initial admin bootstrap, and production verification checklist.
