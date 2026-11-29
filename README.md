# TradingProFX

TradingProFX is a modular trading-platform application scaffold designed for a TradingPRO-inspired broker experience: public website, authenticated client portal, market terminal, risk controls, portfolio, funding workflows and administration.

## Status

This repository was empty when implementation began. This commit establishes the frontend foundation and a documented production architecture. It does **not** claim that live brokerage execution, payments, KYC, or market-data credentials are connected.

## Stack

- React 18 + TypeScript + Vite
- Tailwind CSS
- React Router
- Lightweight Charts
- TanStack Query
- Zustand
- Node.js/Fastify API (planned backend workspace)
- PostgreSQL/Supabase (planned persistence)
- Redis/WebSockets (planned realtime infrastructure)

## Development

```bash
npm install
npm run dev
```

## Environment

Copy `.env.example` to `.env`. Never put provider secrets in Vite-prefixed variables; browser-exposed variables are public.

## Architecture principles

1. One account and ledger model; no duplicated financial state.
2. Decimal-safe monetary arithmetic on the server.
3. Separate demo and live account namespaces and ledgers.
4. Live trading remains disabled until an authorized execution adapter, market data, risk configuration and compliance controls are verified.
5. Market quotes must expose provider and freshness status.
6. All privileged actions are server-authorized and audited.
7. Payment credits are posted only after signed provider webhook verification.

## Planned modules

- Public site and content
- Authentication, profiles and KYC
- Client portal and account management
- Market data adapters and WebSocket gateway
- Charting, indicators and watchlists
- Order management and execution adapters
- Risk, margin, positions and immutable ledger
- Deposits, withdrawals and reconciliation
- Admin, audit, support and notifications
- Research, backtesting and paper trading
- Partnerships and social trading

See `docs/ARCHITECTURE.md` and `docs/IMPLEMENTATION_PLAN.md`.
