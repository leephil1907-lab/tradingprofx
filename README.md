# TradingProFX

A TradingPRO-inspired trading platform: React client portal + marketing site, Fastify API, PostgreSQL persistence,
an isolated paper-trading engine, pending orders, backtesting, funding/KYC/support workflows, and a separate admin console source.
Market data comes from Twelve Data when a key is configured, with a clearly-labelled public fallback feed otherwise.

## Implementation status

The repository contains a React customer application, Fastify API, PostgreSQL schema, paper-trading engine, market-data adapters, and a standalone private admin-console source under `admin-console/`.

The current product is **paper trading only**. Market quotes may come from external public/provider feeds, but orders are simulated. No live broker execution, production payment processor, real-money deposits, or automated payouts are connected.

| Area | Repository implementation | Production dependency / remaining work |
| --- | --- | --- |
| Customer website and trader portal | Present | Run CI, browser QA and verify deployed domain |
| Authentication and database | Present | Configure production PostgreSQL and rotate secrets |
| Market data | Twelve Data, Kraken and Yahoo adapters | Validate provider terms, symbol mapping, freshness and live uptime |
| Trading engine | Simulated market/limit/stop orders, ledger and protective orders | Broker adapter, reconciliation and execution controls |
| Prop challenges | Plans, enrollment, drawdown/target monitoring and evaluation review workflow | Validate automated risk engine under load; verified PSP, payout rules, funded progression and legal terms |
| Funding | Request/review workflow | Production PSP checkout and provider-specific signed webhooks |
| KYC | Upload and review workflow | Durable private object storage, retention controls and KYC vendor |
| Administration | Separate static console source and protected API | Deploy admin static service and bind private domain; test admin role |
| Notifications/email | In-app notifications and email outbox | Configure and verify SMTP delivery |
| Quality assurance | Typecheck, builds and engine test scripts in CI | Obtain passing current GitHub Actions run and complete E2E/security/load tests |

The prop risk engine monitors equity, daily loss, static maximum drawdown, minimum trading days and expiry using fresh marks. Activation remains disabled by default with `PROP_RISK_ENGINE_ENABLED=false` until CI, staging scenarios and operational monitoring have been independently verified. Do not enable live accounts or real-money funding until the relevant external integrations have been independently tested. The production checkout endpoint intentionally returns 503 until a real payment integration is configured; the local payment simulator is disabled by default and must never be enabled in production.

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

Any PostgreSQL 15+ works. Use a PostgreSQL instance you control. Apply the schema with `npm run db:migrate`; this repository does not assume that a particular hosted database is already provisioned.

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

### Initial administrator

Create or promote your own account using a private email address. Do not publish administrator credentials or seed a known default password in a production database.

```bash
npm run db:migrate
ADMIN_EMAIL=you@example.com npm run admin:promote
```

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
npm run test:engine    # financial-math unit tests
```

## Safety boundaries

Execution is **paper-only** against live market data; no live broker is connected and no real money can be
deposited. Funding uses a demo payment provider whose callbacks are verified with an HMAC signature — the same
code path a real PSP webhook would use. Nothing in this repository is investment advice.
