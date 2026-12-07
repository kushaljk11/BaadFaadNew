import './config/env.js';
import { defineConfig } from 'prisma/config';

// Prisma CLI config (generate / migrate). The running app connects through
// config/prisma.js with DATABASE_URL (Neon's pooled URL). Migrations must use
// Neon's direct (non-pooled) URL: DIRECT_URL, or DATABASE_URL_UNPOOLED as
// `neon env pull` names it (config/env.js copies it into DIRECT_URL).
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DIRECT_URL || process.env.DATABASE_URL },
});
