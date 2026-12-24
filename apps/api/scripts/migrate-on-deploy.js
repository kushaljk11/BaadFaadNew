/**
 * Runs at the end of `npm run build`. On a Vercel production deploy it creates
 * or updates the database tables; everywhere else it does nothing. If it fails,
 * the build fails and the previous version stays live.
 */
import '../config/env.js';
import { spawnSync } from 'node:child_process';

if (process.env.VERCEL_ENV !== 'production') {
  console.log('Not a Vercel production deploy: database left unchanged.');
} else if (!process.env.DIRECT_URL && !process.env.DATABASE_URL) {
  console.error('No database URL is set, so the tables cannot be created.');
  process.exitCode = 1;
} else {
  // config/env.js has already worked out which variable holds the direct URL.
  const result = spawnSync('npx', ['prisma', 'migrate', 'deploy'], { stdio: 'inherit', shell: process.platform === 'win32' });
  process.exitCode = result.status ?? 1;
}
