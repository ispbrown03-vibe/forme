# DRESSVO MVP

Mobile-first swipe clothing discovery with a public editorial homepage (`/`), signed-in Discover deck (`/discover`), Saved edit (`/saved`), Pinterest board onboarding (`/onboarding`), and AI stylist filtered search.

## Start Local Preview

```bash
npm install
npm run catalog:import -- --file data/catalog-sample.csv
npm run build
npm run start
```

Open **http://127.0.0.1:3000/** (public homepage). Signed-out `"Find my style"` leads to `/signup` → `/onboarding` → `/discover`; signed-in `"Find my style"` leads straight to `/discover`.

## Move to Live Private Pilot (Neon + Email + Vision/Stylist)

1. Copy `.env.example` to `.env.local` and supply:
   - `DATABASE_URL` — Neon Postgres connection string
   - `AUTH_SECRET` — random 32-byte hex secret (`openssl rand -hex 32`)
   - `RESEND_API_KEY` and `EMAIL_FROM` — live password recovery email delivery (or `NEON_AUTH_BASE_URL` / `NEON_AUTH_PROJECT_ID`)
   - `GEMINI_API_KEY` or `OPENAI_API_KEY` — server-only vision (Pinterest board extraction) and stylist filter parsing
   - `APP_URL` — base URL for recovery links (e.g. `http://127.0.0.1:3000`)
2. Run database migrations and import your real multi-retailer CSV:
   ```bash
   npm run db:migrate
   npm run catalog:import -- --file data/catalog-sample.csv --dry-run
   npm run catalog:import -- --file data/catalog-sample.csv
   ```
3. Run tests and rebuild:
   ```bash
   npm test
   npm run build
   npm run start
   ```
