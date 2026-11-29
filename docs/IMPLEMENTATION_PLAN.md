# Implementation Plan

## Implemented in the current repository
- React/TypeScript/Vite responsive client portal and authentication screens
- PostgreSQL schema and repeatable initial schema migration
- Fastify API, password hashing, signed JWT sessions and user-owned account endpoints
- Demo account creation with opening paper balance
- Decimal-safe P&L, equity and margin calculations
- Idempotent market paper orders, persistent positions and ledger postings
- Demo stop-loss/take-profit processing on fresh quotes
- Twelve Data quote and historical candle adapter
- Backend WebSocket quote broadcast and Lightweight Charts OHLC chart
- Funding request/review, KYC metadata/review, support tickets and notifications
- Historical SMA crossover backtest with stored metrics
- Admin user/audit/funding/KYC endpoints and audited administrator bootstrap
- Render blueprint, environment templates, CI workflow and deployment documentation

## Remaining implementation milestones
1. Reconstruct all public TradingPRO reference pages and complete the responsive marketing site.
2. Add pending limit/stop orders, modification/cancellation, order event history and more complete risk limits.
3. Add persisted chart layouts, indicators, drawing tools, alerts, market sessions and multi-chart workspaces.
4. Add proper email verification, password reset, MFA, session revocation and account security settings.
5. Add secure KYC document upload and integration with a verified KYC provider.
6. Add payment-provider adapters, signed webhook verification, payout processing and reconciliation. Current funding endpoints are review workflows only.
7. Add complete admin interface, support-agent replies, user/account controls, instrument management and operational monitoring.
8. Add strategy builder, backtest UI, replay, additional strategy models and richer performance analytics.
9. Implement social/copy trading execution, partner attribution and commission accounting.
10. Integrate an authorized broker execution adapter only after provider credentials, account permissions, instrument specifications, compliance and operational risk approval.
11. Add database row-level security where Supabase is used, retention policies, backups, observability and disaster recovery.
12. Add end-to-end, load, penetration and financial invariant testing; verify Render deployment and production flows.

## External setup required
- Provision PostgreSQL and set `DATABASE_URL`.
- Set a strong `JWT_SECRET` and exact production `CORS_ORIGIN`.
- Set a valid Twelve Data key and confirm its market-data entitlement.
- Set the frontend `VITE_API_BASE_URL`.
- Register a user and promote the first admin from a trusted terminal.
- Configure separate payment/KYC/broker providers before enabling those workflows.

## Acceptance criteria
- No fabricated live quotes, balances, trades or payment statuses.
- Demo and live environments remain isolated.
- All financial writes originate from authorized server-side domain services.
- Financial commands are idempotent and auditable.
- Provider source, quote freshness and paper-spread modeling are visible.
- CI must pass frontend typecheck/build, backend build and financial-math tests.
- Production deployment must pass API readiness, database migration and browser-to-API verification.
