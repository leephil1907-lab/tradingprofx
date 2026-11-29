# TradingProFX

A TradingPRO-inspired trading platform foundation with a React client portal, Fastify API, PostgreSQL persistence, isolated paper-trading engine and a Twelve Data market-data adapter.

## Implemented in this repository

### Web application
- React 18, TypeScript, Vite and responsive trading workspace
- Registration and login screens
- Authenticated client dashboard
- Market watch driven by backend quotes (no hardcoded sample prices)
- Lightweight Charts candlestick component backed by historical OHLC candles
- WebSocket quote stream
- Demo order ticket, positions and close-position action
- Visible feed and disconnected states

### API and persistence
- Fastify API with CORS, Helmet and rate limiting
- Password hashing with bcrypt and signed JWT sessions
- PostgreSQL schema and migration runner
- User-owned account and position routes
- Instrument registry and market quote/candle endpoints
- Idempotent paper order placement
- Demo account creation with a 10,000 USD paper opening balance
- Decimal.js P&L, margin and equity calculations
- Persistent orders, positions, immutable ledger postings and audit events
- Demo stop-loss / take-profit trigger processing from fresh quotes\n- Historical SMA crossover backtesting with persisted run metrics\n- User-isolated ledger history and research APIs
- Funding request, KYC metadata, support ticket and notification workflows
- Admin review endpoints for KYC and funding requests

## Technology

- Frontend: React, TypeScript, Vite, Tailwind, React Router, TanStack Query, Zustand, Lightweight Charts
- API: Node.js 20, Fastify, Zod, PostgreSQL
- Financial math: Decimal.js
- Authentication: bcryptjs + jose JWT
- Market data: Twelve Data REST quote and time-series endpoints, internal WebSocket broadcast

## Local development

1. Install Node.js 20+ and PostgreSQL 15+.
2. Install dependencies: `npm install`.
3. Copy `server/.env.example` to `.env` and set the database URL and a strong JWT secret.
4. Build API output and apply schema: `npm run build:api && npm run db:migrate`.
5. Start API: `npm run dev:api`.
6. In another terminal, set `VITE_API_BASE_URL=http://localhost:8080` in the root `.env` and run `npm run dev`.

## Market data setup

Set `TWELVEDATA_API_KEY` in the API service environment. The adapter requests quote and historical time-series data for supported instruments. Provider entitlements, request quotas and symbol availability apply. If the provider supplies only a mid/last price, the demo engine uses an explicitly configured modeled spread (`PAPER_SPREAD_BPS`, default 1.5 bps) for paper fills only; it is never represented as a provider bid/ask and cannot be used for live execution. Without a valid key, the app shows disconnected/no-data states and blocks order execution.

## Deployment

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and [render.yaml](render.yaml). Configure PostgreSQL, `JWT_SECRET`, `CORS_ORIGIN`, `TWELVEDATA_API_KEY`, and frontend `VITE_API_BASE_URL`.

## Trading safety and boundaries

- The implemented execution engine is **paper/demo only**.
- There is no live brokerage order route or broker credential handling in this build.
- Funding endpoints are request/review workflows; they do not process card, bank, crypto or payout transactions.
- KYC stores submission metadata and a storage key; secure document upload, vendor verification and regulatory workflows still need a configured provider.
- Social/copy-trading and backtesting tables are present as foundations; full execution, strategy runtime, partner commissions and research UI remain to be implemented.
- Live trading must not be enabled until an authorized broker, market-data entitlement, jurisdictional compliance, operational risk controls and reconciliation are integrated and verified.

## Quality checks

```bash
npm run typecheck
npm run build
npm run build:api
npm run test:engine
```

GitHub Actions runs the frontend typecheck/build and backend build/financial-math tests on pushes and pull requests.
