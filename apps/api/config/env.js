// Loads environment files once, before anything reads process.env.
// Import this first (ES module imports run before the importing file's body).
//
// Earlier files win, and real environment variables (Render, CI) always win,
// because dotenv never overrides a variable that is already set:
//   1. BACKEND_ENV_PATH, if given
//   2. apps/api/.env.local, apps/api/.env
//   3. <repo root>/.env.local   <- written by `neon env pull` / `neon deploy`
//   4. <repo root>/.env
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(apiDir, '..', '..');

const candidates = [
  process.env.BACKEND_ENV_PATH,
  path.join(apiDir, '.env.local'),
  path.join(apiDir, '.env'),
  path.join(repoRoot, '.env.local'),
  path.join(repoRoot, '.env'),
].filter(Boolean);

for (const file of candidates) {
  dotenv.config({ path: file, quiet: true });
}

// Neon names its direct (non-pooled) connection string DATABASE_URL_UNPOOLED;
// this app has historically called it DIRECT_URL. Accept either.
if (!process.env.DIRECT_URL && process.env.DATABASE_URL_UNPOOLED) {
  process.env.DIRECT_URL = process.env.DATABASE_URL_UNPOOLED;
}

// Vercel storage integrations (e.g. Prisma Postgres) can add a custom prefix,
// such as BAADFAAD_BACKEND_DATABASE_URL and BAADFAAD_BACKEND_DATABASE_URL_POOLED.
// Fall back to those when the plain names aren't set.
// PRISMA_DATABASE_URL can be a prisma+postgres:// address, which neither the app
// nor migrations can use, so only plain PostgreSQL addresses count.
const isPostgres = (url) => /^postgres(ql)?:\/\//.test(url || '');
const findPrefixed = (suffix) =>
  Object.keys(process.env).find((key) => key.endsWith(suffix) && key !== suffix && isPostgres(process.env[key]));

if (!process.env.DATABASE_URL) {
  const key = findPrefixed('_DATABASE_URL_POOLED') || findPrefixed('_DATABASE_URL');
  if (key) process.env.DATABASE_URL = process.env[key];
  else if (isPostgres(process.env.POSTGRES_URL)) process.env.DATABASE_URL = process.env.POSTGRES_URL;
}
if (!process.env.DIRECT_URL) {
  const key = findPrefixed('_DATABASE_URL');
  if (key) process.env.DIRECT_URL = process.env[key];
}
