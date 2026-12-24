import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// Empty values stop a developer's own .env from filling these in.
const blank = { DATABASE_URL: '', DIRECT_URL: '', DATABASE_URL_UNPOOLED: '', DATABASE_URL_POOLED: '', POSTGRES_URL: '', PRISMA_DATABASE_URL: '' };
const resolve = (vars) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e',
  "await import('./config/env.js'); console.log(JSON.stringify([process.env.DATABASE_URL, process.env.DIRECT_URL || process.env.DATABASE_URL]))",
], { env: { ...process.env, ...blank, ...vars }, encoding: 'utf8' }));

test('Prisma Postgres integration variables resolve to usable addresses', () => {
  const accelerate = 'prisma+postgres://accelerate.example/?api_key=x';
  const db = 'postgres://u:p@db.example/postgres';
  const pooled = 'postgres://u:p@pooled.example/postgres';
  assert.deepEqual(resolve({ DATABASE_URL: db, POSTGRES_URL: db, PRISMA_DATABASE_URL: accelerate, DATABASE_URL_POOLED: pooled }), [db, db]);
  assert.deepEqual(resolve({ POSTGRES_URL: db, PRISMA_DATABASE_URL: accelerate }), [db, db]);
  assert.deepEqual(resolve({ APP_DATABASE_URL: db, APP_DATABASE_URL_POOLED: pooled }), [pooled, db]);
});
