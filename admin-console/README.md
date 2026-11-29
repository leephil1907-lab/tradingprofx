# Private administration console

This directory is a separate static application. It is not imported by the customer React app and has no customer-facing route.

## Render deployment

The root `render.yaml` includes a separate static service named `tradingprofx-admin` with `admin-console/` as its root directory. After syncing the blueprint:

1. Open the new static service in Render.
2. Add the custom domain `admin.tradingprofx.com` (or your chosen private operations hostname).
3. Add the admin hostname to the API service's comma-separated `CORS_ORIGIN` value, alongside the customer website origin.
4. Open the admin hostname, enter the API service URL, and sign in with an account whose database role is `admin`.
5. Verify that a normal client account receives an administrator-permissions error.

The console keeps its API URL and session token in the current browser session only. It calls the API using a bearer token and the API enforces `requireAdmin` on every administrative endpoint. The hostname is not a substitute for server-side authorization.

## Operational notes

- Promote an administrator using `ADMIN_EMAIL=you@example.com npm run admin:promote` after the user has registered.
- The console supports overview, user suspension/reactivation, funding review, prop challenge payment-reference review, KYC review/document viewing, support replies, and instrument enable/disable.
- Prop activation remains disabled until the automated prop risk engine is implemented, tested and explicitly enabled.
- The console cannot create a real payment, payout, broker execution or KYC-vendor integration.
- KYC documents are currently stored on the API service filesystem. Use private durable object storage before production use, especially with ephemeral/multiple API instances.
- Use HTTPS, restrict administrator accounts, enable MFA at the identity/hosting layer where available, and monitor audit events.
