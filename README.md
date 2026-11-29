# TradingProFX

A TradingPRO-inspired trading platform: React client portal + marketing site, Fastify API, PostgreSQL persistence,
an isolated paper-trading engine, pending orders, backtesting, funding/KYC/support workflows, and a full admin panel.
Market data comes from Twelve Data when a key is configured, with a clearly-labelled public fallback feed otherwise.

## Funded programme (prop trading)

TradingProFX operates as **brokerage + prop firm** under one brand: the brokerage side keeps the demo/live accounts and
terminal, and the funded programme adds Tradeify-style challenges on top of the same engine and database.

- **Public pages**: `/funded-trader` (programme intro), `/challenges` (plan cards + checkout), `/rules` (targets, drawdown,
  payouts), `/how-it-works` (journey), `/platform` (terminal overview).
- **Trader hub**: `/dashboard` (live risk meters per account), `/dashboard/accounts`, `/dashboard/analytics`
  (equity curve, daily P&L, consistency), `/dashboard/journal`, `/dashboard/payouts`.
- **Admin**: `/admin/prop` — plan CRUD, challenge accounts with force evaluate/pass/fail/reset, payout review queue.
- **Plans**: seeded from public prop-firm conventions ($10K/$25K/$50K evaluations at $79/$153/$263, instant-funding
  variants, 80% split, static drawdown, soft daily loss, payouts any time) — every field is editable in the admin panel.

**Risk rules are enforced server-side** (`server/engine/risk.ts` is a pure, unit-tested module; `server/engine/prop.ts`
applies it). Limits are checked on every order placement, on every pending-order fill and continuously in the market poll
loop: soft daily-loss locks, hard daily-loss and drawdown breaches (positions auto-closed), evaluation pass promotion to a
funded account, consistency and minimum-day rules, payout eligibility, and live-eligibility tracking. The browser only
renders reports produced by the backend.

## Status (verified)

Everything below was verified end-to-end in a clean environment against PostgreSQL 19 and the live fallback feed:

| Area | Status |
| --- | --- |
| Frontend build (`npm run build`) | Passing |
| API build (`npm run build:api`) | Passing (decimal.js NodeNext import fix) |
| Engine tests (`npm run test:engine`) | 4/4 passing |
| PostgreSQL schema + migrations | Applied to Supabase (19 tables, 16 instruments, admin account seeded) |
| Registration / login / sessions | Verified (bcrypt + JWT, suspension checks) |
| Market quotes (fallback feed) | Verified — Kraken crypto bid/ask + Yahoo FX/metals/indices |
| Candles + charts (6 timeframes) | Verified — Kraken OHLC + Yahoo chart history |
| Market orders | Verified — fills on fresh quotes, margin checks, idempotency |
| Pending limit/stop orders | Verified — placement, trigger fills, cancellation |
| Positions | Verified — live mark-to-market, close, SL/TP modify, protective triggers |
| Backtesting | Verified — SMA crossover, 1,283 bars, metrics persisted |
| Funding | Verified — live account, deposit checkout + signed webhook credit, withdrawal review |
| KYC | Verified — document upload, submission, admin review, document retrieval |
| Support | Verified — ticket creation, threaded replies, admin queue |
| Admin panel | Verified — overview, users, funding, KYC, tickets, instruments, audit log |
| Funded programme: plans, checkout, activation | Verified — purchase → signature-verified callback → evaluation account |
| Funded programme: order guard | Verified — plan limits (max lots, max positions) rejected server-side |
| Funded programme: progression | Verified — evaluation pass → funded reset with fresh terms |
| Funded programme: payouts | Verified — eligibility, 80% split, approval deduction, rejection, live-eligibility |
| Funded programme: breach engine | Verified — hard daily loss caught by the poll loop, positions closed, orders blocked |
| Browser E2E — brokerage (29 checks) + funded (27 checks) | Passing with zero console errors and zero failed requests |

## Quick start (local)

```bash
npm install
cp server/.env.example .env         # then set DATABASE_URL + JWT_SECRET
npm run build:api && npm run db:migrate
npm run build                       # builds the React client into dist/
npm run dev:api                     # http://localhost:8080 (serves API + client)
# optionally: ADMIN_EMAIL=you@example.com npm run admin:promote
```

