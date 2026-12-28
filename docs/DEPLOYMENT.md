# Deployment

Neon (database) → API → Vercel (web). Do them in this order.

The API runs on Render or on Vercel:

- **Render** (section 2) keeps one server running, so Socket.IO live updates work and migrations run on every deploy.
- **Vercel** (project root `apps/api`, same environment variables) has no Socket.IO; the web app refreshes itself every few seconds instead. A production deploy whose build runs `npm run build` also runs the migrations (`scripts/migrate-on-deploy.js`); if they fail, the old version stays live. Rate limits are counted per serverless instance.

## 1. Neon

1. Create a project at https://neon.tech (region close to your Render region).
2. On the dashboard, **Connect** shows two connection strings:
   - **Pooled** (host contains `-pooler`) → `DATABASE_URL` (the running app)
   - **Direct** (toggle "Connection pooling" off) → `DIRECT_URL` (migrations)

The tables are created automatically by the Render build (`prisma migrate deploy`).

## 2. Render (API)

**Option A, Blueprint:** Render → **New → Blueprint** → pick this repo. It reads `render.yaml`, creates `baadfaad-api` with the right root directory and commands, generates `JWT_SECRET`, and asks you for the other values.

**Option B, manual web service:**

| Setting | Value |
|---|---|
| Root Directory | `apps/api` |
| Build Command | `npm ci && npx prisma migrate deploy` |
| Start Command | `npm start` |
| Health Check Path | `/health` |

Environment variables (Environment → Add from .env). Replace `<api>` with your Render URL (e.g. `https://baadfaad-api.onrender.com`) and `<web>` with your Vercel URL:

```env
NODE_ENV=production
NODE_VERSION=22
DATABASE_URL=<Neon pooled connection string>
DIRECT_URL=<Neon direct connection string>
JWT_SECRET=<long random string>

FRONTEND_URL=<web>
QR_BASE_URL=<web>
WEBSITE_URL=<web>
SUCCESS_URL=<web>/payment-success
FAILURE_URL=<web>/payment-failure

GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=<api>/api/auth/google/callback
GOOGLE_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite

ESEWA_MERCHANT_ID=EPAYTEST
ESEWA_SECRET=8gBm/:&EnhH.1/q
ESEWA_PAYMENT_URL=https://rc-epay.esewa.com.np/api/epay/main/v2/form
ESEWA_PAYMENT_STATUS_CHECK_URL=https://rc.esewa.com.np/api/epay/transaction/status/

KHALTI_SECRET_KEY=
KHALTI_PAYMENT_URL=https://a.khalti.com/api/v2/epayment/initiate/
KHALTI_VERIFICATION_URL=https://a.khalti.com/api/v2/epayment/lookup/

EMAIL_USER=<gmail address>
EMAIL_PASS=<Google app password>
MAIL_FROM_EMAIL=
CONTACT_EMAIL=
```

Notes
- `FRONTEND_URL` is a strict allow-list in production (REST and Socket.IO). Add more origins comma-separated, e.g. Vercel preview URLs.
- Add `<api>/api/auth/google/callback` to the OAuth client's **Authorized redirect URIs** in Google Cloud Console, and `<web>` to **Authorized JavaScript origins**.
- The eSewa values above are eSewa's public sandbox. Switch to live URLs and merchant credentials for real payments.
- Free Render instances sleep when idle; the first request after a pause takes ~30–60 s.

Check: open `<api>/health` → `{"status":"ok"}`.

## 3. Vercel (web)

New Project → import this repo:

| Setting | Value |
|---|---|
| Root Directory | `apps/web` |
| Framework Preset | Vite |
| Build Command | `npm run build` |
| Output Directory | `dist` |

Environment variables:

```env
VITE_API_URL=<api>/api
VITE_BASE_URL=<api>
```

`vercel.json` already rewrites all routes to `index.html` for client-side routing.

## 4. After the first deploy

If the Vercel URL is different from what you put in Render's `FRONTEND_URL`, `QR_BASE_URL`, `WEBSITE_URL`, `SUCCESS_URL` and `FAILURE_URL`, update those and redeploy the API.

## Planned and automatic reminders

The queue is the `PaymentReminder` table, so nothing is lost when a server restarts. It is worked through in three ways, and running them together is safe:

- **When someone opens the app.** Always on, needs no setup, so a reminder is there when its receiver looks.
- **On Render**, a timer every `REMINDER_JOB_MINUTES` (default 5). A regular query keeps a Neon database awake while the server runs; set `0` to turn the timer off.
- **By cron:** set `CRON_SECRET`. On Vercel, `apps/api/vercel.json` then calls `/api/reminders/run` once a day (9:00 in Nepal; the free plan allows no more). To check more often, let any cron service call `GET <api>/api/reminders/run` with `Authorization: Bearer <CRON_SECRET>`.
- **On Vercel, also by anyone who has the app open:** every few minutes their screen moves the queue along for everybody.

Each reminder reaches its receiver in three ways:

| Way | Needs |
|---|---|
| The bell in the app | Nothing. Live with Socket.IO, otherwise within half a minute |
| A notification on their phone or computer, also when the app is closed | They turn it on under Reminders. The server needs only `JWT_SECRET`, which the push key is made from |
| An email copy | `EMAIL_USER` and `EMAIL_PASS` on the API. People can turn it off in their reminder settings; guests get none |

## Database notes

- New migrations: change `apps/api/prisma/schema.prisma`, run `npx prisma migrate dev --name <change>` locally, commit the new folder in `prisma/migrations`. Render applies it on the next deploy.
- The initial migrations also create foreign keys from `Split`, `Group` and `Receipt` `createdBy` to `User`, which `schema.prisma` does not declare. When you create a new migration, remove any `DROP CONSTRAINT ..._createdBy_fkey` lines Prisma adds unless you intend to drop them.
