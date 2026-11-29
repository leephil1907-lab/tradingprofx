# TradingProFX Architecture

## System boundaries

- **Web client:** presentation, navigation, chart rendering and user interaction. It is not authoritative for money, permissions or execution.
- **API:** authentication enforcement, validation, business workflows and domain orchestration.
- **Ledger:** append-only financial postings. Balances are derived from postings and reconciled; never updated by arbitrary client requests.
- **OMS:** order state machine, idempotency, validation, execution adapter and event publication.
- **Market data:** provider adapters normalize quotes and candles, attach source timestamps and health status, and publish streaming updates.
- **Risk:** account-level and instrument-level limits, margin, exposure and kill switches.
- **Payments:** provider-specific adapters; signed webhook verification and idempotent reconciliation before ledger posting.
- **Admin:** separate role-gated routes and audited commands.

## Suggested backend packages

```
apps/
  web/
  api/
  worker/
packages/
  domain/
  financial-math/
  contracts/
  market-data/
  execution-adapters/
  risk/
  ui/
infra/
  migrations/
  docker/
docs/
```

## Domain invariants

1. Use decimal/fixed-point arithmetic for all monetary values and quantities.
2. Every command that changes money or orders carries an idempotency key.
3. Ledger entries are immutable; corrections are compensating entries.
4. Demo and live accounts are different account types and cannot share balances or positions.
5. Orders move through explicit states; no direct client-side position mutation.
6. Quote records include provider, instrument, source timestamp and received timestamp.
7. Stale/disconnected feeds block live execution.
8. Broker execution must be reconciled against broker confirmations.
9. All user-owned queries enforce ownership on the server and in database policy.
10. Admin operations require role checks and append-only audit events.

## Live execution gate

Live execution stays disabled until a permitted broker/execution provider, account authorization, instrument specifications, market data, risk policy, operational monitoring and compliance review are configured and tested. A paper engine must be isolated from live execution.