`server/.env.example` documents every variable. The API serves the built client when `dist/` exists, so a single
process (and a single Render service) runs the whole platform.

## Deployment

### 1. PostgreSQL (required)

Any PostgreSQL 15+ works. This project has been provisioned and verified against **Supabase** (project
`tradingprofx`, eu-west-1) — schema, instruments and admin account are already applied there.

Use the **connection pooler** string from Project Settings → Database (the host prefix varies per project —
`aws-0-…` or `aws-1-…`; copy the exact host from the dashboard):

```
postgresql://postgres.<project-ref>:<password>@aws-1-<region>.pooler.supabase.com:5432/postgres
```

Set `DATABASE_URL` to that string and `DATABASE_SSL=true` (certificate-verifying TLS). If your environment
sits behind a TLS-inspecting proxy, `DATABASE_SSL=no-verify` encrypts without verification. The schema is
applied by `npm run db:migrate` — it is idempotent and safe to re-run on fresh or existing databases.

### 2. API + client on Render

`render.yaml` is a ready blueprint for a single web service that builds both the API and the client:

```bash
# Build:  npm install --include=dev && npm run build && npm run build:api && npm run db:migrate
# Start:  node dist-server/index.js
```

Set the env vars in the Render dashboard: `DATABASE_URL`, `DATABASE_SSL=true`, `JWT_SECRET` (generate),
`TWELVEDATA_API_KEY` (optional), `CORS_ORIGIN` (only if the client is hosted elsewhere), `TRUST_PROXY=true`.

### 3. Client on Vercel (optional)

The repository includes `vercel.json` (Vite preset + SPA rewrites). Deploy the repo to Vercel and set:

```
VITE_API_BASE_URL = https://your-render-service.onrender.com
```

and add the Vercel domain to `CORS_ORIGIN` on the API (comma-separated list). Without `VITE_API_BASE_URL`
the client calls the same origin, which is correct for the single-service Render deploy.

## Market data

- **Twelve Data** (primary): set `TWELVEDATA_API_KEY`. The free tier is 8 credits/minute — the poller rotates
  through instruments to stay within budget (`MARKET_POLL_MS` default 60s).
- **Public fallback** (keyless): Kraken REST ticker for crypto (real bid/ask, execution source `provider`) and
  Yahoo Finance for FX/metals/indices/energy (last price with an explicitly labelled modeled demo spread,
  execution source `paper_modeled`, controlled by `PAPER_SPREAD_BPS`).
- The UI always shows which source is active (`/v1/market/status`, the feed pill in the portal, and per-quote
  provider labels). Trading is disabled for any instrument without an executable bid/ask.

## Trading engine

- Market, limit and stop orders with idempotency keys, SL/TP validation, margin checks against ledger-derived
  balances and pending-order fills driven by fresh quotes.
- Protective stop-loss/take-profit triggers evaluated on every market poll; closes post a realized-P&L ledger
  entry with a close reason (`manual` / protective).
- Decimal.js math throughout; every balance change is an append-only `ledger_entries` posting.
- Notifications on fills, closes, funding reviews and KYC decisions; audit events on every money/admin action.

## Repository layout

```
server/            Fastify API (auth, routes, market data, engine, backtests) + SQL schema
  db/schema.sql    Idempotent schema: users, accounts, instruments, orders, positions, ledger,
                   quotes, candles, funding, KYC, tickets, notifications, referrals, audit, backtests
src/               React client (marketing site, auth, portal, terminal, admin panel)
docs/              Architecture and deployment notes
render.yaml        Single-service Render blueprint
vercel.json        Vercel preset for the client-only deploy
```

## Quality checks

```bash
npm run typecheck      # client + server type safety
npm run build          # client production build
npm run build:api      # server production build
npm run test:engine    # financial-math + risk-rule unit tests (12 tests)

# Browser end-to-end suites (optional, requires playwright):
npm i -D playwright && npx playwright install chromium
node scripts/e2e-smoke.mjs     # brokerage: 29 checks
node scripts/e2e-funded.mjs    # funded programme: 27 checks
```

## Safety boundaries

Execution is **paper-only** against live market data; no live broker is connected and no real money can be
deposited. Funding uses a demo payment provider whose callbacks are verified with an HMAC signature — the same
code path a real PSP webhook would use. Nothing in this repository is investment advice.
