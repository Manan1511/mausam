# Mausam Artwork

React, Tailwind, and TypeScript storefront served by one Express application. The current backend uses Supabase PostgreSQL and Storage, with native customer/admin accounts, Razorpay checkout, and optional Hostinger SMTP.

## Local development

1. Use Node.js 22.12 or newer and run `npm ci`.
2. Copy `.env.example` to `.env`. Preview mode works without a database or payment credentials.
3. Run `npm run dev`; Vite serves the UI on port 5173 and proxies `/api` to Express on port 3000 (or `PORT` in `.env`).
4. For database-backed checkout, use a dedicated Supabase staging project, the PostgreSQL Session Pooler URL, strong `SESSION_SECRET` and `JOB_RUNNER_SECRET`, and Razorpay **test** keys. Set `APP_MODE=test`.

## Verification

```powershell
npm test
npm run typecheck
npm run lint
npm run build
```

PostgreSQL integration tests run only when `TEST_DATABASE_URL` points to a dedicated test database.

## Hostinger deployment

Read [the Supabase migration and operations runbook](SUPABASE+ADMIN.md) first. The app still runs as a Node.js 22 Express Web App on Hostinger. It connects to Supabase with server-only credentials; Hostinger continues to serve the React client and API. Never put database, Supabase secret, Razorpay, SMTP, admin-bootstrap, or job secrets in browser variables or committed files.

[HOSTINGER+ADMIN.md](HOSTINGER+ADMIN.md) and [docs/HOSTINGER_SETUP.md](docs/HOSTINGER_SETUP.md) describe the former MySQL setup and are retained for rollback history. [SHOPIFY+ADMIN.md](SHOPIFY+ADMIN.md) is historical as well.
