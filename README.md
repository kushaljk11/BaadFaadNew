# BaadFaad

**Split bills, not friendships.** A bill-splitting and settlement app built for groups in Nepal: scan a receipt, invite friends with a QR code, split it equally, by percentage, by custom amounts or by item, and settle up with cash, eSewa or Khalti. Everyone in the session sees changes live.

## Repository layout

```
BaadFaad/
├── apps/
│   ├── api/                 Express 5 + Socket.IO + Prisma 7 (PostgreSQL)
│   │   ├── config/          db, socket, passport, mail
│   │   ├── controllers/     HTTP handlers
│   │   ├── repositories/    database access + business rules
│   │   ├── routes/          REST routes (mounted under /api)
│   │   ├── services/        payment providers, mail
│   │   ├── utils/           split / settlement engines, bill parser
│   │   ├── validation/      zod request schemas
│   │   ├── prisma/          schema.prisma + migrations
│   │   ├── tests/           node:test suites
│   │   └── prisma.config.ts Prisma CLI config
│   └── web/                 React 19 + Vite 7 PWA + Tailwind 4
│       ├── public/          logo, payment logos, PWA icons
│       ├── src/
│       │   ├── pages/       route screens (split, group, dashboard, auth, landing)
│       │   ├── components/  shared UI
│       │   ├── hooks/       realtime (Socket.IO) hooks
│       │   ├── config/      API + socket clients
│       │   └── utills/      money + split helpers
│       └── tests/           unit tests + Playwright e2e
├── docs/                    architecture, data model, business model, specs
├── render.yaml              Render blueprint for the API
└── .github/workflows/ci.yml lint, build, unit + e2e tests on every PR
```

## Run locally

Requirements: Node.js 20.19+ (22 recommended) and a PostgreSQL database (local or Neon).

```bash
# 1. install
npm run install:all

# 2. configure
cp apps/api/.env.example apps/api/.env     # fill in DATABASE_URL, JWT_SECRET, ...
cp apps/web/.env.example apps/web/.env

# 3. create the tables
npm run db:migrate

# 4. start (two terminals)
npm run dev:api    # http://localhost:5000
npm run dev:web    # http://localhost:5173
```

## Tests

```bash
npm test                                   # API + web unit tests
RUN_DB_TESTS=1 npm test --prefix apps/api  # + database integration tests (uses DATABASE_URL)
npm run test:e2e                           # Playwright (mocked API)
npm run lint
```

## Deploy

API on Vercel or Render, web app on Vercel, database on Neon. Step by step: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Tech stack

| Layer | Technologies |
|---|---|
| API | Node.js, Express 5, Prisma 7 (pg adapter), PostgreSQL, Socket.IO 4, JWT, Passport (Google OAuth), zod, Gemini (receipt parsing), nodemailer (Gmail) |
| Web | React 19, React Router 7, Vite 7, Tailwind CSS 4, socket.io-client, vite-plugin-pwa |
| Payments | eSewa, Khalti |
