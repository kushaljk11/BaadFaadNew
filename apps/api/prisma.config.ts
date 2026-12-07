import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Prisma CLI config (generate / migrate). The running app connects through
// config/prisma.js with DATABASE_URL (Neon's pooled URL). Migrations should use
// Neon's direct (non-pooled) URL, so DIRECT_URL wins here when it is set.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DIRECT_URL || process.env.DATABASE_URL },
});
