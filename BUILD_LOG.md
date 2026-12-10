# FORME Build Log (Loops 01–07)

Baseline checkpoint commit: `ef7eb96` (`checkpoint: approved static FORME discovery prototype`, mobile baseline archived at `work/baselines/loop-01-mobile-before.png`).

| Loop | Deliverable | Status | Verification & Notes |
| --- | --- | --- | --- |
| 01 | Preserve approved UI in Next.js | **Passed** | Ported exact FORME slate/vermilion design, 3 approved fixture cards (`isDemo: true`), drag-swipe, keyboard (`←`/`→`/`Z`), Undo, and retailer links into `src/components/DiscoveryApp.tsx` + `src/app/globals.css`. |
| 02 | Real accounts & server sessions | **Partial (Local Pass / External Auth Blocked)** | Implemented `/signup`, `/login`, `/logout`, `/forgot-password`, `/reset-password`, scrypt password hashing, HttpOnly server sessions, private route guards (`/saved`, `/onboarding`, `/api/swipes*`, `/api/saved`, `/api/onboarding/*`), and single-use recovery tokens. **Blocked on external credentials:** `NEON_AUTH_BASE_URL` / SMTP inbox not yet provided; verified with local server sessions and local preview recovery links. |
| 03 | Catalog schema & CSV import | **Partial (Local Pass / Live Neon Blocked)** | Added `db/migrations/001_init.sql`, `scripts/migrate.mjs`, `scripts/import-catalog.mjs`, `data/catalog-sample.csv` (12 items across 5 retailers), and `data/catalog-invalid.csv`. Automated test `V04` passed: dry-run (`12 rows`), repeat-safe upsert (`12 inserted` -> `0 inserted, 12 updated`), invalid-batch rollback (`0 rows modified`). **Blocked on external credentials:** `DATABASE_URL` (Neon Postgres) not yet supplied. |
| 04 | Persist swipes, stale-safe Undo, Saved | **Passed (Local Store) / Neon Pending** | Implemented `POST /api/swipes` (idempotent per `userId+productId`, inline retry on failure without skipping cards), `POST /api/swipes/undo` (stale-decision `409` guard), and `/saved` derived from likes with strict per-account isolation. |
| 05 | Pinterest onboarding + deterministic ranking | **Partial (Ranking & Upload Guard Passed / Live Vision Blocked)** | Implemented `/onboarding` (max 5 JPEG/PNG/WebP <= 5 MB, explicit Analyze button, in-memory buffer zeroing in `finally`, Skip, Replace, Clear, editable vocabulary tags) and deterministic `rankUnseenProducts` (`0..+2` board, `+2` like, `-1` pass, clamped `[-5,+5]`, mean distinct-tag score, 5th-card diversity, pre-rank filters). Automated test `V08` passed. **Blocked on external credentials:** `GEMINI_API_KEY` or `OPENAI_API_KEY` needed for live vision extraction. |
| 06 | AI stylist filtered search | **Partial (Catalog Filtering Passed / Live LLM Blocked)** | Implemented single stylist bar on Discover + `POST /api/stylist` with Zod filter validation and deterministic fallback. Automated test `V09` passed (`"black going-out pants under $150"` returns only 2 catalog matches `<= $150`; no-match returns 0; never invents items). **Blocked on external credentials:** `GEMINI_API_KEY` or `OPENAI_API_KEY` needed for live LLM query parsing. |
| 07 | Private pilot build & walkthrough | **In Progress** | `npm test` (3/3 passed) and `npm run build` (21/21 routes built) passed cleanly. Running live mobile (`390x844`) & desktop (`1280x800`) walkthrough on `http://127.0.0.1:3000`. |

### Loop 07 Walkthrough & Post-Walkthrough Polish
- **Self-run uncoached walkthrough (mobile `390 × 844` + desktop `1280 × 800`) on `http://127.0.0.1:3000`:**
  - Verified unauthenticated `/saved` → `/login?next=/saved` redirect.
  - Verified Account A (`alice@forme.test`) sign-up → `/onboarding` (`tailored`, `navy`, `coats`) → personalized top card (`ATELIER SOREL MIDNIGHT STAND-COLLAR COAT`) → Like, Pass, Undo restore, Like → `/saved` persistence across page reload.
  - Verified stylist search (`"black going-out pants under $150"` → 2 catalog matches `<= $150`; `"red silk gown under $50"` → `NO CATALOG MATCHES.` + `CLEAR FILTER →`).
  - Verified Account B (`bob@forme.test`) isolation (`SAVED 0`) and full password recovery (`/forgot-password` → single-use `/reset-password?token=...` → sign-in with new password).
