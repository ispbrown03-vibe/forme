# FORME MVP

Mobile-first swipe clothing discovery built with one Next.js App Router application, one Postgres schema (Neon-ready), server-side sessions, operator CSV catalog import, deterministic taste ranking, and AI stylist filtered search.

## Setup & Commands

```bash
# 1. Install dependencies
npm install

# 2. Configure environment (optional for local mode; required for live Neon / Vision / Stylist)
cp .env.example .env.local

# 3. Apply versioned database migrations (when DATABASE_URL is configured)
npm run db:migrate

# 4. Validate and import catalog CSV (dry-run then commit)
npm run catalog:import -- --file data/catalog-sample.csv --dry-run
npm run catalog:import -- --file data/catalog-sample.csv

# 5. Run automated tests (CSV idempotency/rollback, ranking, diversity, budget filters)
npm test

# 6. Production build and start
npm run build
npm run start
```

## Runtime Modes
- **Live Neon Postgres mode:** Active automatically when `DATABASE_URL` is set in `.env.local`.
- **Local pilot mode:** Active when `DATABASE_URL` is omitted, persisting transactional state in `data/local-dev-store.json` while keeping fixture rows (`isDemo: true`) strictly separated from imported catalog rows.
- **Vision & Stylist AI:** Uses `GEMINI_API_KEY` or `OPENAI_API_KEY` server-side only. Uploaded Pinterest screenshots are processed in memory and zeroed/discarded in `finally` blocks. When no model key is set, board onboarding supports manual tag editing/skip and stylist search falls back to deterministic catalog filtering without inventing products.
