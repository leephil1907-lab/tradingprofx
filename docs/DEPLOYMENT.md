# Deployment guide

## Required services

- PostgreSQL 15+ database.
- Node 20 API service.
- Static web hosting (or serve `dist` behind the API).
- Twelve Data API key for market quotes.

## API environment

Set `DATABASE_URL`, `JWT_SECRET` (32+ random bytes), `CORS_ORIGIN` (exact production web origin), `TWELVEDATA_API_KEY`, `DATABASE_SSL=true`, and `NODE_ENV=production`.

The Render blueprint runs `npm run db:migrate` after compiling the API. For manual setup, run `npm run build:api && npm run db:migrate`. The API health check is `/health`.\n\nAfter the first user registers, bootstrap the initial administrator from a trusted terminal with `ADMIN_EMAIL=existing-user@example.com npm run admin:promote` while the API database environment is configured. The command promotes only an existing account and records an audit event. Sign out and sign back in to refresh the role claim.

## Web environment

Set `VITE_API_BASE_URL` to the API origin. Vite variables are public and must never contain secrets.

## Market data

The Twelve Data adapter polls quotes for the enabled instrument list. API plan limits apply. The backend broadcasts normalized quote events over `/v1/market/stream`. A missing API key intentionally leaves the feed disconnected. Do not display placeholder prices as live.

## Database

Back up PostgreSQL before migrations. Restrict database network access to the API service. Use managed backups and TLS. Rotate JWT secrets carefully; rotation invalidates existing sessions.

## Demo trading

Registration creates a demo account funded with a clearly labelled 10,000 USD paper balance. Orders execute only against fresh provider quotes. Demo positions and realized P&L are persisted. No live order route is implemented.

## Production blockers

- Configure and validate the market-data provider key and entitlement.
- Configure managed PostgreSQL and run migrations.
- Set production CORS origin and JWT secret.
- Add KYC/compliance, payment provider, support operations and authorized broker execution before any live-money capability.