- **Walkthrough polish applied:**
  - Truncated long retailer hostnames cleanly inside `.meta-right` (`min-width: 0`, ellipsis) so domains like `SHOP.DOVERSTREETMARKET.COM` never clip past the `390px` card border.
  - Fixed deck counter on empty stylist search results (`(00 / 00)` instead of `(01 / 00)`).

---

## Completion Pass — Public Homepage (`/`), `/discover` Split & Final Walkthrough
- **Public Homepage (`/`):** Rebuilt `src/app/page.tsx` + `src/components/HomeSwipePreview.tsx` from `AI Stylist Hero (2).png` using 14 exported photographs (`public/assets/hero/hero-01..14.jpg`), responsive desktop (`1280 × 800`) and mobile (`390 × 844`) layouts, primary `"Find my style"` CTA (`/signup` when signed out, `/discover` when signed in), visible `"Sign in"` link (`/login`), and live interactive `(04) SWIPE` 3-card fixture teaser.
- **Discover Route (`/discover`) & Mobile Navigation:** Moved Discover to `src/app/discover/page.tsx` with `DISCOVER`, `SAVED`, and `MENU ▾` (`PINTEREST BOARD`, `HOMEPAGE`, `SIGN OUT`) so signed-in users navigate straight to `/discover` without detouring through `/`.
- **Recovery Email Support:** Wired zero-dependency Resend email delivery (`RESEND_API_KEY` + `EMAIL_FROM`) into `src/app/api/auth/forgot-password/route.ts` with transparent local fallback when unconfigured.
- **Evidence & Screenshots:**
  - `work/baselines/loop-01-homepage-desktop.png` (`1280 × 800`, host-verified)
  - `work/baselines/loop-01-discover-mobile.png` (`390 × 844`, host-verified)
  - Automated tests (`npm test`): **3/3 passed** (local).
  - Production build (`npm run build`): **22/22 routes passed**.
  - Uncoached browser walkthrough (`390 × 844` + `1280 × 800`): **Passed (local)** across `/` → `/signup` → `/onboarding` → `/discover` → Like/Pass/Undo → `/saved` persistence → stylist budget & empty-state search → signed-in `/` CTA → `SIGN OUT` → `/`.
  - **Blocked on live credentials:** Neon `DATABASE_URL`, live email (`RESEND_API_KEY` / `NEON_AUTH_*`), live vision/stylist key (`GEMINI_API_KEY` or `OPENAI_API_KEY`), and owner's real multi-retailer pilot CSV + two contrasting Pinterest board screenshots.

---

## Cropping & Motion Polish Pass
- **Homepage framing & mobile hero:**
  - Single-line header across `320px`, `390px`, and `1280px` (`white-space: nowrap`, full touch height).
  - Mobile hero (`< 760px`) renders `DRESSED BY LOGIC.` above the `3:4` hero panels so corner city tags and look captions are never overlapped; desktop (`>= 760px`) preserves the overlapping editorial display treatment from `AI Stylist Hero (2).png` with `4 / 4.4` framing (`max-height: 590px`) keeping faces, collars, and coat tailoring fully visible.
  - Matched every editorial frame to its image orientation: `1:1` for collar detail (`hero-03`), `contain` inside slate-matted `3:4` frames for the two `1456 × 1088` landscape photos in `(02)` (`hero-05-rack`, `hero-08-knits`), `3:4` portrait for the seated portrait in `(03)` (`hero-09-seated`), and `min-width: 0` across all grid items for clean `320px` fit.
- **Discover short-screen scrolling & framing:**
  - Removed fixed `100dvh` height lock on `.discovery-screen` so short screens (`320 × 568`) scroll naturally while keeping `.photo-frame` at its natural `3:4` portrait ratio (`max-height: 455px`) with brand, title, price, retailer link, and `UNDO / × PASS / ♥ LIKE` fully reachable.
- **Subtle motion (`150–250ms`, `prefers-reduced-motion` respected):**
  - Added `src/components/RevealOnView.tsx` (`220ms` fade + `8px` rise on homepage media while keeping CTAs immediately usable).
  - Refined Discover swipe settle (`200ms` cubic-bezier) on canceled drag, directional exit (`210ms`) on confirmed swipe, and a `220ms` visual pulse on `SAVED` / `LIKED` after a Like.
- **Verification:** `npm test` (`3/3`), `npm run build` (`22/22` routes), and browser inspection across `320 × 568`, `390 × 844`, and `1280 × 800` on `/` and `/discover`.
