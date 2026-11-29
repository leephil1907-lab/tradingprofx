# Implementation Plan

## Foundation (committed)
- React/TypeScript/Vite application
- Responsive workspace shell
- Market-watch interaction and instrument selection
- Explicit disconnected/sample-data states
- Architecture and implementation documentation

## Next milestones
1. Route inventory and reference-page visual audit.
2. Authentication and server-side authorization.
3. PostgreSQL schema, migrations and row-level security.
4. Market-data provider contract, historical candles and quote streaming.
5. Chart workspace with real OHLC data and persisted layouts.
6. Demo account, decimal-safe ledger and paper execution.
7. OMS, risk and margin calculations with invariant tests.
8. Broker execution adapter behind a disabled-by-default live gate.
9. Deposits/withdrawals with signed webhooks and reconciliation.
10. Admin, KYC workflow, audit, notifications and support.
11. Backtesting and strategy research as a separate subsystem.
12. Social/copy trading and partner commissions after execution and risk controls are stable.
13. E2E, security, performance and mobile verification.

## Acceptance criteria
- No fabricated live quotes, account balances, trades or payment statuses.
- No dead controls or unimplemented routes marked as complete.
- All monetary writes originate from authorized server-side domain services.
- Every financial command is idempotent and auditable.
- Demo and live environments are strictly isolated.
- CI runs typecheck, unit tests, integration tests and production build.
- Deployments expose health/readiness status and integration connectivity.
